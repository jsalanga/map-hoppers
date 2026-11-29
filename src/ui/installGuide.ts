/** One-time "Add to Home Screen" guide for iOS Safari (iOS has no install prompt). */
import type { App } from '../app/app';
import { h, button, overlay, svg } from './dom';
import { pipSvg } from '../gfx/avatars';

const SHARE_ICON = `<svg class="share-ico" viewBox="0 0 22 26" aria-label="Share icon"><path d="M11 1v15M6 6l5-5 5 5" fill="none" stroke="#1f7fd0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 10H3v14h16V10h-4" fill="none" stroke="#1f7fd0" stroke-width="2.2" stroke-linejoin="round"/></svg>`;

export function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return (navigator as any).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

export async function maybeShowInstallGuide(app: App) {
  if (!isIos() || isStandalone()) return;
  if (await app.store.getMeta('installGuideShown')) return;
  await app.store.setMeta('installGuideShown', true);
  showInstallGuide();
}

export function showInstallGuide() {
  let close = () => {};
  const panel = h('div', { class: 'panel', style: 'display:flex;flex-direction:column;gap:14px;max-width:440px' },
    h('div', { class: 'row' }, svg(pipSvg('cheer'), 'pip-mini'), h('h2', { style: 'margin:0' }, 'Put Map Hoppers on your Home Screen!')),
    h('p', { class: 'muted', style: 'margin:0' }, 'Grown-ups: this makes it open full screen and work without internet.'),
    h('div', { class: 'install-steps' },
      h('div', { class: 'step' }, h('span', { class: 'n' }, '1'), h('span', { html: `Tap the Share button ${SHARE_ICON} in Safari.` })),
      h('div', { class: 'step' }, h('span', { class: 'n' }, '2'), h('span', {}, 'Tap “More” if you need to, then “Add to Home Screen”.')),
      h('div', { class: 'step' }, h('span', { class: 'n' }, '3'), h('span', {}, 'Tap “Add”. Then open Map Hoppers from your Home Screen!')),
    ),
    button('Got it!', () => close(), { class: 'go' }),
  );
  close = overlay(panel, { dismissable: true });
  const pip = panel.querySelector('.pip-mini') as HTMLElement;
  if (pip) pip.style.cssText = 'width:64px;height:70px;flex:none';
}
