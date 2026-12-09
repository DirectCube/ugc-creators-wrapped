// Streams messages into running totals, then derives the channel and per-member Wrapped data.
import { makeLocalizer, longestStreak, dayIndexToDateKey } from './time.js';
import { compileTopics, extractVersions, countSnapshots } from './topics.js';
import {
  extractCodeBlocks, extractUrls, classifyUrl, projectKey, extractCustomEmoji, extractUnicodeEmoji,
  extractUserMentions, looksLikeCrash, plainText, countWords, tokenize, isQuestion, isStopword, swearRoot, isSlur,
} from './text.js';
import { resolveLocalMedia } from './read-exports.js';
import { assignAwards } from './awards.js';

const COUNTED_TYPES = new Set(['Default', 'Reply']);
const THREAD_TYPES = /thread/i;
const IMAGE_EXT = /\.(png|jpe?g|webp|avif|bmp)(\?|$)/i;
const GIF_EXT = /\.gif(\?|$)/i;
const VIDEO_EXT = /\.(mp4|webm|mov|mkv|m4v)(\?|$)/i;
const GIF_HOST_RE = /(^|\.)(tenor|giphy|klipy)\.com$/;
// Discord's own links (re-shared attachments, message jumps) aren't interesting "sites".
const LOW_SIGNAL_DOMAINS = new Set(['cdn.discordapp.com', 'media.discordapp.net', 'discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com']);
const HIDDEN_LANGS = new Set(['Unlabeled', 'Plain text']);
// Hall of Fame only lists a category when the winner clears this bar.
const HALL_MIN = { golem: 10, xp: 20, redstone: 20, curator: 10, phantom: 50, chunk: 7, pathfinder: 10 };
const QUOTE_MAX = 400;
// CamelCase words that are almost always Java/Kotlin class names, not projects.
const CODE_IDENTIFIER_RE = /[a-z](Exception|Error|Renderer|Type|Event|Handler|Manager|Registry|Registries|Entity|Mixin|Builder|Factory|Provider|Helper|Utils?|Config|Screen|Block|Item|State|Packet|Payload|Codec|Info|Impl|Interface|Callback|Context|Stack|Tag|Pos|Data)s?$/;
const COMMON_NAMES = [
  'minecraft', 'mojang', 'microsoft', 'discord', 'github', 'google', 'youtube', 'twitter', 'reddit', 'windows', 'linux', 'mac', 'macos',
  'english', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april',
  'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'nether', 'overworld', 'end', 'creeper', 'steve', 'alex',
];
const WORD_PRUNE_AT = 15_000;

// Strings from the streaming parser can be V8 "sliced strings" that keep the whole read chunk
// (tens of KB) alive. Anything kept past the current message is copied or stored as a BigInt,
// otherwise memory grows with the size of the export instead of the number of people.
const copyString = (s) => Buffer.from(String(s), 'utf8').toString('utf8');
function idKey(id) {
  try {
    return BigInt(id);
  } catch {
    return copyString(id);
  }
}

/** Media reference, resolved to a copied file or remote URL when the site is written. */
function mediaRef(url, exportFile) {
  if (!url) return null;
  return { $media: true, url, local: resolveLocalMedia(url, exportFile) };
}

function inc(map, key, by = 1) {
  map.set(key, (map.get(key) || 0) + by);
}

function topN(map, count, mapper = (key, value) => ({ name: key, count: value })) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))
    .slice(0, count)
    .map(([k, v]) => mapper(k, v));
}

/** Keep the best `size` items of a list sorted by `score` (descending). */
function pushTop(list, item, size, score) {
  const s = score(item);
  if (list.length >= size && s <= score(list[list.length - 1])) return;
  let i = list.length;
  while (i > 0 && score(list[i - 1]) < s) i--;
  list.splice(i, 0, item);
  if (list.length > size) list.pop();
}

function pruneWords(map) {
  if (map.size < WORD_PRUNE_AT) return;
  for (const [k, v] of map) if (v <= 1) map.delete(k);
}

function argmax(arr) {
  let best = 0;
  for (let i = 1; i < arr.length; i++) if (arr[i] > arr[best]) best = i;
  return best;
}

/** "🎨︱showcase" -> "showcase": drop the emoji and divider many servers put in front. */
function cleanChannelName(name) {
  const s = String(name || '');
  return copyString(s.replace(/^[^\p{L}\p{N}]+/u, '') || s);
}

function trimQuote(text) {
  const t = text.trim();
  return copyString(t.length > QUOTE_MAX ? `${t.slice(0, QUOTE_MAX - 1).trimEnd()}…` : t);
}

function newUser(id, idx) {
  return {
    id, idx,
    name: id, username: id, color: null, avatar: null, avatarTs: -Infinity,
    messages: 0, words: 0, chars: 0, questions: 0, pins: 0, edits: 0,
    months: new Array(12).fill(0), hours: new Array(24).fill(0), weekdays: new Array(7).fill(0),
    dayCounts: new Map(),
    first: null, longest: null,
    emoji: new Map(), emojiCount: 0,
    reactionsReceived: 0, reactionsGiven: 0, reactionEmoji: new Map(), fans: new Map(),
    mostReacted: [], showcases: [],
    wordCounts: new Map(), swears: 0, swearWords: new Map(),
    topicCounts: new Map(), versions: new Map(),
    code: { blocks: 0, lines: 0, langs: new Map(), crashLogs: 0 },
    links: { total: 0, domains: new Map(), projects: new Map() },
    media: { images: 0, videos: 0, gifs: 0, files: 0 },
    social: {
      repliesSent: 0, repliesReceived: 0, mentionsGiven: 0, mentionsReceived: 0,
      repliedTo: new Map(), repliedBy: new Map(), mentioned: new Map(),
      helperReplies: 0, threadsStarted: 0, convoStarters: 0,
    },
  };
}

export class Analyzer {
  constructor(config) {
    this.config = config;
    this.localize = makeLocalizer(config.timezone);
    this.topics = compileTopics(config.extraTopics);
    this.exclude = new Set(config.excludeUserIds);
    // Showcase channels feed only the showcase slides; their posts don't count as chat.
    this.showcaseIds = new Set((config.showcaseChannelIds || []).map(String));
    this.sc = { name: null, posts: 0, comments: 0, images: 0, videos: 0, reactions: 0, top: [], posters: new Set() };
    this.configProjects = config.projects.map((name) => ({
      name,
      key: projectKey(name),
      re: new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s_-]+/g, '[\\s_-]?')}(?![\\p{L}\\p{N}])`, 'iu'),
    }));
    this.guild = null;
    this.channels = new Map();
    this.users = new Map();
    this.byIdx = [];
    this.msgAuthor = new Map(); // message id -> ±(author idx + 1); negative = message was a question
    this.replies = []; // [authorIdx, referencedMessageId]
    this.mentionPairs = []; // [authorIdx, mentionedUserId]
    this.capitalized = new Map();
    this.ch = {
      messages: 0, words: 0, chars: 0, questions: 0, edits: 0, pins: 0,
      months: new Array(12).fill(0), heat: new Array(7 * 24).fill(0),
      dayCounts: new Map(),
      emoji: new Map(), reactionEmoji: new Map(), reactions: 0,
      wordCounts: new Map(), topicCounts: new Map(), versions: new Map(), snapshots: 0,
      swears: 0, swearMessages: 0, swearWords: new Map(),
      code: { blocks: 0, lines: 0, langs: new Map(), crashLogs: 0 },
      links: { total: 0, domains: new Map(), projects: new Map() },
      media: { images: 0, videos: 0, gifs: 0, files: 0 },
      mostReacted: [], showcases: [], longest: null,
    };
    this.emojiInfo = new Map(); // emoji key -> display info
    this.stats = { files: 0, read: 0, counted: 0, showcase: 0, bots: 0, system: 0, outOfRange: 0, excluded: 0 };
    this.file = null;
  }

  beginFile(file) {
    this.stats.files++;
    this.file = { path: file, channelId: null, isThread: false, lastTs: null, threadStarterSeen: false };
  }

  onGuild(guild) {
    this.guild ??= { id: guild.id, name: guild.name, icon: mediaRef(guild.iconUrl, this.file.path) };
  }

  onChannel(channel) {
    const isThread = THREAD_TYPES.test(String(channel.type));
    this.file.channelId = channel.id;
    this.file.isThread = isThread;
    // DCE puts a thread's parent channel in its "category" fields.
    const parentId = String(channel.parentId ?? channel.categoryId ?? '');
    if (this.showcaseIds.has(String(channel.id)) || (isThread && this.showcaseIds.has(parentId))) {
      this.file.showcase = true;
      this.file.channelName = cleanChannelName(channel.name);
      if (this.showcaseIds.has(String(channel.id))) this.sc.name ??= cleanChannelName(channel.name || 'showcase');
      else this.sc.name ??= channel.category ? cleanChannelName(channel.category) : null;
      return;
    }
    if (!this.channels.has(channel.id)) {
      this.channels.set(channel.id, { id: channel.id, name: cleanChannelName(channel.name), type: channel.type, isThread, messages: 0 });
    }
  }

  user(author) {
    let u = this.users.get(author.id);
    if (!u) {
      const id = copyString(author.id);
      u = newUser(id, this.byIdx.length);
      this.users.set(id, u);
      this.byIdx.push(u);
    }
    return u;
  }

  emojiKey(info) {
    const key = info.id ? `c:${info.id}` : `u:${info.value}`;
    const existing = this.emojiInfo.get(key);
    if (!existing) {
      const copy = JSON.parse(JSON.stringify(info));
      // Custom emoji used in text have no image URL in the export; Discord's CDN has a stable one.
      if (copy.type === 'custom' && !copy.image) copy.image = mediaRef(`https://cdn.discordapp.com/emojis/${copy.id}.${copy.animated ? 'gif' : 'png'}`, this.file.path);
      this.emojiInfo.set(copyString(key), copy);
    }
    else if (!existing.image?.local && info.image?.local) existing.image = JSON.parse(JSON.stringify(info.image));
    return key;
  }

  onMessage(msg) {
    this.stats.read++;
    const author = msg.author || {};
    if (msg.type && !COUNTED_TYPES.has(msg.type)) {
      this.stats.system++;
      return;
    }
    if (author.isBot && !this.config.includeBots) {
      this.stats.bots++;
      return;
    }
    if (this.exclude.has(String(author.id))) {
      this.stats.excluded++;
      return;
    }
    const ts = Date.parse(msg.timestamp);
    if (!Number.isFinite(ts)) return;
    const t = this.localize(ts);
    if (t.year !== this.config.year) {
      this.stats.outOfRange++;
      return;
    }
    if (this.file.showcase) {
      this.onShowcaseMessage(msg, author, ts);
      return;
    }
    this.stats.counted++;

    const ch = this.ch;
    const u = this.user(author);
    const file = this.file;
    const channel = this.channels.get(file.channelId);
    if (channel) channel.messages++;

    if (ts >= u.avatarTs) {
      u.avatarTs = ts;
      u.latestAuthor = author; // copied once in finish(); copying per message would be wasteful
      u.avatarFile = file.path;
    }

    const content = typeof msg.content === 'string' ? msg.content : '';
    const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
    const reactions = Array.isArray(msg.reactions) ? msg.reactions : [];
    const text = plainText(content);
    const words = countWords(text);
    const question = isQuestion(text);

    // Volume & time
    u.messages++; ch.messages++;
    u.words += words; ch.words += words;
    u.chars += content.length; ch.chars += content.length;
    u.months[t.month]++; ch.months[t.month]++;
    u.hours[t.hour]++;
    u.weekdays[t.weekday]++;
    ch.heat[t.weekday * 24 + t.hour]++;
    inc(u.dayCounts, t.dayIndex);
    inc(ch.dayCounts, t.dayIndex);
    if (question) { u.questions++; ch.questions++; }
    if (msg.isPinned) { u.pins++; ch.pins++; }
    if (msg.timestampEdited) { u.edits++; ch.edits++; }
    const quote = trimQuote(content);
    const channelName = channel?.name || '';
    if (!u.first || ts < u.first.ts) u.first = { ts, content: quote, channel: channelName };
    if (content.length > 0 && (!u.longest || content.length > u.longest.chars)) {
      u.longest = { chars: content.length, ts, content: quote };
    }

    // Conversation & thread starters
    if (file.isThread && !file.threadStarterSeen) {
      file.threadStarterSeen = true;
      u.social.threadsStarted++;
    }
    const gapMs = this.config.silenceGapMinutes * 60_000;
    if (file.lastTs === null || ts - file.lastTs >= gapMs) u.social.convoStarters++;
    file.lastTs = Math.max(file.lastTs ?? ts, ts);

    // Replies & mentions (resolved once every file is read)
    if (msg.id) this.msgAuthor.set(idKey(msg.id), (u.idx + 1) * (question ? -1 : 1));
    if (msg.reference?.messageId && msg.type === 'Reply') this.replies.push([u.idx, idKey(msg.reference.messageId)]);
    const mentioned = new Set(extractUserMentions(content));
    mentioned.delete(u.id);
    for (const id of mentioned) this.mentionPairs.push([u.idx, copyString(id)]);
    u.social.mentionsGiven += mentioned.size;

    // Emoji in text
    for (const e of extractCustomEmoji(content)) {
      const key = this.emojiKey({ type: 'custom', id: e.id, name: e.name, animated: e.animated });
      inc(u.emoji, key); inc(ch.emoji, key); u.emojiCount++;
    }
    for (const e of extractUnicodeEmoji(content)) {
      const key = this.emojiKey({ type: 'unicode', value: e });
      inc(u.emoji, key); inc(ch.emoji, key); u.emojiCount++;
    }

    // Reactions received
    let reactionTotal = 0;
    for (const r of reactions) {
      const count = Number(r.count) || 0;
      reactionTotal += count;
      const em = r.emoji || {};
      const key = em.id
        ? this.emojiKey({ type: 'custom', id: em.id, name: em.name, animated: !!em.isAnimated, image: mediaRef(em.imageUrl, file.path) })
        : this.emojiKey({ type: 'unicode', value: em.name || em.code || '?' });
      inc(u.reactionEmoji, key, count);
      inc(ch.reactionEmoji, key, count);
      if (Array.isArray(r.users)) {
        for (const reactor of r.users) {
          if (!reactor?.id || reactor.id === u.id || reactor.isBot) continue;
          const ru = this.users.get(reactor.id);
          const reactorId = ru ? ru.id : copyString(reactor.id);
          inc(u.fans, reactorId);
          if (ru) ru.reactionsGiven++;
          else inc(this.pendingGiven ??= new Map(), reactorId);
        }
      }
    }
    u.reactionsReceived += reactionTotal;
    ch.reactions += reactionTotal;

    // Code & crash logs
    const blocks = extractCodeBlocks(content);
    for (const b of blocks) {
      u.code.blocks++; ch.code.blocks++;
      u.code.lines += b.lines; ch.code.lines += b.lines;
      if (!HIDDEN_LANGS.has(b.lang)) { inc(u.code.langs, b.lang); inc(ch.code.langs, b.lang); }
    }
    const attachmentNames = attachments.map((a) => a.fileName || '');
    if (looksLikeCrash(content, attachmentNames)) { u.code.crashLogs++; ch.code.crashLogs++; }

    // Links & projects
    const projectsHere = new Map();
    for (const url of extractUrls(content)) {
      const info = classifyUrl(url);
      if (!info) continue;
      if (GIF_HOST_RE.test(info.domain)) { u.media.gifs++; ch.media.gifs++; continue; }
      u.links.total++; ch.links.total++;
      if (!LOW_SIGNAL_DOMAINS.has(info.domain)) { inc(u.links.domains, info.domain); inc(ch.links.domains, info.domain); }
      if (info.project) projectsHere.set(projectKey(info.project.slug), info.project);
    }
    for (const p of this.configProjects) {
      if (!projectsHere.has(p.key) && p.re.test(text)) projectsHere.set(p.key, { slug: p.name, source: null, url: null });
    }
    for (const [key, p] of projectsHere) {
      inc(u.links.projects, key);
      let cp = ch.links.projects.get(key);
      if (!cp) ch.links.projects.set(key, (cp = { key, slug: p.slug, url: p.url, source: p.source, count: 0 }));
      if (!cp.url && p.url) { cp.url = p.url; cp.source = p.source; }
      cp.count++;
    }

    // Attachments
    let showcaseMedia = null;
    for (const a of attachments) {
      const name = a.fileName || a.url || '';
      if (GIF_EXT.test(name)) { u.media.gifs++; ch.media.gifs++; showcaseMedia ??= { kind: 'image', a }; }
      else if (IMAGE_EXT.test(name)) { u.media.images++; ch.media.images++; showcaseMedia ??= { kind: 'image', a }; }
      else if (VIDEO_EXT.test(name)) { u.media.videos++; ch.media.videos++; showcaseMedia ??= { kind: 'video', a }; }
      else { u.media.files++; ch.media.files++; }
    }

    // Topics & versions (code removed so stack traces don't skew things)
    for (const topic of this.topics) {
      for (const item of topic.items) {
        if (item.re.test(text)) {
          const key = `${topic.id}:${item.name}`;
          inc(u.topicCounts, key); inc(ch.topicCounts, key);
        }
      }
    }
    for (const v of new Set(extractVersions(text))) { inc(u.versions, v); inc(ch.versions, v); }
    ch.snapshots += countSnapshots(text);

    // Words
    let swore = false;
    for (const w of tokenize(text)) {
      if (isSlur(w)) continue;
      const root = swearRoot(w);
      if (root) {
        swore = true;
        u.swears++; ch.swears++;
        inc(u.swearWords, root); inc(ch.swearWords, root);
        if (this.config.hideSwearWords) continue;
      }
      if (isStopword(w)) continue;
      inc(u.wordCounts, w); inc(ch.wordCounts, w);
    }
    if (swore) ch.swearMessages++;
    pruneWords(u.wordCounts);
    if (ch.wordCounts.size > WORD_PRUNE_AT * 8) for (const [k, v] of ch.wordCounts) if (v <= 2) ch.wordCounts.delete(k);
    this.collectCapitalized(text);

    // Highlights
    if (reactionTotal > 0) {
      const item = {
        id: copyString(msg.id), authorId: u.id, ts, content: quote, reactions: reactionTotal, channel: channelName,
        media: showcaseMedia ? { kind: showcaseMedia.kind, src: mediaRef(showcaseMedia.a.url, file.path) } : null,
      };
      const score = (x) => x.reactions;
      pushTop(ch.mostReacted, item, 10, score);
      pushTop(u.mostReacted, item, 3, score);
      if (showcaseMedia) {
        pushTop(ch.showcases, item, 12, score);
        pushTop(u.showcases, item, 3, score);
      }
    }
    if (content.length > 0 && (!ch.longest || content.length > ch.longest.chars)) {
      ch.longest = { chars: content.length, authorId: u.id, ts };
    }
  }

  /**
   * A message in a showcase channel. Posts are messages in the channel itself that
   * carry media or a link, plus the opening message of each thread or forum post
   * (that message's ID equals the thread's ID). Everything else is a comment.
   */
  onShowcaseMessage(msg, author, ts) {
    this.stats.showcase++;
    const file = this.file;
    const content = typeof msg.content === 'string' ? msg.content : '';
    const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];
    const embeds = Array.isArray(msg.embeds) ? msg.embeds : [];
    let images = 0, videos = 0, image = null;
    for (const a of attachments) {
      const name = a.fileName || a.url || '';
      if (IMAGE_EXT.test(name) || GIF_EXT.test(name)) { images++; image ??= a.url; }
      else if (VIDEO_EXT.test(name)) videos++;
    }
    const links = extractUrls(content).filter((url) => {
      const info = classifyUrl(url);
      return info && !GIF_HOST_RE.test(info.domain);
    }).length;
    const starter = file.isThread && String(msg.id) === String(file.channelId);
    if (!starter && (file.isThread || images + videos + links === 0)) {
      this.sc.comments++;
      return;
    }
    // A link's preview image stands in when nothing was attached (YouTube, Modrinth...).
    if (!image) {
      const e = embeds.find((x) => x?.image?.url || x?.thumbnail?.url);
      image = e ? (e.image?.url || e.thumbnail.url) : null;
    }

    const u = this.user(author);
    if (ts >= u.avatarTs) {
      u.avatarTs = ts;
      u.latestAuthor = author;
      u.avatarFile = file.path;
    }
    const reactions = (Array.isArray(msg.reactions) ? msg.reactions : []).reduce((n, r) => n + (Number(r.count) || 0), 0);
    const sc = this.sc;
    sc.posts++; sc.images += images; sc.videos += videos; sc.reactions += reactions;
    sc.posters.add(u.id);
    u.showcase ??= { posts: 0, reactions: 0, images: 0, videos: 0, best: [] };
    u.showcase.posts++; u.showcase.reactions += reactions; u.showcase.images += images; u.showcase.videos += videos;

    const item = {
      id: copyString(msg.id), authorId: u.id, ts, reactions,
      content: trimQuote(content) || (starter ? copyString(file.channelName) : ''),
      channel: file.isThread ? file.channelName : sc.name,
      media: image ? { kind: 'image', src: mediaRef(image, file.path) } : null,
    };
    // Rank by reactions; a post with a picture wins a tie.
    const score = (x) => x.reactions * 2 + (x.media ? 1 : 0);
    pushTop(sc.top, item, 16, score);
    pushTop(u.showcase.best, item, 3, score);
  }

  endFile() {
    this.file = null;
  }

  /** Capitalised words mid-sentence and CamelCase words, for project-name suggestions. */
  collectCapitalized(text) {
    const seen = new Set();
    // Skip :EmoteName: text (custom emoji the export couldn't resolve).
    for (const m of text.replace(/:[\w~]+:/g, ' ').matchAll(/(?<=[a-z,]\s+)[A-Z][a-z]{2,}(?:[A-Z][a-z]+)*\b|\b[A-Z][a-z]+(?:[A-Z][a-z]+)+\b/g)) {
      if (seen.has(m[0])) continue;
      seen.add(m[0]);
      inc(this.capitalized, m[0]);
    }
    if (this.capitalized.size > 50_000) for (const [k, v] of this.capitalized) if (v <= 1) this.capitalized.delete(k);
  }

  /** Copy each member's latest name/avatar out of the parser's strings. */
  resolveProfiles() {
    for (const u of this.users.values()) {
      const a = u.latestAuthor;
      if (!a) continue;
      u.name = copyString(a.nickname || a.name || a.id);
      u.username = copyString(a.name || u.name);
      u.color = a.color ? copyString(a.color) : null;
      u.avatar = a.avatarUrl ? { url: copyString(a.avatarUrl), file: u.avatarFile } : null;
      delete u.latestAuthor;
    }
  }

  resolveSocial() {
    for (const [idx, refId] of this.replies) {
      const ref = this.msgAuthor.get(refId);
      if (!ref) continue;
      const target = this.byIdx[Math.abs(ref) - 1];
      const from = this.byIdx[idx];
      if (!target || target === from) continue;
      from.social.repliesSent++;
      target.social.repliesReceived++;
      inc(from.social.repliedTo, target.id);
      inc(target.social.repliedBy, from.id);
      if (ref < 0) from.social.helperReplies++;
    }
    for (const [idx, id] of this.mentionPairs) {
      const target = this.users.get(id);
      const from = this.byIdx[idx];
      if (!target) continue;
      target.social.mentionsReceived++;
      inc(from.social.mentioned, id);
    }
    if (this.pendingGiven) {
      for (const [id, count] of this.pendingGiven) {
        const u = this.users.get(id);
        if (u) u.reactionsGiven += count;
      }
    }
    this.msgAuthor.clear();
  }

  finish() {
    this.resolveProfiles();
    this.resolveSocial();
    const cfg = this.config;
    const people = [...this.users.values()].filter((u) => u.messages > 0);
    people.sort((a, b) => b.messages - a.messages || a.id.localeCompare(b.id));
    people.forEach((u, i) => { u.rank = i + 1; });
    const totalMembers = people.length;
    const anyReactionUsers = people.some((u) => u.reactionsGiven > 0);

    const person = (id) => {
      const u = this.users.get(id);
      return u ? { id: u.id, name: u.name, avatar: this.avatar(u) } : { id, name: 'Unknown', avatar: null };
    };
    const emojiView = (key, count) => ({ ...this.emojiInfo.get(key), count });
    const topicView = (counts) => {
      const out = {};
      for (const topic of this.topics) {
        out[topic.id] = topic.items
          .map((item) => ({ name: item.name, count: counts.get(`${topic.id}:${item.name}`) || 0 }))
          .filter((x) => x.count > 0)
          .sort((a, b) => b.count - a.count)
          .slice(0, 6);
      }
      return out;
    };
    const quoteView = (q) => q && { ...q, author: person(q.authorId), date: this.dateOf(q.ts), content: this.renderMentions(q.content) };

    // Derived per-user stats
    const derived = people.map((u) => {
      const streak = longestStreak(u.dayCounts.keys());
      const activeDays = u.dayCounts.size;
      let biggest = null;
      for (const [day, count] of u.dayCounts) if (!biggest || count > biggest.count) biggest = { day, count };
      const night = u.hours.slice(0, 5).reduce((a, b) => a + b, 0);
      const early = u.hours.slice(5, 9).reduce((a, b) => a + b, 0);
      const weekend = u.weekdays[5] + u.weekdays[6];
      const buddyCounts = new Map();
      for (const [id, c] of u.social.repliedTo) inc(buddyCounts, id, c);
      for (const [id, c] of u.social.repliedBy) inc(buddyCounts, id, c);
      for (const [id, c] of u.social.mentioned) inc(buddyCounts, id, c);
      const [buddy] = topN(buddyCounts, 1, (id, count) => ({ ...person(id), count }));
      const [topRepliedTo] = topN(u.social.repliedTo, 1, (id, count) => ({ ...person(id), count }));
      const [topRepliedBy] = topN(u.social.repliedBy, 1, (id, count) => ({ ...person(id), count }));
      const [fan] = topN(u.fans, 1, (id, count) => ({ ...person(id), count }));
      return {
        id: u.id,
        name: u.name,
        username: u.username,
        color: u.color,
        avatar: this.avatar(u),
        messages: u.messages,
        rank: u.rank,
        totalMembers,
        topPercent: Math.max(1, Math.ceil((u.rank / totalMembers) * 100)),
        words: u.words,
        chars: u.chars,
        avgChars: u.chars / u.messages,
        showcase: u.showcase ? {
          posts: u.showcase.posts, reactions: u.showcase.reactions, images: u.showcase.images, videos: u.showcase.videos,
          best: u.showcase.best.map(quoteView),
        } : null,
        swears: cfg.hideSwearWords ? 0 : u.swears,
        topSwear: cfg.hideSwearWords ? null : (topN(u.swearWords, 1)[0] || null),
        questions: u.questions,
        pins: u.pins,
        edits: u.edits,
        activeDays,
        longestStreak: {
          days: streak.length,
          start: streak.startDayIndex === null ? null : dayIndexToDateKey(streak.startDayIndex),
          end: streak.startDayIndex === null ? null : dayIndexToDateKey(streak.startDayIndex + streak.length - 1),
        },
        biggestDay: biggest && { date: dayIndexToDateKey(biggest.day), count: biggest.count },
        months: u.months,
        hours: u.hours,
        weekdays: u.weekdays,
        peakHour: argmax(u.hours),
        peakMonth: argmax(u.months),
        peakWeekday: argmax(u.weekdays),
        nightShare: night / u.messages,
        earlyShare: early / u.messages,
        weekendShare: weekend / u.messages,
        first: u.first && { date: this.dateOf(u.first.ts), content: this.renderMentions(u.first.content), channel: u.first.channel },
        longest: u.longest && { chars: u.longest.chars, date: this.dateOf(u.longest.ts), content: this.renderMentions(u.longest.content) },
        emoji: topN(u.emoji, 5, emojiView),
        emojiCount: u.emojiCount,
        reactionsReceived: u.reactionsReceived,
        reactionsPerMessage: u.reactionsReceived / u.messages,
        reactionsGiven: anyReactionUsers ? u.reactionsGiven : null,
        reactionEmoji: topN(u.reactionEmoji, 3, emojiView),
        mostReacted: u.mostReacted.map(quoteView),
        showcases: u.showcases.map(quoteView),
        topics: topicView(u.topicCounts),
        topicCounts: u.topicCounts, // used by awards, dropped before writing
        versions: topN(u.versions, 5),
        versionCount: u.versions.size,
        code: { blocks: u.code.blocks, lines: u.code.lines, langs: topN(u.code.langs, 4), crashLogs: u.code.crashLogs },
        links: {
          total: u.links.total,
          domains: topN(u.links.domains, 4),
          projects: topN(u.links.projects, 4, (key, count) => ({ name: this.projectName(key), count })),
        },
        media: u.media,
        social: {
          repliesSent: u.social.repliesSent,
          repliesReceived: u.social.repliesReceived,
          mentionsGiven: u.social.mentionsGiven,
          mentionsReceived: u.social.mentionsReceived,
          helperReplies: u.social.helperReplies,
          threadsStarted: u.social.threadsStarted,
          convoStarters: u.social.convoStarters,
          buddy: buddy || null,
          topRepliedTo: topRepliedTo || null,
          topRepliedBy: topRepliedBy || null,
          biggestFan: fan || null,
        },
        words_top: topN(u.wordCounts, 12, (word, count) => ({ word, count })),
      };
    });

    const eligible = derived.filter((u) => u.messages >= cfg.minMessages);
    const awards = assignAwards(eligible);
    for (const u of eligible) Object.assign(u, awards.get(u.id));

    const ch = this.ch;
    let busiest = null;
    for (const [day, count] of ch.dayCounts) if (!busiest || count > busiest.count) busiest = { day, count };
    const channelStreak = longestStreak(ch.dayCounts.keys());
    const pairs = new Map();
    for (const u of this.users.values()) {
      for (const [id, c] of u.social.repliedTo) {
        const key = u.id < id ? `${u.id}|${id}` : `${id}|${u.id}`;
        inc(pairs, key, c);
      }
    }
    const hourTotals = new Array(24).fill(0);
    const weekdayTotals = new Array(7).fill(0);
    ch.heat.forEach((v, i) => { hourTotals[i % 24] += v; weekdayTotals[Math.floor(i / 24)] += v; });

    const honoured = new Set();
    const hallOfFame = [
      ['Top Poster', 'messages', (u) => u.messages, (v) => `${v.toLocaleString('en-US')} messages`],
      ['Iron Golem', 'golem', (u) => u.social.helperReplies, (v) => `answered ${v.toLocaleString('en-US')} questions`],
      ['XP Farmer', 'xp', (u) => u.reactionsReceived, (v) => `${v.toLocaleString('en-US')} reactions received`],
      ['Redstone Engineer', 'redstone', (u) => u.code.blocks, (v) => `${v.toLocaleString('en-US')} code blocks`],
      ['Item Frame Curator', 'curator', (u) => u.media.images + u.media.videos, (v) => `${v.toLocaleString('en-US')} screenshots & clips`],
      ['Phantom Magnet', 'phantom', (u) => Math.round(u.nightShare * u.messages), (v) => `${v.toLocaleString('en-US')} messages after midnight`],
      ['Always-Loaded Chunk', 'chunk', (u) => u.longestStreak.days, (v) => `${v} day streak`],
      ['Pathfinder', 'pathfinder', (u) => u.social.convoStarters, (v) => `started ${v.toLocaleString('en-US')} conversations`],
    ].flatMap(([title, id, score, label]) => {
      // Prefer someone not already honoured so the slide celebrates more people.
      const ranked = eligible.map((u) => ({ u, s: score(u) })).filter((x) => x.s >= (HALL_MIN[id] || 1)).sort((a, b) => b.s - a.s);
      const best = ranked.find((x) => !honoured.has(x.u.id)) || ranked[0];
      if (!best) return [];
      honoured.add(best.u.id);
      return [{ title, id, user: { id: best.u.id, name: best.u.name, avatar: best.u.avatar }, value: best.s, label: label(best.s) }];
    });

    const channelData = {
      meta: {
        community: cfg.communityName || this.guild?.name || 'Our Channel',
        guild: this.guild?.name || null,
        guildIcon: this.guild?.icon || null,
        year: cfg.year,
        timezone: cfg.timezone,
        minMessages: cfg.minMessages,
        autoAdvanceSeconds: cfg.autoAdvanceSeconds,
        jokes: cfg.jokes !== false,
        generatedAt: new Date().toISOString(),
        channels: [...this.channels.values()].filter((c) => c.messages > 0).sort((a, b) => b.messages - a.messages),
      },
      totals: {
        messages: ch.messages,
        words: ch.words,
        chars: ch.chars,
        members: totalMembers,
        wrappedMembers: eligible.length,
        questions: ch.questions,
        pins: ch.pins,
        edits: ch.edits,
        reactions: ch.reactions,
        threads: [...this.channels.values()].filter((c) => c.isThread && c.messages > 0).length,
        activeDays: ch.dayCounts.size,
        longestStreak: channelStreak.length,
      },
      months: ch.months,
      heat: ch.heat,
      hours: hourTotals,
      weekdays: weekdayTotals,
      peakHour: argmax(hourTotals),
      peakWeekday: argmax(weekdayTotals),
      peakMonth: argmax(ch.months),
      busiestDay: busiest && { date: dayIndexToDateKey(busiest.day), count: busiest.count },
      topPosters: derived.slice(0, 10).map((u) => ({ id: u.id, name: u.name, avatar: u.avatar, messages: u.messages, hasWrapped: u.messages >= cfg.minMessages })),
      topics: topicView(ch.topicCounts),
      topicLabels: Object.fromEntries(this.topics.map((t) => [t.id, t.label])),
      versions: topN(ch.versions, 8),
      snapshots: ch.snapshots,
      code: { blocks: ch.code.blocks, lines: ch.code.lines, langs: topN(ch.code.langs, 6), crashLogs: ch.code.crashLogs },
      links: {
        total: ch.links.total,
        domains: topN(ch.links.domains, 8),
        projects: [...ch.links.projects.values()]
          .sort((a, b) => b.count - a.count)
          .slice(0, 10)
          .map((p) => ({ name: this.projectName(p.key), count: p.count, url: p.url, source: p.source })),
      },
      media: ch.media,
      emoji: topN(ch.emoji, 8, emojiView),
      reactionEmoji: topN(ch.reactionEmoji, 8, emojiView),
      mostReacted: ch.mostReacted.slice(0, 5).map(quoteView),
      showcases: ch.showcases.slice(0, 6).map(quoteView),
      duos: topN(pairs, 5, (key, count) => {
        const [a, b] = key.split('|');
        return { a: person(a), b: person(b), count };
      }),
      words: topN(ch.wordCounts, 15, (word, count) => ({ word, count })),
      longest: ch.longest && { chars: ch.longest.chars, author: person(ch.longest.authorId), date: this.dateOf(ch.longest.ts) },
      hallOfFame,
      showcaseChannel: this.sc.posts === 0 ? null : {
        name: this.sc.name,
        posts: this.sc.posts,
        comments: this.sc.comments,
        images: this.sc.images,
        videos: this.sc.videos,
        reactions: this.sc.reactions,
        top: this.sc.top.map(quoteView),
        posters: [...this.sc.posters].map((id) => this.users.get(id))
          .sort((a, b) => b.showcase.posts - a.showcase.posts || b.showcase.reactions - a.showcase.reactions)
          .slice(0, 5)
          .map((u) => ({ ...person(u.id), posts: u.showcase.posts, reactions: u.showcase.reactions })),
      },
      swearJar: cfg.hideSwearWords || ch.swears === 0 ? null : {
        total: ch.swears,
        messages: ch.swearMessages,
        words: topN(ch.swearWords, 6),
        mouths: derived.filter((u) => u.swears > 0).sort((a, b) => b.swears - a.swears).slice(0, 3)
          .map((u) => ({ id: u.id, name: u.name, avatar: u.avatar, count: u.swears, perHundred: Math.round((u.swears / u.messages) * 100) })),
      },
      members: eligible
        .map((u) => ({ id: u.id, name: u.name, username: u.username, avatar: u.avatar, messages: u.messages }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })),
    };

    for (const u of derived) delete u.topicCounts;
    return {
      channel: channelData,
      users: eligible,
      suggestions: this.projectSuggestions(),
      stats: this.stats,
    };
  }

  avatar(u) {
    return u.avatar ? mediaRef(u.avatar.url, u.avatar.file) : null;
  }

  dateOf(ts) {
    return this.localize(ts).dateKey;
  }

  projectName(key) {
    const configured = this.configProjects.find((p) => p.key === key);
    if (configured) return configured.name;
    return this.ch.links.projects.get(key)?.slug || key;
  }

  /** Replace <@id> mentions with @name so quotes read naturally. */
  renderMentions(text) {
    return text.replace(/<@!?(\d+)>/g, (_, id) => `@${this.users.get(id)?.name || 'someone'}`);
  }

  projectSuggestions() {
    const known = new Set([
      ...COMMON_NAMES,
      ...this.configProjects.map((p) => p.key),
      ...this.config.projects.flatMap((name) => name.split(/[\s_-]+/).map(projectKey)),
      ...this.topics.flatMap((t) => t.items.map((i) => projectKey(i.name))),
      ...[...this.users.values()].flatMap((u) => [projectKey(u.name), projectKey(u.username)]),
      ...[...this.channels.values()].map((c) => projectKey(c.name || '')),
    ]);
    const emojiNames = new Set([...this.emojiInfo.values()].filter((e) => e.name).map((e) => projectKey(e.name)));
    const fromLinks = [...this.ch.links.projects.values()]
      .filter((p) => p.source && p.count >= 2 && !this.configProjects.some((c) => c.key === p.key))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15)
      .map((p) => ({ name: p.slug, count: p.count, via: p.source }));
    const fromText = [...this.capitalized.entries()]
      .filter(([word, count]) => {
        const key = projectKey(word);
        if (count < 5 || known.has(key) || emojiNames.has(key) || isStopword(word.toLowerCase()) || CODE_IDENTIFIER_RE.test(word)) return false;
        const lower = this.ch.wordCounts.get(word.toLowerCase()) || 0;
        return count >= lower * 0.6; // mostly written capitalised -> likely a name
      })
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([name, count]) => ({ name, count, via: 'capitalised mentions' }));
    return { fromLinks, fromText };
  }
}
