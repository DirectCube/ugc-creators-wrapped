import fs from 'node:fs';
import path from 'node:path';
import { assertTimeZone } from './time.js';

export const DEFAULT_CONFIG = {
  communityName: null, // null = use the Discord server's name from the export
  year: 2026,
  timezone: 'UTC',
  exportsDir: 'exports',
  outDir: 'dist',
  minMessages: 25,
  includeBots: false,
  excludeUserIds: [],
  showcaseChannelIds: [],
  projects: [],
  extraTopics: {},
  silenceGapMinutes: 120,
  autoAdvanceSeconds: 8,
  downloadMedia: true,
  hideSwearWords: false,
  jokes: true,
};

/** Load wrapped.config.json (if present) and resolve paths against its folder. */
export function loadConfig(configPath) {
  const file = path.resolve(configPath);
  let user = {};
  if (fs.existsSync(file)) {
    try {
      user = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      throw new Error(`Could not parse ${file}: ${err.message}`);
    }
  } else {
    console.warn(`No config at ${file}; using defaults.`);
  }
  const config = { ...DEFAULT_CONFIG, ...user };
  const base = path.dirname(file);
  config.exportsDir = path.resolve(base, config.exportsDir);
  config.outDir = path.resolve(base, config.outDir);

  if (!Number.isInteger(config.year)) throw new Error(`"year" must be a whole number, got ${config.year}`);
  if (!Number.isInteger(config.minMessages) || config.minMessages < 1) throw new Error('"minMessages" must be a whole number of at least 1');
  if (!Array.isArray(config.projects)) throw new Error('"projects" must be a list of names');
  if (!Array.isArray(config.excludeUserIds)) throw new Error('"excludeUserIds" must be a list of user IDs');
  assertTimeZone(config.timezone);
  if (!Array.isArray(config.showcaseChannelIds)) throw new Error('"showcaseChannelIds" must be a list of channel IDs');
  config.excludeUserIds = config.excludeUserIds.map(String);
  config.showcaseChannelIds = config.showcaseChannelIds.map(String);
  return config;
}
