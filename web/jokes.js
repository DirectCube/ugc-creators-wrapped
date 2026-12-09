// One-liners for the server Wrapped. Adult humour, aimed at the server as a whole
// (or gently at the people topping a chart), never at anyone's identity.
// Each slide picks one line from its pool, seeded by community + year + slide,
// so everyone sees the same joke and the saved PNG matches the page.
import { fmt, MONTHS, WEEKDAYS, hourLabel } from './dom.js';

function hash(str) {
  let x = 2166136261;
  for (let i = 0; i < str.length; i++) x = Math.imul(x ^ str.charCodeAt(i), 16777619);
  return x >>> 0;
}

const pick = (c, label, pool) => {
  const lines = pool.filter(Boolean);
  return lines.length ? lines[hash(`${c.meta.community}|${c.meta.year}|${label}`) % lines.length] : null;
};

const POOLS = {
  intro: () => [
    'A year of builds, servers, crash logs and "works on my machine".',
    'Twelve months of yapping, arguing and absolutely zero grass touched.',
    'Rated M for Mature. Mostly for the language.',
  ],

  messages: (c) => [
    c.totals.words > 900000 && `${fmt(c.totals.words)} words. Shakespeare managed about 900,000 in his whole life. Lightweight.`,
    'If typing burned calories, this server would be shredded.',
    'Your keyboards got more action this year than most of you did.',
  ],

  months: (c) => {
    const m = MONTHS[c.peakMonth];
    return [
      `What the hell happened in ${m}? Actually, don't tell us.`,
      `${m}: peak yapping season. Pour one out for everyone's notifications.`,
      `Clearly nobody had anything better to do in ${m}.`,
    ];
  },

  clock: (c) => {
    const hr = c.peakHour;
    return [
      hr >= 9 && hr < 17 && `Peak hour ${hourLabel(hr)}. Your bosses think you're working. Cute.`,
      (hr >= 22 || hr < 5) && `Peak hour ${hourLabel(hr)}. Go to bed. Seriously.`,
      `${WEEKDAYS[c.peakWeekday]}s: where productivity goes to die.`,
    ];
  },

  'top-posters': (c) => {
    const top = c.topPosters[0];
    const second = c.topPosters[1];
    return [
      `${top.name}, blink twice if the server is holding you hostage.`,
      `${top.name}: ${fmt(top.messages)} messages. Somebody get them a partner, a hobby, or at least a nap.`,
      second && top.messages > second.messages * 2 && `${top.name} lapped second place. Twice. Absolute menace.`,
      'Some of these keyboards have more mileage than a rental car.',
    ];
  },

  platforms: (c) => {
    const win = c.topics.platforms[0].name;
    return [
      `${win} on top. Everyone else can file complaints in the nearest lava pool.`,
      `${win} wins. The losers are coping in the replies.`,
      'Bloodier than any PvP server. Fewer survivors, too.',
    ];
  },

  versions: () => [
    'Mojang shipped updates. You lot shipped complaints.',
    'Still on an old version? No judgement. Okay, a little judgement.',
  ],

  code: (c) => [
    c.code.crashLogs >= 20 && `${fmt(c.code.crashLogs)} crash reports. "It worked yesterday" is not a debugging strategy.`,
    'Most of it compiled. Eventually. Probably.',
  ],

  projects: (c) => {
    const projects = c.links.projects || [];
    if (projects[0]?.count >= 5) {
      const names = projects.slice(0, 3).map((p) => p.name.toLowerCase());
      return [
        names.includes('tebex') && names.includes('paynow') && 'Tebex vs PayNow: the real platform war. Your wallets lost either way.',
        `${projects[0].name} came up ${fmt(projects[0].count)} times. Somebody's getting a commission.`,
        "Free advertising for all of these. You're welcome.",
      ];
    }
    const top = c.links.domains[0]?.name || '';
    return [
      /^(x\.com|twitter\.com)$/.test(top) && `${top} at number one: the server's favourite place to get pissed off.`,
      /youtu/.test(top) && '"Watch this" remains the most dangerous phrase in this channel.',
      'Half these links were "look at this shit". The other half were worse.',
    ];
  },

  showcase: (c) => (c.showcaseChannel ? [
    `${fmt(c.showcaseChannel.posts)} showcase posts. Some of them were even finished.`,
    'Proof that somebody here builds shit instead of just talking about it.',
  ] : [
    c.media.gifs >= 50 && `${fmt(c.media.gifs)} GIFs, because words are hard.`,
    "Screenshots or it didn't happen. You made damn sure it happened.",
  ]),

  gallery: () => [
    'Frame these. Or at least screenshot them before the host goes down.',
    'Hand-picked by the only critics that matter: people with a react button.',
  ],

  showcasers: (c) => {
    const top = c.showcaseChannel.posters[0];
    return [
      `${top.name}: ${fmt(top.posts)} posts. Attention seeker? We prefer "content creator".`,
      'Show-offs, every one of them. Never change.',
    ];
  },

  emoji: () => [
    "At this point it's basically the server's safe word.",
    'Used more often than common sense.',
  ],

  'top-message': (c, top) => [
    top && top.reactions >= 10 && `${fmt(top.reactions)} reactions. That's more validation than most of us get from our families.`,
    'Peer-reviewed by the finest minds in the server. And also by these people.',
  ],

  duos: (c) => {
    const p = c.duos[0];
    return [
      `${p.a.name} & ${p.b.name}: get a room. Or at least a thread.`,
      'The ships write themselves. Someone start the fanfic.',
    ];
  },

  'swear-jar': (c) => {
    const j = c.swearJar;
    const word = j.words[0]?.name;
    return [
      `At 25¢ a swear, that's $${fmt(Math.round(j.total / 4))}. Server hosting: paid for.`,
      word && `Favourite word: "${word}". Shocking absolutely no one.`,
      'Your mothers would be so proud.',
    ];
  },

  'hall-of-fame': () => [
    'The trophies are imaginary. The bragging rights are very real.',
    'No refunds, no recounts, no crying in the replies.',
  ],

  outro: () => [
    'Same time next year. Same server, same drama, hopefully more RAM.',
    "Now log off and drink some water. You've earned it.",
  ],
};

/** A one-liner for this slide of the server Wrapped, or null. */
export function jokeFor(c, label, extra) {
  if (c.meta.jokes === false || !POOLS[label]) return null;
  return pick(c, label, POOLS[label](c, extra));
}
