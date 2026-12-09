// Router, landing page and the story player.
import { h, fmt, avatar, rememberEmoji, toast, copyText } from './dom.js';
import { channelSlides, userSlides } from './slides.js';
import { sound } from './audio.js';
import { slideToBlob, download, zipBlobs, safeName } from './cards.js';

const app = document.getElementById('app');
let channel = null;
let current = null; // active Story

async function loadJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} for ${url}`), { status: res.status });
  return res.json();
}

async function getChannel() {
  if (!channel) {
    channel = await loadJson('data/channel.json');
    rememberEmoji([...channel.emoji, ...channel.reactionEmoji]);
    document.title = `${channel.meta.community} Wrapped ${channel.meta.year}`;
  }
  return channel;
}

// ---------- decorative shapes ----------
// [kind, x%, y%, size (cqw), rotation, colour] — kept to the corners so text stays readable.
const DECO = [
  [['blob', 68, -9, 50, 12, 'a1'], ['stairs', -12, 88, 38, 0, 'a2'], ['ring', 84, 86, 22, 0, 'a2']],
  [['square', 74, -6, 40, 18, 'a1'], ['circle', -12, 90, 34, 0, 'a2'], ['pill', 62, 93, 44, -18, 'a1']],
  [['stairs', 74, -3, 34, 90, 'a2'], ['blob', -16, 86, 46, -20, 'a1'], ['square', 86, 90, 14, 30, 'a2']],
  [['circle', 70, -12, 50, 0, 'a1'], ['square', -10, 91, 28, -12, 'a2'], ['ring', 86, 84, 18, 0, 'a1']],
  [['pill', 58, -3, 56, 28, 'a1'], ['stairs', 80, 86, 32, 180, 'a2'], ['circle', -8, 93, 22, 0, 'a2']],
  [['blob', 72, -10, 44, 140, 'a2'], ['square', -14, 88, 38, 24, 'a1'], ['ring', 82, 90, 24, 0, 'a1']],
];
function deco(seed) {
  return h('div', { class: 'deco', 'aria-hidden': 'true' },
    DECO[seed % DECO.length].map(([kind, x, y, size, rot, color], i) => h('span', {
      class: `shape s-${kind}`,
      style: { '--x': `${x}%`, '--y': `${y}%`, '--s': `${size}cqw`, '--r': `${rot}deg`, '--c': `var(--${color})`, '--k': i },
    })));
}

// ---------- story player ----------
class Story {
  constructor({ slides, footer, autoAdvance, fileBase, shareUrl, start = 0 }) {
    this.defs = slides;
    this.footer = footer;
    this.duration = Math.max(3, autoAdvance || 8) * 1000;
    this.fileBase = fileBase;
    this.shareUrl = shareUrl;
    this.index = 0;
    this.start = start;
    this.elapsed = 0;
    this.paused = false;
    this.busy = false;
    this.raf = 0;
    this.countTimers = [];
  }

  mount(root) {
    this.segs = this.defs.map(() => h('span', { class: 'seg' }, h('i')));
    this.slides = this.defs.map((def, i) => h('section', {
      class: `slide ${def.theme}`, 'data-label': def.label, 'aria-roledescription': 'slide', 'aria-label': `${i + 1} of ${this.defs.length}`,
    }, deco(def.deco), h('div', { class: 'content' }, def.body), h('footer', { class: 'slide-foot' }, h('span', { text: this.footer.left }), h('span', { text: this.footer.right }))));

    this.pauseBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Pause', onclick: () => this.togglePause() }, 'Pause');
    this.soundBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-pressed': String(sound.on), onclick: () => this.toggleSound() }, sound.on ? 'Sound on' : 'Sound off');
    this.story = h('div', { class: 'story', tabindex: '0' },
      h('div', { class: 'ui progress' }, this.segs),
      h('div', { class: 'ui topbar' },
        h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Close' }, '✕'),
        h('span', { class: 'spacer' }),
        this.soundBtn,
        this.pauseBtn),
      this.slides);
    this.saveBtn = h('button', { class: 'btn', type: 'button', onclick: () => this.saveCurrent() }, 'Save card');
    this.saveAllBtn = h('button', { class: 'btn', type: 'button', onclick: () => this.saveAll() }, 'Save all cards');
    const actions = h('div', { class: 'ui actions' },
      this.saveBtn,
      this.saveAllBtn,
      this.shareUrl ? h('button', { class: 'btn', type: 'button', onclick: () => this.share() }, 'Copy link') : null);
    this.root = h('div', { class: 'stage' }, this.story, actions);
    root.replaceChildren(this.root);

    this.bindInput();
    this.go(this.start);
    this.story.focus({ preventScroll: true });
    let last = performance.now();
    const tick = (now) => {
      const dt = now - last;
      last = now;
      if (!this.paused && !this.busy && !this.held && !document.hidden) {
        this.elapsed += dt;
        if (this.elapsed >= this.duration) {
          if (this.index < this.slides.length - 1) this.next();
          else this.elapsed = this.duration;
        }
      }
      this.segs[this.index].firstChild.style.width = `${Math.min(100, (this.elapsed / this.duration) * 100)}%`;
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  bindInput() {
    let downAt = 0;
    let held = false;
    let holdTimer = 0;
    const interactive = (t) => t.closest('a, button, input, .no-tap');
    this.story.addEventListener('pointerdown', (e) => {
      if (interactive(e.target)) return;
      downAt = performance.now();
      held = false;
      holdTimer = setTimeout(() => {
        held = true;
        this.story.classList.add('held');
      }, 220);
    });
    const release = () => {
      clearTimeout(holdTimer);
      this.story.classList.remove('held');
    };
    this.story.addEventListener('pointerup', (e) => {
      release();
      if (interactive(e.target) || !downAt) return;
      downAt = 0;
      sound.wake();
      if (held) return;
      const rect = this.story.getBoundingClientRect();
      if (e.clientX - rect.left < rect.width * 0.3) this.prev();
      else this.next();
    });
    this.story.addEventListener('pointercancel', release);
    this.story.addEventListener('pointerleave', release);
    this.onKey = (e) => {
      if (e.target.closest?.('input, textarea')) return;
      if (e.key === 'ArrowRight') this.next();
      else if (e.key === 'ArrowLeft') this.prev();
      else if (e.key === ' ') {
        e.preventDefault();
        this.togglePause();
      } else if (e.key === 'Escape') location.hash = '#/';
      else return;
      sound.wake();
    };
    document.addEventListener('keydown', this.onKey);
  }

  get held() {
    return this.story.classList.contains('held');
  }

  go(i, { animate = true } = {}) {
    this.index = Math.max(0, Math.min(this.slides.length - 1, i));
    this.elapsed = 0;
    this.slides.forEach((el, k) => el.classList.toggle('is-active', k === this.index));
    this.segs.forEach((seg, k) => {
      seg.firstChild.style.width = k < this.index ? '100%' : '0%';
    });
    this.countUp(this.slides[this.index], animate);
    if (animate) sound.blip();
  }

  next() {
    if (this.index < this.slides.length - 1) this.go(this.index + 1);
  }

  prev() {
    this.go(this.index - 1);
  }

  togglePause() {
    this.paused = !this.paused;
    this.pauseBtn.textContent = this.paused ? 'Play' : 'Pause';
    this.pauseBtn.setAttribute('aria-label', this.paused ? 'Play' : 'Pause');
    this.story.classList.toggle('paused', this.paused);
  }

  toggleSound() {
    const on = sound.toggle();
    this.soundBtn.textContent = on ? 'Sound on' : 'Sound off';
    this.soundBtn.setAttribute('aria-pressed', String(on));
  }

  countUp(slideEl, animate) {
    this.countTimers.forEach(cancelAnimationFrame);
    this.countTimers = [];
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const el of slideEl.querySelectorAll('[data-count]')) {
      const target = Number(el.dataset.count);
      if (!animate || reduce || target < 10) {
        el.textContent = fmt(target);
        continue;
      }
      const start = performance.now() + 250;
      const dur = 1300;
      const step = (now) => {
        const p = Math.min(1, Math.max(0, (now - start) / dur));
        const eased = p === 1 ? 1 : 1 - 2 ** (-10 * p);
        el.textContent = fmt(Math.round(target * eased));
        if (p < 1) this.countTimers.push(requestAnimationFrame(step));
      };
      el.textContent = '0';
      this.countTimers.push(requestAnimationFrame(step));
    }
  }

  async withCapture(fn) {
    if (this.busy) return;
    this.busy = true;
    this.story.classList.add('capturing');
    this.saveBtn.disabled = true;
    this.saveAllBtn.disabled = true;
    const was = this.index;
    try {
      await document.fonts.ready;
      await fn();
    } catch (err) {
      console.error(err);
      toast(`Couldn't save: ${err.message}`);
    } finally {
      this.go(was, { animate: false });
      this.story.classList.remove('capturing');
      this.saveBtn.disabled = false;
      this.saveAllBtn.disabled = false;
      this.busy = false;
    }
  }

  async renderSlide(i) {
    this.go(i, { animate: false });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return slideToBlob(this.slides[i]);
  }

  fileName(i) {
    return `${this.fileBase}-${String(i + 1).padStart(2, '0')}-${this.defs[i].label}.png`;
  }

  saveCurrent() {
    const i = this.index;
    return this.withCapture(async () => {
      toast('Rendering card…');
      download(await this.renderSlide(i), this.fileName(i));
      toast('Card saved');
    });
  }

  saveAll() {
    return this.withCapture(async () => {
      const files = [];
      for (let i = 0; i < this.slides.length; i++) {
        toast(`Rendering card ${i + 1} of ${this.slides.length}…`);
        files.push({ name: this.fileName(i), blob: await this.renderSlide(i) });
      }
      download(await zipBlobs(files), `${this.fileBase}-cards.zip`);
      toast(`Saved ${files.length} cards`);
    });
  }

  async share() {
    const ok = await copyText(this.shareUrl);
    toast(ok ? 'Link copied' : this.shareUrl);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.countTimers.forEach(cancelAnimationFrame);
    document.removeEventListener('keydown', this.onKey);
  }
}

function play(opts) {
  current?.destroy();
  current = new Story(opts);
  current.mount(app);
}

// ---------- pages ----------
function landing(c) {
  current?.destroy();
  current = null;
  const t = c.meta;
  const input = h('input', { id: 'q', type: 'search', placeholder: 'Search your name…', autocomplete: 'off', spellcheck: 'false' });
  const results = h('ul', { class: 'results', role: 'list' });
  const listNote = h('p', { class: 'finder-note' });
  const norm = (x) => x.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const byMessages = [...c.members].sort((a, b) => b.messages - a.messages);
  const render = () => {
    const q = norm(input.value.trim());
    listNote.textContent = q ? '' : 'Most active this year';
    const list = q ? c.members.filter((m) => norm(m.name).includes(q) || norm(m.username || '').includes(q)).slice(0, 8) : byMessages.slice(0, 8);
    results.replaceChildren(...(list.length
      ? list.map((m) => h('li', {}, h('a', { class: 'result', href: `#/u/${m.id}` }, avatar(m, 'sm'), h('span', { class: 'result-name', text: m.name }), h('span', { class: 'result-sub', text: `${fmt(m.messages)} messages` }))))
      : [h('li', { class: 'result-empty', text: `No match. You need ${t.minMessages}+ messages in ${t.year} for a personal Wrapped.` })]));
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') results.querySelector('a')?.click();
  });
  render();

  app.replaceChildren(h('div', { class: 'landing t-black' },
    deco(0),
    h('div', { class: 'landing-inner' },
      h('p', { class: 'kicker a-up', style: { '--d': '0s' }, text: t.community }),
      h('h1', { class: 'landing-title a-up', style: { '--d': '.1s' } }, 'Wrapped ', h('span', { class: 'accent', text: String(t.year) })),
      h('p', { class: 'landing-sub a-up', style: { '--d': '.2s' } }, `${fmt(c.totals.messages)} messages. ${fmt(c.totals.members)} people. One year of building.`),
      h('a', { class: 'btn primary big-btn a-up', style: { '--d': '.3s' }, href: '#/channel' }, `Play the ${t.year} channel Wrapped →`),
      h('section', { class: 'finder a-up', style: { '--d': '.4s' } },
        h('label', { for: 'q', class: 'finder-label', text: 'Find your Wrapped' }),
        input,
        listNote,
        results,
        h('p', { class: 'finder-note', text: `${fmt(c.totals.wrappedMembers)} members with ${t.minMessages}+ messages have their own.` })))));
  document.body.classList.add('is-landing');
}

function message(text, link = true) {
  current?.destroy();
  current = null;
  app.replaceChildren(h('div', { class: 'landing t-black' }, deco(3), h('div', { class: 'landing-inner' },
    h('h1', { class: 'landing-title small', text }),
    link ? h('a', { class: 'btn primary', href: '#/' }, '← Back to the start') : null)));
}

async function route() {
  document.body.classList.remove('is-landing');
  const hash = location.hash.replace(/^#\/?/, '');
  let c;
  try {
    c = await getChannel();
  } catch (err) {
    message(`Couldn't load the Wrapped data (${err.message}). If you opened index.html straight from disk, serve the folder instead: npm run serve`, false);
    return;
  }
  const base = `${location.origin}${location.pathname}`;
  const footerLeft = `${c.meta.community} · Wrapped ${c.meta.year}`;
  // Optional trailing /<n> opens slide n (1-based), e.g. #/channel/4 or #/u/123/2
  const ch = hash.match(/^channel(?:\/(\d+))?$/);
  if (ch) {
    play({ slides: channelSlides(c), start: Math.max(0, (Number(ch[1]) || 1) - 1), footer: { left: footerLeft, right: '' }, autoAdvance: c.meta.autoAdvanceSeconds, fileBase: `${safeName(c.meta.community)}-wrapped-${c.meta.year}`, shareUrl: `${base}#/channel` });
    return;
  }
  const m = hash.match(/^u\/(\d{5,25})(?:\/(\d+))?$/);
  if (m) {
    let u;
    try {
      u = await loadJson(`data/u/${m[1]}.json`);
    } catch (err) {
      message(err.status === 404 ? `No Wrapped for this member. You need ${c.meta.minMessages}+ messages in ${c.meta.year} to get one.` : `Couldn't load this Wrapped (${err.message}).`);
      return;
    }
    rememberEmoji([...u.emoji, ...u.reactionEmoji]);
    document.title = `${u.name}'s ${c.meta.year} Wrapped · ${c.meta.community}`;
    play({ slides: userSlides(u, c), start: Math.max(0, (Number(m[2]) || 1) - 1), footer: { left: footerLeft, right: u.name }, autoAdvance: c.meta.autoAdvanceSeconds, fileBase: `${safeName(u.name)}-wrapped-${c.meta.year}`, shareUrl: `${base}#/u/${u.id}` });
    return;
  }
  document.title = `${c.meta.community} Wrapped ${c.meta.year}`;
  landing(c);
}

window.addEventListener('hashchange', route);
route();
