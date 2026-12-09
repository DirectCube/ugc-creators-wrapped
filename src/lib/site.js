// Writes the static site: web app files, vendored libraries, fonts, media and data JSON.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MARKER = '.discord-wrapped-build';

function prepareOutDir(outDir) {
  if (fs.existsSync(outDir)) {
    const entries = fs.readdirSync(outDir);
    if (entries.length > 0 && !entries.includes(MARKER)) {
      throw new Error(`Refusing to clear ${outDir}: it has files this tool did not create. Pick another "outDir" or empty it yourself.`);
    }
    fs.rmSync(outDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, MARKER), 'Built by discord-wrapped. This folder is deleted and rebuilt on every build.\n');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function vendor(rootDir, outDir) {
  const nm = path.join(rootDir, 'node_modules');
  const vendorDir = path.join(outDir, 'vendor');
  fs.mkdirSync(vendorDir, { recursive: true });
  const files = [
    ['html-to-image/dist/html-to-image.js', 'html-to-image.js'],
    ['fflate/umd/index.js', 'fflate.js'],
  ];
  for (const [from, to] of files) {
    const src = path.join(nm, from);
    if (!fs.existsSync(src)) throw new Error(`Missing ${src}. Run "npm install" first.`);
    fs.copyFileSync(src, path.join(vendorDir, to));
  }

  const fontPkg = path.join(nm, '@fontsource-variable', 'bricolage-grotesque');
  const fontsDir = path.join(outDir, 'fonts');
  fs.mkdirSync(fontsDir, { recursive: true });
  const css = fs.readFileSync(path.join(fontPkg, 'standard.css'), 'utf8');
  for (const m of css.matchAll(/url\(\.\/files\/([^)]+)\)/g)) {
    fs.copyFileSync(path.join(fontPkg, 'files', m[1]), path.join(fontsDir, m[1]));
  }
  fs.writeFileSync(path.join(outDir, 'fonts.css'), css.replace(/url\(\.\/files\//g, 'url(fonts/'));
}

// Only Discord's own CDN is downloaded from; other URLs are left as links.
// Discord's own CDN, plus its proxy for link-preview images (images-ext-1.discordapp.net...).
const DOWNLOAD_HOSTS = new Set(['cdn.discordapp.com', 'media.discordapp.net']);
const isDownloadHost = (host) => DOWNLOAD_HOSTS.has(host) || /^images-ext-\d+\.discordapp\.net$/.test(host);
const MAX_DOWNLOAD_BYTES = 8 * 1024 * 1024;
// Screenshots are shrunk to this many pixels on the long side (cards are 1080px wide).
const MAX_IMAGE_SIDE = 960;
const SHRINK_OVER_BYTES = 400 * 1024;
const PROBE_BYTES = 256 * 1024;

/** Width and height read from the start of a PNG, GIF, JPEG or WebP file, or null. */
export function imageSize(buf) {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  if (buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8L') {
      const bits = buf.readUInt32LE(21);
      return { w: 1 + (bits & 0x3fff), h: 1 + ((bits >>> 14) & 0x3fff) };
    }
    if (kind === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue; }
      // Start-of-frame markers carry the size (C4, C8 and CC are other tables).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

/**
 * Discord's media proxy can resize an attachment, but only to an exact width and height,
 * so the real size is read first and the shrunken size keeps its aspect ratio.
 */
function shrunkAttachmentUrl(url, size, totalBytes) {
  const u = new URL(url);
  if (!/^\/(ephemeral-)?attachments\//.test(u.pathname) || !size?.w || !size?.h) return null;
  const long = Math.max(size.w, size.h);
  if (long <= MAX_IMAGE_SIDE && !(totalBytes > SHRINK_OVER_BYTES)) return null;
  const scale = Math.min(1, MAX_IMAGE_SIDE / long);
  u.hostname = 'media.discordapp.net';
  u.searchParams.set('format', 'webp');
  if (/\.gif$/i.test(u.pathname)) u.searchParams.set('animated', 'true');
  u.searchParams.set('width', String(Math.max(1, Math.round(size.w * scale))));
  u.searchParams.set('height', String(Math.max(1, Math.round(size.h * scale))));
  return u.toString();
}

async function fetchImage(url, headers = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'discord-wrapped-builder', ...headers } });
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  if (!res.ok || !IMAGE_EXT[type]) throw new Error(`${res.status} ${type}`);
  return { res, type, buf: Buffer.from(await res.arrayBuffer()) };
}

/** An attachment, shrunk through Discord's media proxy when it's big. Falls back to the original. */
async function fetchAttachment(url) {
  const probe = await fetchImage(url, { Range: `bytes=0-${PROBE_BYTES - 1}` });
  if (probe.res.status === 200) return probe; // the whole file fit in the probe
  const total = Number((probe.res.headers.get('content-range') || '').split('/')[1]) || 0;
  const shrunk = shrunkAttachmentUrl(url, imageSize(probe.buf), total);
  if (shrunk) {
    try {
      return await fetchImage(shrunk);
    } catch {
      // fall through to the original
    }
  }
  return fetchImage(url);
}
const IMAGE_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif' };

function collectRemote(value, out) {
  if (Array.isArray(value)) value.forEach((v) => collectRemote(v, out));
  else if (value && typeof value === 'object') {
    if (value.$media) {
      if (!value.local && /^https?:\/\//i.test(value.url || '')) out.add(value.url);
    } else for (const v of Object.values(value)) collectRemote(v, out);
  }
}

/** Smaller avatar/emoji variants are plenty for slides and 1080px cards. */
function sizedUrl(url) {
  const u = new URL(url);
  if (/^\/(avatars|embed\/avatars|guilds\/\d+\/users\/\d+\/avatars|icons)\//.test(u.pathname)) {
    u.searchParams.set('size', '256');
    // Animated avatars run to megabytes as GIFs; a still WebP frame is a few KB (cards are stills anyway).
    if (u.pathname.endsWith('.gif')) u.pathname = u.pathname.replace(/\.gif$/, '.webp');
  }
  if (u.pathname.startsWith('/emojis/')) u.searchParams.set('size', '128');
  return u.toString();
}

/**
 * Download the remote images the Wrapped actually shows (avatars, showcase screenshots, custom emoji)
 * so the hosted site keeps working after Discord's signed attachment links expire (~24h after export).
 */
async function downloadRemote(urls, outDir, log) {
  const saved = new Map();
  const todo = [...urls].filter((url) => {
    try {
      return isDownloadHost(new URL(url).hostname);
    } catch {
      return false;
    }
  });
  if (!todo.length) return saved;
  fs.mkdirSync(path.join(outDir, 'media'), { recursive: true });
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const url = todo[next++];
      try {
        const isAttachment = /^\/(ephemeral-)?attachments\//.test(new URL(url).pathname);
        const { type, buf } = isAttachment ? await fetchAttachment(url) : await fetchImage(sizedUrl(url));
        if (buf.length > MAX_DOWNLOAD_BYTES) throw new Error('too large');
        const rel = `media/${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}${IMAGE_EXT[type]}`;
        fs.writeFileSync(path.join(outDir, rel), buf);
        saved.set(url, rel);
      } catch {
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  log(`  downloaded ${saved.size} images from Discord's CDN${failed ? ` (${failed} unavailable, e.g. expired attachment links)` : ''}`);
  return saved;
}

/** Replace every {$media, url, local} object with a URL string, copying local files into dist/media. */
function makeMediaResolver(outDir, downloaded = new Map()) {
  const copied = new Map();
  const mediaDir = path.join(outDir, 'media');
  let count = 0;
  const resolve = (value) => {
    if (Array.isArray(value)) return value.map(resolve);
    if (!value || typeof value !== 'object') return value;
    if (value.$media) {
      if (value.local) {
        let rel = copied.get(value.local);
        if (!rel) {
          const hash = crypto.createHash('sha1').update(value.local).digest('hex').slice(0, 16);
          const ext = path.extname(value.local).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
          rel = `media/${hash}${ext}`;
          fs.mkdirSync(mediaDir, { recursive: true });
          fs.copyFileSync(value.local, path.join(outDir, rel));
          copied.set(value.local, rel);
          count++;
        }
        return rel;
      }
      if (downloaded.has(value.url)) return downloaded.get(value.url);
      return /^https?:\/\//i.test(value.url) ? value.url : null;
    }
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = resolve(v);
    return out;
  };
  return { resolve, count: () => count };
}

export async function writeSite({ config, result, rootDir, log = console.log }) {
  const outDir = config.outDir;
  prepareOutDir(outDir);
  copyDir(path.join(rootDir, 'web'), outDir);
  vendor(rootDir, outDir);
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');

  let downloaded = new Map();
  if (config.downloadMedia) {
    const remote = new Set();
    collectRemote(result.channel, remote);
    for (const user of result.users) collectRemote(user, remote);
    downloaded = await downloadRemote(remote, outDir, log);
  }
  const media = makeMediaResolver(outDir, downloaded);
  const dataDir = path.join(outDir, 'data');
  const userDir = path.join(dataDir, 'u');
  fs.mkdirSync(userDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'channel.json'), JSON.stringify(media.resolve(result.channel)));
  for (const user of result.users) {
    fs.writeFileSync(path.join(userDir, `${user.id}.json`), JSON.stringify(media.resolve(user)));
  }
  return { mediaFiles: media.count() + downloaded.size };
}
