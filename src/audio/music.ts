/**
 * Procedural chiptune: a seeded pattern per theme played by a lookahead step sequencer.
 */
import { audio, buses } from './context';
import { makeRng, hashString } from '../learning/rng';

interface Theme {
  bpm: number;
  root: number; // midi
  scale: number[];
  progression: number[]; // scale degrees per bar
  lead: OscillatorType;
  bass: OscillatorType;
  swing: number;
  density: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MIXO = [0, 2, 4, 5, 7, 9, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PENTA = [0, 2, 4, 7, 9];

const THEMES: Record<string, Partial<Theme>> = {
  menu: { bpm: 112, root: 60, scale: MAJOR, progression: [0, 5, 3, 4], lead: 'square', density: 0.55 },
  w1: { bpm: 104, root: 62, scale: PENTA, progression: [0, 3, 4, 0], lead: 'triangle', density: 0.5 },
  w2: { bpm: 118, root: 60, scale: MAJOR, progression: [0, 4, 5, 3], lead: 'square', density: 0.6 },
  w3: { bpm: 124, root: 57, scale: MIXO, progression: [0, 6, 3, 4], lead: 'square', density: 0.6 },
  w4: { bpm: 108, root: 65, scale: MAJOR, progression: [0, 3, 0, 4], lead: 'triangle', swing: 0.12, density: 0.5 },
  w5: { bpm: 100, root: 55, scale: DORIAN, progression: [0, 3, 6, 4], lead: 'square', density: 0.45 },
  w6: { bpm: 112, root: 62, scale: DORIAN, progression: [0, 6, 5, 4], lead: 'sawtooth', swing: 0.15, density: 0.5 },
  w7: { bpm: 116, root: 60, scale: PENTA, progression: [0, 2, 3, 4], lead: 'triangle', density: 0.55 },
  w8: { bpm: 122, root: 64, scale: MAJOR, progression: [0, 5, 3, 4], lead: 'square', density: 0.6 },
  w9: { bpm: 110, root: 58, scale: MIXO, progression: [0, 3, 6, 4], lead: 'square', swing: 0.18, density: 0.6 },
  grand: { bpm: 128, root: 60, scale: MAJOR, progression: [0, 4, 5, 3], lead: 'square', density: 0.65 },
  boss: { bpm: 140, root: 57, scale: DORIAN, progression: [0, 0, 5, 6], lead: 'sawtooth', density: 0.7 },
};

const STEPS = 16;
const BARS = 4;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class Sequencer {
  private timer = 0;
  private step = 0;
  private nextTime = 0;
  private theme: Theme | null = null;
  private pattern: { lead: (number | null)[]; bass: (number | null)[] } | null = null;
  private current = '';

  play(name: string) {
    if (this.current === name && this.timer) return;
    this.stop();
    const ctx = audio();
    if (!ctx) return;
    this.current = name;
    const base = THEMES[name] ?? THEMES.menu;
    this.theme = { bpm: 110, root: 60, scale: MAJOR, progression: [0, 3, 4, 0], lead: 'square', bass: 'triangle', swing: 0, density: 0.55, ...base } as Theme;
    this.pattern = this.compose(name, this.theme);
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = 0;
    this.current = '';
  }

  private compose(name: string, t: Theme) {
    const rng = makeRng(hashString(name));
    const lead: (number | null)[] = [];
    const bass: (number | null)[] = [];
    const deg = (d: number, oct = 0) => {
      const s = t.scale;
      const i = ((d % s.length) + s.length) % s.length;
      return t.root + s[i] + 12 * (Math.floor(d / s.length) + oct);
    };
    // a 2-bar motif repeated with variation keeps it hummable
    const motif: (number | null)[] = [];
    let cur = 4;
    for (let i = 0; i < STEPS * 2; i++) {
      if (rng() < t.density || i % 8 === 0) {
        cur += Math.round((rng() - 0.5) * 4);
        cur = Math.max(0, Math.min(9, cur));
        motif.push(cur);
      } else motif.push(null);
    }
    for (let bar = 0; bar < BARS; bar++) {
      const chord = t.progression[bar % t.progression.length];
      for (let s = 0; s < STEPS; s++) {
        const m = motif[(bar % 2) * STEPS + s];
        const vary = bar >= 2 && m != null && rng() < 0.3 ? 2 : 0;
        lead.push(m == null ? null : deg(m + chord + vary, 1));
        bass.push(s % 4 === 0 ? deg(chord, -1) : s % 4 === 2 && rng() < 0.5 ? deg(chord + 4, -1) : null);
      }
    }
    return { lead, bass };
  }

  private schedule() {
    const ctx = audio();
    if (!ctx || !this.theme || !this.pattern || !buses.music) return;
    if (ctx.state !== 'running') {
      this.nextTime = ctx.currentTime + 0.1;
      return;
    }
    const spb = 60 / this.theme.bpm / 4; // 16th notes
    while (this.nextTime < ctx.currentTime + 0.12) {
      const i = this.step % (STEPS * BARS);
      const swing = i % 2 ? spb * this.theme.swing : 0;
      const t = this.nextTime + swing;
      const ln = this.pattern.lead[i];
      const bn = this.pattern.bass[i];
      if (ln != null) note(ctx, this.theme.lead, midi(ln), t, spb * 1.6, 0.05);
      if (bn != null) note(ctx, this.theme.bass, midi(bn), t, spb * 2.5, 0.12);
      if (i % 4 === 0) drum(ctx, t, 'kick');
      if (i % 8 === 4) drum(ctx, t, 'snare');
      if (i % 2 === 1) drum(ctx, t, 'hat');
      this.nextTime += spb;
      this.step++;
    }
  }
}

function note(ctx: AudioContext, type: OscillatorType, f: number, t: number, len: number, vol: number) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(buses.music!);
  o.start(t);
  o.stop(t + len + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function drum(ctx: AudioContext, t: number, kind: 'kick' | 'snare' | 'hat') {
  const g = ctx.createGain();
  g.connect(buses.music!);
  if (kind === 'kick') {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.16);
    return;
  }
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = ctx.createBufferSource();
  n.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = kind === 'hat' ? 'highpass' : 'bandpass';
  f.frequency.value = kind === 'hat' ? 7000 : 1800;
  const len = kind === 'hat' ? 0.03 : 0.1;
  g.gain.setValueAtTime(kind === 'hat' ? 0.03 : 0.09, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  n.connect(f).connect(g);
  n.start(t);
  n.stop(t + len + 0.01);
}

export const music = new Sequencer();
