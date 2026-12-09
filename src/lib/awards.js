// Rule-based personality awards. Each member gets the award where they stand out most
// relative to everyone else (highest percentile), as long as they clear its minimum.

const pct = (x) => `${Math.round(x * 100)}%`;
const n = (x) => x.toLocaleString('en-US');

export const AWARDS = [
  {
    id: 'phantom',
    name: 'Phantom Magnet',
    score: (u) => u.nightShare,
    gate: (u) => u.nightShare >= 0.15,
    describe: (u) => `${pct(u.nightShare)} of your messages landed between midnight and 5 AM. The phantoms know your name.`,
  },
  {
    id: 'sunrise',
    name: 'Sunrise Miner',
    score: (u) => u.earlyShare,
    gate: (u) => u.earlyShare >= 0.2,
    describe: (u) => `${pct(u.earlyShare)} of your messages came between 5 and 9 AM. Up before the zombies even burned.`,
  },
  {
    id: 'weekend',
    name: 'Weekend Builder',
    score: (u) => u.weekendShare,
    gate: (u) => u.weekendShare >= 0.45,
    describe: (u) => `${pct(u.weekendShare)} of your messages were sent on Saturdays and Sundays. Weekdays are for touching grass blocks.`,
  },
  {
    id: 'redstone',
    name: 'Redstone Engineer',
    score: (u) => u.code.blocks / u.messages,
    gate: (u) => u.code.blocks >= 5,
    describe: (u) => `${n(u.code.blocks)} code blocks${u.code.langs[0] ? `, mostly ${u.code.langs[0].name}` : ''}. Your messages compile.`,
  },
  {
    id: 'crash',
    name: 'Crash Report Collector',
    score: (u) => u.code.crashLogs,
    gate: (u) => u.code.crashLogs >= 3,
    describe: (u) => `You posted ${n(u.code.crashLogs)} crash reports and stack traces. Every one a story.`,
  },
  {
    id: 'curator',
    name: 'Item Frame Curator',
    score: (u) => (u.media.images + u.media.videos) / u.messages,
    gate: (u) => u.media.images + u.media.videos >= 8,
    describe: (u) => `${n(u.media.images + u.media.videos)} screenshots and clips shared. Your work, framed for all to see.`,
  },
  {
    id: 'librarian',
    name: 'Village Librarian',
    score: (u) => u.links.total / u.messages,
    gate: (u) => u.links.total >= 10,
    describe: (u) => `${n(u.links.total)} links shared${u.links.domains[0] ? `, ${u.links.domains[0].name} most of all` : ''}. Everyone trades with you for knowledge.`,
  },
  {
    id: 'golem',
    name: 'Iron Golem',
    score: (u) => u.social.helperReplies,
    gate: (u) => u.social.helperReplies >= 5,
    describe: (u) => `You answered ${n(u.social.helperReplies)} questions from other people. The village is safer with you around.`,
  },
  {
    id: 'xp',
    name: 'XP Farmer',
    score: (u) => u.reactionsPerMessage,
    gate: (u) => u.reactionsReceived >= 20,
    describe: (u) => `${n(u.reactionsReceived)} reactions on your messages. You farm them like XP.`,
  },
  {
    id: 'author',
    name: 'Book & Quill Author',
    score: (u) => u.avgChars,
    gate: (u) => u.avgChars >= 110,
    describe: (u) => `Your average message was ${n(Math.round(u.avgChars))} characters. Others send messages; you send chapters.`,
  },
  {
    id: 'speedrunner',
    name: 'Speedrunner',
    score: (u) => u.messages / Math.max(1, u.activeDays) / Math.max(20, u.avgChars),
    gate: (u) => u.avgChars <= 45 && u.messages / Math.max(1, u.activeDays) >= 8,
    describe: (u) => `${n(Math.round(u.messages / Math.max(1, u.activeDays)))} messages per active day, short and fast. Any% chat completion.`,
  },
  {
    id: 'chunk',
    name: 'Always-Loaded Chunk',
    score: (u) => u.longestStreak.days,
    gate: (u) => u.longestStreak.days >= 7,
    describe: (u) => `You showed up ${n(u.longestStreak.days)} days in a row. Like a chunk loader, you never unloaded.`,
  },
  {
    id: 'pathfinder',
    name: 'Pathfinder',
    score: (u) => (u.social.convoStarters + u.social.threadsStarted * 3) / u.messages,
    gate: (u) => u.social.convoStarters + u.social.threadsStarted >= 10,
    describe: (u) => `You kicked off ${n(u.social.convoStarters)} conversations${u.social.threadsStarted ? ` and ${n(u.social.threadsStarted)} threads` : ''}. Silence never lasted long.`,
  },
  {
    id: 'explorer',
    name: 'Curious Fox',
    score: (u) => u.questions / u.messages,
    gate: (u) => u.questions >= 10,
    describe: (u) => `You asked ${n(u.questions)} questions. That's how good mods get made.`,
  },
  {
    id: 'mixin',
    name: 'Mixin Wizard',
    score: (u) => (u.topicCounts.get('tools:Mixins') || 0) / u.messages,
    gate: (u) => (u.topicCounts.get('tools:Mixins') || 0) >= 5,
    describe: (u) => `You brought up mixins ${n(u.topicCounts.get('tools:Mixins') || 0)} times. @Inject is a lifestyle.`,
  },
  {
    id: 'hopper',
    name: 'Version Hopper',
    score: (u) => u.versionCount,
    gate: (u) => u.versionCount >= 5,
    describe: (u) => `You talked about ${n(u.versionCount)} different Minecraft versions. Backports fear you.`,
  },
  {
    id: 'allay',
    name: 'The Allay',
    score: (u) => u.emojiCount / u.messages,
    gate: (u) => u.emojiCount >= 30,
    describe: (u) => `${n(u.emojiCount)} emoji sent${u.emoji[0] ? `, your favourite being ${u.emoji[0].type === 'custom' ? `:${u.emoji[0].name}:` : u.emoji[0].value}` : ''}. Pure good vibes.`,
  },
];

const FALLBACK = {
  id: 'villager',
  name: 'Trusty Villager',
  describe: (u) => `${n(u.messages)} messages, steady all year. Every village needs one.`,
};

/** Percentile (0..1) of each value among all values; ties share the lower rank. */
function percentiles(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const denom = Math.max(1, sorted.length - 1);
  return values.map((v) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < v) lo = mid + 1;
      else hi = mid;
    }
    return lo / denom;
  });
}

/**
 * Assign each user { award, badges }. users: array of derived user stats (eligible members only).
 * Mutates nothing; returns Map<userId, {award, badges}>.
 */
export function assignAwards(users) {
  const result = new Map(users.map((u) => [u.id, []]));
  for (const award of AWARDS) {
    const scores = users.map((u) => {
      const s = award.score(u);
      return Number.isFinite(s) ? s : 0;
    });
    const ps = percentiles(scores);
    users.forEach((u, i) => {
      if (award.gate(u)) result.get(u.id).push({ award, p: ps[i] });
    });
  }
  const out = new Map();
  for (const u of users) {
    const ranked = result.get(u.id).sort((a, b) => b.p - a.p);
    const toView = (a) => ({ id: a.id, name: a.name, description: a.describe(u) });
    out.set(u.id, {
      award: ranked[0] ? toView(ranked[0].award) : toView(FALLBACK),
      badges: ranked.slice(1, 4).map((r) => ({ id: r.award.id, name: r.award.name })),
    });
  }
  return out;
}
