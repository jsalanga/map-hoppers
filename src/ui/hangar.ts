/** Hangar: spend coins on plane colours, decals, avatar hats and trails. */
import type { App } from '../app/app';
import { h, button, overlay, toast, svg } from './dom';
import { PLANE_COLORS } from '../gfx/pip';
import { HATS, avatarSvg } from '../gfx/avatars';
import { sfx } from '../audio/sfx';

export interface Cosmetic { id: string; slot: 'plane' | 'decal' | 'hat' | 'trail'; label: string; price: number; swatch: string }

export const COSMETICS: Cosmetic[] = [
  ...Object.entries(PLANE_COLORS).map(([id, c], i) => ({ id, slot: 'plane' as const, label: id.split(':')[1].replace(/^\w/, (m) => m.toUpperCase()), price: i === 0 ? 0 : 30 + i * 10, swatch: c })),
  { id: 'decal:none', slot: 'decal', label: 'Plain', price: 0, swatch: '◻️' },
  { id: 'decal:stars', slot: 'decal', label: 'Stars', price: 40, swatch: '⭐' },
  { id: 'decal:stripes', slot: 'decal', label: 'Stripes', price: 40, swatch: '〰️' },
  { id: 'decal:hearts', slot: 'decal', label: 'Hearts', price: 50, swatch: '💗' },
  { id: 'decal:bolt', slot: 'decal', label: 'Zap', price: 60, swatch: '⚡' },
  ...Object.entries(HATS).map(([id, hat], i) => ({ id, slot: 'hat' as const, label: hat.label, price: i === 0 ? 0 : 50 + i * 15, swatch: '' })),
  { id: 'trail:none', slot: 'trail', label: 'No trail', price: 0, swatch: '➖' },
  { id: 'trail:sparkle', slot: 'trail', label: 'Sparkles', price: 60, swatch: '✨' },
  { id: 'trail:bubbles', slot: 'trail', label: 'Bubbles', price: 70, swatch: '🫧' },
  { id: 'trail:hearts', slot: 'trail', label: 'Hearts', price: 80, swatch: '💕' },
  { id: 'trail:rainbow', slot: 'trail', label: 'Rainbow', price: 120, swatch: '🌈' },
];

const SLOT_LABEL = { plane: '✈️ Plane', decal: '🎨 Decals', hat: '🎩 Hats', trail: '💫 Trails' };

export function openHangar(app: App, onChange: () => void) {
  const p = app.profile!;
  let slot: Cosmetic['slot'] = 'plane';
  let close = () => {};
  const coinEl = h('b', {}, `🪙 ${p.coins}`);
  const grid = h('div', { class: 'shop-grid' });
  const tabs = h('div', { class: 'tabs' }, ...(Object.keys(SLOT_LABEL) as Cosmetic['slot'][]).map((s) => button(SLOT_LABEL[s], () => { slot = s; render(); }, { class: 'small', sound: 'tap', 'data-slot': s })));

  function render() {
    coinEl.textContent = `🪙 ${p.coins}`;
    tabs.querySelectorAll('.btn').forEach((b) => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.slot === slot)));
    grid.replaceChildren(...COSMETICS.filter((c) => c.slot === slot).map((c) => {
      const owned = p.cosmetics.owned.includes(c.id) || c.price === 0;
      const equipped = p.cosmetics.equipped[c.slot] === c.id;
      const sw = c.slot === 'plane'
        ? h('div', { class: 'sw', style: `background:${c.swatch}` }, '✈️')
        : c.slot === 'hat'
          ? h('div', { class: 'sw', style: 'background:#fff' }, svg(avatarSvg(p.avatar, c.id)))
          : h('div', { class: 'sw', style: 'background:#fff' }, c.swatch);
      if (c.slot === 'hat') (sw.firstChild as HTMLElement).style.cssText = 'width:48px;height:48px';
      return button([sw, h('span', {}, c.label), h('span', { class: 'price' }, equipped ? '✓ Wearing' : owned ? 'Tap to use' : `🪙 ${c.price}`)], () => {
        if (owned) {
          p.cosmetics.equipped[c.slot] = c.id;
          sfx.select();
        } else if (p.coins >= c.price) {
          p.coins -= c.price;
          p.cosmetics.owned.push(c.id);
          p.cosmetics.equipped[c.slot] = c.id;
          sfx.coin();
          app.particles.confetti(app.stage.target.clone().setY(5), 50);
          toast(`New ${c.label}!`);
        } else {
          sfx.boop();
          toast(`You need ${c.price - p.coins} more coins. Keep playing!`);
          return;
        }
        void app.save();
        onChange();
        render();
      }, { class: `shop-item ${equipped ? 'equipped' : ''}`, sound: 'none' });
    }));
  }
  render();
  const panel = h('div', { class: 'panel', style: 'width:min(640px,100%)' },
    h('div', { class: 'row' }, h('h2', { style: 'margin:0' }, '🛩️ Hangar'), h('div', { class: 'spacer' }), coinEl, button('✕', () => close(), { class: 'icon', sound: 'back', 'aria-label': 'Close' })),
    tabs,
    grid,
  );
  close = overlay(panel, { dismissable: true });
}
