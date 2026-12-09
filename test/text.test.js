import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCodeBlocks, classifyUrl, extractCustomEmoji, extractUnicodeEmoji, extractUserMentions,
  looksLikeCrash, plainText, isQuestion, tokenize, isStopword, projectKey,
} from '../src/lib/text.js';
import { extractVersions, compileTopics } from '../src/lib/topics.js';

test('code blocks: labelled, aliased and guessed languages', () => {
  const msg = 'look\n```java\nclass A {}\n```\nand\n```kt\nval x = 1\n```\n```\n@Mixin(Foo.class)\npublic class FooMixin {}\n```';
  assert.deepEqual(extractCodeBlocks(msg).map((b) => b.lang), ['Java', 'Kotlin', 'Java']);
  assert.deepEqual(extractCodeBlocks('```execute as @a run say hi```').map((b) => b.lang), ['mcfunction']);
});

test('urls: project pages and repos are recognised', () => {
  assert.equal(classifyUrl('https://modrinth.com/mod/sodium/versions').project.slug, 'sodium');
  assert.equal(classifyUrl('https://www.curseforge.com/minecraft/mc-mods/jei').project.slug, 'jei');
  assert.equal(classifyUrl('https://github.com/FabricMC/fabric-loom.git').project.slug, 'fabric-loom');
  assert.equal(classifyUrl('https://github.com/settings/profile').project, null);
  assert.equal(classifyUrl('https://www.youtube.com/watch?v=x').domain, 'youtube.com');
  assert.equal(classifyUrl('not a url'), null);
  assert.equal(projectKey('Lumen Shaders'), projectKey('lumen-shaders'));
});

test('emoji and mentions', () => {
  const msg = 'gg <:creeper_pog:123> <a:party:456> 🔥🔥 👍🏽 <@789> <@!790>';
  assert.deepEqual(extractCustomEmoji(msg).map((e) => [e.name, e.animated]), [['creeper_pog', false], ['party', true]]);
  assert.deepEqual(extractUnicodeEmoji(msg), ['🔥', '🔥', '👍🏽']);
  assert.deepEqual(extractUserMentions(msg), ['789', '790']);
});

test('crash logs', () => {
  assert.ok(looksLikeCrash('---- Minecraft Crash Report ----'));
  assert.ok(looksLikeCrash('help https://mclo.gs/abc123'));
  assert.ok(looksLikeCrash('see file', ['latest.log']));
  assert.ok(!looksLikeCrash('my mod crashed lol'));
});

test('plain text drops code, links and mentions; questions detected', () => {
  assert.equal(plainText('hi <@1> ```js\nx\n``` https://a.b/c').trim().replace(/\s+/g, ' '), 'hi');
  assert.ok(isQuestion('does anyone know a good tutorial'));
  assert.ok(isQuestion('why? it broke'));
  assert.ok(!isQuestion('it works now'));
});

test('words', () => {
  assert.deepEqual(tokenize("NeoForge's mixin-heavy port"), ["neoforge's", 'mixin-heavy', 'port']);
  assert.ok(isStopword('the'));
  assert.ok(!isStopword('mixin'));
});

test('minecraft versions: real versions only', () => {
  assert.deepEqual(extractVersions('porting from 1.20.1 to 1.21.4, also 1.8.9 pvp'), ['1.20.1', '1.21.4', '1.8.9']);
  assert.deepEqual(extractVersions('took 1.5 seconds, scale 1.25x, 1.30'), []);
  assert.deepEqual(extractVersions('the 26.1 update changes mods'), ['26.1']);
  assert.deepEqual(extractVersions('it costs 26.1 dollars'), []);
});

test('topics: NeoForge is not double-counted as Forge; config can add and remove items', () => {
  const topics = compileTopics({ platforms: { Forge: null }, Mods: { Sodium: String.raw`\bsodium\b` } });
  const platforms = topics.find((t) => t.id === 'platforms');
  assert.ok(!platforms.items.some((i) => i.name === 'Forge'));
  assert.ok(topics.find((t) => t.label === 'Mods').items[0].re.test('using Sodium'));
  const forge = compileTopics().find((t) => t.id === 'platforms').items.find((i) => i.name === 'Forge').re;
  assert.ok(forge.test('forge 1.20.1'));
  assert.ok(forge.test('MinecraftForge'));
  assert.ok(!forge.test('neoforge'));
  assert.ok(!forge.test('neo forge'));
  assert.throws(() => compileTopics({ platforms: { Bad: '(' } }), /Bad regex/);
});
