/**
 * App version + updates. The service worker downloads a new deploy in the background; when it's
 * ready we say which version the player has and which one is waiting, with a button to reload.
 * Installed iOS apps can stay open for days, so we also look for updates every half hour and
 * whenever the app comes back to the foreground.
 */
import { toast } from '../ui/dom';

export interface BuildInfo { version: string; sha: string; built: string }

export const CURRENT: BuildInfo = __BUILD__;

const CHECK_EVERY_MS = 30 * 60 * 1000;

let registration: ServiceWorkerRegistration | undefined;
let waiting = false;
let shown: HTMLElement | null = null;

export function versionLabel(b: BuildInfo = CURRENT) {
  const d = new Date(b.built);
  const date = isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return `v${b.version}${date ? ` · ${date}` : ''}`;
}

/** The version that's live on the server right now (never served from a cache). */
export async function fetchLatest(): Promise<BuildInfo | null> {
  try {
    const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = (await r.json()) as BuildInfo;
    return typeof j.version === 'string' ? j : null;
  } catch {
    return null;
  }
}

async function showUpdateToast() {
  waiting = true;
  if (shown?.isConnected) return;
  const latest = await fetchLatest();
  const next = latest && latest.version !== CURRENT.version ? `v${latest.version}` : 'A new version';
  shown = toast(`🎉 ${next} of Map Hoppers is ready! You have v${CURRENT.version}.`, {
    ms: 0,
    actions: [
      { label: 'Update now', onAction: () => void reloadToUpdate(), primary: true },
      { label: 'Later' },
    ],
    testId: 'update-toast',
  });
}

/** Hand over to the waiting service worker, then reload into the new version. */
export async function reloadToUpdate() {
  const sw = navigator.serviceWorker;
  const nextWorker = registration?.waiting;
  if (!sw || !nextWorker) { location.reload(); return; }
  let reloaded = false;
  const reload = () => { if (!reloaded) { reloaded = true; location.reload(); } };
  sw.addEventListener('controllerchange', reload, { once: true });
  nextWorker.postMessage({ type: 'SKIP_WAITING' });
  // belt and braces: if the hand-over event never comes, reload anyway (the new worker serves it)
  setTimeout(reload, 3000);
}

export function startUpdates() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({
      onNeedRefresh: () => void showUpdateToast(),
      onOfflineReady: () => toast('Ready to play offline ✈️'),
      onRegisteredSW(_url, r) {
        registration = r;
        if (!r) return;
        setInterval(() => void r.update().catch(() => {}), CHECK_EVERY_MS);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden && navigator.onLine) void r.update().catch(() => {});
        });
      },
    });
  });
}

/** Settings → "Check for updates". Resolves to what happened, for the button's toast. */
export async function checkForUpdates(): Promise<'ready' | 'latest' | 'offline' | 'unsupported'> {
  if (!navigator.onLine) return 'offline';
  if (waiting || registration?.waiting) { await showUpdateToast(); return 'ready'; }
  if (!registration) {
    // dev server / no service worker: compare with the server's version.json directly
    const latest = await fetchLatest();
    if (latest && latest.version !== CURRENT.version) { await showUpdateToast(); return 'ready'; }
    return latest ? 'latest' : 'unsupported';
  }
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  // a new worker installs in the background; give it a moment, onNeedRefresh shows the toast
  const r = registration;
  for (let i = 0; i < 20 && r.installing; i++) await new Promise((res) => setTimeout(res, 250));
  if (waiting || r.waiting) { await showUpdateToast(); return 'ready'; }
  return 'latest';
}
