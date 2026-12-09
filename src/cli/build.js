#!/usr/bin/env node
// Usage: npm run build [-- --config path/to/wrapped.config.json]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../lib/config.js';
import { findExportFiles, readExport } from '../lib/read-exports.js';
import { Analyzer } from '../lib/analyze.js';
import { writeSite } from '../lib/site.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export async function build(configPath) {
  const started = Date.now();
  const config = loadConfig(configPath);
  const files = findExportFiles(config.exportsDir);
  if (files.length === 0) {
    throw new Error(
      `No .json exports found in ${config.exportsDir}.\n` +
      'Export the channel with DiscordChatExporter (format: JSON) into that folder, or run "npm run demo" to try it with fake data.',
    );
  }
  console.log(`Reading ${files.length} export file(s) from ${config.exportsDir}`);

  const analyzer = new Analyzer(config);
  let nextReport = 50_000;
  for (const file of files) {
    analyzer.beginFile(file);
    try {
      for await (const ev of readExport(file)) {
        if (ev.kind === 'message') {
          analyzer.onMessage(ev.value);
          if (analyzer.stats.read >= nextReport) {
            console.log(`  …${analyzer.stats.read.toLocaleString('en-US')} messages read`);
            nextReport += 50_000;
          }
        } else if (ev.kind === 'channel') analyzer.onChannel(ev.value);
        else if (ev.kind === 'guild') analyzer.onGuild(ev.value);
      }
    } catch (err) {
      throw new Error(`Failed reading ${file}: ${err.message}`);
    }
    analyzer.endFile();
  }

  const result = analyzer.finish();
  const s = result.stats;
  if (s.counted === 0) {
    throw new Error(`No messages from ${config.year} (time zone ${config.timezone}) were found. Check "year" in the config and the export's date range.`);
  }
  const site = await writeSite({ config, result, rootDir });

  const t = result.channel.totals;
  console.log('');
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s → ${config.outDir}`);
  console.log(`  ${t.messages.toLocaleString('en-US')} messages from ${t.members} members counted (${s.read.toLocaleString('en-US')} read; skipped ${s.bots} bot, ${s.system} system, ${s.outOfRange} outside ${config.year}, ${s.excluded} excluded)`);
  const sc = result.channel.showcaseChannel;
  if (sc) console.log(`  #${sc.name}: ${sc.posts.toLocaleString('en-US')} showcase posts and ${sc.comments.toLocaleString('en-US')} comments (kept out of the chat stats)`);
  console.log(`  ${t.wrappedMembers} members have ${config.minMessages}+ messages and get a personal Wrapped`);
  console.log(`  ${site.mediaFiles} media files in the site`);

  const { fromLinks, fromText } = result.suggestions;
  if (fromLinks.length || fromText.length) {
    console.log('');
    console.log('Possible project names to add to "projects" in your config:');
    for (const p of [...fromLinks, ...fromText]) console.log(`  ${p.name}  (${p.count}×, ${p.via})`);
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build(argValue('--config', 'wrapped.config.json')).catch((err) => {
    console.error(`\nBuild failed: ${err.message}`);
    process.exit(1);
  });
}
