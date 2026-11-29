/**
 * Overworld hub: the whole map with world pins, fog over locked worlds, dusty states,
 * level-node paths per world, and the fog-lifting unlock animation.
 */
import * as THREE from 'three';
import type { App } from '../app/app';
import {
  frontierWorld, isLevelUnlocked, isWorldUnlocked, stars, totalStars, unlockedCodes, worldLevels, worldStars,
  type LevelSpec,
} from '../app/levels';
import { makeCloudGeometry } from '../gfx/environment';
import { toon } from '../gfx/toon';
import { buildPlane } from '../gfx/pip';
import { TOP_Y, isOnState, type StateNode } from '../geo/mapBuilder';
import { disposeTree } from '../core/stage';
import { ease } from '../core/tween';
import { h, button, mount, svg, rollNumber } from '../ui/dom';
import { avatarSvg } from '../gfx/avatars';
import { sfx } from '../audio/sfx';
import { lines } from '../audio/narrator';
import { isDusty, overdueRatio, weakness } from '../learning/srs';
import { runLevel } from '../games/runner';

interface Opts { world?: number }

export function showOverworld(app: App, opts: Opts = {}) {
  new Overworld(app).enter(opts);
}

class Overworld {
  private extras = new THREE.Group();
  private fog = new Map<number, THREE.Group>();
  private dust = new THREE.Group();
  private plane: THREE.Group | null = null;
  private offUpdate: () => void = () => {};
  private hud!: HTMLElement;
  private layer!: HTMLElement;
  private currentWorld: number | null = null;
  private busy = false;

  constructor(private app: App) {}

  private get pack() { return this.app.pack; }
  private get profile() { return this.app.profile!; }
  private get map() { return this.app.map; }

  async enter(opts: Opts) {
    const { app } = this;
    app.resetScene();
    app.playMusic('menu');
    app.stage.scene.add(this.extras);
    this.extras.add(this.dust);
    this.buildFog();
    this.buildDust();
    this.offUpdate = app.stage.onUpdate((dt, t) => this.update(dt, t));
    this.paintWorlds();
    this.buildHud();

    // fog-lifting unlock animation for newly unlocked worlds
    const newly = this.pack.worlds.map((w, i) => ({ w, i })).filter(({ w, i }) => isWorldUnlocked(this.pack, this.profile, i) && !this.profile.unlocksSeen.includes(w.id));
    const grandNew = isWorldUnlocked(this.pack, this.profile, this.pack.worlds.length) && !this.profile.unlocksSeen.includes(this.pack.finale.id);
    if (newly.length) {
      for (const { w, i } of newly) {
        await this.unlockAnimation(i);
        this.profile.unlocksSeen.push(w.id);
      }
      await app.save();
    }
    if (grandNew) {
      this.profile.unlocksSeen.push(this.pack.finale.id);
      await app.save();
      sfx.unlock();
      app.particles.confetti(new THREE.Vector3(0, 8, 0), 160, 3);
      void app.narrator.speak(lines.say('grand.unlock', 'The Grand Tour is open! Can you find all fifty states?'));
    }
    if (opts.world != null) await this.openWorld(opts.world);
    else await this.showHub();
    if (this.profile.stats.levelsPlayed >= 1) void import('../ui/installGuide').then((m) => m.maybeShowInstallGuide(app));
  }

  private exit() {
    this.stateTapOff();
    this.offUpdate();
    this.layer?.remove();
    disposeTree(this.extras);
    this.app.pins.clear();
  }

  // ---------------------------------------------------------------- 3D extras

  private buildFog() {
    const geom = makeCloudGeometry();
    const mat = toon('#eceaf3');
    this.pack.worlds.forEach((w, i) => {
      if (isWorldUnlocked(this.pack, this.profile, i) && this.profile.unlocksSeen.includes(w.id)) return;
      const g = new THREE.Group();
      for (const code of w.entities) {
        const s = this.map.get(code);
        const size = s.box.getSize(new THREE.Vector3());
        const n = Math.max(1, Math.min(3, Math.round((size.x * size.z) / 110)));
        for (let k = 0; k < n; k++) {
          const c = new THREE.Mesh(geom, mat);
          const spot = randomPointOn(s, size);
          c.position.set(spot.x, TOP_Y + 1 + Math.random() * 1.2, spot.z);
          c.scale.setScalar(Math.max(0.8, Math.min(2.4, Math.sqrt(size.x * size.z) / 6)) * (0.8 + Math.random() * 0.4));
          c.userData.base = c.position.clone();
          c.userData.phase = Math.random() * 6;
          c.raycast = () => {};
          c.userData.keep = true;
          g.add(c);
        }
      }
      g.userData.keep = false;
      this.fog.set(i, g);
      this.extras.add(g);
    });
    // the shared cloud geometry is disposed with the extras group
    const holder = new THREE.Mesh(geom, mat);
    holder.visible = false;
    this.extras.add(holder);
  }

  private dustyCodes() {
    const clock = this.app.clock();
    return unlockedCodes(this.pack, this.profile).filter((c) => isDusty(this.profile.srs[c], clock));
  }

  private buildDust() {
    this.dust.clear();
    const codes = this.dustyCodes();
    if (!codes.length) return;
    const pts: number[] = [];
    for (const c of codes) {
      const s = this.map.get(c);
      s.dusty = true;
      const size = s.box.getSize(new THREE.Vector3());
      const n = 14 + Math.min(30, Math.round(size.x * size.z * 0.15));
      for (let i = 0; i < n; i++) pts.push(s.box.min.x + Math.random() * size.x, TOP_Y + 0.3 + Math.random() * 1.6, s.box.min.z + Math.random() * size.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const tex = dustTexture();
    const m = new THREE.PointsMaterial({ size: 0.55, map: tex, transparent: true, depthWrite: false, color: '#b8a88a' });
    const p = new THREE.Points(g, m);
    p.raycast = () => {};
    this.dust.add(p);
    // tint dusty states a little toward dusty beige
    for (const c of codes) {
      const s = this.map.get(c);
      s.topMat.color.lerp(new THREE.Color('#cbbf9f'), 0.35);
    }
  }

  private paintWorlds() {
    this.pack.worlds.forEach((w, i) => {
      const unlocked = isWorldUnlocked(this.pack, this.profile, i) && this.profile.unlocksSeen.includes(w.id);
      this.map.setLooks(w.entities, unlocked ? 'normal' : 'locked');
    });
    this.buildDust();
  }

  private update(dt: number, t: number) {
    for (const g of this.fog.values()) for (const c of g.children) {
      const b = c.userData.base as THREE.Vector3;
      if (b && !c.userData.leaving) c.position.y = b.y + Math.sin(t * 0.9 + c.userData.phase) * 0.25;
    }
    const pts = this.dust.children[0] as THREE.Points | undefined;
    if (pts) pts.rotation.y = 0;
    if (pts && !this.app.stage.reducedMotion) {
      const pos = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) + dt * 0.35;
        pos.setY(i, y > TOP_Y + 2.2 ? TOP_Y + 0.3 : y);
      }
      pos.needsUpdate = true;
    }
    if (this.plane) {
      this.plane.position.y = this.plane.userData.baseY + Math.sin(t * 2) * 0.2;
      this.plane.rotation.z = Math.sin(t * 1.3) * 0.08;
      const prop = this.plane.userData.prop as THREE.Object3D;
      if (prop) prop.rotation.z += dt * 30;
    }
  }

  private async unlockAnimation(i: number) {
    const { app } = this;
    const w = this.pack.worlds[i];
    if (this.layer) this.layer.style.visibility = 'hidden';
    await app.stage.frame(this.map.boxOf(w.entities), { tilt: 0.5, margin: 1.5, ms: 1100 });
    sfx.unlock();
    void app.narrator.speak(lines.say('world.unlock', `${w.name} is open!`));
    const fog = this.fog.get(i);
    const center = this.map.boxOf(w.entities).getCenter(new THREE.Vector3());
    if (fog) {
      for (const c of fog.children) {
        c.userData.leaving = true;
        const from = c.position.clone();
        const dir = from.clone().sub(center).setY(0).normalize().multiplyScalar(18 + Math.random() * 10);
        const s0 = c.scale.x;
        void app.stage.tweens.to(1400, (k) => {
          c.position.copy(from).addScaledVector(dir, k).setY(from.y + k * 4);
          c.scale.setScalar(s0 * (1 - k * 0.9));
        }, { ease: ease.inOutQuad, delay: Math.random() * 300 });
      }
    }
    sfx.whoosh();
    await app.stage.tweens.wait(500);
    // colour wave
    const order = [...w.entities].sort((a, b) => this.map.get(a).center.x - this.map.get(b).center.x);
    for (const code of order) {
      this.map.setLook(code, 'normal');
      void this.map.lift(code, 1.2, 300).then(() => this.map.lift(code, 0, 400));
      this.map.squash(code, 0.4);
      app.particles.confetti(this.map.topOf(code, 1), 30);
      sfx.pop();
      await app.stage.tweens.wait(app.stage.reducedMotion ? 30 : 160);
    }
    await app.stage.tweens.wait(900);
    if (fog) { this.extras.remove(fog); }
    if (this.layer) this.layer.style.visibility = '';
  }

  // ---------------------------------------------------------------- HUD

  private buildHud() {
    const p = this.profile;
    const coins = h('span', {}, String(p.coins));
    this.hud = h('div', { class: 'hud' },
      h('div', { class: 'hud-top' },
        button([svg(avatarSvg(p.avatar, p.cosmetics.equipped.hat), 'avatar'), p.name], async () => {
          this.exit();
          const { showProfiles } = await import('../ui/profiles');
          showProfiles(this.app);
        }, { class: 'chip', sound: 'back', 'aria-label': 'Switch player' }),
        h('div', { class: 'chip coins', 'aria-label': 'Coins' }, h('span', { class: 'ico' }, '🪙'), coins),
        h('div', { class: 'chip stars', 'aria-label': 'Stars' }, h('span', { class: 'ico' }, '⭐'), String(totalStars(p))),
        h('div', { class: 'spacer' }),
        button('📒', () => this.openPassport(), { class: 'icon', 'aria-label': 'Passport sticker book', 'data-testid': 'passport' }),
        button('🛩️', () => this.openHangar(), { class: 'icon', 'aria-label': 'Hangar shop' }),
        button('⚙️', () => this.openSettings(), { class: 'icon', 'aria-label': 'Settings', 'data-testid': 'settings' }),
      ),
    );
    this.hud.querySelectorAll('.btn').forEach((b) => b.classList.add('pe'));
    this.layer = h('div', { style: 'position:absolute;inset:0;pointer-events:none' }, this.hud);
    mount(this.layer);
    (this.hud as any).coinsEl = coins;
    const last = Number(sessionStorage.getItem('mh.coins') ?? p.coins);
    if (last !== p.coins) rollNumber(coins, last, p.coins, 900, () => sfx.tick());
    sessionStorage.setItem('mh.coins', String(p.coins));
  }

  private setBottom(el: HTMLElement | null) {
    this.hud.querySelector('.hud-bottom')?.remove();
    this.hud.querySelector('.world-title')?.remove();
    if (el) this.hud.append(el);
  }

  // ---------------------------------------------------------------- hub view

  private async showHub() {
    const { app } = this;
    this.currentWorld = null;
    app.pins.clear();
    this.removePlane();
    this.map.setCallouts(null);
    const frontier = frontierWorld(this.pack, this.profile);
    const focusCodes = frontier < this.pack.worlds.length ? this.pack.worlds[frontier].entities : this.pack.allCodes;
    await app.stage.frame(this.hubBox(this.map.boxOf(focusCodes).getCenter(new THREE.Vector3()).x), { tilt: 0.5, margin: 1.02 });

    this.pack.worlds.forEach((w, i) => {
      const unlocked = isWorldUnlocked(this.pack, this.profile, i);
      const ws = worldStars(this.pack, this.profile, i);
      const center = this.map.boxOf(w.entities).getCenter(new THREE.Vector3()).setY(TOP_Y + 1);
      const pin = h('div', { class: `world-pin ${unlocked ? '' : 'locked'}` },
        button([h('span', { class: 'e' }, unlocked ? w.emoji : '🔒'), h('span', {}, w.name), unlocked ? h('span', {}, `⭐${ws.got}/${ws.max}`) : null],
          () => (unlocked ? this.openWorld(i) : this.lockedNudge(i)), { 'aria-label': `${w.name}${unlocked ? '' : ' (locked)'}`, 'data-testid': `world-${w.id}`, sound: unlocked ? 'select' : 'none' }),
        h('span', { class: 'num' }, String(i + 1)),
      );
      if (i === frontier) pin.querySelector('.btn')!.classList.add('primary');
      app.pins.add(pin, center);
    });
    // Grand Tour pin
    const gi = this.pack.worlds.length;
    const gUnlocked = isWorldUnlocked(this.pack, this.profile, gi);
    const f = this.pack.finale;
    const gpos = new THREE.Vector3((this.map.fullBox.min.x + this.map.fullBox.max.x) / 2 - 2, TOP_Y + 1, this.map.fullBox.min.z - 1.5);
    app.pins.add(h('div', { class: `world-pin ${gUnlocked ? '' : 'locked'}` },
      button([h('span', { class: 'e' }, gUnlocked ? f.emoji : '🔒'), h('span', {}, f.name)], () => (gUnlocked ? this.openWorld(gi) : this.lockedNudge(gi)), { 'aria-label': f.name, sound: gUnlocked ? 'select' : 'none' })), gpos);

    const dusty = this.dustyCodes();
    this.setBottom(h('div', { class: 'hud-bottom' },
      button('🔍 Explore', () => this.play({ key: 'explore', worldId: '', worldIndex: -1, kind: 'explore', title: 'Explore', icon: '🔍', codes: this.pack.allCodes, reviewPool: [], size: 0 }), { class: 'pe', 'data-testid': 'explore' }),
      dusty.length ? button(['🧹 Dust Off', h('span', { class: 'badge' }, String(dusty.length))], () => this.dustOff(), { class: 'pe primary dust-btn', 'data-testid': 'dust-off' }) : null,
    ));
    this.hud.querySelectorAll('.hud-bottom .btn').forEach((b) => b.classList.add('pe'));

    // tap a state in the hub → open its world
    this.listenStateTaps((code) => {
      const i = this.pack.worldIndexOf.get(code)!;
      if (isWorldUnlocked(this.pack, this.profile, i)) void this.openWorld(i);
      else this.lockedNudge(i);
    });

    if (!this.profile.stats.levelsPlayed && !sessionStorage.getItem('mh.hubHint')) {
      sessionStorage.setItem('mh.hubHint', '1');
      this.pipSay(`Hi ${this.profile.name}! Let's start on the ${this.pack.worlds[0].name}. Tap it!`);
    }
  }

  /** On narrow portrait screens zoom in (the map is then panned with a finger). */
  private hubBox(focusX?: number) {
    const b = this.map.fullBox.clone();
    if (this.app.stage.portrait) {
      const half = (b.max.x - b.min.x) * 0.3;
      const cx = THREE.MathUtils.clamp(focusX ?? (b.min.x + b.max.x) / 2, b.min.x + half * 0.8, b.max.x - half * 0.8);
      b.min.x = cx - half;
      b.max.x = cx + half;
    }
    return b;
  }

  private lockedNudge(i: number) {
    sfx.boop();
    const prev = i - 1 < this.pack.worlds.length ? this.pack.worlds[i - 1] : null;
    this.pipSay(prev ? `Beat the ${prev.name} boss with 2 stars to open this world!` : 'Keep exploring to open this world!');
  }

  private pipSay(text: string) {
    import('../gfx/avatars').then(({ pipSvg }) => {
      this.hud.querySelector('.pip-say')?.remove();
      const el = h('div', { class: 'pip-say' }, svg(pipSvg('happy'), 'pip'), h('div', { class: 'bubble' }, text));
      el.addEventListener('click', () => el.remove());
      this.hud.append(el);
      void this.app.narrator.speak(lines.say('pip', text), { caption: false });
      setTimeout(() => el.remove(), 5000);
    });
  }

  private stateTapOff: () => void = () => {};
  private listenStateTaps(fn: (code: string) => void) {
    this.stateTapOff();
    const canvas = this.app.stage.canvas;
    let down: { x: number; y: number; lx: number; ly: number; panned: boolean } | null = null;
    const st = this.app.stage;
    const box = this.map.fullBox;
    const d = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, panned: false });
    const m = (e: PointerEvent) => {
      if (!down) return;
      if (!down.panned && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 14) down.panned = true;
      if (!down.panned) return;
      // drag to pan around the map (useful when zoomed in on phones)
      const wpp = (2 * st.rig.distance * Math.tan(THREE.MathUtils.degToRad(st.camera.fov) / 2)) / st.size.y;
      st.target.x = THREE.MathUtils.clamp(st.target.x - (e.clientX - down.lx) * wpp, box.min.x + 8, box.max.x - 8);
      st.target.z = THREE.MathUtils.clamp(st.target.z - (e.clientY - down.ly) * wpp * 1.3, box.min.z, box.max.z);
      down.lx = e.clientX;
      down.ly = e.clientY;
    };
    const u = (e: PointerEvent) => {
      if (!down) return;
      const panned = down.panned;
      down = null;
      if (panned) return;
      const code = this.map.pick(e.clientX, e.clientY);
      if (code) fn(code);
    };
    canvas.addEventListener('pointerdown', d);
    window.addEventListener('pointermove', m);
    window.addEventListener('pointerup', u);
    this.stateTapOff = () => {
      canvas.removeEventListener('pointerdown', d);
      window.removeEventListener('pointermove', m);
      window.removeEventListener('pointerup', u);
    };
  }

  // ---------------------------------------------------------------- world view

  private async openWorld(i: number) {
    if (this.busy) return;
    this.busy = true;
    const { app } = this;
    this.currentWorld = i;
    app.pins.clear();
    this.stateTapOff();
    this.hud.querySelector('.pip-say')?.remove();
    const isGrand = i >= this.pack.worlds.length;
    const w = isGrand ? null : this.pack.worlds[i];
    const codes = w ? w.entities : this.pack.allCodes;
    const box = this.map.boxOf(codes);
    app.playMusic(isGrand ? 'grand' : w!.id);
    this.map.setCallouts(null);
    if (w) this.map.setLooks(codes, 'normal');
    await app.stage.frame(box, { tilt: 0.55, margin: isGrand ? 1.05 : 1.55 });

    const levels = worldLevels(this.pack, i);
    const pts = this.nodePositions(box, levels.length);
    this.buildPath(pts);
    let nextIdx = levels.findIndex((l) => stars(this.profile, l.key) === 0 && isLevelUnlocked(this.pack, this.profile, l));
    if (nextIdx < 0) nextIdx = levels.length - 1;

    levels.forEach((l, k) => {
      const unlocked = isLevelUnlocked(this.pack, this.profile, l);
      const st = stars(this.profile, l.key);
      const cls = !unlocked ? 'locked' : k === nextIdx && st === 0 ? 'next' : st > 0 ? 'done' : '';
      const node = h('div', { class: 'level-node' },
        h('span', { class: 'lbl' }, l.title),
        button(unlocked ? l.icon : '🔒', () => (unlocked ? this.play(l) : (sfx.boop(), this.pipSay('Finish the level before this one first!'))), { class: cls, 'aria-label': `${l.title}${unlocked ? '' : ' (locked)'}`, 'data-testid': `level-${l.kind}`, sound: unlocked ? 'select' : 'none' }),
        h('span', { class: 'stars', 'aria-label': `${st} stars` }, unlocked ? '⭐'.repeat(st) + '☆'.repeat(3 - st) : ''),
      );
      app.pins.add(node, pts[k]);
    });
    this.placePlane(pts[nextIdx]);

    const title = h('div', { class: 'world-title' }, isGrand ? `${this.pack.finale.emoji} ${this.pack.finale.name}` : `${w!.emoji} ${w!.name}`);
    this.setBottom(h('div', { class: 'hud-bottom' }, button('◀ All worlds', () => this.backToHub(), { class: 'pe', sound: 'back', 'data-testid': 'back-hub' })));
    this.hud.append(title);
    this.busy = false;
  }

  private async backToHub() {
    this.extras.children.filter((c) => c.userData.path).forEach((c) => disposeTree(c));
    this.paintWorlds();
    await this.showHub();
  }

  /** Lay level nodes along an S-curve in screen space, then pin them to the map. */
  private nodePositions(_box: THREE.Box3, n: number) {
    const st = this.app.stage;
    const W = st.size.x, H = st.size.y;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < n; k++) {
      const t = n === 1 ? 0.5 : k / (n - 1);
      let x: number, y: number;
      if (st.portrait) {
        // keep the first node's label clear of the HUD + world title (~185px) on short phone screens
        const top = Math.max(H * 0.2, 185), bottom = Math.max(top + 200, H * 0.8);
        y = top + t * (bottom - top);
        x = W * (0.5 + Math.sin(t * Math.PI * 2) * 0.24);
      } else {
        x = W * (0.16 + t * 0.68);
        y = H * (0.52 + Math.sin(t * Math.PI * 2) * 0.17);
      }
      pts.push(st.groundPoint(x, y, TOP_Y + 0.6) ?? new THREE.Vector3());
    }
    return pts;
  }

  private buildPath(pts: THREE.Vector3[]) {
    const g = new THREE.Group();
    g.userData.path = true;
    const dotGeom = new THREE.SphereGeometry(0.16, 8, 6);
    const mat = toon('#fffdf8');
    const curve = new THREE.CatmullRomCurve3(pts);
    const len = curve.getLength();
    const n = Math.floor(len / 1.1);
    const inst = new THREE.InstancedMesh(dotGeom, mat, n);
    const m = new THREE.Matrix4();
    for (let k = 0; k < n; k++) {
      const p = curve.getPointAt(k / n);
      m.makeTranslation(p.x, p.y - 0.25, p.z);
      inst.setMatrixAt(k, m);
    }
    inst.raycast = () => {};
    g.add(inst);
    this.extras.add(g);
  }

  private placePlane(at: THREE.Vector3) {
    this.removePlane();
    const p = this.profile;
    this.plane = buildPlane({ ...p.cosmetics.equipped, avatar: p.avatar });
    this.plane.scale.setScalar(0.9);
    this.plane.position.copy(at).add(new THREE.Vector3(3.2, 3, 1.2));
    this.plane.userData.baseY = this.plane.position.y;
    this.plane.rotation.y = -0.8;
    this.extras.add(this.plane);
  }
  private removePlane() {
    if (this.plane) disposeTree(this.plane);
    this.plane = null;
  }

  // ---------------------------------------------------------------- actions

  private async play(spec: LevelSpec) {
    const returnWorld = this.currentWorld;
    this.stateTapOff();
    this.exit();
    let current: LevelSpec | null = spec;
    while (current) {
      const after = await runLevel(this.app, current);
      if (after === 'replay') continue;
      if (after === 'next' && current.worldIndex >= 0) {
        const ls = worldLevels(this.pack, current.worldIndex);
        const k = ls.findIndex((l) => l.key === current!.key);
        const nxt: LevelSpec | undefined = ls[k + 1];
        current = nxt && isLevelUnlocked(this.pack, this.profile, nxt) ? nxt : null;
        continue;
      }
      current = null;
    }
    const world = spec.kind === 'explore' || spec.kind === 'dustoff' ? undefined : (returnWorld ?? spec.worldIndex);
    // a freshly unlocked world gets its fog animation in the hub first
    const unlockedNew = this.pack.worlds.some((w, i) => isWorldUnlocked(this.pack, this.profile, i) && !this.profile.unlocksSeen.includes(w.id));
    showOverworld(this.app, unlockedNew ? {} : { world });
  }

  private dustOff() {
    const clock = this.app.clock();
    const dusty = this.dustyCodes()
      .sort((a, b) => weakness(this.profile.srs[b], clock) + overdueRatio(this.profile.srs[b], clock) - (weakness(this.profile.srs[a], clock) + overdueRatio(this.profile.srs[a], clock)))
      .slice(0, 8);
    void this.play({ key: 'dustoff', worldId: '', worldIndex: -1, kind: 'dustoff', title: 'Dust Off', icon: '🧹', codes: dusty, reviewPool: [], size: Math.max(4, dusty.length) });
  }

  private async openPassport() {
    const { openPassport } = await import('../ui/passport');
    openPassport(this.app);
  }
  private async openHangar() {
    const { openHangar } = await import('../ui/hangar');
    openHangar(this.app, () => {
      const c = (this.hud as any).coinsEl as HTMLElement;
      if (c) c.textContent = String(this.profile.coins);
      sessionStorage.setItem('mh.coins', String(this.profile.coins));
      if (this.plane && this.currentWorld != null) this.placePlane(this.plane.position.clone().sub(new THREE.Vector3(3.2, 3, 1.2)));
    });
  }
  private async openSettings() {
    const { openSettings } = await import('../ui/settings');
    openSettings(this.app, {
      onLeaveProfile: async () => {
        this.exit();
        const { showProfiles } = await import('../ui/profiles');
        showProfiles(this.app);
      },
    });
  }
}

let dustTex: THREE.Texture | null = null;
function dustTexture() {
  if (dustTex) return dustTex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  dustTex = new THREE.CanvasTexture(c);
  dustTex.userData.shared = true;
  return dustTex;
}

/**
 * A random ground point that's actually on the state, not just inside its bounding box (Texas's box
 * reaches over the Hawaii inset, for example). Falls back to the label anchor.
 */
function randomPointOn(s: StateNode, size: THREE.Vector3) {
  for (let tries = 0; tries < 16; tries++) {
    const x = s.box.min.x + Math.random() * size.x, z = s.box.min.z + Math.random() * size.z;
    if (isOnState(s, x, z)) return new THREE.Vector3(x, 0, z);
  }
  return s.anchor.clone();
}
