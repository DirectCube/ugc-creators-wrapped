// DOM + formatting helpers. User content is only ever inserted as text nodes.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  setProps(el, props);
  append(el, children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function s(tag, props, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  setProps(el, props);
  append(el, children);
  return el;
}

function setProps(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv === null || sv === undefined) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, String(sv));
        else el.style[sk] = sv;
      }
    } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const fmt = (n) => Number(n || 0).toLocaleString('en-US');
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const hourLabel = (hr) => `${hr % 12 || 12} ${hr < 12 ? 'AM' : 'PM'}`;
export const dateLabel = (key) =>
  key ? new Date(`${key}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }) : '';
export const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

function hue(id) {
  let x = 0;
  for (const ch of String(id)) x = (x * 31 + ch.charCodeAt(0)) % 360;
  return x;
}

/** Avatar with an initial underneath, so a broken or missing image still looks intentional. */
export function avatar(person, cls = '') {
  const name = person?.name || '?';
  const el = h('span', { class: `avatar ${cls}`, style: { '--hue': hue(person?.id || name) }, 'aria-hidden': 'true' },
    h('span', { class: 'avatar-initial', text: [...name][0]?.toUpperCase() || '?' }));
  if (person?.avatar) {
    const img = h('img', { src: person.avatar, alt: '', loading: 'eager', decoding: 'async', crossorigin: person.avatar.startsWith('http') ? 'anonymous' : null });
    img.addEventListener('error', () => img.remove());
    el.append(img);
  }
  return el;
}

const emojiImages = new Map();
/** Remember image URLs for custom emoji so quotes can show them too. */
export function rememberEmoji(list) {
  for (const e of list || []) if (e?.type === 'custom' && e.image) emojiImages.set(e.id, e.image);
}

function customEmojiNode(id, name, animated, cls) {
  const src = emojiImages.get(id) || `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}`;
  const img = h('img', { class: `emoji-img ${cls}`, src, alt: `:${name}:`, title: `:${name}:`, crossorigin: src.startsWith('http') ? 'anonymous' : null });
  img.addEventListener('error', () => img.replaceWith(h('span', { class: `emoji-name ${cls}`, text: `:${name}:` })));
  return img;
}

export function emojiNode(e, cls = '') {
  if (!e) return null;
  if (e.type === 'custom') return customEmojiNode(e.id, e.name, e.animated, cls);
  return h('span', { class: `emoji ${cls}`, text: e.value });
}

const TOKEN_RE = /```(?:[A-Za-z0-9_+#.-]*\n)?([\s\S]*?)```|<(a?):([A-Za-z0-9_~]+):(\d+)>/g;
/** Render a Discord message's text: custom emoji as images, code blocks as monospace. */
export function messageNodes(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[4]) out.push(customEmojiNode(m[4], m[3], m[2] === 'a', 'inline'));
    else {
      const lines = m[1].replace(/\n$/, '').split('\n');
      const shown = lines.slice(0, 5).join('\n') + (lines.length > 5 ? '\n…' : '');
      out.push(h('code', { class: 'q-code', text: shown }));
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2400);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export const storage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // private mode etc.
    }
  },
};
