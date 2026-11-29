/**
 * jsfxr-style retro synth built on Web Audio nodes. No audio files.
 */
import { audio, buses } from './context';

type Wave = OscillatorType | 'noise';
interface Voice {
  wave: Wave;
  freq: number;
  /** frequency at the end of the sound (pitch slide) */
  to?: number;
  dur: number;
  attack?: number;
  vol?: number;
  /** arpeggio: [time offset s, frequency multiplier] */
  arp?: [number, number][];
  vib?: [number, number];
  lowpass?: number;
  delay?: number;
}

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: AudioContext) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function voice(v: Voice) {
  const ctx = audio();
  if (!ctx || !buses.sfx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + (v.delay ?? 0);
  const g = ctx.createGain();
  const peak = (v.vol ?? 0.3);
  const atk = v.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + atk);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + v.dur);
  let out: AudioNode = g;
  if (v.lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = v.lowpass;
    g.connect(f);
    out = f;
  }
  out.connect(buses.sfx);

  let src: AudioScheduledSourceNode;
  if (v.wave === 'noise') {
    const n = ctx.createBufferSource();
    n.buffer = noise(ctx);
    n.loop = true;
    n.playbackRate.setValueAtTime(v.freq / 1000, t0);
    if (v.to) n.playbackRate.exponentialRampToValueAtTime(Math.max(0.01, v.to / 1000), t0 + v.dur);
    src = n;
  } else {
    const o = ctx.createOscillator();
    o.type = v.wave;
    o.frequency.setValueAtTime(v.freq, t0);
    if (v.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, v.to), t0 + v.dur);
    for (const [dt, m] of v.arp ?? []) o.frequency.setValueAtTime(v.freq * m, t0 + dt);
    if (v.vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = v.vib[0];
      lg.gain.value = v.vib[1];
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t0);
      lfo.stop(t0 + v.dur + 0.05);
    }
    src = o;
  }
  src.connect(g);
  src.start(t0);
  src.stop(t0 + v.dur + 0.05);
}

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export const sfx = {
  tap: () => voice({ wave: 'square', freq: 880, to: 1200, dur: 0.06, vol: 0.12, lowpass: 4000 }),
  select: () => voice({ wave: 'square', freq: 660, dur: 0.12, vol: 0.14, arp: [[0.05, 1.5]], lowpass: 5000 }),
  back: () => voice({ wave: 'square', freq: 660, dur: 0.12, vol: 0.12, arp: [[0.05, 0.75]], lowpass: 4000 }),
  pop: () => voice({ wave: 'sine', freq: 300, to: 900, dur: 0.12, vol: 0.3 }),
  coin: () => voice({ wave: 'square', freq: 988, dur: 0.22, vol: 0.13, arp: [[0.07, 1.335]], lowpass: 6000 }),
  hit: (combo = 0) => {
    const base = NOTE(72 + Math.min(combo, 12));
    voice({ wave: 'square', freq: base, dur: 0.16, vol: 0.14, arp: [[0.05, 1.26], [0.1, 1.5]], lowpass: 6000 });
    voice({ wave: 'noise', freq: 3000, to: 800, dur: 0.12, vol: 0.08, lowpass: 5000 });
  },
  /** soft "boop" for mistakes: never a harsh buzzer */
  boop: () => {
    voice({ wave: 'sine', freq: 330, to: 220, dur: 0.28, vol: 0.28 });
    voice({ wave: 'triangle', freq: 165, to: 140, dur: 0.3, vol: 0.18, delay: 0.02 });
  },
  comboRiser: (level: number) => voice({ wave: 'sawtooth', freq: NOTE(60 + level * 2), to: NOTE(72 + level * 2), dur: 0.35, vol: 0.07, lowpass: 2500 }),
  snap: () => {
    voice({ wave: 'noise', freq: 1200, to: 200, dur: 0.09, vol: 0.3, lowpass: 1800 });
    voice({ wave: 'sine', freq: 160, to: 60, dur: 0.18, vol: 0.45 });
  },
  whoosh: () => voice({ wave: 'noise', freq: 400, to: 2200, dur: 0.35, vol: 0.12, attack: 0.12, lowpass: 3000 }),
  swoosh: () => voice({ wave: 'noise', freq: 2400, to: 500, dur: 0.3, vol: 0.1, attack: 0.05, lowpass: 2500 }),
  wobble: () => voice({ wave: 'sine', freq: 300, dur: 0.4, vol: 0.18, vib: [12, 40] }),
  tick: () => voice({ wave: 'square', freq: 1500, dur: 0.03, vol: 0.05, lowpass: 3000 }),
  star: (i: number) => voice({ wave: 'square', freq: NOTE(76 + i * 4), dur: 0.3, vol: 0.13, arp: [[0.08, 1.5]], lowpass: 7000 }),
  unlock: () => {
    [60, 64, 67, 72, 76].forEach((n, i) => voice({ wave: 'square', freq: NOTE(n), dur: 0.25, vol: 0.1, delay: i * 0.08, lowpass: 5000 }));
    voice({ wave: 'noise', freq: 300, to: 3000, dur: 0.8, vol: 0.06, attack: 0.3, lowpass: 2500 });
  },
  fanfare: () => {
    const seq: [number, number, number][] = [[67, 0, 0.14], [67, 0.15, 0.08], [67, 0.24, 0.08], [72, 0.34, 0.5]];
    for (const [n, d, l] of seq) {
      voice({ wave: 'square', freq: NOTE(n), dur: l + 0.1, vol: 0.12, delay: d, lowpass: 5000 });
      voice({ wave: 'triangle', freq: NOTE(n - 12), dur: l + 0.1, vol: 0.18, delay: d });
    }
    voice({ wave: 'square', freq: NOTE(76), dur: 0.5, vol: 0.08, delay: 0.34, lowpass: 5000, vib: [6, 6] });
  },
  sparkle: () => [0, 1, 2, 3].forEach((i) => voice({ wave: 'sine', freq: NOTE(84 + i * 3), dur: 0.15, vol: 0.08, delay: i * 0.05 })),
  bossHit: () => {
    voice({ wave: 'noise', freq: 800, to: 100, dur: 0.35, vol: 0.25, lowpass: 1500 });
    voice({ wave: 'square', freq: 220, to: 80, dur: 0.3, vol: 0.12, lowpass: 1500 });
  },
  engine: () => voice({ wave: 'sawtooth', freq: 90, to: 110, dur: 0.25, vol: 0.03, lowpass: 600 }),
};
