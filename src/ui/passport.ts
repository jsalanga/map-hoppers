/** Passport sticker book: one sticker per mastered state, holographic at the top box. */
import type { App } from '../app/app';
import { h, button, overlay } from './dom';
import { silhouetteSvg } from '../gfx/silhouette';
import { isMastered, isHolo, MASTERED_BOX } from '../learning/srs';
import { PROP_EMOJI } from '../gfx/props';
import { lines } from '../audio/narrator';

export function openPassport(app: App) {
  const p = app.profile!;
  const pack = app.pack;
  const mastered = pack.allCodes.filter((c) => isMastered(p.srs[c])).length;
  let close = () => {};
  const grid = h('div', { class: 'sticker-grid' });
  for (const w of pack.worlds) {
    grid.append(h('h3', { style: 'grid-column:1/-1;margin:10px 0 0' }, `${w.emoji} ${w.name}`));
    for (const code of w.entities) {
      const e = pack.byCode.get(code)!;
      const card = p.srs[code];
      const got = isMastered(card);
      const holo = isHolo(card);
      const st = button([
        h('div', { class: 'shape', html: silhouetteSvg(pack, code, got ? app.map.colors[code] : '#bdb6c9') }),
        h('div', { class: 'nm' }, got ? e.name : '???'),
        got ? h('div', {}, PROP_EMOJI[e.landmark] ?? '⭐') : h('div', { class: 'muted', style: 'font-size:.75rem' }, `${'●'.repeat(Math.min(card?.box ?? 0, MASTERED_BOX))}${'○'.repeat(MASTERED_BOX - Math.min(card?.box ?? 0, MASTERED_BOX))}`),
      ], () => detail(code), { class: `sticker ${got ? '' : 'locked'} ${holo ? 'holo' : ''}`, 'aria-label': got ? e.name : 'Locked sticker', sound: 'tap' });
      grid.append(st);
    }
  }

  function detail(code: string) {
    const e = pack.byCode.get(code)!;
    const card = p.srs[code];
    if (!isMastered(card)) {
      const c2 = overlay(h('div', { class: 'panel sticker-detail' },
        h('div', { class: 'shape', html: silhouetteSvg(pack, code, '#bdb6c9') }),
        h('h2', {}, 'Mystery sticker!'),
        h('p', {}, `Get this state right ${MASTERED_BOX} times in a row (on different days) to earn its sticker.`),
        button('OK', () => c2(), { class: 'go' }),
      ), { dismissable: true });
      return;
    }
    void app.narrator.speak(lines.say('passport', `${e.name}. ${e.facts[0]}`));
    const c2 = overlay(h('div', { class: `panel sticker-detail ${isHolo(card) ? 'holo' : ''}` },
      h('div', { class: 'shape', html: silhouetteSvg(pack, code, app.map.colors[code]) }),
      h('h2', {}, `${PROP_EMOJI[e.landmark] ?? ''} ${e.name}`),
      h('div', { class: 'meet-card' , style: 'position:static;transform:none;width:auto;animation:none' },
        h('div', { class: 'meta' }, h('span', {}, `🏛️ ${e.capital}`), h('span', {}, `🏷️ ${e.nickname}`)),
      ),
      h('p', { style: 'font-size:1.1rem' }, e.facts[0]),
      isHolo(card) ? h('p', { style: 'font-weight:600' }, '✨ Holographic: you know this one super well!') : h('p', { class: 'muted' }, 'Keep reviewing to make it holographic ✨'),
      button('Close', () => c2(), { class: 'go', sound: 'back' }),
    ), { dismissable: true });
  }

  const panel = h('div', { class: 'panel passport' },
    h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, `📒 ${p.name}'s Passport`), h('div', { class: 'spacer' }), h('b', {}, `${mastered} / ${pack.allCodes.length}`), button('✕', () => close(), { class: 'icon', sound: 'back', 'aria-label': 'Close' })),
    h('p', { class: 'muted' }, 'Master a state to earn its sticker. Keep it fresh and it turns holographic!'),
    grid,
  );
  close = overlay(panel, { dismissable: true });
}
