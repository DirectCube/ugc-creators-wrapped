// Built-in Minecraft dev topics. Add or override items with "extraTopics" in wrapped.config.json.
// Each item is a case-insensitive regex source tested against the message text (code blocks removed).

export const DEFAULT_TOPICS = [
  {
    id: 'platforms',
    label: 'Loaders & platforms',
    items: {
      Fabric: String.raw`\bfabric(mc)?\b`,
      NeoForge: String.raw`\bneo\s?forge\b`,
      Forge: String.raw`(?<!neo\s?)\b(minecraft)?forge\b`,
      Quilt: String.raw`\bquilt(mc)?\b`,
      Paper: String.raw`\bpaper(mc|spigot)?\b`,
      Spigot: String.raw`\bspigot\b`,
      Bukkit: String.raw`\bbukkit\b`,
      Purpur: String.raw`\bpurpur\b`,
      Folia: String.raw`\bfolia\b`,
      Velocity: String.raw`\bvelocity\s?(proxy|plugin)?\b`,
      BungeeCord: String.raw`\b(bungee(cord)?|waterfall)\b`,
      Sponge: String.raw`\bsponge(api|forge|vanilla)\b`,
      Architectury: String.raw`\barchitectury\b`,
      Bedrock: String.raw`\b(bedrock( edition)?|addons?|behaviou?r packs?)\b`,
    },
  },
  {
    id: 'tools',
    label: 'Tools & libraries',
    items: {
      Mixins: String.raw`\bmixins?\b`,
      Blockbench: String.raw`\bblock\s?bench\b`,
      IntelliJ: String.raw`\bintelli\s?j\b`,
      'VS Code': String.raw`\b(vs\s?code|visual studio code)\b`,
      Gradle: String.raw`\bgradle\b`,
      Loom: String.raw`\bloom\b`,
      MCreator: String.raw`\bmcreator\b`,
      GeckoLib: String.raw`\bgecko\s?lib\b`,
      KubeJS: String.raw`\bkube\s?js\b`,
      Sodium: String.raw`\bsodium\b`,
      Iris: String.raw`\biris\b`,
      OptiFine: String.raw`\bopti\s?fine\b`,
      Parchment: String.raw`\bparchment\b`,
      Mojmap: String.raw`\b(mojmap|mojang mappings)\b`,
      Yarn: String.raw`\byarn( mappings)?\b`,
      'Fabric API': String.raw`\bfabric api\b`,
      Git: String.raw`\b(git|github|gitlab)\b`,
    },
  },
  {
    id: 'languages',
    label: 'Languages',
    items: {
      Java: String.raw`\bjava\b(?!\s?script)`,
      Kotlin: String.raw`\bkotlin\b`,
      JavaScript: String.raw`\b(java\s?script|js|typescript|ts)\b`,
      Python: String.raw`\bpython\b`,
      Skript: String.raw`\bskript\b`,
      Lua: String.raw`\blua\b`,
      GLSL: String.raw`\b(glsl|shader code)\b`,
      mcfunction: String.raw`\bmcfunction\b`,
    },
  },
  {
    id: 'content',
    label: 'What got built',
    items: {
      Mods: String.raw`\bmods?\b`,
      Plugins: String.raw`\bplugins?\b`,
      Datapacks: String.raw`\bdata\s?packs?\b`,
      'Resource packs': String.raw`\b(resource|texture)\s?packs?\b`,
      Shaders: String.raw`\bshaders?(\s?packs?)?\b`,
      Modpacks: String.raw`\bmod\s?packs?\b`,
      Maps: String.raw`\b(adventure|parkour|custom)\s?maps?\b`,
      Servers: String.raw`\b(server|smp|network)s?\b`,
      'Models & textures': String.raw`\b(models?|textures?|animations?)\b`,
    },
  },
];

// "1.20.1", "1.21", "1.8.9". Minor limited to real Minecraft versions to dodge decimals like "1.5x".
const CLASSIC_VERSION_RE = /(?<![\w.])1\.(\d{1,2})(?:\.(\d{1,2}))?(?![\w%]|\.\d)/g;
// Year-based versions Mojang introduced in 2026 ("26.1", "26.2.1"). Only counted when the
// message also sounds like Minecraft talk, since bare "26.1" is a common number.
const YEAR_VERSION_RE = /(?<![\w.])(2[6-9])\.(\d)(?:\.(\d{1,2}))?(?![\w%]|\.\d)/g;
const MC_CONTEXT_RE = /\b(minecraft|mc|version|update|snapshot|port(ed|ing)?|mods?|fabric|forge|neoforge|paper|spigot|release|drop)\b/i;
const SNAPSHOT_RE = /\b\d{2}w\d{2}[a-z]\b|\b(pre-?release|release candidate|rc\d)\b/gi;

export function extractVersions(text) {
  const out = [];
  for (const m of text.matchAll(CLASSIC_VERSION_RE)) {
    const minor = +m[1];
    const patch = m[2] === undefined ? null : +m[2];
    if (minor < 7 || minor > 21 || (patch !== null && patch > 12)) continue;
    out.push(patch === null ? `1.${minor}` : `1.${minor}.${patch}`);
  }
  if (MC_CONTEXT_RE.test(text)) {
    for (const m of text.matchAll(YEAR_VERSION_RE)) {
      out.push(m[3] === undefined ? `${m[1]}.${m[2]}` : `${m[1]}.${m[2]}.${m[3]}`);
    }
  }
  return out;
}

export function countSnapshots(text) {
  return (text.match(SNAPSHOT_RE) || []).length;
}

/**
 * Merge built-in topics with config overrides and compile regexes.
 * extraTopics: { "<topic id or new label>": { "<item name>": "<regex source>" | null } }
 * A null value removes a built-in item.
 */
export function compileTopics(extraTopics = {}) {
  const topics = DEFAULT_TOPICS.map((t) => ({ ...t, items: { ...t.items } }));
  for (const [key, items] of Object.entries(extraTopics)) {
    let topic = topics.find((t) => t.id === key || t.label.toLowerCase() === key.toLowerCase());
    if (!topic) {
      topic = { id: key.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: key, items: {} };
      topics.push(topic);
    }
    for (const [name, source] of Object.entries(items || {})) {
      if (source === null) delete topic.items[name];
      else topic.items[name] = source;
    }
  }
  return topics.map((t) => ({
    id: t.id,
    label: t.label,
    items: Object.entries(t.items).map(([name, source]) => {
      try {
        return { name, re: new RegExp(source, 'iu') };
      } catch (err) {
        throw new Error(`Bad regex for topic "${t.label}" → "${name}": ${err.message}`);
      }
    }),
  }));
}
