// Pure text helpers: code blocks, links, emoji, crash logs, words.

const CODE_BLOCK_RE = /```(?:([A-Za-z0-9_+#.-]+)[ \t]*\n)?([\s\S]*?)```/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;
const URL_RE = /https?:\/\/[^\s<>()"'`]+[^\s<>()"'`.,;:!?]/gi;
const CUSTOM_EMOJI_RE = /<(a?):([A-Za-z0-9_~]+):(\d+)>/g;
const UNICODE_EMOJI_RE = /\p{RGI_Emoji}/gv;
const USER_MENTION_RE = /<@!?(\d+)>/g;
const OTHER_MENTION_RE = /<(?:#|@&)\d+>|<\/[^:>]+:\d+>|<t:\d+(?::[A-Za-z])?>/g;
const WORD_RE = /[\p{L}][\p{L}\p{N}'’_-]*[\p{L}\p{N}]|[\p{L}]/gu;

const LANG_ALIASES = {
  js: 'JavaScript', javascript: 'JavaScript', mjs: 'JavaScript',
  ts: 'TypeScript', typescript: 'TypeScript',
  java: 'Java',
  kt: 'Kotlin', kts: 'Kotlin', kotlin: 'Kotlin',
  groovy: 'Gradle', gradle: 'Gradle',
  json: 'JSON', json5: 'JSON', jsonc: 'JSON',
  mcfunction: 'mcfunction', mcf: 'mcfunction',
  py: 'Python', python: 'Python',
  sh: 'Shell', bash: 'Shell', zsh: 'Shell', shell: 'Shell', console: 'Shell', powershell: 'Shell', ps1: 'Shell', bat: 'Shell', cmd: 'Shell',
  toml: 'TOML', yml: 'YAML', yaml: 'YAML', properties: 'Properties', ini: 'Properties', cfg: 'Properties',
  xml: 'XML', html: 'HTML', css: 'CSS', glsl: 'GLSL', vsh: 'GLSL', fsh: 'GLSL', hlsl: 'GLSL',
  lua: 'Lua', sk: 'Skript', skript: 'Skript', cs: 'C#', csharp: 'C#', c: 'C', cpp: 'C++', rust: 'Rust', rs: 'Rust', go: 'Go',
  diff: 'Diff', log: 'Logs', txt: 'Plain text', text: 'Plain text', ansi: 'Plain text',
};

/** Guess a language for an unlabeled code block. */
export function guessLanguage(code) {
  if (/----\s*Minecraft Crash Report|^\s*at [\w$.]+\(|Exception in thread|\[\d\d:\d\d:\d\d\]/m.test(code)) return 'Logs';
  if (/^\s*(execute|scoreboard|function|tellraw|summon|data (modify|merge)|give|tp)\b/m.test(code)) return 'mcfunction';
  if (/\b(plugins|dependencies|repositories)\s*\{|\bimplementation\s*[("']|modImplementation/.test(code)) return 'Gradle';
  if (/\b(public|private|protected)\s+(static\s+)?(final\s+)?[\w<>[\]]+\s+\w+\s*\(|\bimport\s+[\w.]+;|@Mixin\b|@Inject\b/.test(code)) return 'Java';
  if (/\bfun\s+\w+\s*\(|\bval\s+\w+\s*[=:]/.test(code)) return 'Kotlin';
  if (/^\s*[{[][\s\S]*[}\]]\s*$/.test(code) && /"\s*:/.test(code)) return 'JSON';
  if (/\b(const|let|function)\s+\w+|=>/.test(code)) return 'JavaScript';
  if (/^\s*def\s+\w+\(|^\s*import\s+\w+$/m.test(code)) return 'Python';
  return null;
}

export function extractCodeBlocks(content) {
  const blocks = [];
  for (const m of content.matchAll(CODE_BLOCK_RE)) {
    const raw = (m[1] || '').toLowerCase();
    const lang = LANG_ALIASES[raw] || (raw ? raw[0].toUpperCase() + raw.slice(1) : guessLanguage(m[2] || ''));
    blocks.push({ lang: lang || 'Unlabeled', lines: (m[2] || '').split('\n').filter(Boolean).length });
  }
  return blocks;
}

export function stripCode(content) {
  return content.replace(CODE_BLOCK_RE, ' ').replace(INLINE_CODE_RE, ' ');
}

export function extractUrls(content) {
  return content.match(URL_RE) || [];
}

const GITHUB_NON_REPO = new Set([
  'orgs', 'settings', 'features', 'sponsors', 'topics', 'marketplace', 'login', 'signup', 'explore',
  'notifications', 'about', 'pricing', 'search', 'collections', 'trending', 'issues', 'pulls', 'apps', 'site',
]);
const MODRINTH_TYPES = new Set(['mod', 'plugin', 'datapack', 'resourcepack', 'shader', 'modpack', 'project']);

/**
 * Parse a URL into its domain plus, when it points at a Minecraft project page or a repo,
 * a project key/name. Returns null for unparsable URLs.
 */
export function classifyUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const domain = u.hostname.replace(/^www\./, '').toLowerCase();
  const parts = u.pathname.split('/').filter(Boolean);
  let project = null;
  if (domain === 'modrinth.com' && parts.length >= 2 && MODRINTH_TYPES.has(parts[0])) {
    project = { slug: parts[1], source: 'Modrinth', url: `https://modrinth.com/${parts[0]}/${parts[1]}` };
  } else if (domain === 'curseforge.com' && parts[0] === 'minecraft' && parts.length >= 3) {
    project = { slug: parts[2], source: 'CurseForge', url: `https://www.curseforge.com/minecraft/${parts[1]}/${parts[2]}` };
  } else if (domain === 'github.com' && parts.length >= 2 && !GITHUB_NON_REPO.has(parts[0].toLowerCase())) {
    const repo = parts[1].replace(/\.git$/, '');
    project = { slug: repo, source: 'GitHub', url: `https://github.com/${parts[0]}/${repo}` };
  }
  return { domain, project };
}

/** Normalize a project name or slug so "Sodium", "sodium" and "so-dium" collapse together. */
export function projectKey(name) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function extractCustomEmoji(content) {
  const out = [];
  for (const m of content.matchAll(CUSTOM_EMOJI_RE)) {
    out.push({ name: m[2], id: m[3], animated: m[1] === 'a' });
  }
  return out;
}

export function extractUnicodeEmoji(content) {
  return content.replace(CUSTOM_EMOJI_RE, ' ').match(UNICODE_EMOJI_RE) || [];
}

export function extractUserMentions(content) {
  return [...content.matchAll(USER_MENTION_RE)].map((m) => m[1]);
}

const CRASH_RE = /----\s*Minecraft Crash Report|Exception in thread|java\.lang\.[A-Za-z]+(?:Exception|Error)\b|^\s*at [\w$.]+\([\w$.]*(?::\d+)?\)|Caused by: [\w$.]+|mclo\.gs\/|\bcrash-\d{4}-\d{2}-\d{2}_/m;
const LOG_FILE_RE = /^(crash-.*\.txt|latest\.log|debug\.log|.*\.log|hs_err_pid\d+\.log)$/i;

export function looksLikeCrash(content, attachmentNames = []) {
  return CRASH_RE.test(content) || attachmentNames.some((n) => LOG_FILE_RE.test(n));
}

/** Text a human typed: code, URLs, mentions and custom emoji removed. */
export function plainText(content) {
  return stripCode(content)
    .replace(URL_RE, ' ')
    .replace(CUSTOM_EMOJI_RE, ' ')
    .replace(USER_MENTION_RE, ' ')
    .replace(OTHER_MENTION_RE, ' ');
}

export function countWords(text) {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

export function tokenize(text) {
  return (text.toLowerCase().match(WORD_RE) || []).map((w) => w.replace(/’/g, "'"));
}

export function isQuestion(text) {
  return /\?\s*$|\?\s|\b(how do i|how do you|does anyone|anyone know|can someone|is there a way|why does|why is|what's the best)\b/i.test(text);
}

const STOPWORDS = new Set(`
a about above after again against all almost also am an and any anyone anything are aren't around as at be because been before being below
between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each even ever every few for from
further get gets getting got gonna had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his
how how's i i'd i'll i'm i've if in into is isn't it it's its itself just kinda let's like lol lmao me more most much must mustn't my myself
need no nor not now of off oh ok okay on once one only or other ought our ours ourselves out over own pretty probably really rn same shan't
she she'd she'll she's should shouldn't so some something still such sure than that that's the their theirs them themselves then there
there's these they they'd they'll they're they've thing things think this those though through to too tbh u under until up us use used
using very want was wasn't way we we'd we'll we're we've well were weren't what what's when when's where where's which while who who's whom
why why's will with won't would wouldn't ya yeah yes yep yet you you'd you'll you're you've your yours yourself yourselves im ive dont doesnt
didnt cant wont thats whats theres isnt its gonna wanna gotta also actually maybe already another anyway bit cause cuz could'nt else enough
etc go going good hmm idk imo know made make makes making might new nice no nope see seems seem stuff take thanks thank thx time try trying
went work works working yea yeh xd haha hah hehe ah uh um wait right lot lots even said say says look looks looking any first last back
ill tho mean since bro dont cant gonna isnt thats whats theyre youre ur pls plz ngl tbh imo rn idk fr nah omg kekw lmfao lul lol yeah yep
`.split(/\s+/).filter(Boolean));

// Swear words, grouped by root so "fucking" and "fucked" count as "fuck".
// Used for the swear jar slide; config "hideSwearWords" drops them instead.
const SWEARS = [
  ['motherfucker', /^motherf/],
  ['fuck', /^(fuck|fck|fuk)/],
  ['shit', /^(bull|horse|dip|chicken)?shit/],
  ['bitch', /^bitch/],
  ['ass', /^(dumb|jack|bad|smart|lazy|kick)?ass(es|hole|holes)?$/],
  ['damn', /^(god)?damn/],
  ['crap', /^crap/],
  ['piss', /^piss/],
  ['dick', /^dick(s|head|heads)?$/],
  ['cock', /^cocks?$/],
  ['cunt', /^cunt/],
  ['pussy', /^puss(y|ies)$/],
  ['bastard', /^bastard/],
  ['wtf', /^wtf$/],
  ['stfu', /^stfu$/],
  ['twat', /^twats?$/],
  ['wank', /^wank/],
  ['slut', /^slut/],
  ['whore', /^whore/],
];

/** The swear a word belongs to ("fucking" -> "fuck"), or null. */
export function swearRoot(word) {
  for (const [root, re] of SWEARS) if (re.test(word)) return root;
  return null;
}

export function isSwear(word) {
  return swearRoot(word) !== null;
}

// Slurs never appear on any slide, whatever the config says.
const SLUR_RE = /^(nigg\w*|fags?|faggots?|retard(s|ed)?|trann(y|ies)|kikes?|spics?|chinks?)$/;

export function isSlur(word) {
  return SLUR_RE.test(word);
}

export function isStopword(word) {
  return word.length < 3 || STOPWORDS.has(word) || /^\d/.test(word);
}
