// Slide builders for the channel Wrapped and personal Wrapped.
import { h, s, fmt, MONTHS, WEEKDAYS, hourLabel, dateLabel, plural, avatar, emojiNode, messageNodes } from './dom.js';
import { jokeFor } from './jokes.js';

// ---------- small building blocks ----------
const d = (i) => ({ '--d': `${0.12 + i * 0.13}s` });
const kicker = (text, i = 0) => h('p', { class: 'kicker a-up', style: d(i) }, text);
const title = (text, i = 1, cls = '') => h('h2', { class: `headline a-up ${cls}`, style: d(i) }, text);
const line = (i, ...children) => h('p', { class: 'line a-up', style: d(i) }, ...children);
const count = (n) => h('span', { class: 'count', 'data-count': String(n), text: fmt(n) });
const big = (n, i = 1, cls = '') => h('div', { class: `big a-pop ${cls}`, style: d(i) }, count(n));
const strong = (text) => h('strong', {}, text);
const joke = (i, text) => (text ? h('p', { class: 'line joke a-up', style: d(i), text }) : null);
const chip = (label, sub) => h('span', { class: 'chip' }, h('span', { class: 'chip-label', text: label }), sub ? h('span', { class: 'chip-sub', text: sub }) : null);
const pct = (x) => `${Math.round(x * 100)}%`;

/** Up to three stat tiles; zero values are left out (no "0 clips"). */
function miniStats(items, i) {
  const shown = items.filter((x) => x && x[0] !== 0 && x[0] !== '0');
  if (!shown.length) return null;
  return h('div', { class: 'mini-stats a-up', style: { ...d(i), '--cols': shown.length } },
    shown.map(([value, label]) =>
      h('div', { class: 'mini' }, h('span', { class: 'mini-value' }, typeof value === 'number' ? count(value) : value), h('span', { class: 'mini-label', text: label }))));
}

function monthBars(months, peak, i) {
  const max = Math.max(1, ...months);
  return h('div', { class: 'bars a-up', style: d(i) },
    months.map((v, m) => h('div', { class: `bar-col${m === peak ? ' peak' : ''}` },
      h('div', { class: 'bar', style: { '--h': `${Math.max(2, (v / max) * 100)}%`, '--i': m } }),
      h('span', { class: 'bar-label', text: MONTHS[m][0] }))));
}

function clock(hours, peak, i) {
  const max = Math.max(1, ...hours);
  const r0 = 34;
  const lines = hours.map((v, hr) => {
    const a = (hr / 24) * Math.PI * 2 - Math.PI / 2;
    const len = 6 + (v / max) * 56;
    const p = (r) => [100 + Math.cos(a) * r, 100 + Math.sin(a) * r].map((n) => n.toFixed(2));
    const [x1, y1] = p(r0);
    const [x2, y2] = p(r0 + len);
    return s('line', { x1, y1, x2, y2, class: hr === peak ? 'peak' : '', style: { '--i': hr } });
  });
  const labels = [[0, '12a'], [6, '6a'], [12, '12p'], [18, '6p']].map(([hr, text]) => {
    const a = (hr / 24) * Math.PI * 2 - Math.PI / 2;
    return s('text', { x: (100 + Math.cos(a) * 22).toFixed(1), y: (100 + Math.sin(a) * 22).toFixed(1), class: 'clock-label' }, text);
  });
  return h('div', { class: 'clock a-pop', style: d(i) }, s('svg', { viewBox: '0 0 200 200', role: 'img', 'aria-label': `Messages by hour, peak at ${hourLabel(peak)}` }, ...lines, ...labels));
}

function barList(items, i, max = items[0]?.count || 1) {
  return h('ol', { class: 'barlist' },
    items.map((it, k) => h('li', { class: 'a-left', style: d(i + k * 0.6) },
      h('span', { class: 'bl-name', text: it.name }),
      h('span', { class: 'bl-track' }, h('span', { class: 'bl-fill', style: { '--w': `${Math.max(4, (it.count / max) * 100)}%` } })),
      h('span', { class: 'bl-count', text: fmt(it.count) }))));
}

function rankList(people, i, valueLabel) {
  return h('ol', { class: 'ranklist' },
    people.map((p, k) => h('li', { class: p.avatar === undefined ? 'a-left no-av' : 'a-left', style: d(i + k * 0.6) },
      h('span', { class: 'rl-rank', text: String(k + 1) }),
      p.avatar !== undefined ? avatar(p, 'sm') : null,
      h('span', { class: 'rl-main' }, h('span', { class: 'rl-name', text: p.name }), p.sub ? h('span', { class: 'rl-sub', text: p.sub }) : null),
      h('span', { class: 'rl-value', text: valueLabel(p) }))));
}

function quoteCard(q, i, { showAuthor = true } = {}) {
  if (!q) return null;
  return h('figure', { class: 'quote a-pop', style: d(i) },
    q.media?.src && q.media.kind === 'image' ? h('img', { class: 'quote-media', src: q.media.src, alt: '', crossorigin: q.media.src.startsWith('http') ? 'anonymous' : null, onerror: (e) => e.target.remove() }) : null,
    q.content ? h('blockquote', { class: 'quote-text' }, messageNodes(q.content)) : null,
    h('figcaption', { class: 'quote-meta' },
      showAuthor && q.author ? avatar(q.author, 'xs') : null,
      showAuthor && q.author ? h('span', { class: 'quote-author', text: q.author.name }) : null,
      h('span', { class: 'quote-date', text: [dateLabel(q.date), q.channel ? `#${q.channel}` : ''].filter(Boolean).join(' · ') }),
      q.reactions ? h('span', { class: 'quote-reacts', text: `${fmt(q.reactions)} reactions` }) : null));
}

function chipRow(label, items, i, sub = (x) => fmt(x.count)) {
  if (!items?.length) return null;
  return h('div', { class: 'chip-row a-up', style: d(i) }, h('span', { class: 'chip-row-label', text: label }), h('div', { class: 'chips' }, items.map((x) => chip(x.name, sub(x)))));
}

const slide = (theme, deco, label, ...body) => ({ theme, deco, label, body });

// ---------- channel Wrapped ----------
export function channelSlides(c) {
  const t = c.totals;
  const year = c.meta.year;
  const out = [];

  out.push(slide('t-black', 0, 'intro',
    kicker(c.meta.community, 0),
    h('h1', { class: 'mega a-up', style: d(1) }, 'Wrapped', h('br'), h('span', { class: 'accent', text: String(year) })),
    line(2, jokeFor(c, 'intro') || 'A year of builds, servers, crash logs and "works on my machine".'),
    h('p', { class: 'hint a-up no-capture', style: d(4), text: 'Tap to start →' })));

  const perDay = t.activeDays ? Math.round(t.messages / t.activeDays) : 0;
  out.push(slide('t-lime', 1, 'messages',
    kicker('This year, the channel sent', 0),
    big(t.messages, 1),
    title('messages', 2, 'tight'),
    line(3, `That's about ${fmt(perDay)} every single day.`),
    miniStats([[t.words, 'words typed'], [t.members, 'people talking'], t.threads ? [t.threads, 'threads'] : [t.questions, 'questions asked']], 4),
    joke(5, jokeFor(c, 'messages'))));

  out.push(slide('t-blue', 2, 'months',
    kicker('Busiest month', 0),
    title(MONTHS[c.peakMonth], 1),
    monthBars(c.months, c.peakMonth, 2),
    c.busiestDay ? line(3, strong(dateLabel(c.busiestDay.date)), ` was the busiest single day, with ${plural(c.busiestDay.count, 'message')}.`) : null,
    joke(4, jokeFor(c, 'months'))));

  const night = c.hours.slice(0, 5).reduce((a, b) => a + b, 0) / Math.max(1, t.messages);
  out.push(slide('t-purple', 3, 'clock',
    kicker('Rush hour', 0),
    title(hourLabel(c.peakHour), 1),
    clock(c.hours, c.peakHour, 2),
    line(3, strong(`${WEEKDAYS[c.peakWeekday]}s`), ' were the loudest day of the week.'),
    night >= 0.05 ? line(4, `${pct(night)} of messages arrived between midnight and 5 AM. Sleep is optional.`) : null,
    joke(5, jokeFor(c, 'clock'))));

  if (c.topPosters.length) {
    out.push(slide('t-orange', 4, 'top-posters',
      kicker('Most messages', 0),
      title('Never stopped typing', 1),
      rankList(c.topPosters.slice(0, 5), 2, (p) => fmt(p.messages)),
      joke(6, jokeFor(c, 'top-posters'))));
  }

  const platforms = c.topics.platforms || [];
  if (platforms.length) {
    out.push(slide('t-teal', 5, 'platforms',
      kicker('Platform wars', 0),
      title(`${platforms[0].name} wins`, 1),
      barList(platforms.slice(0, 6), 2),
      line(5, `${plural(platforms[0].count, 'message')} mentioned ${platforms[0].name}.`),
      joke(6, jokeFor(c, 'platforms'))));
  }

  const tools = c.topics.tools || [];
  if (c.versions.length || tools.length) {
    out.push(slide('t-pink', 0, 'versions',
      c.versions.length ? kicker('Most-talked versions', 0) : null,
      c.versions.length ? h('div', { class: 'versions a-pop', style: d(1) }, c.versions.slice(0, 5).map((v, k) => h('div', { class: `version v${k}` }, h('span', { class: 'version-name', text: v.name }), h('span', { class: 'version-count', text: fmt(v.count) })))) : null,
      chipRow('Tools of the trade', tools.slice(0, 6), 3),
      c.snapshots ? line(4, `Plus ${plural(c.snapshots, 'snapshot or pre-release mention', 'snapshot and pre-release mentions')}.`) : null,
      joke(5, jokeFor(c, 'versions'))));
  }

  // Only worth a slide when the channel really shares code.
  if (c.code.blocks >= 50 || c.code.crashLogs >= 20) {
    out.push(slide('t-black', 1, 'code',
      kicker('Code blocks shared', 0),
      big(c.code.blocks, 1, 'accent'),
      c.code.langs.length ? barList(c.code.langs.slice(0, 4), 2) : null,
      c.code.crashLogs ? line(5, '…and ', strong(plural(c.code.crashLogs, 'crash report')), ' and stack traces. We survived every one.') : null,
      joke(6, jokeFor(c, 'code'))));
  }

  // A project list needs at least one project people really talked about; otherwise show sites.
  const projects = c.links.projects?.[0]?.count >= 5 ? c.links.projects : [];
  if (projects.length || c.links.domains.length) {
    out.push(slide('t-cream', 2, 'projects',
      kicker(projects.length ? 'Projects everyone talked about' : 'Most-shared sites', 0),
      projects.length
        ? rankList(projects.slice(0, 7).map((p) => ({ ...p, sub: p.source || null })), 1, (p) => fmt(p.count))
        : rankList(c.links.domains.slice(0, 6), 1, (x) => fmt(x.count)),
      projects.length ? chipRow('Most-shared sites', c.links.domains.slice(0, 4), 4) : null,
      joke(5, jokeFor(c, 'projects'))));
  }

  const sc = c.showcaseChannel;
  const show = sc ? sc.top[0] : c.showcases[0];
  const media = c.media;
  if (sc) {
    out.push(slide('t-yellow', 3, 'showcase',
      kicker('Most-loved showcase', 0),
      quoteCard(show, 1),
      miniStats([[sc.posts, 'showcase posts'], [sc.images + sc.videos, 'screenshots & clips'], [sc.reactions, 'reactions']], 3),
      joke(4, jokeFor(c, 'showcase'))));

    const pics = sc.top.slice(1).filter((q) => q.media?.kind === 'image').slice(0, 4);
    if (pics.length >= 2) {
      out.push(slide('t-black', 4, 'gallery',
        kicker(`Best of #${sc.name || 'showcase'}`, 0),
        h('div', { class: 'gallery' }, pics.map((q, k) => h('figure', { class: 'gallery-tile a-pop', style: d(1 + k * 0.4) },
          h('img', { src: q.media.src, alt: '', crossorigin: q.media.src.startsWith('http') ? 'anonymous' : null, onerror: (e) => e.target.closest('.gallery-tile')?.classList.add('broken') }),
          h('figcaption', {}, avatar(q.author, 'xs'), h('span', { class: 'gallery-name', text: q.author.name }), q.reactions ? h('span', { class: 'gallery-reacts', text: `♥ ${fmt(q.reactions)}` }) : null)))),
        joke(3, jokeFor(c, 'gallery'))));
    }

    if (sc.posters.length >= 3) {
      out.push(slide('t-lime', 5, 'showcasers',
        kicker('Top showcasers', 0),
        title('The show-offs', 1),
        rankList(sc.posters.map((p) => ({ ...p, sub: plural(p.reactions, 'reaction') })), 2, (p) => plural(p.posts, 'post')),
        joke(5, jokeFor(c, 'showcasers'))));
    }
  } else if (show || media.images + media.videos > 0) {
    out.push(slide('t-yellow', 3, 'showcase',
      kicker(show ? 'Most-loved showcase' : 'Show & tell', 0),
      show ? quoteCard(show, 1) : null,
      miniStats([[media.images, 'screenshots'], [media.videos, 'clips'], [media.gifs, 'GIFs']], 3),
      joke(4, jokeFor(c, 'showcase'))));
  }

  if (c.emoji.length || c.reactionEmoji.length) {
    const top = c.emoji[0] || c.reactionEmoji[0];
    const rest = (c.emoji.length ? c.emoji : c.reactionEmoji).slice(1, 5);
    out.push(slide('t-red', 4, 'emoji',
      kicker('Emoji of the year', 0),
      h('div', { class: 'emoji-hero a-pop', style: d(1) }, emojiNode(top, 'hero')),
      line(2, `Used ${plural(top.count, 'time')}.`),
      rest.length ? h('div', { class: 'emoji-row a-up', style: d(3) }, rest.map((e) => h('span', { class: 'emoji-tile' }, emojiNode(e), h('span', { text: fmt(e.count) })))) : null,
      c.reactionEmoji[0] ? line(4, 'Favourite reaction: ', emojiNode(c.reactionEmoji[0], 'inline'), ` × ${fmt(c.reactionEmoji[0].count)}`) : null,
      joke(5, jokeFor(c, 'emoji'))));
  }

  const jar = c.swearJar;
  if (jar && jar.total >= 20) {
    out.push(slide('t-orange', 1, 'swear-jar',
      kicker('The swear jar', 0),
      big(jar.total, 1),
      title('swear words', 2, 'tight'),
      chipRow('Crowd favourites', jar.words.slice(0, 5), 3),
      jar.mouths.length ? h('div', { class: 'a-up', style: d(4) },
        h('p', { class: 'chip-row-label', text: 'Filthiest mouths' }),
        rankList(jar.mouths.map((p) => ({ ...p, sub: `${p.perHundred} per 100 messages` })), 4, (p) => fmt(p.count))) : null,
      joke(6, jokeFor(c, 'swear-jar'))));
  }

  // Skip the showcase already featured, so this slide shows something new.
  const top = c.mostReacted.find((q) => q.id !== show?.id);
  if (top) {
    out.push(slide('t-purple', 5, 'top-message',
      kicker('Message of the year', 0),
      title('The one everyone reacted to', 1, 'small'),
      quoteCard(top, 2),
      joke(3, jokeFor(c, 'top-message', top))));
  }

  if (c.duos.length) {
    out.push(slide('t-blue', 0, 'duos',
      kicker('Duos of the year', 0),
      title('Better together', 1),
      h('ol', { class: 'duos' }, c.duos.slice(0, 3).map((p, k) => h('li', { class: 'a-left', style: d(2 + k * 0.7) },
        h('span', { class: 'duo-avatars' }, avatar(p.a, 'md'), avatar(p.b, 'md')),
        h('span', { class: 'duo-names' }, h('span', { text: `${p.a.name} & ${p.b.name}` }), h('span', { class: 'duo-sub', text: `${plural(p.count, 'reply', 'replies')} between them` }))))),
      joke(5, jokeFor(c, 'duos'))));
  }

  if (c.hallOfFame.length) {
    out.push(slide('t-black', 2, 'hall-of-fame',
      kicker('Hall of Fame', 0),
      h('div', { class: 'fame' }, c.hallOfFame.slice(0, 8).map((f, k) => h('div', { class: 'fame-card a-pop', style: d(1 + k * 0.35) },
        avatar(f.user, 'sm'),
        h('span', { class: 'fame-title', text: f.title }),
        h('span', { class: 'fame-name', text: f.user.name }),
        h('span', { class: 'fame-label', text: f.label })))),
      c.hallOfFame.length <= 6 ? joke(4, jokeFor(c, 'hall-of-fame')) : null));
  }

  out.push(slide('t-lime', 3, 'outro',
    kicker(c.meta.community, 0),
    h('h2', { class: 'mega a-up', style: d(1) }, `That's a wrap on ${year}.`),
    line(2, `${fmt(t.members)} people, ${fmt(t.messages)} messages, and a lot of things that finally compiled.`),
    joke(3, jokeFor(c, 'outro')),
    h('a', { class: 'btn dark a-up no-capture', href: '#/', style: d(3) }, 'Find your own Wrapped →')));

  return out;
}

// ---------- personal Wrapped ----------
export function userSlides(u, c) {
  const year = c.meta.year;
  const out = [];

  out.push(slide('t-black', 0, 'intro',
    h('div', { class: 'a-pop', style: d(0) }, avatar(u, 'xl')),
    kicker(c.meta.community, 1),
    h('h1', { class: 'mega a-up', style: d(2) }, 'Hey ', h('span', { class: 'accent', text: u.name }), ','),
    line(3, `here's your ${year}.`),
    h('p', { class: 'hint a-up no-capture', style: d(5), text: 'Tap to start →' })));

  if (u.first?.content) {
    out.push(slide('t-cream', 1, 'first',
      kicker('Where it all started', 0),
      title(dateLabel(u.first.date), 1),
      line(2, `Your first message of ${year}${u.first.channel ? ` in #${u.first.channel}` : ''}:`),
      quoteCard({ content: u.first.content }, 3, { showAuthor: false })));
  }

  out.push(slide('t-lime', 2, 'messages',
    kicker('You sent', 0),
    big(u.messages, 1),
    title('messages', 2, 'tight'),
    line(3, strong(`#${u.rank} of ${fmt(u.totalMembers)}`), u.topPercent <= 50 ? ` in the channel. Top ${u.topPercent}%.` : ' in the channel.'),
    miniStats([[u.words, 'words'], [u.questions, 'questions asked'], u.edits ? [u.edits, 'edits'] : null], 4)));

  out.push(slide('t-blue', 3, 'days',
    kicker('You showed up on', 0),
    big(u.activeDays, 1),
    title(u.activeDays === 1 ? 'day' : 'days', 2, 'tight'),
    u.longestStreak.days > 1 ? line(3, 'Longest streak: ', strong(`${u.longestStreak.days} days in a row`), `, ${dateLabel(u.longestStreak.start)} to ${dateLabel(u.longestStreak.end)}.`) : null,
    u.biggestDay?.count >= 3 ? line(4, 'Biggest day: ', strong(dateLabel(u.biggestDay.date)), ` with ${plural(u.biggestDay.count, 'message')}.`) : null));

  let timeLine;
  if (u.nightShare >= 0.15) timeLine = `${pct(u.nightShare)} of your messages came between midnight and 5 AM. Night shift.`;
  else if (u.earlyShare >= 0.2) timeLine = `${pct(u.earlyShare)} of your messages came before 9 AM. Early riser.`;
  else timeLine = `${WEEKDAYS[u.peakWeekday]} was your day.`;
  out.push(slide('t-purple', 4, 'clock',
    kicker('Your hour', 0),
    title(hourLabel(u.peakHour), 1),
    clock(u.hours, u.peakHour, 2),
    line(3, timeLine)));

  out.push(slide('t-orange', 5, 'months',
    kicker('Your month', 0),
    title(MONTHS[u.peakMonth], 1),
    monthBars(u.months, u.peakMonth, 2),
    line(3, `${plural(u.months[u.peakMonth], 'message')} that month.`)));

  const t = u.topics || {};
  if (t.platforms?.length || u.versions.length || t.tools?.length) {
    out.push(slide('t-teal', 0, 'stack',
      kicker('Your Minecraft stack', 0),
      t.platforms?.length ? title(t.platforms[0].name, 1) : title('The stack', 1),
      chipRow('Loaders & platforms', t.platforms?.slice(0, 3), 2),
      chipRow('Versions', u.versions.slice(0, 4), 3),
      chipRow('Tools & libraries', t.tools?.slice(0, 4), 4),
      chipRow('Languages', t.languages?.slice(0, 3), 5)));
  }

  if (u.code.blocks >= 3 || u.code.crashLogs >= 2) {
    out.push(slide('t-black', 1, 'code',
      kicker('Code blocks you shared', 0),
      big(u.code.blocks, 1, 'accent'),
      u.code.langs.length ? barList(u.code.langs.slice(0, 4), 2) : null,
      u.code.crashLogs ? line(5, 'Plus ', strong(plural(u.code.crashLogs, 'crash report')), ' and stack traces.') : null));
  }

  const m = u.media;
  const usc = u.showcase;
  if (usc?.posts) {
    const sc = c.showcaseChannel;
    out.push(slide('t-yellow', 2, 'show-and-tell',
      kicker('Your best showcase', 0),
      quoteCard(usc.best[0], 1, { showAuthor: false }),
      miniStats([[usc.posts, usc.posts === 1 ? 'showcase post' : 'showcase posts'], [usc.reactions, 'reactions'], [m.images + m.videos, 'screenshots in chat']], 2),
      sc && usc.posts / sc.posts >= 0.02 ? line(3, `That's ${pct(usc.posts / sc.posts)} of everything in #${sc.name || 'showcase'}.`) : null,
      chipRow('Projects you talked about', u.links.projects.slice(0, 4), 4)));
  } else if (m.images + m.videos + u.links.total > 0 || u.links.projects.length) {
    const showcase = u.showcases[0];
    const hasMedia = m.images + m.videos + u.links.total > 0;
    out.push(slide('t-yellow', 2, 'show-and-tell',
      kicker(hasMedia ? 'Show & tell' : 'The project you talked about most', 0),
      showcase ? quoteCard(showcase, 1, { showAuthor: false }) : null,
      !showcase && !hasMedia && u.links.projects[0] ? title(u.links.projects[0].name, 1) : null,
      miniStats([[m.images, 'screenshots'], [m.videos, 'clips'], [u.links.total, 'links']], 2),
      chipRow('Projects you talked about', u.links.projects.slice(0, 4), 3)));
  }

  if (u.emoji.length || u.reactionsReceived) {
    const top = u.emoji[0];
    out.push(slide('t-red', 3, 'emoji',
      kicker(top ? 'Your emoji of the year' : 'Reactions', 0),
      top ? h('div', { class: 'emoji-hero a-pop', style: d(1) }, emojiNode(top, 'hero')) : big(u.reactionsReceived, 1),
      top ? line(2, `Sent ${plural(top.count, 'time')}.`) : title('reactions received', 2, 'tight'),
      u.emoji.length > 1 ? h('div', { class: 'emoji-row a-up', style: d(3) }, u.emoji.slice(1, 5).map((e) => h('span', { class: 'emoji-tile' }, emojiNode(e), h('span', { text: fmt(e.count) })))) : null,
      top && u.reactionsReceived ? line(4, 'Your messages collected ', strong(plural(u.reactionsReceived, 'reaction')), u.reactionEmoji[0] ? [', mostly ', emojiNode(u.reactionEmoji[0], 'inline')] : null, '.') : null,
      u.reactionsGiven ? line(5, `You handed out ${plural(u.reactionsGiven, 'reaction')} yourself.`) : null));
  }

  const best = u.mostReacted.find((q) => q.id !== (usc?.best[0] || u.showcases[0])?.id);
  if (best) {
    out.push(slide('t-pink', 4, 'top-message',
      kicker('Your most-loved message', 0),
      title(`${plural(best.reactions, 'reaction')}`, 1, 'small'),
      quoteCard(best, 2, { showAuthor: false })));
  }

  const soc = u.social;
  if (soc.buddy) {
    const rows = [
      soc.topRepliedTo && ['You replied most to', soc.topRepliedTo, plural(soc.topRepliedTo.count, 'reply', 'replies')],
      soc.topRepliedBy && ['Replied to you most', soc.topRepliedBy, plural(soc.topRepliedBy.count, 'reply', 'replies')],
      soc.biggestFan && ['Biggest fan', soc.biggestFan, plural(soc.biggestFan.count, 'reaction')],
    ].filter(Boolean);
    out.push(slide('t-blue', 5, 'people',
      kicker('Your partner in crime', 0),
      h('div', { class: 'buddy a-pop', style: d(1) }, avatar(u, 'lg'), avatar(soc.buddy, 'lg')),
      title(soc.buddy.name, 2),
      line(3, `${plural(soc.buddy.count, 'reply or mention', 'replies and mentions')} between you two.`),
      h('ul', { class: 'people-rows' }, rows.map(([label, p, value], k) => h('li', { class: 'a-left', style: d(4 + k * 0.5) },
        h('span', { class: 'pr-label', text: label }), avatar(p, 'xs'), h('span', { class: 'pr-name', text: p.name }), h('span', { class: 'pr-value', text: value })))),
      soc.helperReplies >= 3 ? line(6, 'You answered ', strong(plural(soc.helperReplies, 'question')), ' from other people.') : null));
  }

  if (u.words_top.length >= 5) {
    out.push(slide('t-cream', 0, 'words',
      kicker('Your words of the year', 0),
      h('ol', { class: 'wordstack' }, u.words_top.slice(0, 6).map((w, k) => h('li', { class: `a-left w${k}`, style: d(1 + k * 0.4) }, h('span', { text: w.word }), h('small', { text: fmt(w.count) })))),
      u.swears >= 10 && u.topSwear ? joke(4, `You swore ${fmt(u.swears)} times. Favourite: "${u.topSwear.name}". Your mother would be proud.`) : null));
  }

  out.push(slide('t-black', 1, 'award',
    kicker(`Your ${year} archetype`, 0),
    h('h2', { class: 'mega award-name a-pop', style: d(1), text: u.award.name }),
    line(2, u.award.description),
    u.badges?.length ? chipRow('Also spotted as', u.badges.map((b) => ({ name: b.name })), 3, () => null) : null));

  // Spotify-style summary card, built to be screenshotted.
  const loader = t.platforms?.[0]?.name;
  const tiles = [
    ['Messages', fmt(u.messages)],
    ['Rank', `#${u.rank}`],
    ['Longest streak', `${u.longestStreak.days}d`],
    ['Peak hour', hourLabel(u.peakHour)],
    loader ? ['Top loader', loader] : ['Active days', fmt(u.activeDays)],
    u.versions[0] ? ['Top version', u.versions[0].name] : ['Words', fmt(u.words)],
  ];
  out.push(slide('t-lime', 2, 'summary',
    h('div', { class: 'summary-head a-up', style: d(0) }, avatar(u, 'lg'), h('div', {}, h('p', { class: 'summary-name', text: u.name }), h('p', { class: 'summary-sub', text: `${c.meta.community} · ${year}` }))),
    h('div', { class: 'summary-award a-pop', style: d(1) }, h('span', { class: 'summary-label', text: 'Archetype' }), h('span', { class: 'summary-award-name', text: u.award.name })),
    h('div', { class: 'summary-grid' }, tiles.map(([label, value], k) => h('div', { class: 'summary-tile a-up', style: d(2 + k * 0.25) }, h('span', { class: 'summary-label', text: label }), h('span', { class: 'summary-value', text: value })))),
    u.emoji[0] || soc.buddy ? h('div', { class: 'summary-foot a-up', style: d(4) },
      u.emoji[0] ? h('span', {}, 'Top emoji ', emojiNode(u.emoji[0], 'inline')) : null,
      soc.buddy ? h('span', {}, 'Duo ', strong(soc.buddy.name)) : null) : null));

  return out;
}
