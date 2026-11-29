import './ui/styles.css';
import { App } from './app/app';
import { toast } from './ui/dom';

if ((navigator as any).standalone === true) document.documentElement.classList.add('ios-standalone');
const app = new App();
app.boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<div class="loading">Oops! Something went wrong loading the map. Please reload.</div>`);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) app.resume();
});

// Service worker: offline + "Update available" toast.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      onNeedRefresh() {
        toast('Update available!', { action: 'Tap to refresh', onAction: () => update(true), ms: 0 });
      },
      onOfflineReady() {
        toast('Ready to play offline ✈️');
      },
    });
  });
}
