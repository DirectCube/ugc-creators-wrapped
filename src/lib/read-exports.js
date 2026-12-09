// Streams DiscordChatExporter JSON files so huge exports never load into memory at once.
import fs from 'node:fs';
import path from 'node:path';
import chain from 'stream-chain';
import { parser } from 'stream-json';
import { pick } from 'stream-json/filters/pick.js';
import { streamValues } from 'stream-json/streamers/stream-values.js';

/** All .json files under dir (recursively), skipping DCE media folders. */
export function findExportFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (!/_Files$/i.test(entry.name)) walk(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out.sort();
}

/**
 * Yields { kind: 'guild' | 'channel' | 'message', value } for one export file.
 * DCE writes guild and channel before the messages array, so metadata always arrives first.
 */
export async function* readExport(file) {
  const pipeline = chain([
    fs.createReadStream(file),
    parser(),
    pick({ filter: /^(guild|channel|messages\.\d+)$/ }),
    streamValues(),
  ]);
  for await (const { value } of pipeline) {
    if (!value || typeof value !== 'object') continue;
    if ('timestamp' in value && 'author' in value) yield { kind: 'message', value };
    else if ('type' in value && 'name' in value) yield { kind: 'channel', value };
    else if ('iconUrl' in value || ('name' in value && 'id' in value)) yield { kind: 'guild', value };
  }
}

/**
 * DCE with --media rewrites URLs to paths relative to the export file.
 * Returns an absolute local path when the URL points at a downloaded file, else null.
 */
export function resolveLocalMedia(url, exportFile) {
  if (!url || /^[a-z][a-z0-9+.-]*:\/\//i.test(url) || url.startsWith('data:')) return null;
  const base = path.dirname(exportFile);
  const candidates = [url];
  try {
    candidates.push(decodeURIComponent(url));
  } catch {
    // keep the raw form only
  }
  for (const c of candidates) {
    const full = path.resolve(base, c);
    if (fs.existsSync(full)) return full;
  }
  return null;
}
