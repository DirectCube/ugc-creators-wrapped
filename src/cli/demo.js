#!/usr/bin/env node
// Generates fake DiscordChatExporter exports (channel + threads, with --media style local files)
// into demo/exports, then builds the site into demo/dist. Every name here is made up.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from './build.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const demoDir = path.join(rootDir, 'demo');
const exportsDir = path.join(demoDir, 'exports');
const mediaDir = path.join(exportsDir, 'media');

// ---------- deterministic randomness ----------
let seed = 20260101;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;
const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
function weighted(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

// ---------- tiny PNG writer ----------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y);
      const o = y * (w * 3 + 1) + 1 + x * 3;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function avatarPng(palette) {
  const cells = Array.from({ length: 8 }, () => Array.from({ length: 4 }, () => int(0, 2)));
  const cols = palette.map(hex);
  return png(64, 64, (x, y) => {
    const cx = Math.floor(x / 8);
    const cy = Math.floor(y / 8);
    const c = cells[cy][cx < 4 ? cx : 7 - cx];
    // eyes
    if (cy === 3 && (cx === 2 || cx === 5)) return [255, 255, 255];
    if (cy === 4 && (cx === 2 || cx === 5)) return [24, 24, 32];
    return cols[c];
  });
}

function screenshotPng(variant) {
  // Drawn at 192×108 "pixels", written at 2× so it stays crisp when scaled.
  const W = 192;
  const H = 108;
  const skies = [['#7fb2ff', '#cfe6ff'], ['#ff9a5c', '#ffd49a'], ['#151a3a', '#4b3a7a'], ['#8fe3ff', '#e9fbff']];
  const [top, bottom] = skies[variant % skies.length].map(hex);
  const ground = [];
  let h = 60 + int(-8, 8);
  for (let x = 0; x < W; x += 4) {
    h += int(-3, 3);
    h = Math.max(45, Math.min(85, h));
    for (let i = 0; i < 4; i++) ground.push(h);
  }
  const trees = Array.from({ length: 5 }, () => int(10, W - 10));
  return png(W * 2, H * 2, (px, py) => {
    const x = px >> 1;
    const y = py >> 1;
    const g = ground[x];
    if (y > g) {
      if (y < g + 3) return hex('#5dbb3a');
      if (y < g + 14) return mix(hex('#8a5a33'), hex('#6b4426'), ((x * 7 + y * 13) % 5) / 5);
      return mix(hex('#7d7d7d'), hex('#5f5f5f'), ((x * 3 + y * 11) % 7) / 7);
    }
    for (const t of trees) {
      if (Math.abs(x - t) <= 1 && y > g - 12 && y <= g) return hex('#6b4426');
      if (Math.abs(x - t) <= 5 && y > g - 20 && y <= g - 10) return mix(hex('#2f8a2f'), hex('#3fa63f'), ((x + y) % 3) / 3);
    }
    if (variant % 4 === 2 && (x * 31 + y * 17) % 211 === 0) return [255, 255, 230];
    return mix(top, bottom, y / H);
  });
}

function emojiPng() {
  return png(32, 32, (x, y) => {
    const cx = Math.floor(x / 4);
    const cy = Math.floor(y / 4);
    if ((cy === 2 || cy === 3) && (cx === 1 || cx === 2 || cx === 5 || cx === 6)) return [10, 10, 10];
    if (cy >= 4 && cy <= 6 && cx >= 3 && cx <= 4) return [10, 10, 10];
    if ((cy === 5 || cy === 6) && (cx === 2 || cx === 5)) return [10, 10, 10];
    return mix(hex('#4caf50'), hex('#7ed957'), ((x * 5 + y * 3) % 4) / 4);
  });
}

// ---------- cast ----------
const PALETTES = [
  ['#3b82f6', '#1e3a8a', '#93c5fd'], ['#f97316', '#7c2d12', '#fdba74'], ['#22c55e', '#14532d', '#86efac'],
  ['#a855f7', '#4c1d95', '#d8b4fe'], ['#ef4444', '#7f1d1d', '#fca5a5'], ['#eab308', '#713f12', '#fde047'],
  ['#14b8a6', '#134e4a', '#5eead4'], ['#ec4899', '#831843', '#f9a8d4'],
];
// [username, display name, message weight, persona]
const CAST = [
  ['pixelpete', 'Pixel Pete', 100, 'helper'], ['lavalynx', 'LavaLynx', 80, 'owl'], ['redstone_rae', 'Redstone Rae', 70, 'coder'],
  ['mossy_mika', 'Mossy Mika', 62, 'artist'], ['obsidian_owl', 'Obsidian Owl', 55, 'owl'], ['copper_cole', 'Copper Cole', 48, 'coder'],
  ['blockbench_bea', 'Bea Builds', 44, 'artist'], ['frosty_fern', 'Frosty Fern', 40, 'early'], ['nether_nate', 'Nether Nate', 36, 'crasher'],
  ['quartz_quinn', 'Quartz Quinn', 32, 'linker'], ['amethyst_ash', 'Amethyst Ash', 28, 'asker'], ['dripstone_dee', 'Dripstone Dee', 25, 'writer'],
  ['warden_wes', 'Warden Wes', 22, 'speed'], ['glowberry_gia', 'Glowberry Gia', 19, 'emoji'], ['kelp_kai', 'Kelp Kai', 16, 'weekend'],
  ['tuff_tom', 'Tuff Tom', 14, 'asker'], ['beacon_bo', 'Beacon Bo', 12, 'helper'], ['slime_sam', 'Slime Sam', 10, 'crasher'],
  ['allay_ally', 'Allay Ally', 8, 'emoji'], ['ender_eli', 'Ender Eli', 7, 'owl'], ['bamboo_bri', 'Bamboo Bri', 5, 'artist'],
  ['sniffer_sol', 'Sniffer Sol', 4, 'asker'], ['axolotl_ari', 'Axolotl Ari', 3, 'emoji'], ['piston_pax', 'Piston Pax', 2, 'coder'],
  ['lantern_lou', 'Lantern Lou', 1, 'asker'], ['sculk_sky', 'Sculk Sky', 0.6, 'early'], ['rail_rin', 'Rail Rin', 0.3, 'speed'],
];
const BOT = { id: '900000000000000001', name: 'ModBot', nickname: 'ModBot', isBot: true };

const LOADERS = ['Fabric', 'NeoForge', 'Forge', 'Paper', 'Quilt', 'Spigot', 'Folia'];
const LOADER_W = [30, 26, 10, 18, 4, 6, 3];
const VERSIONS = ['1.21.1', '1.21.4', '1.20.1', '1.21.5', '26.1', '1.19.2', '1.16.5', '1.12.2', '1.8.9', '1.21.8'];
const VERSION_W = [30, 14, 22, 8, 10, 4, 3, 3, 2, 6];
const PROJECTS = [
  ['Copperworks', 'modrinth.com/mod/copperworks'], ['Lumen Shaders', 'modrinth.com/shader/lumen-shaders'],
  ['Wayfinder', 'github.com/blockworks-dev/wayfinder'], ['BetterBarrels', 'www.curseforge.com/minecraft/mc-mods/betterbarrels'],
  ['SkyIslands', 'modrinth.com/datapack/skyislands'], ['Hearthstone Hub', 'github.com/hearth-hub/hearthstone-hub'],
];
const TOOLS = ['Blockbench', 'IntelliJ', 'Gradle', 'Loom', 'GeckoLib', 'KubeJS', 'Sodium', 'Iris', 'Parchment', 'mixins'];
const EMOJI = ['🔥', '😭', '💀', '👀', '✨', '🙏', '😂', '🤔', '❤️', '⛏️', '🧱', '🎉'];
const CUSTOM = { id: '700000000000000042', name: 'creeper_pog' };

const T = {
  chat: [
    'anyone else hyped for the next drop?', 'just finished the {project} rewrite, feels so much cleaner',
    'porting {project} to {version} today, wish me luck', 'ok {loader} on {version} is actually painless now',
    'finally got the {tool} setup working', 'the new {version} snapshot changes to item components are wild',
    'shipping {project} update tonight', 'took a break from modding, back now', 'datapack functions are underrated tbh',
    'made a resource pack for the server, will share soon', 'rendering code is pain', 'gm modders', 'gn, compiling one last time',
    'my mod hit 10k downloads!!', 'texture work today, no code', 'mixins into the renderer again…',
    'refactoring the networking layer for {version}', 'who else is on {loader} these days?', '{tool} saved my whole week',
    'switching {project} from {loader} to NeoForge maybe', 'the {loader} discord is so helpful', 'love this channel ngl',
  ],
  question: [
    'how do I register a custom block entity on {loader} {version}?', 'anyone know why my mixin is not applying?',
    'is there a way to sync config from server to client?', 'does anyone have a good {tool} tutorial?',
    'why does gradle keep failing on {version}?', 'how do you guys handle multi-loader builds?', 'what is the best way to do custom recipes on {version}?',
    'can someone explain data components to me?', 'is Fabric or NeoForge better for a big tech mod?', 'how do I make my entity glow?',
  ],
  answer: [
    'you need to register it in the init event, not the constructor', 'check your mixins json, the package is probably wrong',
    'use a custom payload, there is an example in the {loader} docs', 'try refreshing gradle and invalidate caches',
    'Architectury makes that way easier', 'yeah you need an access widener for that', 'look at how {project} does it, it is open source',
    'that changed in {version}, use the new codec', 'run genSources first then it shows up', 'you want a BlockEntityRenderer for that',
  ],
  showcase: [
    'look what I made', 'new build for {project} 👀', 'sky islands progress', 'model done in {tool}!', 'sunset test with Lumen Shaders',
    'first screenshot of the new biome', 'texture pass on the copper machines', 'WIP but proud of this one',
  ],
  long: [
    'Ok long post incoming. I spent the weekend rewriting the whole {project} networking stack for {version}. Before, every machine sent a full sync packet each tick, which was fine with ten machines and awful with a thousand. Now it batches dirty block entities per chunk and only sends deltas. Server tick time went from 18ms to about 4ms on the test world. Still need to port the client side cache and test on {loader}, but it is looking really good.',
    'Thoughts on multi-loader setups: I tried three approaches this year. Architectury is the easiest to start with, a plain common module with service loaders is the most flexible, and separate branches is the worst idea I have ever had. If you are starting a new mod on {version} today, go common module with {loader} and NeoForge subprojects.',
  ],
  code: [
    '```java\n@Mixin(LivingEntity.class)\npublic abstract class LivingEntityMixin {\n    @Inject(method = "tick", at = @At("HEAD"))\n    private void onTick(CallbackInfo ci) {\n        // glow when low health\n    }\n}\n```',
    '```json\n{\n  "type": "minecraft:crafting_shaped",\n  "pattern": ["CCC", "C C", "CCC"],\n  "key": { "C": { "item": "minecraft:copper_ingot" } },\n  "result": { "id": "copperworks:copper_barrel" }\n}\n```',
    '```gradle\ndependencies {\n    modImplementation "net.fabricmc.fabric-api:fabric-api:0.110.0+1.21.4"\n}\n```',
    '```mcfunction\nexecute as @a[tag=sky] at @s run particle minecraft:end_rod ~ ~1 ~ 0.2 0.2 0.2 0 3\n```',
    '```kotlin\nfun registerItems() {\n    val wrench = Registry.register(Registries.ITEM, id("wrench"), WrenchItem())\n}\n```',
  ],
  crash: [
    'game crashes on startup, any idea?\n```\n---- Minecraft Crash Report ----\nDescription: Initializing game\njava.lang.NullPointerException: Cannot invoke "Block.defaultBlockState()"\n\tat com.example.copperworks.ModBlocks.init(ModBlocks.java:42)\n```',
    'getting this when I join a world https://mclo.gs/aB3dE9f',
    'Caused by: java.lang.ClassNotFoundException: net.minecraft.client.renderer.RenderType ugh',
  ],
  link: [
    'new release is up {link}', 'source here if anyone wants to look {link}', 'this helped me a lot {link}',
    'docs: https://docs.fabricmc.net/develop/', 'neoforge docs are great https://docs.neoforged.net/', 'watch this https://www.youtube.com/watch?v=example123',
    'updated the wiki https://github.com/blockworks-dev/wayfinder/wiki', 'paste: https://gist.github.com/example/123abc',
  ],
};
const PERSONA = {
  helper: { answer: 5, chat: 3, code: 1, link: 1, question: 0.3 },
  owl: { chat: 4, question: 1, code: 1, showcase: 1 },
  coder: { code: 4, chat: 3, answer: 2, question: 1, long: 0.4 },
  artist: { showcase: 4, chat: 3, question: 1 },
  early: { chat: 4, answer: 1, question: 1 },
  crasher: { crash: 3, question: 2, chat: 2 },
  linker: { link: 4, chat: 2, answer: 1 },
  asker: { question: 5, chat: 2 },
  writer: { long: 2, chat: 3, answer: 1 },
  speed: { chat: 6, question: 1 },
  emoji: { chat: 5, showcase: 1 },
  weekend: { chat: 4, showcase: 2, code: 1 },
};
const HOURS = {
  owl: [9, 9, 8, 6, 3, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 4, 5, 7, 8, 9],
  early: [0, 0, 0, 0, 0, 2, 6, 8, 8, 7, 5, 4, 3, 3, 2, 2, 2, 2, 1, 1, 1, 0, 0, 0],
  default: [1, 0.5, 0.2, 0.1, 0, 0, 0.2, 0.5, 1, 2, 3, 3, 4, 4, 4, 4, 5, 6, 7, 8, 8, 7, 5, 3],
};
const MONTHS = [6, 5, 6, 7, 8, 10, 12, 11, 8, 7, 8, 1.5];

function fill(template) {
  return template
    .replace(/\{loader\}/g, () => LOADERS[weighted(LOADER_W)])
    .replace(/\{version\}/g, () => VERSIONS[weighted(VERSION_W)])
    .replace(/\{tool\}/g, () => pick(TOOLS))
    .replace(/\{project\}/g, () => pick(PROJECTS)[0])
    .replace(/\{link\}/g, () => `https://${pick(PROJECTS)[1]}`);
}

function main() {
  if (fs.existsSync(exportsDir)) fs.rmSync(exportsDir, { recursive: true, force: true });
  fs.mkdirSync(mediaDir, { recursive: true });

  const users = CAST.map(([username, nickname, weight, persona], i) => {
    const id = String(400000000000000000n + BigInt(i) * 7919n);
    fs.writeFileSync(path.join(mediaDir, `avatar_${username}.png`), avatarPng(PALETTES[i % PALETTES.length]));
    return { id, name: username, nickname, weight, persona, avatarUrl: `media/avatar_${username}.png` };
  });
  for (let i = 0; i < 8; i++) fs.writeFileSync(path.join(mediaDir, `screenshot_${i}.png`), screenshotPng(i));
  fs.writeFileSync(path.join(mediaDir, 'emoji_creeper_pog.png'), emojiPng());

  const guild = { id: '300000000000000001', name: 'Blockworks', iconUrl: 'media/avatar_pixelpete.png' };
  const channels = [
    { id: '310000000000000001', type: 'GuildTextChat', category: 'Development', name: 'mod-dev', share: 0.78 },
    { id: '310000000000000002', type: 'GuildPublicThread', category: 'Development', name: 'Porting to 1.21.4 help', share: 0.1 },
    { id: '310000000000000003', type: 'GuildPublicThread', category: 'Development', name: 'Showcase: sky islands', share: 0.07 },
    { id: '310000000000000004', type: 'GuildPublicThread', category: 'Development', name: 'Shader bugs', share: 0.05 },
  ];

  // Draft messages with times, then sort per channel so replies point backwards.
  const TOTAL = 26_000;
  const weightSum = users.reduce((a, u) => a + u.weight, 0);
  const drafts = [];
  const start = Date.UTC(2026, 0, 1);
  for (const u of users) {
    const count = Math.max(1, Math.round((u.weight / weightSum) * TOTAL));
    const hours = HOURS[u.persona] || HOURS.default;
    const persona = PERSONA[u.persona];
    const kinds = Object.keys(persona);
    const kindW = Object.values(persona);
    for (let i = 0; i < count; i++) {
      const month = weighted(MONTHS);
      // Exports run in early December, so December only has its first week.
      const daysInMonth = month === 11 ? 7 : new Date(Date.UTC(2026, month + 1, 0)).getUTCDate();
      let day = int(1, daysInMonth);
      if (u.persona === 'weekend' && chance(0.6)) {
        const wd = new Date(Date.UTC(2026, month, day)).getUTCDay();
        day = Math.min(daysInMonth, day + (wd === 0 ? 0 : 6 - wd + (chance(0.5) ? 1 : 0)));
      }
      const ts = Date.UTC(2026, month, day, weighted(hours), int(0, 59), int(0, 59), int(0, 999));
      const channel = channels[weighted(channels.map((c) => c.share))];
      drafts.push({ u, ts, kind: kinds[weighted(kindW)], channel });
    }
  }
  // A handful of 2025 messages and bot/system messages to show filtering works.
  for (let i = 0; i < 40; i++) drafts.push({ u: pick(users), ts: Date.UTC(2025, 11, int(1, 31), int(0, 23)), kind: 'chat', channel: channels[0] });
  for (let i = 0; i < 120; i++) drafts.push({ u: BOT, ts: start + int(0, 340) * 86_400_000, kind: 'bot', channel: channels[0] });

  let snowflake = 1_300_000_000_000_000_000n;
  const byChannel = new Map(channels.map((c) => [c.id, []]));
  drafts.sort((a, b) => a.ts - b.ts);
  for (const d of drafts) {
    snowflake += BigInt(int(1000, 900000));
    const recent = byChannel.get(d.channel.id);
    const msg = {
      id: String(snowflake),
      type: 'Default',
      timestamp: new Date(d.ts).toISOString().replace('Z', '+00:00'),
      timestampEdited: chance(0.04) ? new Date(d.ts + 60_000).toISOString().replace('Z', '+00:00') : null,
      callEndedTimestamp: null,
      isPinned: false,
      content: '',
      author: {
        id: d.u.id, name: d.u.name, discriminator: '0000', nickname: d.u.nickname || d.u.name, color: null,
        isBot: !!d.u.isBot, roles: [], avatarUrl: d.u.avatarUrl || 'https://cdn.discordapp.com/embed/avatars/0.png',
      },
      attachments: [],
      embeds: [],
      stickers: [],
      reactions: [],
      mentions: [],
    };
    let reactWeight = 0.15;
    switch (d.kind) {
      case 'bot': msg.content = pick(['Rule reminder: be nice!', 'New release posted in #releases', 'Weekly modding jam starts Friday!']); break;
      case 'question': msg.content = fill(pick(T.question)); break;
      case 'answer': msg.content = fill(pick(T.answer)); break;
      case 'code': msg.content = `${fill(pick(['here is how I did it', 'this works for me', 'try this', 'my mixin for it']))}\n${pick(T.code)}`; reactWeight = 0.3; break;
      case 'crash': msg.content = pick(T.crash); if (chance(0.3)) msg.attachments.push({ id: String(snowflake + 1n), url: 'media/latest.log', fileName: 'latest.log', fileSizeBytes: 48211 }); break;
      case 'link': msg.content = fill(pick(T.link)); break;
      case 'long': msg.content = fill(pick(T.long)); reactWeight = 0.5; break;
      case 'showcase': {
        msg.content = fill(pick(T.showcase));
        const shot = int(0, 7);
        msg.attachments.push({ id: String(snowflake + 1n), url: `media/screenshot_${shot}.png`, fileName: `screenshot_${shot}.png`, fileSizeBytes: 24000 });
        reactWeight = 0.9;
        break;
      }
      default: msg.content = fill(pick(T.chat));
    }
    if (d.u.persona === 'emoji' || chance(0.12)) msg.content += ` ${pick(EMOJI)}${chance(0.4) ? pick(EMOJI) : ''}`;
    if (chance(0.03)) msg.content += ` <:${CUSTOM.name}:${CUSTOM.id}>`;
    if (d.kind === 'speed' || d.u.persona === 'speed') msg.content = msg.content.split(/[,.]/)[0].slice(0, 30);

    // Replies: answers go to recent questions; other messages sometimes reply to someone.
    if (!d.u.isBot && recent.length && (d.kind === 'answer' || chance(0.2))) {
      const window = recent.slice(-25).filter((m) => m.author.id !== d.u.id && !m.author.isBot);
      const questions = window.filter((m) => m.content.includes('?'));
      const target = d.kind === 'answer' && questions.length ? pick(questions) : window.length ? pick(window) : null;
      if (target) {
        msg.type = 'Reply';
        msg.reference = { messageId: target.id, channelId: d.channel.id, guildId: guild.id };
      }
    }
    if (!d.u.isBot && chance(0.04)) {
      const other = pick(users.slice(0, 12));
      if (other.id !== d.u.id) {
        msg.content += ` <@${other.id}>`;
        msg.mentions.push({ id: other.id, name: other.name, nickname: other.nickname, isBot: false });
      }
    }
    if (!d.u.isBot && chance(reactWeight)) {
      const n = d.kind === 'showcase' ? int(2, 14) : int(1, 5);
      const reactors = [...users].sort(() => rand() - 0.5).slice(0, n).filter((r) => r.id !== d.u.id);
      const emoji = chance(0.15)
        ? { id: CUSTOM.id, name: CUSTOM.name, code: CUSTOM.name, isAnimated: false, imageUrl: 'media/emoji_creeper_pog.png' }
        : (() => { const e = pick(EMOJI); return { id: '', name: e, code: e, isAnimated: false, imageUrl: '' }; })();
      msg.reactions.push({ emoji, count: reactors.length, users: reactors.map((r) => ({ id: r.id, name: r.name, nickname: r.nickname, isBot: false })) });
    }
    if (d.kind === 'showcase' && chance(0.08)) msg.isPinned = true;
    recent.push(msg);
  }

  for (const c of channels) {
    const messages = byChannel.get(c.id);
    const file = {
      guild,
      channel: { id: c.id, type: c.type, categoryId: '320000000000000001', category: c.category, name: c.name, topic: null },
      dateRange: { after: null, before: null },
      exportedAt: new Date().toISOString(),
      messages,
      messageCount: messages.length,
    };
    const safe = c.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    fs.writeFileSync(path.join(exportsDir, `Blockworks - ${safe} [${c.id}].json`), JSON.stringify(file, null, 2));
    console.log(`Wrote ${messages.length.toLocaleString('en-US')} messages → demo/exports/Blockworks - ${safe} [${c.id}].json`);
  }
  fs.writeFileSync(path.join(mediaDir, 'latest.log'), '[12:00:00] [main/INFO]: Loading Minecraft\n');

  const config = {
    communityName: 'Blockworks Dev Lounge',
    year: 2026,
    timezone: 'Europe/London',
    exportsDir: 'exports',
    outDir: 'dist',
    minMessages: 25,
    projects: ['Copperworks', 'Lumen Shaders', 'Wayfinder', 'BetterBarrels'],
  };
  fs.writeFileSync(path.join(demoDir, 'wrapped.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  return path.join(demoDir, 'wrapped.config.json');
}

const configPath = main();
build(configPath)
  .then(() => console.log('\nDemo ready. Preview it with:  npm run serve -- --dir demo/dist'))
  .catch((err) => {
    console.error(`\nDemo build failed: ${err.message}`);
    process.exit(1);
  });
