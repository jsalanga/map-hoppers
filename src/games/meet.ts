/**
 * Meet: a guided tour of the region — camera swoops to each state, it pops up with a label,
 * voice line, landmark prop and fun fact, then a quick 3-question find warm-up.
 */
import * as THREE from 'three';
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { h, button } from '../ui/dom';
import { buildProp } from '../gfx/props';
import { buildPip } from '../gfx/pip';
import { disposeTree } from '../core/stage';
import { ease } from '../core/tween';
import { shuffle } from '../learning/rng';
import { TOP_Y, isOnState, type StateNode } from '../geo/mapBuilder';
import {
  Round, celebrate, flashLabel, nameOf, revealTarget, teachWrong, untilQuit, wait, waitTap, type GameCtx,
} from './common';

export function propScale(ctx: GameCtx, code: string) {
  const s = ctx.map.get(code);
  return THREE.MathUtils.clamp(Math.sqrt(s.area) * 0.3, 0.7, 2.8);
}

/** Pops a landmark prop onto a state; returns it (caller disposes). */
export function popProp(ctx: GameCtx, code: string, parent: THREE.Object3D = ctx.map.get(code).group) {
  const e = ctx.pack.byCode.get(code)!;
  const s = ctx.map.get(code);
  const prop = buildProp(e.landmark, 1);
  const k = propScale(ctx, code);
  prop.position.copy(s.anchor).sub(s.center).setY(TOP_Y);
  if (parent !== s.group) prop.position.add(s.center);
  prop.scale.setScalar(0.01);
  parent.add(prop);
  void ctx.stage.tweens.to(500, (t) => prop.scale.setScalar(Math.max(0.01, k * t)), { ease: ease.outBack });
  const spin = prop.userData.spin as THREE.Object3D | undefined;
  if (spin) {
    const off = ctx.stage.onUpdate((dt) => (spin.rotation.z += dt * 2));
    prop.userData.off = off;
  }
  return prop;
}

export function removeProp(prop: THREE.Object3D) {
  prop.userData.off?.();
  disposeTree(prop);
}

export default async function meet(ctx: GameCtx) {
  const { map, stage, spec } = ctx;
  const codes = spec.codes;
  const props: THREE.Object3D[] = [];
  map.setLooks(codes, 'dim', 'dim');
  map.setCallouts(codes.filter((c) => map.get(c).small));
  const regionBox = map.boxOf(codes);
  await stage.frame(regionBox, { tilt: 0.5, margin: 1.4, ms: 1000 });

  // Pip hops along with the tour
  const pip = buildPip();
  pip.scale.setScalar(1.2);
  stage.scene.add(pip);
  const pipOff = stage.onUpdate((_, t) => {
    pip.position.y = pip.userData.baseY + Math.abs(Math.sin(t * 3)) * 0.4;
    const tail = pip.getObjectByName('scarfTail');
    if (tail) tail.rotation.z = -0.6 + Math.sin(t * 8) * 0.25;
  });

  try {
    // ---- tour
    for (let i = 0; i < codes.length; i++) {
      ctx.check();
      const code = codes[i];
      const e = ctx.pack.byCode.get(code)!;
      const s = map.get(code);
      const box = s.box.clone().expandByScalar(Math.max(3, Math.sqrt(s.area) * 0.35));
      sfx.whoosh();
      await stage.frame(box, { tilt: 0.8, margin: 1.6, ms: 900, offset: new THREE.Vector3(0, 0, stage.portrait ? Math.sqrt(s.area) * 0.25 + 2 : 0) });
      map.setLook(code, 'normal');
      void map.lift(code, 1.0);
      map.squash(code, 0.45);
      sfx.pop();
      ctx.particles.confetti(map.topOf(code, 1.5), 30);
      const prop = popProp(ctx, code);
      props.push(prop);
      const pk = THREE.MathUtils.clamp(Math.sqrt(s.area) * 0.13, 0.9, 3);
      pip.scale.setScalar(pk);
      pip.position.copy(pipSpot(s, Math.sqrt(s.area) * 0.28 + 1.4 * pk, 1.4 * pk));
      pip.userData.baseY = TOP_Y;
      pip.lookAt(stage.camera.position.x, pip.position.y, stage.camera.position.z);
      const removeLabel = flashLabel(ctx, code, e.name, '', 0, propScale(ctx, code) * 2.3 + 0.6);

      const fact = e.facts[0];
      const card = h('div', { class: 'panel meet-card', 'data-testid': 'meet-card' },
        h('h2', {}, e.name),
        h('div', { class: 'meta' }, h('span', {}, `🏛️ Capital: ${e.capital}`), h('span', {}, `🏷️ ${e.nickname}`)),
        h('div', { class: 'facts' }, fact),
      );
      const say = () => ctx.narrator.speak(lines.meet(e.name, fact), { caption: false });
      let next!: () => void;
      const advanced = new Promise<void>((r) => (next = r));
      card.append(h('div', { class: 'row', style: 'margin-top:10px' },
        button('🔊', () => void say(), { class: 'icon', 'aria-label': 'Hear again', sound: 'tap' }),
        h('div', { class: 'spacer' }),
        h('span', { class: 'muted' }, `${i + 1} / ${codes.length}`),
        button(i === codes.length - 1 ? 'Warm-up ▶' : 'Next ▶', () => next(), { class: 'go', 'data-testid': 'meet-next' }),
      ));
      ctx.hud.add(card);
      void say();
      await Promise.race([advanced, untilQuit(ctx)]);
      ctx.narrator.stop();
      card.remove();
      removeLabel();
      void map.lift(code, 0, 300);
    }
  } finally {
    pipOff();
    disposeTree(pip);
  }

  // ---- warm-up: 3 quick finds
  ctx.hud.prompt([h('span', {}, 'Warm-up time!')]);
  void ctx.narrator.speak(lines.say('meet.warmup', 'Warm-up time! Let’s see what you remember.'));
  map.setLooks(codes, 'normal');
  await stage.frame(regionBox, { tilt: 0.45, margin: 1.35 });
  const picks = shuffle(codes, ctx.rng).slice(0, 3);
  const round = new Round(ctx, picks);
  ctx.hud.progress(picks.length);
  for (let it = round.next(); it; it = round.next()) {
    const target = it.code;
    ctx.hud.prompt([h('span', {}, 'Find ', h('b', {}, nameOf(ctx, target)), '!')]);
    void ctx.narrator.speak(lines.find(nameOf(ctx, target)));
    const t0 = performance.now();
    let misses = 0;
    for (;;) {
      const tap = await waitTap(ctx);
      if (!tap.code) continue;
      if (tap.code === target) {
        const coins = round.record(true, performance.now() - t0);
        map.glow(target, false);
        celebrate(ctx, target, round.combo, coins);
        break;
      }
      round.record(false, performance.now() - t0);
      teachWrong(ctx, tap.code);
      misses++;
      if (misses === 1) {
        await revealTarget(ctx, target, 1200);
        map.glow(target, true);
      }
    }
    await wait(ctx, 600);
  }
  ctx.hud.prompt(null);
  for (const p of props) removeProp(p);
  const res = round.result(true);
  const firstRight = res.answers.filter((a) => a.firstTry && a.correct).length;
  res.starsOverride = firstRight >= 3 ? 3 : firstRight === 2 ? 2 : 1;
  return res;
}

/**
 * Where Pip stands beside the landmark: to the right by default, but on narrow or slanted states
 * (California, Idaho...) try other directions and shorter hops so Pip never lands on a neighbour.
 */
function pipSpot(s: StateNode, dist: number, minDist: number) {
  // +z is toward the camera: prefer spots in front of the landmark so Pip isn't hidden behind it
  const angles = [0, 0.5, 1.0, Math.PI - 0.5, Math.PI, Math.PI / 2, -0.5, Math.PI + 0.5, -Math.PI / 2];
  for (const scale of [1, 0.75, 0.5]) {
    const d = Math.max(minDist, dist * scale);
    for (const a of angles) {
      const x = s.anchor.x + Math.cos(a) * d, z = s.anchor.z + Math.sin(a) * d;
      if (isOnState(s, x, z)) return new THREE.Vector3(x, s.anchor.y, z);
    }
  }
  return s.anchor.clone().add(new THREE.Vector3(dist, 0, 0));
}
