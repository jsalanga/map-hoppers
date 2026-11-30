import './ui/styles.css';
import { App } from './app/app';
import { startUpdates } from './app/updates';
import { captureInstallPrompt } from './ui/installGuide';

if ((navigator as any).standalone === true) document.documentElement.classList.add('ios-standalone');
captureInstallPrompt();
const app = new App();
app.boot().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('beforeend', `<div class="loading">Oops! Something went wrong loading the map. Please reload.</div>`);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) app.resume();
});

// Service worker: offline play + "new version ready" toast.
startUpdates();
