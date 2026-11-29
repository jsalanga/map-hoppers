/**
 * Builds the shared 3D map from a pack: extruded toon states with contour outlines,
 * enlarged hit areas + callout tabs for small states, inset frames, ocean, coastline foam.
 */
import * as THREE from 'three';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { LoadedPack, Polygon } from './pack';
import { colorGraph } from './coloring';
import { toonGradient, addOutline } from '../gfx/toon';
import { disposeTree, type Stage } from '../core/stage';
import { ease } from '../core/tween';

export const PX = 0.1; // projected pixel → world units
export const DEPTH = 1.1;
const BEVEL = 0.14;
export const TOP_Y = DEPTH + BEVEL * 2; // height of a state's top face above its base
export const SEA_Y = 0.3;

const GREY = new THREE.Color('#c9c4cf');
const LOCK_GREY = new THREE.Color('#9d98a8');

export type StateLook = 'normal' | 'dim' | 'locked' | 'hidden' | 'slot' | 'ghost';

export interface StateNode {
  code: string;
  group: THREE.Group;
  mesh: THREE.Mesh;
  outline: LineSegments2;
  topMat: THREE.MeshToonMaterial;
  sideMat: THREE.MeshToonMaterial;
  color: THREE.Color;
  /** pivot (bbox centre) on the ground */
  center: THREE.Vector3;
  /** label anchor on the ground (centroid of largest polygon) */
  anchor: THREE.Vector3;
  box: THREE.Box3;
  area: number;
  small: boolean;
  hit?: THREE.Mesh;
  tab?: THREE.Group;
  look: StateLook;
  lift: number;
  dusty: boolean;
}

function ringArea(r: [number, number][]) {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}
function ringCentroid(r: [number, number][]) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length];
    const f = x1 * y2 - x2 * y1;
    a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  a /= 2;
  return a === 0 ? r[0] : [cx / (6 * a), cy / (6 * a)];
}

export class GameMap {
  readonly root = new THREE.Group();
  readonly states = new Map<string, StateNode>();
  readonly colors: Record<string, string>;
  readonly outlineMat: LineMaterial;
  readonly foamMat: LineMaterial;
  readonly decor = new THREE.Group();
  readonly ocean: THREE.Mesh;
  readonly fullBox = new THREE.Box3();
  private oceanUniforms = { time: { value: 0 }, deep: { value: new THREE.Color('#4fc3e8') }, light: { value: new THREE.Color('#9be3f5') } };
  private tabsVisible = new Set<string>();
  private bobbing = new Map<string, number>();
  private worldPerPixel = 0.1;

  constructor(readonly pack: LoadedPack, readonly stage: Stage) {
    const { geo } = pack;
    this.colors = colorGraph(pack.allCodes, geo.neighbors);
    this.outlineMat = new LineMaterial({ color: 0x2a2140, linewidth: 2.4, worldUnits: false });
    this.foamMat = new LineMaterial({ color: 0xffffff, linewidth: 3, transparent: true, opacity: 0.8, worldUnits: false });
    stage.onResize((w, h) => {
      this.outlineMat.resolution.set(w, h);
      this.foamMat.resolution.set(w, h);
      const narrow = Math.min(w, h) < 500;
      this.outlineMat.linewidth = narrow ? 1.8 : 2.4;
    });

    const small = new Set(pack.smallEntities);
    for (const code of pack.allCodes) this.states.set(code, this.buildState(code, geo.shapes[code], small.has(code)));
    for (const s of this.states.values()) this.fullBox.union(s.box);

    // DC & other non-playable decor pieces
    for (const [key, polys] of Object.entries(geo.decor)) {
      if (key === 'nation') continue;
      const m = this.extrude(polys, new THREE.Vector3(), DEPTH * 0.98);
      const mesh = new THREE.Mesh(m, new THREE.MeshToonMaterial({ color: '#e9e4ee', gradientMap: toonGradient() }));
      this.decor.add(mesh);
    }
    this.buildFoam(geo.decor.nation ?? []);
    this.buildInsetFrames();
    this.buildTabs();
    this.root.add(this.decor);

    this.ocean = this.buildOcean();
    this.root.add(this.ocean);

    stage.onUpdate((dt, t) => this.update(dt, t));
  }

  private toWorld(x: number, y: number) {
    const { width, height } = this.pack.geo;
    return new THREE.Vector2((x - width / 2) * PX, (y - height / 2) * PX);
  }

  /** Shapes are built in a local frame around `pivot` (world x/z). */
  private extrude(polys: Polygon[], pivot: THREE.Vector3, depth = DEPTH) {
    const shapes: THREE.Shape[] = [];
    for (const poly of polys) {
      const toV = (r: [number, number][]) => r.map(([x, y]) => {
        const w = this.toWorld(x, y);
        return new THREE.Vector2(w.x - pivot.x, -(w.y - pivot.z));
      });
      const outer = toV(poly[0]);
      if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
      const shape = new THREE.Shape(outer);
      for (const h of poly.slice(1)) {
        const hv = toV(h);
        if (!THREE.ShapeUtils.isClockWise(hv)) hv.reverse();
        shape.holes.push(new THREE.Path(hv));
      }
      shapes.push(shape);
    }
    const g = new THREE.ExtrudeGeometry(shapes, {
      depth,
      bevelEnabled: true,
      bevelThickness: BEVEL,
      bevelSize: 0.07,
      bevelSegments: 1,
      curveSegments: 1,
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, BEVEL, 0);
    return g;
  }

  private buildState(code: string, polys: Polygon[], isSmall: boolean): StateNode {
    // bbox + anchor in world coords
    const box = new THREE.Box3();
    let bestArea = -1, anchor2 = [0, 0] as number[], area = 0;
    for (const poly of polys) {
      for (const [x, y] of poly[0]) {
        const w = this.toWorld(x, y);
        box.expandByPoint(new THREE.Vector3(w.x, 0, w.y));
      }
      const a = Math.abs(ringArea(poly[0]));
      area += a;
      if (a > bestArea) { bestArea = a; anchor2 = ringCentroid(poly[0]); }
    }
    box.max.y = TOP_Y;
    const center = box.getCenter(new THREE.Vector3()).setY(0);
    const aw = this.toWorld(anchor2[0], anchor2[1]);
    const anchor = new THREE.Vector3(aw.x, 0, aw.y);

    const color = new THREE.Color(this.colors[code]);
    const topMat = new THREE.MeshToonMaterial({ color: color.clone(), gradientMap: toonGradient() });
    const sideMat = new THREE.MeshToonMaterial({ color: color.clone().multiplyScalar(0.72), gradientMap: toonGradient() });
    const geom = this.extrude(polys, center);
    const mesh = new THREE.Mesh(geom, [topMat, sideMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.code = code;

    // contour outline on the top face
    const seg: number[] = [];
    const y = TOP_Y + 0.01;
    for (const poly of polys) for (const ring of poly) {
      for (let i = 0; i < ring.length; i++) {
        const a = this.toWorld(ring[i][0], ring[i][1]);
        const b = this.toWorld(ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1]);
        seg.push(a.x - center.x, y, a.y - center.z, b.x - center.x, y, b.y - center.z);
      }
    }
    const lg = new LineSegmentsGeometry();
    lg.setPositions(seg);
    const outline = new LineSegments2(lg, this.outlineMat);
    outline.raycast = () => {};

    const group = new THREE.Group();
    group.position.copy(center);
    group.add(mesh, outline);
    group.name = code;
    this.root.add(group);

    const node: StateNode = { code, group, mesh, outline, topMat, sideMat, color, center, anchor, box, area: area * PX * PX, small: isSmall, look: 'normal', lift: 0, dusty: false };

    if (isSmall) {
      const hit = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.copy(anchor).sub(center).setY(TOP_Y + 0.05);
      hit.userData.code = code;
      hit.userData.isHit = true;
      group.add(hit);
      node.hit = hit;
    }
    return node;
  }

  private buildFoam(polys: Polygon[]) {
    const seg: number[] = [];
    for (const poly of polys) for (const ring of poly) {
      if (Math.abs(ringArea(ring)) < 6) continue;
      for (let i = 0; i < ring.length; i++) {
        const a = this.toWorld(ring[i][0], ring[i][1]);
        const b = this.toWorld(ring[(i + 1) % ring.length][0], ring[(i + 1) % ring.length][1]);
        seg.push(a.x, SEA_Y + 0.02, a.y, b.x, SEA_Y + 0.02, b.y);
      }
    }
    const g = new LineSegmentsGeometry();
    g.setPositions(seg);
    const foam = new LineSegments2(g, this.foamMat);
    foam.raycast = () => {};
    foam.renderOrder = -1;
    this.decor.add(foam);
  }

  private buildInsetFrames() {
    const mat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.8, gapSize: 0.6, transparent: true, opacity: 0.85 });
    for (const code of ['AK', 'HI']) {
      const s = this.states.get(code);
      if (!s) continue;
      const b = s.box.clone().expandByScalar(1.6);
      const y = SEA_Y + 0.03;
      const pts = [
        new THREE.Vector3(b.min.x, y, b.min.z), new THREE.Vector3(b.max.x, y, b.min.z),
        new THREE.Vector3(b.max.x, y, b.max.z), new THREE.Vector3(b.min.x, y, b.max.z), new THREE.Vector3(b.min.x, y, b.min.z),
      ];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      line.computeLineDistances();
      this.decor.add(line);
    }
  }

  /** Callout tabs: chips in a column off the east coast, linked by leader lines. */
  private buildTabs() {
    const smalls = [...this.states.values()].filter((s) => s.small).sort((a, b) => a.anchor.z - b.anchor.z);
    if (!smalls.length) return;
    const spacing = 2.4;
    let lastZ = -Infinity;
    for (const s of smalls) {
      const z = Math.max(s.anchor.z, lastZ + spacing);
      lastZ = z;
      // just off the local east coast: the furthest-east land within a band around this row
      let coast = s.box.max.x;
      for (const o of this.states.values()) {
        if (o.box.min.z - 1.5 <= z && o.box.max.z + 1.5 >= z && o.box.min.x < s.box.max.x + 6) coast = Math.max(coast, Math.min(o.box.max.x, s.box.max.x + 6));
      }
      const x = coast + 2.5;
      const g = new THREE.Group();
      g.position.set(x, SEA_Y + 0.3, z);
      const chip = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.4, 24), new THREE.MeshToonMaterial({ color: s.color, gradientMap: toonGradient() }));
      chip.userData.code = s.code;
      chip.userData.isTab = true;
      chip.castShadow = true;
      addOutline(chip, 0.1);
      g.add(chip);
      const lg = new LineSegmentsGeometry();
      const local = s.anchor.clone().sub(g.position).setY(TOP_Y - 0.3 + 0.05);
      lg.setPositions([0, 0.1, 0, local.x, local.y, local.z]);
      const leader = new LineSegments2(lg, this.outlineMat);
      leader.raycast = () => {};
      g.add(leader);
      g.visible = false;
      g.userData.code = s.code;
      this.root.add(g);
      s.tab = g;
    }
  }

  private buildOcean() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.oceanUniforms, ...THREE.UniformsLib.fog },
      fog: true,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vWorld;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float time; uniform vec3 deep; uniform vec3 light;
        varying vec2 vUv; varying vec3 vWorld;
        #include <fog_pars_fragment>
        void main() {
          float wave = sin(vWorld.z * 0.45 + sin(vWorld.x * 0.18 + time * 0.8) * 1.6 + time * 0.5);
          float band = step(0.96, wave) * step(0.0, sin(vWorld.x * 0.11 + vWorld.z * 0.05 + time * 0.2));
          vec3 col = mix(deep, light, band * 0.8);
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), mat);
    mesh.position.y = SEA_Y - 0.6;
    mesh.receiveShadow = false;
    mesh.raycast = () => {};
    return mesh;
  }

  private update(_dt: number, t: number) {
    this.oceanUniforms.time.value = t;
    for (const [code, phase] of this.bobbing) {
      const s = this.states.get(code)!;
      const y = this.stage.reducedMotion ? 0 : Math.sin(t * 4 + phase) * 0.22;
      s.mesh.position.y = y;
      s.outline.position.y = y;
    }
    this.foamMat.opacity = 0.55 + Math.sin(t * 2.2) * 0.25;
    this.foamMat.linewidth = 2.5 + Math.sin(t * 2.2) * 1.2;
    // keep small-state hit discs ~26 CSS px in radius, tabs ~22 px
    const cam = this.stage.camera;
    const dist = cam.position.distanceTo(this.stage.target);
    this.worldPerPixel = (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / this.stage.size.y;
    for (const s of this.states.values()) {
      if (s.hit) s.hit.scale.setScalar(Math.max(0.6, 26 * this.worldPerPixel));
      if (s.tab) {
        s.tab.visible = this.tabsVisible.has(s.code) && s.look !== 'hidden';
        if (s.tab.visible) {
          const chip = s.tab.children[0];
          const k = Math.min(1.6, Math.max(0.5, 22 * this.worldPerPixel));
          chip.scale.set(k, 1, k);
        }
      }
    }
  }

  // ---------- public API used by scenes & games ----------

  get(code: string) {
    const s = this.states.get(code);
    if (!s) throw new Error(`unknown state ${code}`);
    return s;
  }

  boxOf(codes: Iterable<string>) {
    const b = new THREE.Box3();
    for (const c of codes) b.union(this.get(c).box);
    return b;
  }

  /** Raycast pickables; resolves overlapping small-state hit discs by nearest centre. */
  pick(clientX: number, clientY: number, allowed?: Set<string>): string | null {
    const objs: THREE.Object3D[] = [];
    for (const s of this.states.values()) {
      if (!s.group.visible || s.look === 'hidden') continue;
      if (allowed && !allowed.has(s.code)) continue;
      objs.push(s.mesh);
      if (s.hit) objs.push(s.hit);
      if (s.tab?.visible) objs.push(s.tab.children[0]);
    }
    const rc = this.stage.raycaster;
    rc.setFromCamera(this.stage.ndc(clientX, clientY), this.stage.camera);
    const hits = rc.intersectObjects(objs, false);
    if (!hits.length) return null;
    const tab = hits.find((h) => h.object.userData.isTab);
    if (tab) return tab.object.userData.code;
    const real = hits.find((h) => !h.object.userData.isHit);
    if (real) return real.object.userData.code;
    let best: string | null = null, bd = Infinity;
    for (const h of hits) {
      const c = h.object.getWorldPosition(new THREE.Vector3());
      const d = c.distanceToSquared(h.point);
      if (d < bd) { bd = d; best = h.object.userData.code; }
    }
    return best;
  }

  setCallouts(codes: Iterable<string> | null) {
    this.tabsVisible = new Set(codes ?? []);
  }

  /** Visual state for a whole set at once; others get `rest`. */
  setLooks(codes: Iterable<string>, look: StateLook, rest?: StateLook) {
    const set = new Set(codes);
    for (const s of this.states.values()) {
      if (set.has(s.code)) this.setLook(s.code, look);
      else if (rest) this.setLook(s.code, rest);
    }
  }

  setLook(code: string, look: StateLook) {
    const s = this.get(code);
    s.look = look;
    s.group.visible = look !== 'hidden';
    const base = s.color;
    const top = s.topMat, side = s.sideMat;
    top.transparent = side.transparent = false;
    top.opacity = side.opacity = 1;
    s.outline.visible = true;
    s.mesh.visible = true;
    switch (look) {
      case 'normal':
        top.color.copy(base);
        side.color.copy(base).multiplyScalar(0.72);
        break;
      case 'dim':
        top.color.copy(base).lerp(GREY, 0.72);
        side.color.copy(top.color).multiplyScalar(0.75);
        break;
      case 'locked':
        top.color.copy(LOCK_GREY);
        side.color.copy(LOCK_GREY).multiplyScalar(0.7);
        break;
      case 'slot':
        top.color.set('#f4efe6');
        side.color.set('#d8d0c4');
        break;
      case 'ghost':
        top.color.set('#f4efe6');
        side.color.set('#d8d0c4');
        s.outline.visible = false;
        break;
      case 'hidden':
        break;
    }
    top.emissive.setRGB(0, 0, 0);
  }

  /** Raise/lower a state with a springy bounce. */
  lift(code: string, height: number, ms = 450) {
    const s = this.get(code);
    s.lift = height;
    const from = s.group.position.y;
    return this.stage.tweens.to(ms, (k) => (s.group.position.y = from + (height - from) * k), { ease: height > from ? ease.outBack : ease.outCubic, owner: s.group.position });
  }

  /** Squash & stretch bounce on a state. */
  squash(code: string, amount = 0.35) {
    const s = this.get(code);
    if (this.stage.reducedMotion) amount *= 0.3;
    return this.stage.tweens.to(500, (k) => {
      const w = Math.sin(k * Math.PI * 3) * (1 - k) * amount;
      s.group.scale.set(1 + w * 0.5, 1 - w, 1 + w * 0.5);
    }, { ease: ease.linear, owner: s.group.scale });
  }

  /** Glow pulse via emissive. `times` pulses over `ms`. */
  pulse(code: string, color: THREE.ColorRepresentation = '#ffffff', ms = 1200, times = 3) {
    const s = this.get(code);
    const c = new THREE.Color(color);
    return this.stage.tweens.to(ms, (k) => {
      const v = (Math.sin(k * Math.PI * 2 * times - Math.PI / 2) * 0.5 + 0.5) * (1 - k * 0.3);
      s.topMat.emissive.copy(c).multiplyScalar(v * 0.55);
    }, { ease: ease.linear, owner: s.topMat }).then(() => s.topMat.emissive.setRGB(0, 0, 0));
  }

  glow(code: string, on: boolean, color: THREE.ColorRepresentation = '#fff6b0') {
    const s = this.get(code);
    this.stage.tweens.cancel(s.topMat);
    if (on) s.topMat.emissive.set(color).multiplyScalar(0.45);
    else s.topMat.emissive.setRGB(0, 0, 0);
  }

  /** World position on top of a state's label anchor (follows lift). */
  topOf(code: string, extra = 0) {
    const s = this.get(code);
    return s.group.position.clone().add(s.anchor).sub(s.center).setY(s.group.position.y + TOP_Y + extra);
  }

  /** Gentle whack-a-mole bobbing on a raised state. */
  setBob(code: string, on: boolean) {
    const s = this.get(code);
    if (on) this.bobbing.set(code, Math.random() * 6);
    else {
      this.bobbing.delete(code);
      s.mesh.position.y = 0;
      s.outline.position.y = 0;
    }
  }

  resetAll() {
    for (const c of [...this.bobbing.keys()]) this.setBob(c, false);
    for (const s of this.states.values()) {
      this.stage.tweens.cancel(s.group.position);
      this.stage.tweens.cancel(s.group.scale);
      this.stage.tweens.cancel(s.topMat);
      // drop anything games attached to the state (props, etc.)
      for (const child of [...s.group.children]) {
        if (child === s.mesh || child === s.outline || child === s.hit) continue;
        child.userData.off?.();
        disposeTree(child);
      }
      s.dusty = false;
      s.group.position.copy(s.center);
      s.group.rotation.set(0, 0, 0);
      s.group.scale.setScalar(1);
      s.lift = 0;
      this.setLook(s.code, 'normal');
      if (s.group.parent !== this.root) this.root.add(s.group);
    }
    this.setCallouts(null);
    this.decor.visible = true;
  }
}

const _ray = new THREE.Raycaster();
const _down = new THREE.Vector3(0, -1, 0);
const _from = new THREE.Vector3();
/** True when the ground point (x, z) lies on the state's actual shape (not just its bounding box). */
export function isOnState(s: StateNode, x: number, z: number) {
  s.mesh.updateWorldMatrix(true, false);
  _ray.set(_from.set(x, s.box.max.y + 50, z), _down);
  return _ray.intersectObject(s.mesh, false).length > 0;
}
