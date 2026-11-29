import type { App, LevelOutcome } from '../app/app';
import type { LevelSpec } from '../app/levels';
import type { AfterLevel } from '../games/runner';
import { h, button, overlay, rollNumber, sleep } from './dom';
import { sfx } from '../audio/sfx';
import { silhouetteSvg } from '../gfx/silhouette';
import { lines } from '../audio/narrator';

const PRAISE = ['Keep practicing!', 'Nice flying!', 'Great job!', 'Superstar!'];

export function showResults(app: App, spec: LevelSpec, o: LevelOutcome): Promise<AfterLevel> {
  return new Promise((resolve) => {
    const starEls = [0, 1, 2].map(() => h('span', { class: 's' }, '⭐'));
    const coinEl = h('span', {}, '0');
    const extras = h('div', { class: 'sticker-new' });
    let close = () => {};
    const done = (a: AfterLevel) => { close(); resolve(a); };
    const passed = o.stars >= 1;
    const panel = h('div', { class: 'panel results', 'data-testid': 'results' },
      h('h2', {}, `${spec.icon} ${spec.title}`),
      h('div', { class: 'stars-row', 'aria-label': `${o.stars} of 3 stars` }, ...starEls),
      h('div', { style: 'font-size:1.5rem;font-weight:600' }, PRAISE[o.stars]),
      o.total > 0 ? h('div', { class: 'muted' }, `${o.correct} of ${o.total} right on the first try`) : null,
      h('div', { class: 'coin-roll' }, '🪙 +', coinEl),
      extras,
      h('div', { class: 'row center' },
        button('🗺️ Map', () => done('map'), { class: 'small', sound: 'back', 'data-testid': 'to-map' }),
        button('↻ Again', () => done('replay'), { class: 'small' }),
        passed && spec.kind !== 'boss' && spec.kind !== 'grandboss' && spec.kind !== 'dustoff' ? button('Next ▶', () => done('next'), { class: 'go', 'data-testid': 'next' }) : null,
      ),
    );
    close = overlay(panel);

    (async () => {
      await sleep(300);
      for (let i = 0; i < o.stars; i++) {
        starEls[i].classList.add('on');
        sfx.star(i);
        await sleep(app.stage.reducedMotion ? 60 : 320);
      }
      if (o.stars === 3) sfx.fanfare();
      rollNumber(coinEl, 0, o.coinsEarned, Math.min(1400, 200 + o.coinsEarned * 40), () => sfx.tick());
      if (o.coinsEarned) setTimeout(() => sfx.coin(), 300);
      if (o.prevStars === 0 && o.stars > 0) app.particles.confetti(app.stage.target.clone().setY(6), 90, 2);

      for (const code of o.newStickers) {
        const e = app.pack.byCode.get(code)!;
        extras.append(h('div', { class: 'sticker', style: 'width:96px' }, h('div', { class: 'shape', html: silhouetteSvg(app.pack, code, app.map.colors[code]) }), h('div', { class: 'nm' }, e.name)));
      }
      if (o.newStickers.length) {
        extras.prepend(h('div', { style: 'width:100%;font-weight:600' }, `📒 New passport sticker${o.newStickers.length > 1 ? 's' : ''}!`));
        sfx.sparkle();
      }
      if (o.newHolos.length) extras.append(h('div', { style: 'width:100%' }, `✨ ${o.newHolos.length} sticker${o.newHolos.length > 1 ? 's' : ''} went holographic!`));
      if (o.milestone) {
        extras.append(h('div', { style: 'width:100%;font-size:1.3rem;font-weight:600' }, o.milestone === 50 ? '🏆 You mastered ALL 50 states!' : `🎉 ${o.milestone} states mastered!`));
        sfx.fanfare();
        app.particles.confetti(app.stage.target.clone().setY(6), 160, 3);
        void app.narrator.speak(lines.say('milestone', o.milestone === 50 ? 'Wow! You mastered all fifty states!' : `Amazing! ${o.milestone} states mastered!`));
      }
      if (o.unlockedWorld != null) {
        const w = o.unlockedWorld < app.pack.worlds.length ? app.pack.worlds[o.unlockedWorld] : app.pack.finale;
        extras.append(h('div', { style: 'width:100%;font-size:1.2rem;font-weight:600' }, `🔓 New world unlocked: ${w.emoji} ${w.name}!`));
      }
    })();
  });
}
