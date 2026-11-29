/**
 * State Blaster: "Find Oregon!" — states pop up whack-a-mole style; tap the right one.
 * Shape Shot variant shows a silhouette instead of a name.
 */
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { shuffle } from '../learning/rng';
import { h } from '../ui/dom';
import { silhouetteSvg } from '../gfx/silhouette';
import {
  Round, buildItems, celebrate, distractors, localPool, nameOf, revealTarget, teachWrong, untilQuit, wait, waitTap,
  type GameCtx,
} from './common';

export default async function blaster(ctx: GameCtx) {
  const { map, stage, spec, tuning, tier } = ctx;
  const grand = spec.codes.length > 12;
  const { items, review } = buildItems(ctx);
  const round = new Round(ctx, items, review);
  ctx.hud.progress(items.length);
  ctx.hud.streak();

  let framed = new Set<string>();
  const missCount = new Map<string, number>();

  async function frameFor(code: string) {
    if (framed.has(code)) return;
    if (grand) framed = new Set(ctx.pack.allCodes);
    else {
      const w = ctx.pack.worldOf.get(code)!;
      framed = new Set(w.entities);
    }
    map.setLooks(framed, 'normal', 'dim');
    map.setCallouts(grand ? null : [...framed].filter((c) => map.get(c).small));
    await stage.frame(grand ? map.fullBox : map.boxOf(framed), { tilt: grand ? 0.45 : 0.62, margin: grand ? 1.04 : 1.35 });
  }

  let n = 0;
  for (let it = round.next(); it; it = round.next()) {
    ctx.check();
    n++;
    const target = it.code;
    await frameFor(target);
    const pool = grand ? [...framed] : [...new Set([...framed, ...localPool(ctx, target)])].filter((c) => framed.has(c));
    const choices = shuffle([target, ...distractors(ctx, target, Math.max(1, tuning.choices - 1), pool)], ctx.rng);
    const shape = spec.kind === 'shape' || (tier !== 'junior' && n % 3 === 0);

    // pop up the moles
    choices.forEach((c, i) => setTimeout(() => {
      void map.lift(c, 2.2);
      map.setBob(c, true);
      sfx.pop();
    }, stage.reducedMotion ? 0 : i * 90));
    if (shape) {
      ctx.hud.prompt([h('span', { class: 'shape', html: silhouetteSvg(ctx.pack, target, '#ffcc33') }), h('span', {}, 'Find this shape!')]);
      void ctx.narrator.speak(lines.findShape());
    } else {
      ctx.hud.prompt([h('span', {}, 'Find ', h('b', {}, nameOf(ctx, target)), '!')]);
      void ctx.narrator.speak(lines.find(nameOf(ctx, target)));
    }
    if ((missCount.get(target) ?? 0) >= 2 && tuning.hintAfterMisses != null) map.glow(target, true);

    const t0 = performance.now();
    const timer = ctx.hud.startTimer(tuning.timerMs);
    let done = false;
    let missesHere = 0;
    while (!done) {
      const stop = new AbortController();
      const r = await Promise.race([waitTap(ctx, undefined, stop.signal), timer, untilQuit(ctx)]);
      stop.abort();
      const ms = performance.now() - t0;
      if (r === 'timeout') {
        round.fail(ms);
        missCount.set(target, (missCount.get(target) ?? 0) + 1);
        sfx.boop();
        await revealTarget(ctx, target, 1300);
        done = true;
        break;
      }
      if (!r.code) continue;
      if (r.code === target) {
        const coins = round.record(true, ms);
        ctx.hud.stopTimer();
        map.glow(target, false);
        celebrate(ctx, target, round.combo, coins);
        if (round.combo === 5 || round.combo === 10) ctx.pins.float(round.combo === 10 ? 'UNSTOPPABLE!' : 'COMBO!', map.topOf(target, 3), 'good');
        done = true;
      } else {
        round.record(false, ms);
        missesHere++;
        missCount.set(target, (missCount.get(target) ?? 0) + 1);
        teachWrong(ctx, r.code);
        stage.shake(0.15);
        if (tier === 'junior') {
          // errorless: show the answer, then come back to this state later
          if (missesHere === 1) {
            round.requeue();
            await revealTarget(ctx, target, 1400);
            map.glow(target, true);
          }
        } else if (tuning.hintAfterMisses != null && missesHere >= tuning.hintAfterMisses) {
          map.glow(target, true);
        }
      }
    }
    ctx.hud.stopTimer();
    await wait(ctx, done ? 450 : 200);
    for (const c of choices) {
      map.setBob(c, false);
      void map.lift(c, 0, 250);
      map.glow(c, false);
    }
    await wait(ctx, 200);
  }
  ctx.hud.prompt(null);
  return round.result(true);
}
