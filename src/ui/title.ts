import type { App } from '../app/app';
import { h, mount, svg } from './dom';
import { pipSvg } from '../gfx/avatars';
import { sfx } from '../audio/sfx';

/** "Tap to Play" title screen: the first gesture unlocks/resumes the AudioContext (iOS). */
export function showTitle(app: App) {
  app.resetScene();
  app.stage.snapFrame(app.map.fullBox, 0.6, 1.05);
  let spin = 0;
  const off = app.stage.onUpdate((dt) => {
    spin += dt * 0.08;
    app.stage.rig.yaw = Math.sin(spin) * 0.25;
  });

  const logo = h('div', { class: 'logo', 'aria-label': 'Map Hoppers' }, ...'Map Hoppers'.split('').map((c) => h('span', {}, c === ' ' ? ' ' : c)));
  const el = h('div', { class: 'title-screen', 'data-testid': 'title' },
    logo,
    svg(pipSvg('cheer'), 'pip-title'),
    h('button', { class: 'btn primary huge tap-to-play', type: 'button', 'data-testid': 'tap-to-play' }, '▶ Tap to Play'),
  );
  let started = false;
  const go = async () => {
    if (started) return;
    started = true;
    el.removeEventListener('pointerup', go);
    el.removeEventListener('click', go);
    app.unlockAudio();
    sfx.unlock();
    app.playMusic('menu');
    off();
    app.stage.rig.yaw = 0;
    const { showProfiles } = await import('./profiles');
    showProfiles(app);
  };
  // pointerup is the earliest gesture iOS accepts for audio unlock; click is the fallback
  el.addEventListener('pointerup', go);
  el.addEventListener('click', go);
  mount(el);
}
