/**
 * Sky Courier: the plane auto-flies forward and steers toward the finger. Fly into the
 * glowing ring over the right state to deliver. Tapping a state (or a small state's callout chip)
 * sets course straight for its ring, and only that ring counts on the way, so tiny neighbours like
 * Rhode Island / Connecticut don't need pixel-perfect flying. Junior: tapping is the only control.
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
  // callout chips for every small state in play (review states too): big, separated tap targets
  map.setCallouts(playCodes.filter((c) => map.get(c).small));
  const box = map.boxOf(playCodes);
  // The flying area follows each delivery: just that round's drop zones, so small, bunched-up
  // states (New England, Mid-Atlantic) fill the screen instead of shrinking to a corner of the US
  // whenever a review delivery is out west.
  const area = box.clone();
  const size = area.getSize(new THREE.Vector3());
  await stage.frame(box, { tilt: 0.5, margin: 1.25 });

  const root = new THREE.Group();
  stage.scene.add(root);
  const p = ctx.app.profile!;
  const plane = buildPlane({ ...p.cosmetics.equipped, avatar: p.avatar });
  const scaleFor = (sz: THREE.Vector3) => THREE.MathUtils.clamp(Math.max(sz.x, sz.z) / 28, 0.55, 2);
  let scale = scaleFor(size);
  plane.scale.setScalar(scale);
  root.add(plane);
  const center = area.getCenter(new THREE.Vector3()).setY(ALT);
  const speedFor = (sz: THREE.Vector3) => THREE.MathUtils.clamp(Math.max(sz.x, sz.z) * 0.18, 3.5, 11) * (tier === 'ace' ? 1.2 : 1);
  const fly = {
    pos: center.clone(),
    heading: 0,
    speed: speedFor(size),
    slowUntil: 0,
    steer: null as THREE.Vector3 | null,
    auto: null as THREE.Vector3 | null,
    /**
     * Circling, waiting for the player: true at the start of each delivery until the first touch.
     * Nothing can be delivered while circling, so reading the prompt never costs a wrong answer.
     */
    idle: true,
    /** ring the plane is locked onto after a tap; while set, other rings are ignored */
    lock: null as string | null,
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
      const sz = area.getSize(new THREE.Vector3());
      c.position.set(area.min.x + ctx.rng() * sz.x, ALT, area.min.z + ctx.rng() * sz.z);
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
      const k = (1 + Math.sin(t * 5) * 0.06) * (r.code === fly.lock ? 1.25 : 1);
      r.mesh.scale.set(k, 1, k);
    }
    for (const s of storms) {
      s.position.addScaledVector(s.userData.vel, dt);
      if (s.position.x < area.min.x || s.position.x > area.max.x) s.userData.vel.x *= -1;
      if (s.position.z < area.min.z || s.position.z > area.max.z) s.userData.vel.z *= -1;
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
    else if (fly.idle) desired = fly.heading + 0.9; // gentle holding circle
    if (fly.pos.x < area.min.x - pad || fly.pos.x > area.max.x + pad || fly.pos.z < area.min.z - pad || fly.pos.z > area.max.z + pad) {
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
      if (fly.idle || (fly.lock && r.code !== fly.lock)) continue;
      if (ringHit && r.active && d < r.r * 0.9) {
        ringHit(r.code);
        break;
      }
    }
  });

  // finger steering (non-junior): press on a state to fly to it, or drag to steer freely
  const canvas = stage.canvas;
  let steerId = -1;
  let downAt: { x: number; y: number } | null = null;
  const sDown = (e: PointerEvent) => {
    if (tier === 'junior' || !e.isPrimary) return;
    fly.idle = false;
    steerId = e.pointerId;
    downAt = { x: e.clientX, y: e.clientY };
    if (!lockOnto(e.clientX, e.clientY)) sMove(e);
  };
  const sMove = (e: PointerEvent) => {
    if (e.pointerId !== steerId) return;
    if (fly.lock && downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 24) return;
    // dragging away from a tapped state switches back to free steering
    if (fly.lock) unlock();
    fly.idle = false;
    fly.steer = stage.groundPoint(e.clientX, e.clientY, ALT);
  };
  const sUp = (e: PointerEvent) => { if (e.pointerId === steerId) { steerId = -1; downAt = null; fly.steer = null; } };
  canvas.addEventListener('pointerdown', sDown);
  window.addEventListener('pointermove', sMove);
  window.addEventListener('pointerup', sUp);
  window.addEventListener('pointercancel', sUp);

  /** Set course for the ring of the state under the finger (enlarged hit areas + callout chips). */
  function lockOnto(x: number, y: number) {
    const live = new Set(rings.filter((r) => r.active).map((r) => r.code));
    const code = map.pick(x, y, live);
    const ring = code ? rings.find((r) => r.code === code && r.active) : undefined;
    if (!ring) return false;
    fly.auto = ring.pos.clone().setY(ALT);
    fly.lock = ring.code;
    fly.steer = null;
    fly.idle = false;
    ring.armed = true; // a tap is a clear choice, even if the plane is already over it
    sfx.select();
    return true;
  }
  function unlock() {
    fly.auto = null;
    fly.lock = null;
  }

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
      // decoys come from the target's own neighbourhood, so a review delivery out west doesn't
      // stretch the flying area across the whole country
      const want = Math.min(4, tuning.choices - 1);
      let pool = localPool(ctx, target);
      if (pool.length - 1 < want) pool = [...new Set([...pool, ...ctx.spec.codes])];
      const choices = shuffle([target, ...distractors(ctx, target, want, pool)], ctx.rng);
      map.setLooks([...playCodes, ...choices], 'normal', 'dim');
      clearRings();
      await flyArea(choices);
      rings = choices.map(makeRing);
      if (coins.length < 4) spawnCoins(3);
      ctx.hud.prompt([h('span', {}, `Deliver the ${emoji} to `, h('b', {}, nameOf(ctx, target)), '!')]);
      void ctx.narrator.speak(lines.deliver(item, nameOf(ctx, target)));
      sfx.select();
      fly.paused = false;
      fly.idle = true;
      unlock();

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
          if (r) { flyTo(r.pos); fly.lock = r.code; fly.idle = false; }
          flashLabel(ctx, target, `This is ${nameOf(ctx, target)}`, 'good', 1600);
          map.pulse(target, '#ffffff', 1500, 3);
          void ctx.narrator.speak(lines.thisIs(nameOf(ctx, target)));
          await wait(ctx, 1600);
          break;
        }
        const code = res as string;
        unlock();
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
          // turn around and circle until the player picks again: a wrong answer must never
          // drift into a second one on its own
          fly.heading += Math.PI;
          fly.idle = true;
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
    window.removeEventListener('pointercancel', sUp);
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
      if (lockOnto(tap.x, tap.y)) return null;
      if (tap.code) {
        // a state with no ring: fly there anyway so the wrong choice gets its "Hmm, this is X!"
        const ring = makeRingTemp(tap.code);
        fly.auto = ring.pos.clone().setY(ALT);
        fly.lock = ring.code;
        fly.idle = false;
        ring.armed = true;
        sfx.select();
      }
      return null;
    });
  }
  /** Re-frame the camera on this round's drop zones; hop the plane over if it's far away. */
  async function flyArea(codes: string[]) {
    const next = map.boxOf(codes);
    const sz = next.getSize(new THREE.Vector3());
    // never zoom in tighter than ~16 units, or a single small state would fill the screen
    const grow = Math.max(0, 16 - Math.max(sz.x, sz.z)) / 2;
    next.expandByVector(new THREE.Vector3(grow + 2, 0, grow + 2));
    area.copy(next);
    area.getSize(sz);
    area.getCenter(center).setY(ALT);
    scale = scaleFor(sz);
    fly.speed = speedFor(sz);
    // coins and storms that are now off the map move into the new area
    for (let i = coins.length - 1; i >= 0; i--) {
      if (!area.containsPoint(coins[i].position.clone().setY(area.min.y))) { root.remove(coins[i]); coins.splice(i, 1); }
    }
    for (const c of coins) c.scale.setScalar(scale);
    for (const st of storms) {
      st.scale.setScalar(scale * 0.9);
      if (!area.containsPoint(st.position.clone().setY(area.min.y))) st.position.set(area.min.x + ctx.rng() * sz.x, ALT + 0.4, area.min.z + ctx.rng() * sz.z);
    }
    const inside = fly.pos.x > area.min.x - 2 && fly.pos.x < area.max.x + 2 && fly.pos.z > area.min.z - 2 && fly.pos.z < area.max.z + 2;
    const framing = stage.frame(area, { tilt: 0.5, margin: 1.15, ms: 700 });
    if (inside) {
      void stage.tweens.to(400, (k) => plane.scale.setScalar(plane.scale.x + (scale - plane.scale.x) * k));
    } else {
      // hop: shrink away here, pop back in at the south edge of the new area, nose pointing north
      sfx.whoosh();
      ctx.particles.puff(plane.position.clone(), '#ffffff', 10);
      const s0 = plane.scale.x;
      await stage.tweens.to(250, (k) => plane.scale.setScalar(s0 * (1 - k) + 0.01));
      fly.pos.set(center.x, ALT, area.max.z - 1);
      fly.heading = Math.PI;
      fly.bank = 0;
      plane.position.copy(fly.pos);
      plane.rotation.set(0, fly.heading, 0);
      await stage.tweens.to(300, (k) => plane.scale.setScalar(0.01 + (scale - 0.01) * k), { ease: ease.outBack });
      ctx.particles.puff(plane.position.clone(), '#ffffff', 10);
    }
    await framing;
    plane.scale.setScalar(scale);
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
