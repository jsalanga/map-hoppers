/** Runs a level: lazy-loads the mini-game, applies results, shows the results card. */
import type { App } from '../app/app';
import type { LevelSpec } from '../app/levels';
import { mount } from '../ui/dom';
import { Hud, makeCtx, pauseMenu, QuitError, type Game } from './common';

const loaders: Record<string, () => Promise<{ default: Game }>> = {
  meet: () => import('./meet'),
  blaster: () => import('./blaster'),
  shape: () => import('./blaster'),
  drop: () => import('./drop'),
  courier: () => import('./courier'),
  nameit: () => import('./nameIt'),
  dustoff: () => import('./nameIt'),
  boss: () => import('./boss'),
  grandboss: () => import('./boss'),
  explore: () => import('./explore'),
};

export type AfterLevel = 'next' | 'replay' | 'map';

export async function runLevel(app: App, spec: LevelSpec): Promise<AfterLevel> {
  app.resetScene();
  app.env.clouds.visible = false;
  const ac = new AbortController();
  const hud = new Hud(async () => {
    if (await pauseMenu()) ac.abort();
  });
  mount(hud.el);
  // sticky toasts (install / update) wait until the level is over: they'd cover the prompt
  document.body.classList.add('in-level');
  app.stage.insets = () => hud.insets();
  const ctx = makeCtx(app, spec, hud, ac.signal);
  app.playMusic(spec.kind === 'boss' || spec.kind === 'grandboss' ? 'boss' : spec.worldId === app.pack.finale.id ? 'grand' : spec.worldId || 'menu');

  const started = performance.now();
  const game = (await loaders[spec.kind]()).default;
  let result;
  let quit = false;
  try {
    result = await game(ctx);
  } catch (e) {
    if (!(e instanceof QuitError)) throw e;
    quit = true;
    result = ctx.partial();
  }
  hud.destroy();
  document.body.classList.remove('in-level');
  app.stage.insets = () => ({ top: 0, bottom: 0 });
  app.narrator.stop();
  const p = app.profile!;
  p.stats.playMs += performance.now() - started;
  const outcome = app.applyResult(spec, { ...result, completed: !quit && result.completed });
  await app.save();
  app.resetScene();
  if (quit || spec.kind === 'explore') return 'map';
  const { showResults } = await import('../ui/results');
  return showResults(app, spec, outcome);
}
