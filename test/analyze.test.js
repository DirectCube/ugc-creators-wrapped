import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeLocalizer, longestStreak } from '../src/lib/time.js';
import { Analyzer } from '../src/lib/analyze.js';
import { DEFAULT_CONFIG } from '../src/lib/config.js';
import { readExport } from '../src/lib/read-exports.js';

test('localizer handles DST and half-hour zones', () => {
  const london = makeLocalizer('Europe/London');
  assert.equal(london(Date.UTC(2026, 0, 15, 23, 30)).hour, 23); // GMT
  assert.equal(london(Date.UTC(2026, 6, 15, 23, 30)).hour, 0); // BST
  assert.equal(london(Date.UTC(2026, 6, 15, 23, 30)).dateKey, '2026-07-16');
  const india = makeLocalizer('Asia/Kolkata');
  assert.equal(india(Date.UTC(2026, 2, 1, 10, 45)).hour, 16);
  assert.equal(makeLocalizer('UTC')(Date.UTC(2026, 0, 5)).weekday, 0); // Monday
  assert.throws(() => makeLocalizer('Mars/Base'), /Unknown time zone/);
});

test('longest streak', () => {
  assert.equal(longestStreak([1, 2, 3, 7, 8, 10]).length, 3);
  assert.equal(longestStreak([]).length, 0);
});

const author = (id, name, extra = {}) => ({ id, name, nickname: name, isBot: false, avatarUrl: null, ...extra });
const msg = (id, who, iso, content, extra = {}) => ({ id, type: 'Default', timestamp: iso, content, author: who, attachments: [], reactions: [], ...extra });

function run(messages, config = {}) {
  const a = new Analyzer({ ...DEFAULT_CONFIG, timezone: 'UTC', minMessages: 1, ...config });
  a.beginFile('test.json');
  a.onChannel({ id: 'c1', type: 'GuildTextChat', name: 'dev' });
  for (const m of messages) a.onMessage(m);
  a.endFile();
  return a.finish();
}

test('analyzer: filters, counts, replies, helpers and reactions', () => {
  const ann = author('1', 'Ann');
  const bob = author('2', 'Bob');
  const bot = author('9', 'Bot', { isBot: true });
  const r = run([
    msg('m0', ann, '2025-12-31T23:59:00+00:00', 'last year'),
    msg('m1', ann, '2026-03-01T10:00:00+00:00', 'how do I set up fabric on 1.21.1?'),
    msg('m2', bob, '2026-03-01T10:05:00+00:00', 'use loom <@1> 🔥', {
      type: 'Reply', reference: { messageId: 'm1' },
      reactions: [{ emoji: { id: '', name: '👍' }, count: 3, users: [{ id: '1' }] }],
    }),
    msg('m3', bot, '2026-03-01T10:06:00+00:00', 'beep'),
    msg('m4', ann, '2026-03-01T10:07:00+00:00', 'pinned', { type: 'ChannelPinnedMessage' }),
    msg('m5', ann, '2026-03-02T10:00:00+00:00', '```java\nclass A {}\n```'),
  ]);
  assert.equal(r.stats.counted, 3);
  assert.equal(r.stats.bots, 1);
  assert.equal(r.stats.system, 1);
  assert.equal(r.stats.outOfRange, 1);
  const ann2 = r.users.find((u) => u.id === '1');
  const bob2 = r.users.find((u) => u.id === '2');
  assert.equal(ann2.messages, 2);
  assert.equal(ann2.longestStreak.days, 2);
  assert.equal(ann2.code.blocks, 1);
  assert.equal(ann2.topics.platforms[0].name, 'Fabric');
  assert.equal(ann2.versions[0].name, '1.21.1');
  assert.equal(ann2.social.mentionsReceived, 1);
  assert.equal(ann2.reactionsGiven, 1);
  assert.equal(bob2.social.helperReplies, 1);
  assert.equal(bob2.social.topRepliedTo.name, 'Ann');
  assert.equal(bob2.reactionsReceived, 3);
  assert.equal(bob2.social.biggestFan.name, 'Ann');
  assert.equal(r.channel.duos[0].count, 1);
  assert.equal(r.channel.mostReacted[0].content, 'use loom @Ann 🔥');
  assert.ok(ann2.award?.name && bob2.award?.name);
});

test('analyzer: minMessages and excluded users', () => {
  const ann = author('1', 'Ann');
  const bob = author('2', 'Bob');
  const r = run([
    msg('a', ann, '2026-01-01T00:00:00Z', 'one'),
    msg('b', ann, '2026-01-02T00:00:00Z', 'two'),
    msg('c', bob, '2026-01-02T00:00:00Z', 'hi'),
  ], { minMessages: 2, excludeUserIds: [] });
  assert.deepEqual(r.users.map((u) => u.name), ['Ann']);
  assert.equal(r.channel.totals.members, 2);
  const r2 = run([msg('c', bob, '2026-01-02T00:00:00Z', 'hi'), msg('a', ann, '2026-01-01T00:00:00Z', 'one')], { excludeUserIds: ['2'] });
  assert.deepEqual(r2.users.map((u) => u.name), ['Ann']);
});

test('reader streams a DiscordChatExporter file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-'));
  const file = path.join(dir, 'export.json');
  fs.writeFileSync(file, JSON.stringify({
    guild: { id: 'g', name: 'Guild', iconUrl: 'x.png' },
    channel: { id: 'c', type: 'GuildPublicThread', categoryId: null, category: null, name: 'thread', topic: null },
    dateRange: { after: null, before: null },
    messages: [msg('1', author('1', 'Ann'), '2026-01-01T00:00:00Z', 'hi'), msg('2', author('1', 'Ann'), '2026-01-01T00:01:00Z', 'yo')],
    messageCount: 2,
  }));
  const kinds = [];
  for await (const ev of readExport(file)) kinds.push(ev.kind);
  assert.deepEqual(kinds, ['guild', 'channel', 'message', 'message']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('analyzer: showcase channels feed showcase stats only', () => {
  const ann = author('1', 'Ann');
  const bob = author('2', 'Bob');
  const a = new Analyzer({ ...DEFAULT_CONFIG, timezone: 'UTC', minMessages: 1, showcaseChannelIds: ['sc'] });
  a.beginFile('chat.json');
  a.onChannel({ id: 'c1', type: 'GuildTextChat', name: 'dev' });
  a.onMessage(msg('10', ann, '2026-03-01T10:00:00Z', 'hello'));
  a.endFile();
  a.beginFile('showcase.json');
  a.onChannel({ id: 'sc', type: 'GuildTextChat', name: 'showcase' });
  a.onMessage(msg('20', ann, '2026-03-02T10:00:00Z', 'my build', {
    attachments: [{ url: 'https://cdn.discordapp.com/attachments/1/2/build.png', fileName: 'build.png' }],
    reactions: [{ emoji: { name: '🔥' }, count: 4 }],
  }));
  a.onMessage(msg('21', bob, '2026-03-02T11:00:00Z', 'nice')); // chatter, not a post
  a.onMessage(msg('22', bob, '2026-03-03T11:00:00Z', 'video https://youtu.be/abc'));
  a.endFile();
  a.beginFile('thread.json');
  a.onChannel({ id: '30', type: 'GuildPublicThread', name: 'Castle WIP', categoryId: 'sc', category: 'showcase' });
  a.onMessage(msg('30', bob, '2026-03-04T10:00:00Z', '')); // opening post of the thread
  a.onMessage(msg('31', ann, '2026-03-04T11:00:00Z', 'love it https://youtu.be/x')); // comment
  a.endFile();
  const r = a.finish();

  assert.equal(r.channel.totals.messages, 1); // only #dev chat
  assert.equal(r.channel.totals.members, 1);
  const sc = r.channel.showcaseChannel;
  assert.equal(sc.name, 'showcase');
  assert.equal(sc.posts, 3);
  assert.equal(sc.comments, 2);
  assert.equal(sc.reactions, 4);
  assert.equal(sc.top[0].id, '20');
  assert.equal(sc.top.find((q) => q.id === '30').content, 'Castle WIP');
  assert.deepEqual(sc.posters.map((p) => [p.name, p.posts]), [['Bob', 2], ['Ann', 1]]);
  const annData = r.users.find((u) => u.name === 'Ann');
  assert.equal(annData.messages, 1);
  assert.equal(annData.showcase.posts, 1);
  assert.equal(annData.reactionsReceived, 0); // showcase reactions stay out of chat stats
});
