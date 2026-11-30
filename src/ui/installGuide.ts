/**
 * "Install as an app" nudges. iOS Safari has no install prompt, so a toast offers a step-by-step
 * guide; Chrome/Edge/Android fire `beforeinstallprompt`, which the toast's button triggers.
 * Dismissing it snoozes the toast for a few days; it never shows inside the installed app.
 */
import type { App } from '../app/app';
import { h, button, overlay, svg, toast } from './dom';
import { pipSvg } from '../gfx/avatars';

const SHARE_ICON = `<svg class="share-ico" viewBox="0 0 22 26" aria-label="Share icon"><path d="M11 1v15M6 6l5-5 5 5" fill="none" stroke="#1f7fd0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 10H3v14h16V10h-4" fill="none" stroke="#1f7fd0" stroke-width="2.2" stroke-linejoin="round"/></svg>`;

export function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return (navigator as any).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

interface InstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

let deferred: InstallPromptEvent | null = null;

/** Call once at startup: keeps Chrome's install prompt for our own button. */
export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    document.querySelector('[data-testid="install-toast"]')?.remove();
  });
}

export function canInstall() {
  return !isStandalone() && (isIos() || deferred != null);
}

const SNOOZE_DAYS = 3;
const DAY = 24 * 60 * 60 * 1000;

/** Show the "add to Home Screen" toast unless installed or recently dismissed. */
export async function maybeShowInstallToast(app: App, delayMs = 1800) {
  await new Promise((r) => setTimeout(r, delayMs));
  if (!canInstall() || document.querySelector('[data-testid="install-toast"]')) return;
  const until = (await app.store.getMeta<number>('installToastSnoozedUntil')) ?? 0;
  if (Date.now() < until) return;
  const snooze = (days: number) => void app.store.setMeta('installToastSnoozedUntil', Date.now() + days * DAY);
  toast('📲 Play Map Hoppers like an app! Add it to your Home Screen to open it full screen, even without internet.', {
    ms: 0,
    testId: 'install-toast',
    actions: [
      { label: isIos() ? 'Show me how' : 'Install', primary: true, onAction: () => { snooze(SNOOZE_DAYS); void installNow(); } },
      { label: 'Not now', onAction: () => snooze(SNOOZE_DAYS) },
    ],
  });
}

/** Native install prompt where the browser has one, otherwise the iOS guide. */
export async function installNow() {
  if (deferred) {
    const e = deferred;
    deferred = null;
    await e.prompt();
    return;
  }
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
