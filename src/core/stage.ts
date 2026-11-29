/**
 * The single WebGL renderer + scene + camera rig shared by every screen.
 * Handles DPR capping, resize, pause-on-hidden, camera fitting, shake, and picking.
 */
import * as THREE from 'three';
import { Tweens, ease } from './tween';
import { shadowsLookBroken } from './shadowCheck';

export type Updater = (dt: number, t: number) => void;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly tweens = new Tweens();
  readonly raycaster = new THREE.Raycaster();
  /** world-space point the camera looks at */
  readonly target = new THREE.Vector3();
  /** spherical-ish rig: distance and tilt (0 = straight down) and yaw */
  rig = { distance: 90, tilt: 0.55, yaw: 0 };
  reducedMotion = false;
  readonly size = new THREE.Vector2(1, 1);
  private updaters = new Set<Updater>();
  private resizeHandlers = new Set<(w: number, h: number) => void>();
  private shakeAmp = 0;
  private punch = 0;
  private running = false;
  private last = 0;
  private elapsed = 0;
  private raf = 0;
  frameCount = 0;
  /** true when shadows were turned off because this device renders them wrong */
  readonly shadowsOff: boolean;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Shadows are a nice-to-have; drop them where they'd darken the whole map (see shadowCheck.ts).
    // `?noshadow` forces them off for debugging.
    this.shadowsOff = location.search.includes('noshadow') || shadowsLookBroken(this.renderer);
    this.renderer.shadowMap.enabled = !this.shadowsOff;
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 800);
    this.scene.background = new THREE.Color('#9fdcef');
    this.scene.fog = new THREE.Fog('#9fdcef', 260, 520);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.visualViewport?.addEventListener('resize', () => this.resize());
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(canvas);
    // iOS drops WebGL contexts of background tabs under memory pressure, leaving a blank canvas.
    // Ask for the context back, and reload once it's restored (progress lives in IndexedDB).
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.stop(); });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()));
    this.applyRig();
  }

  onUpdate(fn: Updater) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }
  onResize(fn: (w: number, h: number) => void) {
    this.resizeHandlers.add(fn);
    fn(this.size.x, this.size.y);
    return () => this.resizeHandlers.delete(fn);
  }

  resize() {
    // Use the canvas's laid-out size: in an installed iOS web app, innerHeight/100dvh can stop
    // short of the home-indicator strip, leaving a band the map doesn't cover.
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.size.set(w, h);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const fn of this.resizeHandlers) fn(w, h);
  }

  get aspect() {
    return this.size.x / this.size.y;
  }
  get portrait() {
    return this.size.y > this.size.x;
  }

  start() {
    if (this.running || document.hidden) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(50, now - this.last);
      this.last = now;
      this.elapsed += dt;
      this.tweens.update(dt);
      for (const fn of this.updaters) fn(dt / 1000, this.elapsed / 1000);
      this.applyRig();
      this.renderer.render(this.scene, this.camera);
      this.frameCount++;
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** Positions the camera from rig + target, plus shake/punch. */
  applyRig() {
    const { distance, tilt, yaw } = this.rig;
    const d = distance * (1 - this.punch * 0.06);
    const off = new THREE.Vector3(Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), Math.cos(yaw) * Math.sin(tilt)).multiplyScalar(d);
    this.camera.position.copy(this.target).add(off);
    if (this.shakeAmp > 0.001) {
      const a = this.shakeAmp;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
      this.camera.position.z += (Math.random() - 0.5) * a;
      this.shakeAmp *= 0.86;
    }
    this.punch *= 0.88;
    this.camera.lookAt(this.target);
  }

  shake(amount = 0.6) {
    if (this.reducedMotion) return;
    this.shakeAmp = Math.max(this.shakeAmp, amount);
  }
  cameraPunch(amount = 1) {
    if (this.reducedMotion) return;
    this.punch = Math.max(this.punch, amount);
  }

  /** Distance needed to fit a ground-plane box with the current tilt/fov/aspect. */
  fitDistance(box: THREE.Box3, tilt: number, margin = 1.15) {
    const size = box.getSize(new THREE.Vector3());
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.aspect);
    // depth (z) extent appears foreshortened by cos(tilt)
    const depth = size.z * Math.cos(tilt) + size.y * Math.sin(tilt);
    const dv = (depth * margin) / 2 / Math.tan(vfov / 2);
    const dh = (size.x * margin) / 2 / Math.tan(hfov / 2);
    return Math.max(dv, dh, 8);
  }

  /** Smoothly move the camera to frame `box`. Respects reduced motion (shorter move). */
  async frame(box: THREE.Box3, opts: { tilt?: number; ms?: number; margin?: number; yaw?: number; offset?: THREE.Vector3 } = {}) {
    const tilt = opts.tilt ?? this.rig.tilt;
    const center = box.getCenter(new THREE.Vector3());
    center.y = 0;
    if (opts.offset) center.add(opts.offset);
    const dist = this.fitDistance(box, tilt, opts.margin);
    const ms = this.reducedMotion ? Math.min(250, opts.ms ?? 900) : opts.ms ?? 900;
    const from = { t: this.target.clone(), d: this.rig.distance, tilt: this.rig.tilt, yaw: this.rig.yaw };
    const toYaw = opts.yaw ?? 0;
    await this.tweens.to(
      ms,
      (k) => {
        this.target.lerpVectors(from.t, center, k);
        this.rig.distance = from.d + (dist - from.d) * k;
        this.rig.tilt = from.tilt + (tilt - from.tilt) * k;
        this.rig.yaw = from.yaw + (toYaw - from.yaw) * k;
      },
      { ease: ease.inOutCubic, owner: this.rig },
    );
  }

  /** Instantly frame (no tween). */
  snapFrame(box: THREE.Box3, tilt = this.rig.tilt, margin?: number) {
    this.tweens.cancel(this.rig);
    const c = box.getCenter(new THREE.Vector3());
    c.y = 0;
    this.target.copy(c);
    this.rig.tilt = tilt;
    this.rig.yaw = 0;
    this.rig.distance = this.fitDistance(box, tilt, margin);
  }

  /** Normalised device coords from a client point. */
  ndc(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  }

  pick(clientX: number, clientY: number, objects: THREE.Object3D[]) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    return this.raycaster.intersectObjects(objects, false)[0] ?? null;
  }

  /** Intersection of the pointer ray with a horizontal plane at height y. */
  groundPoint(clientX: number, clientY: number, y = 0) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(plane, p) ? p : null;
  }

  /** World → CSS pixel coordinates. */
  toScreen(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * this.size.x, y: (-p.y * 0.5 + 0.5) * this.size.y, visible: p.z < 1 };
  }
}

/** Dispose geometry/materials/textures under an object (skips anything flagged keep). */
export function disposeTree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    if (o.userData.keep) return;
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      if (mat.userData?.shared) continue;
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !v.userData?.shared) v.dispose();
      mat.dispose();
    }
  });
  obj.removeFromParent();
}
