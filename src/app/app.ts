/**
 * App: owns the shared stage/map/audio/storage and routes between screens.
 * Games only report answers; all scoring/SRS/reward rules are applied here.
 */
import * as THREE from 'three';
import { Stage } from '../core/stage';
import { GameMap } from '../geo/mapBuilder';
import { loadDefaultPack, type LoadedPack } from '../geo/pack';
import { Environment } from '../gfx/environment';
import { Particles } from '../gfx/particles';
import { TtsNarrator, type Narrator } from '../audio/narrator';
import { setVolumes, unlockAudio } from '../audio/context';
import { music } from '../audio/music';
import { openDb, requestPersistence } from '../storage/db';
import { ProfileStore, touchSession, type Profile } from '../storage/profiles';
import { caption, mount, h } from '../ui/dom';
import { PinLayer } from '../ui/labels';
import { review, isMastered, isHolo, type SrsClock } from '../learning/srs';
import { starsFor, coinsForStars, TIERS, type LevelResult } from '../learning/scoring';
import type { LevelSpec } from './levels';
import { worldLevels, isWorldUnlocked } from './levels';

export interface LevelOutcome {
  stars: number;
  prevStars: number;
  coinsEarned: number;
  newStickers: string[];
  newHolos: string[];
  milestone: number | null;
  unlockedWorld: number | null;
  accuracy: number;
  correct: number;
  total: number;
}

export const MILESTONES = [10, 25, 50];

export class App {
  stage!: Stage;
  map!: GameMap;
  env!: Environment;
  particles!: Particles;
  pins!: PinLayer;
  pack!: LoadedPack;
  store!: ProfileStore;
  narrator!: Narrator;
  profile: Profile | null = null;
  readonly testMode = new URLSearchParams(location.search).has('test');

  async boot() {
    const loading = h('div', { class: 'loading' }, 'Loading map…');
    document.body.append(loading);
    preventGestures();
    const canvas = document.getElementById('stage') as HTMLCanvasElement;
    this.stage = new Stage(canvas);
    const [pack, kv] = await Promise.all([loadDefaultPack(), openDb()]);
    this.pack = pack;
    this.store = new ProfileStore(kv);
    this.env = new Environment(this.stage);
    this.map = new GameMap(pack, this.stage);
    this.stage.scene.add(this.map.root);
    this.particles = new Particles(this.stage);
    this.narrator = new TtsNarrator(caption);
    this.pins = new PinLayer(this.stage, document.getElementById('ui')!.parentElement!.appendChild(h('div', { class: 'pins-root', style: 'position:fixed;inset:0;z-index:1;pointer-events:none' })));
    this.stage.snapFrame(this.map.fullBox, 0.5, 1.05);
    this.stage.start();
    loading.remove();
    if (this.testMode) (window as any).__mh = this.testApi();
    const { showTitle } = await import('../ui/title');
    showTitle(this);
    if (!this.testMode) void import('../ui/installGuide').then((m) => m.maybeShowInstallToast(this));
  }

  /** Called from the Tap to Play gesture. */
  unlockAudio() {
    unlockAudio();
  }

  clock(): SrsClock {
    return { session: this.profile?.session.count ?? 0, now: Date.now() };
  }

  async selectProfile(p: Profile) {
    this.profile = p;
    touchSession(p, Date.now(), true);
    this.applySettings();
    await this.store.setMeta('lastProfile', p.id);
    await this.save();
  }

  /** Re-check session on resume (≥ 30 min idle = new session). */
  resume() {
    if (!this.profile) return;
    touchSession(this.profile);
    void this.save();
  }

  applySettings() {
    const p = this.profile;
    if (!p) return;
    const s = p.settings;
    this.stage.reducedMotion = s.reduceMotion;
    document.body.classList.toggle('reduce-motion', s.reduceMotion);
    this.narrator.enabled = s.voice;
    setVolumes({ sfx: s.sfxVolume, music: s.musicVolume, sfxMuted: s.sfxMuted, musicMuted: s.musicMuted });
  }

  async save() {
    if (this.profile) await this.store.save(this.profile);
  }

  get tier() {
    return this.profile?.tier ?? 'explorer';
  }
  get tuning() {
    return TIERS[this.tier];
  }

  async createdFirstProfile() {
    await requestPersistence();
  }

  /** Apply a finished (or quit) level: SRS, stars, coins, stickers, unlocks. */
  applyResult(spec: LevelSpec, result: LevelResult): LevelOutcome {
    const p = this.profile!;
    const clock = this.clock();
    const masteredBefore = new Set(Object.entries(p.srs).filter(([, c]) => isMastered(c)).map(([k]) => k));
    const holoBefore = new Set(Object.entries(p.srs).filter(([, c]) => isHolo(c)).map(([k]) => k));
    const masteredCountBefore = masteredBefore.size;

    // Only the first attempt at each state in a round updates SRS.
    const counted = new Set<string>();
    for (const a of result.answers) {
      if (!a.firstTry || counted.has(a.code)) continue;
      counted.add(a.code);
      p.srs[a.code] = review(p.srs[a.code], a.correct, clock);
      p.stats.answers++;
      if (a.correct) p.stats.correct++;
    }

    const stars = starsFor(result, p.tier);
    const prevStars = p.levels[spec.key] ?? 0;
    const worldUnlockedBefore = spec.worldIndex + 1 <= this.pack.worlds.length && isWorldUnlocked(this.pack, p, spec.worldIndex + 1);
    let coinsEarned = result.coinsCollected;
    if (result.completed && spec.kind !== 'explore') {
      if (stars > prevStars) p.levels[spec.key] = stars;
      coinsEarned += coinsForStars(stars, prevStars === 0);
      p.stats.levelsPlayed++;
    }
    p.coins += coinsEarned;

    const newStickers = Object.entries(p.srs).filter(([k, c]) => isMastered(c) && !masteredBefore.has(k)).map(([k]) => k);
    const newHolos = Object.entries(p.srs).filter(([k, c]) => isHolo(c) && !holoBefore.has(k)).map(([k]) => k);
    const masteredNow = Object.values(p.srs).filter(isMastered).length;
    let milestone: number | null = null;
    for (const m of MILESTONES) {
      if (masteredCountBefore < m && masteredNow >= m && !p.milestones.includes(m)) {
        p.milestones.push(m);
        milestone = m;
      }
    }
    let unlockedWorld: number | null = null;
    if (!worldUnlockedBefore && spec.worldIndex + 1 <= this.pack.worlds.length && isWorldUnlocked(this.pack, p, spec.worldIndex + 1)) unlockedWorld = spec.worldIndex + 1;

    const first = result.answers.filter((a) => a.firstTry);
    const correct = first.filter((a) => a.correct).length;
    return { stars, prevStars, coinsEarned, newStickers, newHolos, milestone, unlockedWorld, accuracy: first.length ? correct / first.length : 1, correct, total: first.length };
  }

  /** Clean the shared scene back to a neutral map. */
  resetScene() {
    this.map.resetAll();
    this.pins.clear();
    this.env.clouds.visible = true;
    this.narrator.stop();
  }

  /** Small helpers for the Playwright smoke tests (?test in the URL). */
  private testApi() {
    return {
      app: this,
      screenPos: (code: string) => {
        const p = this.map.topOf(code);
        return this.stage.toScreen(p);
      },
      profile: () => this.profile,
      levels: (w: number) => worldLevels(this.pack, w).map((l) => l.key),
      frames: () => this.stage.frameCount,
      v3: (x: number, y: number, z: number) => new THREE.Vector3(x, y, z),
    };
  }

  showScreen(el: HTMLElement) {
    mount(el);
  }

  playMusic(theme: string) {
    music.play(theme);
  }
}

/** Block page pinch-zoom, double-tap zoom, iOS bounce scroll and long-press menus. */
function preventGestures() {
  const stop = (e: Event) => e.preventDefault();
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('dblclick', stop, { passive: false });
  document.addEventListener('contextmenu', stop);
  document.addEventListener(
    'touchmove',
    (e) => {
      const t = e.target as HTMLElement;
      if (e.touches.length > 1 || !t.closest('.scroll, .panel, .form')) e.preventDefault();
    },
    { passive: false },
  );
}
