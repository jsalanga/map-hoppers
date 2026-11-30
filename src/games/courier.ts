/**
 * Sky Courier: the plane auto-flies forward and steers toward the finger. Fly into the
 * glowing ring over the right state to deliver. Junior: tap a state to set course.
 */
import * as THREE from 'three';
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { h } from '../ui/dom';
import { shuffle, pick } from '../learning/rng';
import { toon } from '../gfx/toon';
import { buildPlane, TRAILS } from '../gfx/pip';
import { makeCloudGeometry } from '../gfx/environment';
import { disposeTree } from '../core/stage';
import { ease } from '../core/tween';
import { TOP_Y } from '../geo/mapBuilder';
import {
  Round, buildItems, celebrate, distractors, flashLabel, localPool, nameOf, untilQuit, wait, waitTap, type GameCtx,
} from './common';

const ITEMS: [string, string][] = [['🍕', 'pizza'], ['📦', 'package'], ['🎁', 'present'], ['🍦', 'ice cream'], ['🧸', 'teddy bear'], ['🎈', 'balloons'], ['💌', 'letter'], ['🍪', 'cookies']];
const ALT = TOP_Y + 3.2;

/**
 * `armed` rings count when the plane flies into them. A ring the plane is already inside (it appeared
 * under the plane, or the plane just landed there) stays unarmed until the plane has flown out of it,
 * so a new delivery never counts by itself (e.g. Washington right after delivering to Oregon).
 */
interface Ring { code: string; mesh: THREE.Group; r: number; pos: THREE.Vector3; active: boolean; armed: boolean }

export default async function courier(ctx: GameCtx) {
  const { map, stage, tuning, tier } = ctx;
  const { items, review } = buildItems(ctx);
  const round = new Round(ctx, items, review);
  ctx.hud.progress(items.length);
  ctx.hud.streak();

  const playCodes = [...new Set([...ctx.spec.codes, ...items])];
  map.setLooks(playCodes, 'normal', 'dim');
  map.setCallouts(playCodes.filter((c) => map.get(c).small && ctx.spec.codes.includes(c)));
  const box = map.boxOf(playCodes);
  const size = box.getSize(new THREE.Vector3());
  await stage.frame(box, { tilt: 0.5, margin: 1.25 });

  const root = new THREE.Group();
  stage.scene.add(root);
  const p = ctx.app.profile!;
  const plane = buildPlane({ ...p.cosmetics.equipped, avatar: p.avatar });
  const scale = THREE.MathUtils.clamp(Math.max(size.x, size.z) / 28, 0.7, 2);
  plane.scale.setScalar(scale);
  root.add(plane);
  const center = box.getCenter(new THREE.Vector3()).setY(ALT);
  const fly = {
    pos: center.clone(),
    heading: 0,
    speed: THREE.MathUtils.clamp(Math.max(size.x, size.z) * 0.18, 4.5, 11) * (tier === 'ace' ? 1.2 : 1),
    slowUntil: 0,
    steer: null as THREE.Vector3 | null,
    auto: null as THREE.Vector3 | null,
    paused: true,
    bank: 0,
  };
  plane.position.copy(fly.pos);

  // coins + storm clouds
  const coinGeom = new THREE.CylinderGeometry(0.45, 0.45, 0.12, 16).rotateX(Math.PI / 2);
  const coinMat = toon('#ffcc33');
  const coins: THREE.Mesh[] = [];
  const spawnCoins = (n: number) => {
    for (let i = 0; i < n; i++) {
      const c = new THREE.Mesh(coinGeom, coinMat);
      c.userData.keep = true;
      c.position.set(box.min.x + ctx.rng() * size.x, ALT, box.min.z + ctx.rng() * size.z);
      c.scale.setScalar(scale);
      root.add(c);
      coins.push(c);
    }
  };
  spawnCoins(8);
  const cloudGeom = makeCloudGeometry();
  const storms: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const c = new THREE.Mesh(cloudGeom, toon('#7c7a8f'));
    c.userData.keep = true;
    c.scale.setScalar(scale * 0.9);
    c.position.set(box.min.x + ctx.rng() * size.x, ALT + 0.4, box.min.z + ctx.rng() * size.z);
    c.userData.vel = new THREE.Vector3(ctx.rng() - 0.5, 0, ctx.rng() - 0.5).normalize().multiplyScalar(1.5);
    root.add(c);
    storms.push(c);
  }

  let rings: Ring[] = [];
  let ringHit: ((code: string) => void) | null = null;
  const trail = TRAILS[p.cosmetics.equipped.trail] ?? [];
  let trailT = 0;
  let engineT = 0;

  const off = stage.onUpdate((dt, t) => {
    // spin coins, drift clouds, pulse rings
    for (const c of coins) c.rotation.y += dt * 3;
    for (const r of rings) {
      r.mesh.rotation.y += dt * 0.8;
      const k = 1 + Math.sin(t * 5) * 0.06;
      r.mesh.scale.set(k, 1, k);
    }
    for (const s of storms) {
      s.position.addScaledVector(s.userData.vel, dt);
      if (s.position.x < box.min.x || s.position.x > box.max.x) s.userData.vel.x *= -1;
      if (s.position.z < box.min.z || s.position.z > box.max.z) s.userData.vel.z *= -1;
    }
    const prop = plane.userData.prop as THREE.Object3D;
    if (prop) prop.rotation.z += dt * 35;
    if (fly.paused) {
      plane.position.y = fly.pos.y + Math.sin(t * 3) * 0.15;
      return;
    }
    // steering
    const goal = fly.auto ?? fly.steer;
    let desired = fly.heading;
    const pad = 3;
    if (goal) desired = Math.atan2(goal.x - fly.pos.x, goal.z - fly.pos.z);
    if (fly.pos.x < box.min.x - pad || fly.pos.x > box.max.x + pad || fly.pos.z < box.min.z - pad || fly.pos.z > box.max.z + pad) {
      desired = Math.atan2(center.x - fly.pos.x, center.z - fly.pos.z);
    }
    let diff = desired - fly.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = 2.6 * dt;
    const turn = THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
    fly.heading += turn;
    fly.bank += (-(turn / dt) * 0.25 - fly.bank) * Math.min(1, dt * 6);
    const slow = performance.now() < fly.slowUntil ? 0.4 : 1;
    let speed = fly.speed * slow;
    if (fly.auto && fly.pos.distanceTo(fly.auto) < 2) speed *= 0.5;
    fly.pos.x += Math.sin(fly.heading) * speed * dt;
    fly.pos.z += Math.cos(fly.heading) * speed * dt;
    plane.position.set(fly.pos.x, fly.pos.y + Math.sin(t * 3) * 0.12, fly.pos.z);
    plane.rotation.set(0, fly.heading, THREE.MathUtils.clamp(fly.bank, -0.7, 0.7));

    engineT += dt;
    if (engineT > 0.25) { engineT = 0; sfx.engine(); }
    if (trail.length && !stage.reducedMotion) {
      trailT += dt;
      if (trailT > 0.07) {
        trailT = 0;
        const back = new THREE.Vector3(-Math.sin(fly.heading), 0, -Math.cos(fly.heading)).multiplyScalar(1.4 * scale).add(plane.position);
        ctx.particles.sparkle(back, pick(trail, ctx.rng), 2);
      }
    }
    // coins
    for (let i = coins.length - 1; i >= 0; i--) {
      if (coins[i].position.distanceTo(plane.position) < 1.6 * scale) {
        ctx.particles.sparkle(coins[i].position, '#ffcc33', 10);
        sfx.coin();
        root.remove(coins[i]);
        coins.splice(i, 1);
        round.coins += 1;
        ctx.pins.float('+1 🪙', plane.position.clone(), 'good');
      }
    }
    // storm clouds slow you down (no damage)
    for (const s of storms) {
      if (s.position.distanceTo(plane.position) < 2.4 * scale && performance.now() > fly.slowUntil) {
        fly.slowUntil = performance.now() + 1300;
        sfx.wobble();
        stage.shake(0.25);
        ctx.particles.puff(plane.position.clone(), '#9d98a8', 8);
        ctx.pins.float('Bumpy!', plane.position.clone(), 'oops');
      }
    }
    // landing rings
    for (const r of rings) {
      const d = Math.hypot(r.pos.x - fly.pos.x, r.pos.z - fly.pos.z);
      if (!r.armed) {
        if (d > r.r * 1.15) r.armed = true;
        continue;
      }
      if (ringHit && r.active && d < r.r * 0.9) {
        ringHit(r.code);
        break;
      }
    }
  });

  // finger steering (non-junior)
  const canvas = stage.canvas;
  let steerId = -1;
  const sDown = (e: PointerEvent) => { if (tier !== 'junior') { steerId = e.pointerId; sMove(e); } };
  const sMove = (e: PointerEvent) => { if (e.pointerId === steerId) fly.steer = stage.groundPoint(e.clientX, e.clientY, ALT); };
  const sUp = (e: PointerEvent) => { if (e.pointerId === steerId) { steerId = -1; fly.steer = null; } };
  canvas.addEventListener('pointerdown', sDown);
  window.addEventListener('pointermove', sMove);
  window.addEventListener('pointerup', sUp);

  const clearRings = () => {
    for (const r of rings) disposeTree(r.mesh);
    rings = [];
  };
  const makeRing = (code: string): Ring => {
    const s = map.get(code);
    const r = THREE.MathUtils.clamp(Math.sqrt(s.area) * 0.32, 1.3, 3.2) * Math.max(1, scale * 0.8);
    const g = new THREE.Group();
    const torus = new THREE.Mesh(new THREE.TorusGeometry(r, 0.2 * scale, 8, 32).rotateX(Math.PI / 2), new THREE.MeshToonMaterial({ color: '#fff6b0', emissive: new THREE.Color('#ffcc33').multiplyScalar(0.5) }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.95, ALT - TOP_Y, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#fff6b0', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = -(ALT - TOP_Y) / 2;
    g.add(torus, beam);
    const pos = s.anchor.clone().setY(ALT - 0.6);
    g.position.copy(pos);
    root.add(g);
    return { code, mesh: g, r, pos, active: true, armed: false };
  };

  try {
    for (let it = round.next(); it; it = round.next()) {
      ctx.check();
      const target = it.code;
      const [emoji, item] = pick(ITEMS, ctx.rng);
      const pool = [...new Set([...localPool(ctx, target), ...ctx.spec.codes])].filter((c) => playCodes.includes(c));
      const choices = shuffle([target, ...distractors(ctx, target, Math.min(4, tuning.choices - 1), pool)], ctx.rng);
      clearRings();
      rings = choices.map(makeRing);
      if (coins.length < 4) spawnCoins(3);
      ctx.hud.prompt([h('span', {}, `Deliver the ${emoji} to `, h('b', {}, nameOf(ctx, target)), '!')]);
      void ctx.narrator.speak(lines.deliver(item, nameOf(ctx, target)));
      sfx.select();
      fly.paused = false;
      fly.auto = null;

      const t0 = performance.now();
      const timer = ctx.hud.startTimer(tuning.timerMs ? tuning.timerMs * 2.5 : null);
      let done = false;
      let misses = 0;
      while (!done) {
        const landing = new Promise<string>((resolve) => (ringHit = resolve));
        let res: string | null = null;
        while (res === null) {
          const stop = new AbortController();
          const contenders: Promise<string | null>[] = [landing, timer, untilQuit(ctx)];
          if (tier === 'junior') contenders.push(juniorTap(stop.signal));
          res = await Promise.race(contenders);
          stop.abort();
        }
        ringHit = null;
        const ms = performance.now() - t0;
        if (res === 'timeout') {
          round.fail(ms);
          sfx.boop();
          const r = rings.find((x) => x.code === target);
          if (r) flyTo(r.pos);
          flashLabel(ctx, target, `This is ${nameOf(ctx, target)}`, 'good', 1600);
          map.pulse(target, '#ffffff', 1500, 3);
          void ctx.narrator.speak(lines.thisIs(nameOf(ctx, target)));
          await wait(ctx, 1600);
          break;
        }
        const code = res as string;
        fly.auto = null;
        if (code === target) {
          const c = round.record(true, ms);
          ctx.hud.stopTimer();
          await landAnim(code, true);
          celebrate(ctx, code, round.combo, c);
          ctx.pins.float(emoji, map.topOf(code, 2), 'good');
          done = true;
        } else {
          round.record(false, ms);
          misses++;
          const ring = rings.find((r) => r.code === code);
          if (ring) { ring.active = false; ring.mesh.visible = false; }
          await landAnim(code, false);
          const name = nameOf(ctx, code);
          flashLabel(ctx, code, `Hmm, this is ${name}!`, 'oops', 1800);
          map.pulse(code, '#ffb347', 1000, 2);
          void ctx.narrator.speak(lines.hmmX(name));
          sfx.boop();
          // turn around
          fly.heading += Math.PI;
          if (tier === 'junior' && misses === 1) {
            round.requeue();
            const tr = rings.find((r) => r.code === target);
            if (tr) { tr.mesh.scale.setScalar(1.3); map.pulse(target, '#ffffff', 2500, 4); }
            flashLabel(ctx, target, nameOf(ctx, target), 'good', 2500);
          } else if (tuning.hintAfterMisses != null && misses >= tuning.hintAfterMisses) {
            map.pulse(target, '#ffffff', 2500, 4);
          }
        }
      }
      fly.paused = true;
      ctx.hud.stopTimer();
      await wait(ctx, 400);
    }
  } finally {
    off();
    canvas.removeEventListener('pointerdown', sDown);
    window.removeEventListener('pointermove', sMove);
    window.removeEventListener('pointerup', sUp);
    clearRings();
    disposeTree(root);
    cloudGeom.dispose();
    coinGeom.dispose();
  }
  ctx.hud.prompt(null);
  return round.result(true);

  // ---- helpers (hoisted)
  function makeRingTemp(code: string): Ring {
    const r = makeRing(code);
    r.mesh.visible = false;
    rings.push(r);
    return r;
  }
  function juniorTap(signal: AbortSignal): Promise<null> {
    return waitTap(ctx, undefined, signal).then((tap) => {
      if (tap.code) {
        const ring = rings.find((r) => r.code === tap.code && r.active) ?? makeRingTemp(tap.code);
        fly.auto = ring.pos.clone().setY(ALT);
        ring.armed = true; // tapping a state is a clear choice, even if the plane is already over it
        sfx.select();
      }
      return null;
    });
  }
  function flyTo(pos: THREE.Vector3) {
    fly.auto = pos.clone().setY(ALT);
  }
  async function landAnim(code: string, good: boolean) {
    fly.paused = true;
    const s = map.get(code);
    const to = s.anchor.clone().setY(TOP_Y + 0.8 * scale);
    const from = plane.position.clone();
    sfx.swoosh();
    await stage.tweens.to(450, (k) => plane.position.lerpVectors(from, to, k), { ease: ease.inOutQuad });
    if (good) {
      // the package drops
      const pkg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), toon('#c98a4a'));
      pkg.position.copy(to);
      root.add(pkg);
      await stage.tweens.to(250, (k) => (pkg.position.y = to.y - k * 0.8 * scale), { ease: ease.outBounce });
      sfx.snap();
      setTimeout(() => disposeTree(pkg), 1200);
    } else {
      map.squash(code, 0.2);
      stage.shake(0.2);
    }
    await stage.tweens.to(400, (k) => plane.position.lerpVectors(to, from.clone().setY(ALT), k), { ease: ease.outBack });
    fly.pos.copy(plane.position).setY(ALT);
    // the plane is back over this spot: no ring counts until it flies out and back in
    for (const r of rings) r.armed = false;
    fly.paused = false;
  }
}
