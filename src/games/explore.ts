/** Free Explore: tap any state to see and hear its name (tap-to-identify). */
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { button, h } from '../ui/dom';
import type { LevelResult } from '../learning/scoring';
import { flashLabel, nameOf, waitTap, type GameCtx } from './common';

export default async function explore(ctx: GameCtx): Promise<LevelResult> {
  const { map, stage } = ctx;
  await stage.frame(map.fullBox, { tilt: 0.45, margin: 1.05 });
  const zoomed = { world: '' };
  ctx.hud.prompt([h('span', {}, 'Tap any state!')]);
  const zoomOut = ctx.hud.add(h('div', { class: 'hud-bottom' }, button('🗺️ Whole map', () => {
    zoomed.world = '';
    map.setCallouts(null);
    void stage.frame(map.fullBox, { tilt: 0.45, margin: 1.05 });
  }, { class: 'small pe' })));
  zoomOut.style.pointerEvents = 'none';

  let last: string | null = null;
  let tapsOnSame = 0;
  let removeLabel = () => {};
  for (;;) {
    const tap = await waitTap(ctx);
    if (!tap.code) continue;
    const code = tap.code;
    const e = ctx.pack.byCode.get(code)!;
    tapsOnSame = code === last ? tapsOnSame + 1 : 0;
    if (last && last !== code) void map.lift(last, 0);
    last = code;
    sfx.pop();
    void map.lift(code, 1.4);
    map.squash(code, 0.3);
    ctx.particles.sparkle(map.topOf(code, 1.5));
    removeLabel();
    const info = tapsOnSame % 3 === 0 ? e.name : tapsOnSame % 3 === 1 ? `${e.name} · Capital: ${e.capital}` : `${e.name} · ${e.nickname}`;
    removeLabel = flashLabel(ctx, code, info, 'good', 0);
    void ctx.narrator.speak(lines.say('explore', tapsOnSame % 3 === 0 ? nameOf(ctx, code) : tapsOnSame % 3 === 1 ? `The capital of ${e.name} is ${e.capital}.` : `${e.name} is called ${e.nickname}.`));
    const w = ctx.pack.worldOf.get(code)!;
    if (zoomed.world !== w.id) {
      zoomed.world = w.id;
      map.setCallouts(w.entities.filter((c) => map.get(c).small));
      void stage.frame(map.boxOf(w.entities), { tilt: 0.5, margin: 1.3 });
    }
  }
}
