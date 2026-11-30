/**
 * Shared mini-game plumbing: context, HUD, taps, timers, rounds (combo/errorless), feedback.
 */
import * as THREE from 'three';
import type { App } from '../app/app';
import type { LevelSpec } from '../app/levels';
import type { LoadedPack } from '../geo/pack';
import type { GameMap } from '../geo/mapBuilder';
import type { Stage } from '../core/stage';
import { lines, type Narrator } from '../audio/narrator';
import { sfx } from '../audio/sfx';
import { coinsForAnswer, comboMultiplier, TIERS, type AnswerEvent, type LevelResult, type Tier, type TierTuning } from '../learning/scoring';
import { makeRng, shuffle, type Rng } from '../learning/rng';
import { mixRound } from '../learning/reviewMix';
import { h, button, overlay } from '../ui/dom';
import type { PinLayer } from '../ui/labels';
import type { Particles } from '../gfx/particles';

export class QuitError extends Error {
  constructor() { super('quit'); }
}

export interface GameCtx {
  app: App;
  spec: LevelSpec;
  stage: Stage;
  map: GameMap;
  pack: LoadedPack;
  tier: Tier;
  tuning: TierTuning;
  narrator: Narrator;
  particles: Particles;
  pins: PinLayer;
  hud: Hud;
  rng: Rng;
  signal: AbortSignal;
  /** throws QuitError if the player quit */
  check(): void;
  /** games set this so answers given before quitting still count for SRS */
  partial: () => LevelResult;
}

export type Game = (ctx: GameCtx) => Promise<LevelResult>;

export function makeCtx(app: App, spec: LevelSpec, hud: Hud, signal: AbortSignal): GameCtx {
  const tier = app.tier;
  return {
    app, spec, hud, signal, tier,
    stage: app.stage, map: app.map, pack: app.pack, narrator: app.narrator, particles: app.particles, pins: app.pins,
    tuning: TIERS[tier],
    rng: makeRng(Date.now() ^ (Math.random() * 1e9)),
    check() { if (signal.aborted) throw new QuitError(); },
    partial: () => ({ answers: [], completed: false, maxCombo: 0, coinsCollected: 0 }),
  };
}

// ---------------------------------------------------------------- HUD

export class Hud {
  readonly el = h('div', { class: 'hud' });
  private promptEl: HTMLElement | null = null;
  private timerEl: HTMLElement | null = null;
  private timerFill: HTMLElement | null = null;
  private dots: HTMLElement[] = [];
  private streakFill: HTMLElement | null = null;
  private comboEl: HTMLElement | null = null;
  private timerStart = 0;
  private timerMs = 0;
  private raf = 0;

  constructor(onPause: () => void) {
    const top = h('div', { class: 'hud-top' },
      button('⏸', onPause, { class: 'icon pe', 'aria-label': 'Pause', sound: 'tap', 'data-testid': 'pause' }),
    );
    this.el.append(top);
  }

  prompt(content: (Node | string)[] | null) {
    if (!content) {
      this.promptEl?.remove();
      this.promptEl = null;
      return;
    }
    if (!this.promptEl) {
      this.promptEl = h('div', { class: 'prompt', 'data-testid': 'prompt' });
      this.el.append(this.promptEl);
    }
    this.promptEl.replaceChildren(...content);
    this.promptEl.classList.remove('pop');
    void this.promptEl.offsetWidth;
    this.promptEl.classList.add('pop');
  }

  progress(n: number) {
    this.el.querySelector('.hud-bottom.dots')?.remove();
    const wrap = h('div', { class: 'progress-dots' });
    this.dots = Array.from({ length: n }, () => h('i'));
    wrap.append(...this.dots);
    const bottom = h('div', { class: 'hud-bottom dots' }, wrap);
    this.el.append(bottom);
  }
  /** grow the dot list (errorless re-asks add prompts) */
  addDot() {
    const d = h('i');
    this.dots.push(d);
    this.dots[0]?.parentElement?.append(d);
  }
  mark(i: number, state: 'ok' | 'miss' | 'now' | '') {
    const d = this.dots[i];
    if (d) d.className = state;
  }

  streak() {
    if (this.streakFill) return;
    this.streakFill = h('i', { style: 'height:0%' });
    this.comboEl = h('div', { class: 'combo' }, '');
    this.el.append(h('div', { class: 'streak', 'aria-label': 'Streak meter' }, this.comboEl, h('div', { class: 'meter' }, this.streakFill)));
  }
  setStreak(combo: number, mult: number) {
    if (this.streakFill) this.streakFill.style.height = `${Math.min(100, (combo / 10) * 100)}%`;
    if (this.comboEl) this.comboEl.textContent = mult > 1 ? `×${mult}` : combo >= 2 ? `${combo}🔥` : '';
  }

  /** Visual countdown bar; returns a promise that resolves 'timeout' when it runs out. */
  startTimer(ms: number | null): Promise<'timeout'> {
    this.stopTimer();
    if (!ms) return new Promise(() => {});
    if (!this.timerEl) {
      this.timerFill = h('i');
      this.timerEl = h('div', { class: 'timerbar', 'aria-hidden': 'true' }, this.timerFill);
      this.el.append(this.timerEl);
    }
    this.timerEl.style.display = '';
    this.timerStart = performance.now();
    this.timerMs = ms;
    return new Promise((resolve) => {
      const tick = (now: number) => {
        const k = Math.max(0, 1 - (now - this.timerStart) / this.timerMs);
        this.timerFill!.style.transform = `scaleX(${k})`;
        if (k <= 0) { resolve('timeout'); return; }
        this.raf = requestAnimationFrame(tick);
      };
      this.raf = requestAnimationFrame(tick);
    });
  }
  stopTimer() {
    cancelAnimationFrame(this.raf);
    if (this.timerEl) this.timerEl.style.display = 'none';
  }
  elapsed() {
    return performance.now() - this.timerStart;
  }

  /**
   * Screen strips the HUD covers, for camera framing. Measures what's showing, and assumes a prompt
   * (plus timer bar) at the top even before one appears, since levels frame the map first.
   */
  insets() {
    const top0 = this.el.querySelector('.hud-top')?.getBoundingClientRect().top ?? 10;
    const narrow = window.innerWidth < 600;
    let top = top0 + (narrow ? 104 : 92);
    for (const el of [this.promptEl, this.timerEl]) {
      if (el && el.style.display !== 'none') top = Math.max(top, el.getBoundingClientRect().bottom + 8);
    }
    const dots = this.el.querySelector('.hud-bottom.dots');
    const bottom = dots ? window.innerHeight - dots.getBoundingClientRect().top + 4 : 0;
    return { top, bottom };
  }

  add<T extends HTMLElement>(el: T) {
    this.el.append(el);
    return el;
  }

  destroy() {
    this.stopTimer();
    this.el.remove();
  }
}

/** Pause overlay; resolves true if the player chose to quit. */
export function pauseMenu(): Promise<boolean> {
  return new Promise((resolve) => {
    let close = () => {};
    const panel = h('div', { class: 'panel', style: 'text-align:center;display:flex;flex-direction:column;gap:14px;min-width:260px' },
      h('h2', {}, 'Paused'),
      button('▶ Keep playing', () => { close(); resolve(false); }, { class: 'go huge' }),
      button('🗺️ Back to map', () => { close(); resolve(true); }, { class: 'small', sound: 'back', 'data-testid': 'quit' }),
    );
    close = overlay(panel);
  });
}

// ---------------------------------------------------------------- input

export interface Tap { code: string | null; x: number; y: number; }

/** Resolve on the next tap (not a drag) on the canvas, picking a state. */
export function waitTap(ctx: GameCtx, allowed?: Set<string>, stop?: AbortSignal): Promise<Tap> {
  ctx.check();
  const canvas = ctx.stage.canvas;
  return new Promise((resolve, reject) => {
    let down: { x: number; y: number; t: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => { if (e.isPrimary) down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 18) return;
      cleanup();
      resolve({ code: ctx.map.pick(e.clientX, e.clientY, allowed), x: e.clientX, y: e.clientY });
    };
    const onAbort = () => { cleanup(); reject(new QuitError()); };
    const cleanup = () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      ctx.signal.removeEventListener('abort', onAbort);
      stop?.removeEventListener('abort', cleanup);
    };
    stop?.addEventListener('abort', cleanup);
    canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    ctx.signal.addEventListener('abort', onAbort);
  });
}

/** Promise that rejects with QuitError when the level is quit. */
export function untilQuit(ctx: GameCtx): Promise<never> {
  return new Promise((_, reject) => {
    if (ctx.signal.aborted) reject(new QuitError());
    ctx.signal.addEventListener('abort', () => reject(new QuitError()));
  });
}

export async function wait(ctx: GameCtx, ms: number) {
  await Promise.race([ctx.stage.tweens.wait(ms), untilQuit(ctx)]);
}

// ---------------------------------------------------------------- rounds

export interface Item { code: string; review: boolean; retry?: boolean; }

export class Round {
  readonly answers: AnswerEvent[] = [];
  combo = 0;
  maxCombo = 0;
  coins = 0;
  index = -1;
  readonly items: Item[];
  private attempts = new Map<number, number>();

  constructor(private ctx: GameCtx, codes: string[], reviewSet: Set<string> = new Set()) {
    this.items = codes.map((code) => ({ code, review: reviewSet.has(code) }));
    ctx.partial = () => this.result(false);
  }

  next(): Item | null {
    this.index++;
    const it = this.items[this.index] ?? null;
    if (it) this.ctx.hud.mark(this.index, 'now');
    return it;
  }
  get current() {
    return this.items[this.index];
  }
  /** misses on the current prompt so far */
  get misses() {
    return this.attempts.get(this.index) ?? 0;
  }

  /** Record an attempt. Returns coins earned. */
  record(correct: boolean, ms: number) {
    const it = this.current;
    const tries = this.attempts.get(this.index) ?? 0;
    const firstTry = tries === 0 && !it.retry;
    this.attempts.set(this.index, tries + 1);
    this.answers.push({ code: it.code, correct, firstTry, ms, review: it.review });
    let coins = 0;
    if (correct) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      if (tries === 0) coins = coinsForAnswer(true, this.combo, this.ctx.tier);
      this.coins += coins;
      this.ctx.hud.mark(this.index, tries === 0 && !it.retry ? 'ok' : 'miss');
    } else {
      this.combo = 0;
    }
    this.ctx.hud.setStreak(this.combo, comboMultiplier(this.combo, this.ctx.tier));
    return coins;
  }

  /** Mark current prompt as missed and move on (timeouts / gave up). */
  fail(ms: number) {
    if ((this.attempts.get(this.index) ?? 0) === 0) this.record(false, ms);
    this.ctx.hud.mark(this.index, 'miss');
  }

  /** Errorless learning: re-ask this state later in the same round. */
  requeue() {
    const it = this.current;
    const at = Math.min(this.items.length, this.index + 3);
    this.items.splice(at, 0, { code: it.code, review: it.review, retry: true });
    this.ctx.hud.addDot();
  }

  result(completed = true): LevelResult {
    return { answers: this.answers, completed, maxCombo: this.maxCombo, coinsCollected: this.coins };
  }
}

/** Build the prompt list for a level (with review mixing). */
export function buildItems(ctx: GameCtx, size = ctx.spec.size, opts: { review?: boolean } = {}) {
  const p = ctx.app.profile!;
  const pool = opts.review === false ? [] : ctx.spec.reviewPool;
  const { items, review } = mixRound({ current: ctx.spec.codes, reviewPool: pool, size, cards: p.srs, clock: ctx.app.clock(), rng: ctx.rng });
  return { items, review };
}

/** Choose distractors for a target based on tier rules. */
export function distractors(ctx: GameCtx, target: string, count: number, pool: string[]): string[] {
  const others = pool.filter((c) => c !== target);
  const nb = new Set(ctx.pack.geo.neighbors[target] ?? []);
  const mode = ctx.tuning.distractors;
  let ranked: string[];
  if (mode === 'neighbors') {
    ranked = [...shuffle(others.filter((c) => nb.has(c)), ctx.rng), ...shuffle(others.filter((c) => !nb.has(c)), ctx.rng)];
  } else if (mode === 'far') {
    const t = ctx.map.get(target).center;
    ranked = shuffle(others, ctx.rng).sort((a, b) => ctx.map.get(b).center.distanceTo(t) - ctx.map.get(a).center.distanceTo(t) + (ctx.rng() - 0.5) * 12);
  } else ranked = shuffle(others, ctx.rng);
  return ranked.slice(0, count);
}

/** States from the same world as `code` plus neighbours: a local pool for distractors. */
export function localPool(ctx: GameCtx, code: string) {
  const w = ctx.pack.worldOf.get(code)!;
  const set = new Set([...w.entities, ...(ctx.pack.geo.neighbors[code] ?? [])]);
  return [...set];
}

// ---------------------------------------------------------------- feedback

export function nameOf(ctx: GameCtx, code: string) {
  return ctx.pack.byCode.get(code)!.name;
}

/** Floating label pinned above a state for a moment. */
export function flashLabel(ctx: GameCtx, code: string, text: string, cls: 'good' | 'oops' | 'plain' | '' = '', ms = 1600, extraY = 0.4) {
  const el = h('div', { class: `label3d ${cls}` }, text);
  const remove = ctx.pins.add(el, () => ctx.map.topOf(code, extraY), -18);
  if (ms > 0) setTimeout(remove, ms);
  return remove;
}

/** Correct-answer juice: pop, confetti, shake, sound, coins text. */
export function celebrate(ctx: GameCtx, code: string, combo: number, coins: number) {
  sfx.hit(combo);
  if (combo > 0 && combo % 5 === 0) sfx.comboRiser(Math.min(6, combo / 5));
  const top = ctx.map.topOf(code, 0.5);
  ctx.particles.confetti(top, 40);
  ctx.map.squash(code);
  ctx.stage.shake(0.35);
  ctx.stage.cameraPunch(0.6);
  if (coins > 0) ctx.pins.float(`+${coins} 🪙`, top, 'good');
}

/** Wrong-answer teaching: "That's Nevada!" on the state that was actually tapped. */
export function teachWrong(ctx: GameCtx, tapped: string | null) {
  sfx.boop();
  if (!tapped) return;
  const name = nameOf(ctx, tapped);
  flashLabel(ctx, tapped, `That's ${name}!`, 'oops', 1700);
  ctx.map.pulse(tapped, '#ffb347', 900, 2);
  ctx.map.squash(tapped, 0.15);
  void ctx.narrator.speak(lines.thatsX(name));
}

/** Errorless reveal: pulse the correct state and say its name. */
export async function revealTarget(ctx: GameCtx, code: string, ms = 1500) {
  const name = nameOf(ctx, code);
  flashLabel(ctx, code, `This is ${name}`, 'good', ms + 200);
  ctx.map.pulse(code, '#ffffff', ms, 3);
  void ctx.map.lift(code, 1.2);
  void ctx.narrator.speak(lines.thisIs(name));
  await wait(ctx, ms);
  void ctx.map.lift(code, 0);
}

/** Banner text in the middle of the screen. */
export function banner(ctx: GameCtx, text: string) {
  const el = ctx.hud.add(h('div', { class: 'big-banner' }, text));
  setTimeout(() => el.remove(), 1400);
}

export function vec(x = 0, y = 0, z = 0) {
  return new THREE.Vector3(x, y, z);
}
