/** Tiny tween engine driven by the stage loop. */
export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => t * (2 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t: number) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
  outBounce: (t: number) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
} satisfies Record<string, Ease>;

interface Tw {
  t: number;
  dur: number;
  delay: number;
  ease: Ease;
  update: (k: number) => void;
  resolve: () => void;
  cancelled: boolean;
  owner?: object;
}

export class Tweens {
  private list: Tw[] = [];

  /** Animate k from 0→1 over `ms`; returns a promise that resolves on completion (or cancel). */
  to(ms: number, update: (k: number) => void, opts: { ease?: Ease; delay?: number; owner?: object } = {}): Promise<void> {
    return new Promise((resolve) => {
      const tw: Tw = { t: 0, dur: Math.max(1, ms), delay: opts.delay ?? 0, ease: opts.ease ?? ease.outCubic, update, resolve, cancelled: false, owner: opts.owner };
      if (opts.owner) this.cancel(opts.owner);
      this.list.push(tw);
    });
  }

  /** Convenience: animate a numeric property. */
  prop<T extends object>(obj: T, key: keyof T, to: number, ms: number, e: Ease = ease.outCubic, delay = 0) {
    const from = obj[key] as unknown as number;
    return this.to(ms, (k) => ((obj as any)[key] = from + (to - from) * k), { ease: e, delay });
  }

  wait(ms: number) {
    return this.to(ms, () => {}, { ease: ease.linear });
  }

  cancel(owner: object) {
    for (const tw of this.list) if (tw.owner === owner && !tw.cancelled) {
      tw.cancelled = true;
      tw.resolve();
    }
  }

  clear() {
    for (const tw of this.list) tw.resolve();
    this.list = [];
  }

  update(dtMs: number) {
    if (!this.list.length) return;
    const done: Tw[] = [];
    for (const tw of this.list) {
      if (tw.cancelled) { done.push(tw); continue; }
      if (tw.delay > 0) { tw.delay -= dtMs; continue; }
      tw.t += dtMs;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(tw.ease(k));
      if (k >= 1) { done.push(tw); tw.resolve(); }
    }
    if (done.length) this.list = this.list.filter((t) => !done.includes(t));
  }
}
