/**
 * Name It (recall): a state rises and glows with no label; pick its name.
 * Also powers Dust Off reviews and the second phase of Boss levels.
 */
import { Vector3 as THREE_V, type Box3 } from 'three';
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { shuffle } from '../learning/rng';
import { h, button } from '../ui/dom';
import {
  Round, buildItems, celebrate, distractors, flashLabel, localPool, nameOf, untilQuit, wait,
  type GameCtx,
} from './common';

export interface NameItOpts {
  items?: string[];
  review?: Set<string>;
  /** called after each correct first-try answer (boss damage) */
  onCorrect?: () => void;
  onMiss?: () => void;
  dust?: boolean;
}

export default async function nameIt(ctx: GameCtx) {
  if (ctx.spec.kind === 'dustoff') {
    const round = await runNameIt(ctx, { items: shuffle(ctx.spec.codes, ctx.rng), dust: true });
    return round.result(true);
  }
  return (await runNameIt(ctx)).result(true);
}

export async function runNameIt(ctx: GameCtx, opts: NameItOpts = {}) {
  const { map, stage, tuning } = ctx;
  const built = opts.items ? { items: opts.items, review: opts.review ?? new Set<string>() } : buildItems(ctx);
  const round = new Round(ctx, built.items, built.review);
  ctx.hud.progress(built.items.length);
  ctx.hud.streak();
  const grand = ctx.spec.codes.length > 12 && !opts.dust;
  let framedWorld = '';
  document.body.classList.add('answers-visible');

  try {
    for (let it = round.next(); it; it = round.next()) {
      ctx.check();
      const target = it.code;
      const w = ctx.pack.worldOf.get(target)!;
      if (grand) {
        if (framedWorld !== 'all') {
          framedWorld = 'all';
          map.setLooks([], 'normal', 'dim');
          await stage.frame(map.fullBox, { tilt: 0.4, margin: 1.05, offset: answersOffset(ctx, map.fullBox) });
        }
      } else {
        if (framedWorld !== w.id) {
          framedWorld = w.id;
          map.setLooks(w.entities, 'normal', 'dim');
        }
        // swoop in on the mystery state with its neighbours around it for context
        const s = map.get(target);
        const focus = s.box.clone().expandByScalar(Math.max(5, Math.sqrt(s.area) * 0.6));
        await stage.frame(focus, { tilt: 0.55, margin: 1.4, ms: 700, offset: answersOffset(ctx, focus) });
      }
      // the mystery state rises and glows
      if (grand) map.setLooks([target], 'normal', 'dim');
      void map.lift(target, 2.2, 600);
      map.squash(target, 0.3);
      map.pulse(target, '#ffffff', 100000, 60);
      sfx.whoosh();
      if (opts.dust) ctx.particles.puff(map.topOf(target, 0.5));

      const pool = grand ? ctx.pack.allCodes : [...new Set([...localPool(ctx, target), ...ctx.spec.codes])];
      const choices = shuffle([target, ...distractors(ctx, target, Math.min(5, tuning.choices - 1), pool)], ctx.rng);
      ctx.hud.prompt([h('span', {}, 'Which state is this?')]);
      void ctx.narrator.speak(lines.whichState());

      const t0 = performance.now();
      const timer = ctx.hud.startTimer(tuning.timerMs);
      const outcome = await ask(ctx, round, target, choices, timer, opts);
      const ms = performance.now() - t0;
      ctx.hud.stopTimer();
      if (outcome === 'timeout') {
        round.fail(ms);
        opts.onMiss?.();
        sfx.boop();
        flashLabel(ctx, target, `This is ${nameOf(ctx, target)}`, 'good', 1500);
        void ctx.narrator.speak(lines.thisIs(nameOf(ctx, target)));
        await wait(ctx, 1500);
      }
      stage.tweens.cancel(map.get(target).topMat);
      map.glow(target, false);
      await wait(ctx, 350);
      void map.lift(target, 0, 300);
      if (grand) map.setLook(target, 'dim');
      await wait(ctx, 250);
    }
  } finally {
    document.body.classList.remove('answers-visible');
    ctx.hud.el.querySelector('.answers')?.remove();
  }
  ctx.hud.prompt(null);
  return round;
}

/** Shift the camera so the risen state isn't hidden behind the answer buttons. */
function answersOffset(ctx: GameCtx, box: Box3) {
  const s = ctx.stage;
  const size = box.getSize(new THREE_V());
  const landscapeSide = !s.portrait && s.size.x >= 700;
  return landscapeSide ? new THREE_V(size.x * 0.28, 0, 0) : new THREE_V(0, 0, size.z * 0.32);
}

function ask(ctx: GameCtx, round: Round, target: string, choices: string[], timer: Promise<'timeout'>, opts: NameItOpts): Promise<'correct' | 'timeout'> {
  const { map, tuning, tier } = ctx;
  const panel = h('div', { class: `answers n${choices.length}`, 'data-testid': 'answers' });
  ctx.hud.el.querySelector('.answers')?.remove();
  ctx.hud.add(panel);
  let misses = 0;
  let chosen: string | null = null;
  let confirmBtn: HTMLButtonElement | null = null;
  const t0 = performance.now();

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (v: 'correct' | 'timeout') => {
      if (settled) return;
      settled = true;
      setTimeout(() => panel.remove(), v === 'correct' ? 700 : 1400);
      resolve(v);
    };
    void timer.then(() => finish('timeout'));
    untilQuit(ctx).catch((e) => { settled = true; panel.remove(); reject(e); });

    const evaluate = (code: string, btn: HTMLButtonElement) => {
      const ms = performance.now() - t0;
      if (code === target) {
        const coins = round.record(true, ms) + (opts.dust && misses === 0 ? 2 : 0);
        if (opts.dust && misses === 0) round.coins += 2;
        btn.classList.add('good');
        if (misses === 0) opts.onCorrect?.();
        ctx.hud.stopTimer();
        flashLabel(ctx, target, nameOf(ctx, target), 'good', 900);
        celebrate(ctx, target, round.combo, coins);
        if (opts.dust) ctx.particles.sparkle(map.topOf(target, 1), '#ffffff', 30);
        finish('correct');
        return;
      }
      round.record(false, ms);
      if (misses === 0) opts.onMiss?.();
      misses++;
      btn.classList.add('oops');
      btn.disabled = true;
      sfx.boop();
      // teach: show where the chosen name actually is
      const name = nameOf(ctx, code);
      flashLabel(ctx, code, `That's ${name}!`, 'oops', 1600);
      map.pulse(code, '#ffb347', 1200, 2);
      void ctx.narrator.speak(lines.say('feedback.thatsXHere', `That's ${name} over here!`));
      if (tier === 'junior' && misses === 1) {
        round.requeue();
        const right = [...panel.querySelectorAll<HTMLButtonElement>('.btn')].find((b) => b.dataset.code === target);
        setTimeout(() => {
          right?.classList.add('next');
          right?.style.setProperty('animation', 'pulse 1s infinite');
          void ctx.narrator.speak(lines.thisIs(nameOf(ctx, target)));
        }, 1400);
      } else if (tuning.hintAfterMisses != null && misses >= tuning.hintAfterMisses) {
        const right = [...panel.querySelectorAll<HTMLButtonElement>('.btn')].find((b) => b.dataset.code === target);
        right?.style.setProperty('animation', 'pulse 1s infinite');
      }
    };

    for (const code of choices) {
      const b = button(nameOf(ctx, code), () => {
        if (settled) return;
        if (tier === 'junior') {
          // read each option aloud; confirm with the ✓ button
          chosen = code;
          panel.querySelectorAll('.btn.chosen').forEach((x) => x.classList.remove('chosen'));
          b.classList.add('chosen');
          void ctx.narrator.speak(lines.name(nameOf(ctx, code)));
          if (!confirmBtn) {
            confirmBtn = button('✓ That one!', () => {
              if (!chosen || settled) return;
              const chosenBtn = [...panel.querySelectorAll<HTMLButtonElement>('.btn')].find((x) => x.dataset.code === chosen)!;
              chosenBtn.classList.remove('chosen');
              evaluate(chosen, chosenBtn);
              chosen = null;
            }, { class: 'go', style: 'grid-column:1/-1', 'data-testid': 'confirm' }) as HTMLButtonElement;
            panel.append(confirmBtn);
          }
        } else evaluate(code, b as HTMLButtonElement);
      }, { sound: 'tap', 'data-code': code });
      b.dataset.code = code;
      panel.append(b);
    }
  });
}
