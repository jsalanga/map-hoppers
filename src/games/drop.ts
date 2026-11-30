/**
 * State Drop: drag chunky state pieces into their slots on a tabletop diorama.
 * Magnet snap with a thunk, squash & stretch, confetti, and a landmark pop-up.
 */
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { h, button } from '../ui/dom';
import { ease } from '../core/tween';
import { shuffle } from '../learning/rng';
import { reviewCount } from '../learning/reviewMix';
import { rankForReview } from '../learning/reviewMix';
import { toonGradient } from '../gfx/toon';
import { TOP_Y } from '../geo/mapBuilder';
import { popProp } from './meet';
import { Round, celebrate, flashLabel, nameOf, untilQuit, wait, type GameCtx } from './common';

export type HintLevel = 'labels' | 'outlines' | 'none';

export interface DropOpts {
  hints: HintLevel;
  rotate: boolean;
  review: boolean;
}

export function dropOptsForTier(tier: string, boss = false): DropOpts {
  const order: HintLevel[] = ['labels', 'outlines', 'none'];
  const base = tier === 'junior' ? 0 : tier === 'explorer' ? 1 : 2;
  const i = Math.min(2, base + (boss ? 1 : 0));
  return { hints: order[i], rotate: tier === 'ace', review: true };
}

const PIECE_Y = 4;

export default async function drop(ctx: GameCtx) {
  return (await runDrop(ctx, dropOptsForTier(ctx.tier))).result(true);
}

export async function runDrop(ctx: GameCtx, opts: DropOpts, hooks: { onCorrect?: () => void; onMiss?: () => void } = {}) {
  const { map, stage, spec } = ctx;
  const region = spec.codes;

  // review pieces: earlier-world states that border this region
  let reviewPieces: string[] = [];
  if (opts.review && spec.reviewPool.length) {
    const pool = new Set(spec.reviewPool);
    const adjacent = [...new Set(region.flatMap((c) => ctx.pack.geo.neighbors[c] ?? []))].filter((c) => pool.has(c));
    const n = Math.min(adjacent.length, reviewCount(region.length + adjacent.length, adjacent.length));
    reviewPieces = rankForReview(adjacent, ctx.app.profile!.srs, ctx.app.clock(), ctx.rng).slice(0, n);
  }
  const pieces = shuffle([...region, ...reviewPieces], ctx.rng);
  const board = new Set(pieces);
  const round = new Round(ctx, pieces, new Set(reviewPieces));
  ctx.hud.progress(pieces.length);
  ctx.hud.streak();

  // board: everything else is dimmed context, our pieces start hidden with empty slots
  map.setLooks([], 'normal', 'dim');
  for (const c of pieces) map.setLook(c, 'hidden');
  map.setCallouts(null);
  const box = map.boxOf(pieces);
  // leave the bottom of the screen free for the tray where new pieces land
  await stage.frame(box, { tilt: 0.5, margin: 1.25, insets: { bottom: stage.size.y * (stage.portrait ? 0.27 : 0.2) } });

  const slots = new Map<string, { group: THREE.Group; mat: THREE.MeshToonMaterial; label?: () => void }>();
  const slotRoot = new THREE.Group();
  stage.scene.add(slotRoot);
  for (const c of pieces) {
    const s = map.get(c);
    const g = new THREE.Group();
    g.position.copy(s.center);
    g.scale.y = 0.22;
    const mat = new THREE.MeshToonMaterial({ color: '#f4efe6', gradientMap: toonGradient() });
    const m = new THREE.Mesh(s.mesh.geometry, mat);
    m.userData.keep = true;
    m.receiveShadow = true;
    m.visible = opts.hints !== 'none';
    g.add(m);
    if (opts.hints !== 'none') {
      const ol = new LineSegments2(s.outline.geometry, map.outlineMat);
      ol.userData.keep = true;
      g.add(ol);
    }
    slotRoot.add(g);
    const entry: { group: THREE.Group; mat: THREE.MeshToonMaterial; label?: () => void } = { group: g, mat };
    if (opts.hints === 'labels') {
      const el = h('div', { class: 'label3d plain' }, nameOf(ctx, c));
      entry.label = ctx.pins.add(el, s.anchor.clone().setY(1), 0);
    }
    slots.set(c, entry);
  }

  let rotBtn: HTMLElement | null = null;
  let current: string | null = null;
  if (opts.rotate) {
    rotBtn = ctx.hud.add(button('⟳', () => {
      if (!current) return;
      const g = map.get(current).group;
      const to = g.rotation.y + Math.PI / 4;
      sfx.tap();
      void stage.tweens.to(160, (k) => (g.rotation.y = to - Math.PI / 4 + (Math.PI / 4) * k), { ease: ease.outBack });
    }, { class: 'icon huge rotate-btn pe', 'aria-label': 'Rotate piece', sound: 'none' }));
  }

  const tierBase = ctx.tier === 'junior' ? 3.2 : ctx.tier === 'explorer' ? 2.3 : 1.7;

  try {
    for (let it = round.next(); it; it = round.next()) {
      ctx.check();
      const code = it.code;
      current = code;
      const s = map.get(code);
      const snapR = THREE.MathUtils.clamp(Math.sqrt(s.area) * 0.45, 1.1, tierBase);
      ctx.hud.prompt([h('span', {}, 'Put ', h('b', {}, nameOf(ctx, code)), ' in its spot!')]);
      void ctx.narrator.speak(lines.place(nameOf(ctx, code)));

      // drop the piece into the tray area from above
      const tray = trayPoint(ctx, board, code);
      map.setLook(code, 'normal');
      s.group.position.set(tray.x - (s.anchor.x - s.center.x), 22, tray.z - (s.anchor.z - s.center.z));
      s.group.rotation.y = opts.rotate ? (Math.floor(ctx.rng() * 6) + 1) * (Math.PI / 4) : 0;
      const home = s.group.position.clone().setY(PIECE_Y);
      sfx.whoosh();
      await Promise.race([stage.tweens.to(650, (k) => (s.group.position.y = 22 + (PIECE_Y - 22) * k), { ease: ease.outBounce }), untilQuit(ctx)]);
      map.squash(code, 0.3);
      let removeTag = () => {};
      if (opts.hints === 'labels') removeTag = flashLabel(ctx, code, nameOf(ctx, code), '', 0);

      const t0 = performance.now();
      let misses = 0;
      for (;;) {
        const r = await dragPiece(ctx, code);
        const p = s.group.position;
        // Judge where the piece *looks* like it is: the hovering piece seen through the tilted
        // camera sits over a different spot than the one straight below it.
        const at = r === 'dropped' ? landingSpot(ctx, code) : p.clone();
        const dist = Math.hypot(at.x - s.center.x, at.z - s.center.z);
        const rotOk = !opts.rotate || Math.abs(wrapAngle(s.group.rotation.y)) < 0.2;
        if (r === 'dropped' && dist < snapR && rotOk) {
          // snap!
          removeTag();
          const from = p.clone();
          await stage.tweens.to(180, (k) => p.lerpVectors(from, s.center, k), { ease: ease.inQuad });
          s.group.rotation.y = 0;
          sfx.snap();
          map.squash(code, 0.5);
          stage.shake(0.5);
          const coins = round.record(true, performance.now() - t0);
          if (misses === 0) hooks.onCorrect?.();
          celebrate(ctx, code, round.combo, coins);
          slots.get(code)!.group.visible = false;
          slots.get(code)!.label?.();
          popProp(ctx, code);
          break;
        }
        // where did it land? (only count a miss if it was dropped onto the board)
        let nearest: string | null = null, nd = Infinity;
        for (const c of board) {
          const sc = map.get(c).center;
          const d = Math.hypot(at.x - sc.x, at.z - sc.z);
          if (d < nd) { nd = d; nearest = c; }
        }
        const onBoard = r === 'dropped' && (dist < snapR * 1.6 || (nearest != null && nd < 3.5 && map.boxOf([nearest]).expandByScalar(1).containsPoint(at.clone().setY(1))));
        if (onBoard) {
          round.record(false, performance.now() - t0);
          if (misses === 0) hooks.onMiss?.();
          misses++;
          sfx.wobble();
          if (dist < snapR && !rotOk) {
            flashLabel(ctx, code, 'Turn it to fit! ⟳', 'oops', 1500);
            rotBtn?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 500, iterations: 2 });
          } else if (nearest && nearest !== code) {
            const el = h('div', { class: 'label3d oops' }, `That's ${nameOf(ctx, nearest)}'s spot!`);
            const rm = ctx.pins.add(el, map.get(nearest).anchor.clone().setY(1.2));
            setTimeout(rm, 1600);
            void ctx.narrator.speak(lines.say('drop.wrongSpot', `That's ${nameOf(ctx, nearest)}'s spot!`));
          }
          // hint: placed neighbours glow; junior also sees the target slot glow (errorless)
          for (const n of ctx.pack.geo.neighbors[code] ?? []) {
            if (!board.has(n) || map.get(n).look === 'normal') map.pulse(n, '#fff6b0', 1400, 2);
          }
          if (ctx.tier === 'junior' || misses >= 2) glowSlot(ctx, slots.get(code)!);
        }
        // wobble and float back to the tray (a tap or cancelled touch just slides back, no penalty)
        if (r === 'dropped' || p.distanceTo(home) > 0.5) await wobbleBack(ctx, code, home);
      }
      await wait(ctx, 350);
    }
  } finally {
    current = null;
    rotBtn?.remove();
    for (const sl of slots.values()) { sl.label?.(); sl.mat.dispose(); }
    slotRoot.removeFromParent();
  }
  ctx.hud.prompt(null);
  return round;
}

function wrapAngle(a: number) {
  a = a % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** A free spot on the table where new pieces wait: the candidate farthest from every slot on screen. */
function trayPoint(ctx: GameCtx, board: Iterable<string>, code: string) {
  const { stage, map } = ctx;
  const W = stage.size.x, H = stage.size.y;
  const cands = stage.portrait
    ? [[0.5, 0.84], [0.3, 0.84], [0.7, 0.84], [0.5, 0.78]]
    : [[0.8, 0.82], [0.2, 0.82], [0.5, 0.84], [0.88, 0.5], [0.12, 0.5]];
  const slots = [...board].map((c) => stage.toScreen(map.get(c).center));
  let best = cands[0], bd = -1;
  for (const c of cands) {
    const x = c[0] * W, y = c[1] * H;
    const d = Math.min(...slots.map((p) => Math.hypot(p.x - x, p.y - y)));
    if (d > bd) { bd = d; best = c; }
  }
  return stage.groundPoint(best[0] * W, best[1] * H, PIECE_Y) ?? stage.target.clone();
}

function glowSlot(ctx: GameCtx, slot: { mat: THREE.MeshToonMaterial; group: THREE.Group }) {
  slot.group.children[0].visible = true;
  void ctx.stage.tweens.to(1800, (k) => slot.mat.emissive.set('#ffe14d').multiplyScalar(Math.abs(Math.sin(k * Math.PI * 4)) * 0.6), { owner: slot.mat })
    .then(() => slot.mat.emissive.setRGB(0, 0, 0));
}

async function wobbleBack(ctx: GameCtx, code: string, home: THREE.Vector3) {
  const g = ctx.map.get(code).group;
  const from = g.position.clone();
  const rot0 = g.rotation.z;
  await ctx.stage.tweens.to(650, (k) => {
    g.position.lerpVectors(from, home, k);
    g.position.y = from.y + (home.y - from.y) * k + Math.sin(k * Math.PI) * 2;
    g.rotation.z = rot0 + Math.sin(k * Math.PI * 6) * 0.15 * (1 - k);
  }, { ease: ease.inOutCubic });
  g.rotation.z = 0;
}

/**
 * The ground point the hovering piece appears to sit over: cast the camera ray through the
 * piece's top face down to the slots' top face. Returns the matching group position at slot level.
 */
function landingSpot(ctx: GameCtx, code: string) {
  const { stage, map } = ctx;
  const s = map.get(code);
  const g = s.group.position;
  const pieceTop = new THREE.Vector3(g.x, g.y + TOP_Y, g.z);
  const slotTopY = s.center.y + TOP_Y * 0.22;
  const dir = pieceTop.clone().sub(stage.camera.position);
  if (Math.abs(dir.y) < 1e-6) return g.clone();
  const k = (slotTopY - stage.camera.position.y) / dir.y;
  const hit = stage.camera.position.clone().addScaledVector(dir, k);
  return hit.setY(s.center.y);
}

/** Pixels a finger may wander and still count as a tap, not a drag. */
const TAP_SLOP = 12;

/**
 * Drag the piece with a finger/mouse. Resolves 'dropped' when released after a real drag, or
 * 'cancel' for a tap, a cancelled touch (iOS gesture takeover) or a lost pointer: those never score.
 */
function dragPiece(ctx: GameCtx, code: string): Promise<'dropped' | 'cancel'> {
  const { stage, map } = ctx;
  const s = map.get(code);
  const canvas = stage.canvas;
  return new Promise<'dropped' | 'cancel'>((resolve, reject) => {
    let dragging = false;
    let pid = -1;
    let startX = 0, startY = 0, travelled = 0;
    const offset = new THREE.Vector3();
    const anchorOff = s.anchor.clone().sub(s.center);
    const down = (e: PointerEvent) => {
      if (dragging || !e.isPrimary) return;
      const gp = stage.groundPoint(e.clientX, e.clientY, PIECE_Y);
      if (!gp) return;
      dragging = true;
      pid = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      travelled = 0;
      canvas.setPointerCapture?.(e.pointerId);
      // grab where touched if near the piece; otherwise the piece jumps to the finger
      const pieceAnchor = s.group.position.clone().add(anchorOff);
      const R = Math.max(3, Math.sqrt(s.area) * 0.6);
      const near = pieceAnchor.distanceTo(gp) < R || s.group.position.distanceTo(gp) < R || !!stage.pick(e.clientX, e.clientY, [s.mesh]);
      offset.copy(near ? s.group.position.clone().sub(gp) : anchorOff.clone().negate().add(new THREE.Vector3(0, 0, -1.5)));
      offset.y = 0;
      sfx.tap();
      move(e);
    };
    const move = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return;
      travelled = Math.max(travelled, Math.hypot(e.clientX - startX, e.clientY - startY));
      const gp = stage.groundPoint(e.clientX, e.clientY, PIECE_Y);
      if (!gp) return;
      s.group.position.set(gp.x + offset.x, PIECE_Y, gp.z + offset.z);
    };
    const up = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return;
      move(e); // land exactly where the finger lifted
      dragging = false;
      cleanup();
      resolve(e.type === 'pointerup' && travelled > TAP_SLOP ? 'dropped' : 'cancel');
    };
    const abort = () => { cleanup(); reject(new Error('quit')); };
    const cleanup = () => {
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      canvas.removeEventListener('lostpointercapture', up);
      ctx.signal.removeEventListener('abort', abort);
    };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
    ctx.signal.addEventListener('abort', abort);
  }).catch((e) => {
    ctx.check();
    throw e;
  });
}

export { TOP_Y };
