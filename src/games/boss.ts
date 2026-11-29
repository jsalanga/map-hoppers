/**
 * Boss: rebuild the region from memory (State Drop with fewer hints), then a Name It
 * gauntlet mixed with review states. The Fog Grumble's HP drains with each right answer.
 * Grand Boss: Name It over 16 states from all 50, weighted by weakness.
 */
import * as THREE from 'three';
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { h } from '../ui/dom';
import { toon, addOutline } from '../gfx/toon';
import { makeCloudGeometry } from '../gfx/environment';
import { disposeTree } from '../core/stage';
import { ease } from '../core/tween';
import { TOP_Y } from '../geo/mapBuilder';
import type { LevelResult } from '../learning/scoring';
import { runDrop, dropOptsForTier } from './drop';
import { runNameIt } from './nameIt';
import { banner, buildItems, wait, type GameCtx } from './common';

export default async function boss(ctx: GameCtx): Promise<LevelResult> {
  const { stage, map, spec } = ctx;
  const grand = spec.kind === 'grandboss';
  const nameItems = buildItems(ctx, spec.size);
  const dropCount = grand ? 0 : spec.codes.length;
  const maxHp = dropCount + nameItems.items.length;
  let hp = maxHp;

  // the boss: a grumpy fog cloud with eyes
  const monster = buildGrumble();
  const box = grand ? map.fullBox : map.boxOf(spec.codes);
  const top = box.getCenter(new THREE.Vector3());
  const sz = box.getSize(new THREE.Vector3());
  monster.position.set(top.x + sz.x * 0.35, TOP_Y + 6, box.min.z - 1);
  monster.scale.setScalar(THREE.MathUtils.clamp(Math.max(sz.x, sz.z) / 16, 1, 3.5));
  stage.scene.add(monster);
  const baseScale = monster.scale.x;
  // keep the Grumble floating in the upper-right of the screen, whatever the camera does
  const off = stage.onUpdate((dt, t) => {
    const W = stage.size.x, H = stage.size.y;
    const want = stage.groundPoint(W * (stage.portrait ? 0.7 : 0.8), H * (stage.portrait ? 0.24 : 0.3), TOP_Y + 6);
    if (want) monster.position.lerp(want, Math.min(1, dt * 3));
    monster.position.y = TOP_Y + 6 + Math.sin(t * 1.6) * 0.5;
    monster.rotation.z = Math.sin(t * 1.1) * 0.08;
    monster.lookAt(stage.camera.position.x, monster.position.y, stage.camera.position.z);
    const k = THREE.MathUtils.clamp(stage.rig.distance / 40, 0.6, 4);
    monster.userData.distScale = k;
  });

  const bar = h('i', { style: 'width:100%' });
  ctx.hud.add(h('div', { class: 'bossbar', 'aria-label': 'Boss health' }, h('span', { style: 'font-size:1.6rem' }, '👾'), h('div', { class: 'bar' }, bar)));
  const hit = () => {
    hp = Math.max(0, hp - 1);
    bar.style.width = `${(hp / maxHp) * 100}%`;
    sfx.bossHit();
    stage.shake(0.6);
    ctx.particles.puff(monster.position.clone(), '#9d98a8', 10);
    const k = 0.45 + 0.55 * (hp / maxHp);
    void stage.tweens.to(300, (t) => monster.scale.setScalar(baseScale * (k + Math.sin(t * Math.PI) * 0.2)), { ease: ease.outCubic, owner: monster.scale });
  };
  const taunt = () => {
    void stage.tweens.to(400, (t) => (monster.rotation.y = Math.sin(t * Math.PI * 4) * 0.3), { owner: monster.rotation });
  };

  banner(ctx, grand ? 'GRAND BOSS!' : 'BOSS!');
  sfx.fanfare();
  void ctx.narrator.speak(lines.say('boss.intro', grand ? 'The Fog Grumble is back! Name the states to clear the skies!' : 'The Fog Grumble is here! Rebuild the map to chase it away!'));
  await wait(ctx, 1500);

  const results: LevelResult[] = [];
  try {
    if (!grand) {
      const dropOpts = { ...dropOptsForTier(ctx.tier, true), review: false };
      const r1 = await runDrop(ctx, dropOpts, { onCorrect: hit, onMiss: taunt });
      results.push(r1.result(true));
      banner(ctx, 'Round 2!');
      await wait(ctx, 900);
    }
    const r2 = await runNameIt(ctx, { items: nameItems.items, review: nameItems.review, onCorrect: hit, onMiss: taunt });
    results.push(r2.result(true));

    // defeat animation
    if (hp <= maxHp * 0.3) {
      sfx.unlock();
      ctx.particles.puff(monster.position.clone(), '#ffffff', 40);
      ctx.particles.confetti(monster.position.clone(), 120, 2);
      await stage.tweens.to(700, (t) => monster.scale.setScalar(baseScale * (1 - t)), { ease: ease.inQuad });
      banner(ctx, 'Skies cleared!');
      void ctx.narrator.speak(lines.say('boss.win', 'You did it! The skies are clear!'));
    } else {
      banner(ctx, 'Good try!');
      void ctx.narrator.speak(lines.say('boss.retry', 'Good try! Practice a little more and come back!'));
    }
    await wait(ctx, 1600);
  } finally {
    off();
    disposeTree(monster);
  }
  return {
    answers: results.flatMap((r) => r.answers),
    completed: true,
    maxCombo: Math.max(0, ...results.map((r) => r.maxCombo)),
    coinsCollected: results.reduce((s, r) => s + r.coinsCollected, 0),
  };
}

function buildGrumble() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(makeCloudGeometry(), toon('#6f6a85'));
  g.add(body);
  const white = toon('#ffffff');
  const ink = toon('#2a2140');
  for (const x of [-0.6, 0.6]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), white);
    eye.position.set(x, 0.3, 1.3);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), ink);
    pupil.position.set(x * 0.9, 0.22, 1.68);
    pupil.userData.noOutline = true;
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.12), ink);
    brow.position.set(x, 0.85, 1.4);
    brow.rotation.z = x > 0 ? 0.4 : -0.4;
    g.add(eye, pupil, brow);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.08, 6, 12, Math.PI), ink);
  mouth.position.set(0, -0.45, 1.5);
  g.add(mouth);
  addOutline(g, 0.05);
  return g;
}
