// Generated chiptune loop (note-block style pluck + square bass + soft hats). Off by default.
import { storage } from './dom.js';

const BPM = 112;
const STEP = 60 / BPM / 4; // sixteenth notes
// I – V – vi – IV in C, as MIDI note roots; arpeggio uses chord tones.
const CHORDS = [
  [60, 64, 67, 72],
  [55, 59, 62, 67],
  [57, 60, 64, 69],
  [53, 57, 60, 65],
];
const ARP = [0, 2, 1, 3, 2, 1, 0, 2, 1, 3, 2, 3, 1, 2, 0, 1];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

let ctx = null;
let master = null;
let noise = null;
let timer = null;
let nextTime = 0;
let step = 0;
let on = storage.get('wrapped-sound') === 'on';

function ensureContext() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = 0.11;
  master.connect(ctx.destination);
  const len = ctx.sampleRate * 0.2;
  noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
}

function pluck(freq, time, { type = 'triangle', gain = 0.5, decay = 0.35 } = {}) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(gain, time + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
  osc.connect(g).connect(master);
  osc.start(time);
  osc.stop(time + decay + 0.05);
}

function hat(time) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 7000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.12, time);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
  src.connect(filter).connect(g).connect(master);
  src.start(time);
  src.stop(time + 0.06);
}

function schedule() {
  while (nextTime < ctx.currentTime + 0.12) {
    const bar = Math.floor(step / 16) % CHORDS.length;
    const chord = CHORDS[bar];
    const pos = step % 16;
    pluck(midi(chord[ARP[pos]] + 12), nextTime, { gain: 0.32, decay: 0.28 });
    if (pos % 4 === 0) pluck(midi(chord[0] - 24), nextTime, { type: 'square', gain: 0.18, decay: STEP * 3.5 });
    if (pos % 4 === 2) hat(nextTime);
    if (pos === 0 && Math.floor(step / 64) % 2 === 1) pluck(midi(chord[2] + 24), nextTime, { gain: 0.15, decay: 0.6 });
    nextTime += STEP;
    step++;
  }
}

function start() {
  ensureContext();
  ctx.resume();
  nextTime = ctx.currentTime + 0.05;
  clearInterval(timer);
  timer = setInterval(schedule, 25);
}

function stop() {
  clearInterval(timer);
  timer = null;
  ctx?.suspend();
}

export const sound = {
  get on() {
    return on;
  },
  /** Must be called from a user gesture the first time (browser autoplay rules). */
  toggle() {
    on = !on;
    storage.set('wrapped-sound', on ? 'on' : 'off');
    if (on) start();
    else stop();
    return on;
  },
  /** Resume music if it was left on (needs a gesture, so call from tap handlers). */
  wake() {
    if (on && !timer) start();
  },
  blip() {
    if (!on || !ctx) return;
    const t = ctx.currentTime;
    pluck(midi(84), t, { type: 'square', gain: 0.12, decay: 0.08 });
    pluck(midi(91), t + 0.06, { type: 'square', gain: 0.1, decay: 0.1 });
  },
  pause() {
    if (timer) stop();
  },
};
