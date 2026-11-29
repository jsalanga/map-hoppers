/**
 * Low-poly landmark props built from three.js primitives (generic, no logos or trademarks).
 * Every prop is ~2 units tall with its base at y = 0.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon, addOutline } from './toon';
import type { PropKey } from '../geo/pack';

type B = (g: THREE.Group) => void;

const mesh = (geo: THREE.BufferGeometry, color: string, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, toon(color));
  m.position.set(x, y, z);
  return m;
};
const box = (w: number, h: number, d: number, c: string, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), c, x, y, z);
const cyl = (rt: number, rb: number, h: number, c: string, x = 0, y = 0, z = 0, seg = 12) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), c, x, y, z);
const cone = (r: number, h: number, c: string, x = 0, y = 0, z = 0, seg = 12) => mesh(new THREE.ConeGeometry(r, h, seg), c, x, y, z);
const sph = (r: number, c: string, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 14, 10), c, x, y, z);
const tor = (R: number, r: number, c: string, arc = Math.PI * 2, x = 0, y = 0, z = 0) => mesh(new THREE.TorusGeometry(R, r, 8, 24, arc), c, x, y, z);

const tree = (g: THREE.Group, x: number, z: number, s = 1, c = '#3f9b4f') => {
  g.add(cyl(0.12 * s, 0.15 * s, 0.5 * s, '#8a5a2b', x, 0.25 * s, z));
  g.add(cone(0.6 * s, 0.9 * s, c, x, 0.85 * s, z, 8));
  g.add(cone(0.45 * s, 0.7 * s, c, x, 1.3 * s, z, 8));
};
const mountain = (g: THREE.Group, peak: string, base: string) => {
  g.add(cone(1.2, 1.9, base, 0, 0.95, 0, 6));
  g.add(cone(0.5, 0.8, peak, 0, 1.52, 0, 6));
  g.add(cone(0.7, 1.1, base, 0.9, 0.55, 0.2, 6));
};

const BUILDERS: Record<PropKey, B> = {
  pine: (g) => { tree(g, 0, 0, 1.3); tree(g, 0.8, 0.3, 0.8, '#2f8a45'); },
  apple: (g) => { g.add(sph(0.8, '#e8423f', 0, 0.8, 0)); g.add(cyl(0.05, 0.05, 0.4, '#6b4a2b', 0, 1.7, 0)); const l = sph(0.25, '#5cbf4a', 0.25, 1.75, 0); l.scale.set(1.4, 0.4, 0.8); g.add(l); },
  wagon: (g) => {
    g.add(box(1.8, 0.5, 0.9, '#a0693a', 0, 0.6, 0));
    const cover = mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.7, 14, 1, false, 0, Math.PI), '#fff6e0', 0, 0.85, 0);
    cover.rotation.z = Math.PI / 2; cover.rotation.y = Math.PI / 2; cover.rotation.x = Math.PI / 2; g.add(cover);
    for (const x of [-0.65, 0.65]) for (const z of [-0.5, 0.5]) { const w = tor(0.3, 0.06, '#5a3a1a', Math.PI * 2, x, 0.3, z); g.add(w); }
  },
  bridge: (g) => {
    for (const x of [-0.9, 0.9]) { g.add(box(0.18, 2, 0.18, '#d9472b', x, 1, 0.3)); g.add(box(0.18, 2, 0.18, '#d9472b', x, 1, -0.3)); g.add(box(0.2, 0.15, 0.8, '#d9472b', x, 1.7, 0)); }
    g.add(box(2.8, 0.12, 0.8, '#d9472b', 0, 0.6, 0));
    const cable = tor(1.0, 0.04, '#d9472b', Math.PI, 0, 1.95, 0.3); cable.rotation.z = Math.PI; g.add(cable);
    const cable2 = cable.clone(); cable2.position.z = -0.3; g.add(cable2);
  },
  snowpeak: (g) => mountain(g, '#ffffff', '#7f8fa8'),
  mountain: (g) => mountain(g, '#ffffff', '#8a6f5a'),
  greenpeak: (g) => mountain(g, '#5cbf4a', '#3f8a45'),
  volcano: (g) => { g.add(cyl(0.35, 1.2, 1.4, '#6b4a3a', 0, 0.7, 0, 10)); g.add(cyl(0.36, 0.36, 0.1, '#ff5a1f', 0, 1.42, 0, 10)); g.add(sph(0.3, '#d9d2c5', 0.1, 1.9, 0)); g.add(sph(0.22, '#e8e3da', -0.15, 2.2, 0.1)); },
  lighthouse: (g) => { g.add(cyl(0.35, 0.5, 1.6, '#ffffff', 0, 0.8, 0)); g.add(cyl(0.37, 0.43, 0.3, '#e8423f', 0, 0.9, 0)); g.add(cyl(0.3, 0.3, 0.35, '#ffe14d', 0, 1.78, 0)); g.add(cone(0.38, 0.35, '#e8423f', 0, 2.12, 0)); },
  submarine: (g) => { const b = mesh(new THREE.CapsuleGeometry(0.4, 1.4, 6, 12), '#ffcc33', 0, 0.6, 0); b.rotation.z = Math.PI / 2; g.add(b); g.add(box(0.4, 0.45, 0.3, '#ffcc33', 0.1, 1.15, 0)); g.add(cyl(0.04, 0.04, 0.4, '#5a5070', 0.15, 1.55, 0)); for (const x of [-0.4, 0, 0.4]) g.add(cyl(0.1, 0.1, 0.05, '#bfeaf5', x, 0.65, 0.4)); },
  star: (g) => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.4 : 0.95, a = (i / 10) * Math.PI * 2 + Math.PI / 2; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false }), '#ffcc33', 0, 1.05, -0.15)); },
  palm: (g) => { const t = cyl(0.12, 0.18, 1.8, '#a0693a', 0, 0.9, 0, 8); t.rotation.z = 0.12; g.add(t); for (let i = 0; i < 6; i++) { const l = box(1.0, 0.06, 0.3, '#3fae4f', 0, 0, 0); const a = (i / 6) * Math.PI * 2; l.position.set(0.2 + Math.cos(a) * 0.45, 1.75, Math.sin(a) * 0.45); l.rotation.y = -a; l.rotation.z = -0.4; g.add(l); } g.add(sph(0.12, '#6b4a2b', 0.25, 1.65, 0.1)); },
  peach: (g) => { g.add(sph(0.8, '#ffab76', 0, 0.8, 0)); const l = sph(0.25, '#5cbf4a', 0.2, 1.6, 0); l.scale.set(1.5, 0.4, 0.8); g.add(l); },
  potato: (g) => { const p = sph(0.6, '#c49a6c', 0, 0.55, 0); p.scale.set(1.6, 0.9, 1); g.add(p); for (const [x, z] of [[0.4, 0.4], [-0.5, 0.3], [0.1, 0.55]]) g.add(sph(0.06, '#8a6440', x, 0.75, z)); },
  bison: (g) => { const b = sph(0.6, '#6b4a2b', 0, 0.85, 0); b.scale.set(1.5, 1, 0.9); g.add(b); g.add(sph(0.5, '#4a3020', 0.6, 1.05, 0)); g.add(sph(0.35, '#4a3020', 0.95, 0.8, 0)); for (const z of [-0.2, 0.2]) { const horn = cone(0.06, 0.3, '#f0e8d8', 1.0, 1.15, z); horn.rotation.x = z > 0 ? 0.6 : -0.6; g.add(horn); } for (const x of [-0.5, 0.5]) for (const z of [-0.25, 0.25]) g.add(cyl(0.1, 0.1, 0.5, '#4a3020', x, 0.25, z)); },
  geyser: (g) => { g.add(cyl(0.7, 0.9, 0.2, '#c9c4b8', 0, 0.1, 0)); g.add(cyl(0.15, 0.3, 1.4, '#bfeaf5', 0, 0.9, 0)); g.add(sph(0.4, '#e3f7ff', 0, 1.7, 0)); g.add(sph(0.3, '#ffffff', 0.25, 1.9, 0.1)); g.add(sph(0.25, '#ffffff', -0.2, 2.0, -0.1)); },
  pickaxe: (g) => { const h = cyl(0.07, 0.07, 1.8, '#a0693a', 0, 0.9, 0); h.rotation.z = 0.3; g.add(h); const head = tor(0.55, 0.08, '#b8c0cc', Math.PI * 0.7, 0.35, 1.45, 0); head.rotation.z = Math.PI * 0.15 + 0.3; g.add(head); g.add(sph(0.3, '#d9dde6', -0.5, 0.25, 0.3)); },
  redarch: (g) => { const a = tor(0.8, 0.28, '#d9642b', Math.PI, 0, 0.3, 0); g.add(a); g.add(box(0.6, 0.35, 0.6, '#b8501f', -0.8, 0.17, 0)); g.add(box(0.6, 0.35, 0.6, '#b8501f', 0.8, 0.17, 0)); },
  arch: (g) => { const a = tor(0.9, 0.09, '#c9d1dd', Math.PI, 0, 0, 0); a.scale.y = 2; g.add(a); },
  cactus: (g) => { g.add(cyl(0.25, 0.28, 1.8, '#4fa84a', 0, 0.9, 0, 10)); g.add(sph(0.25, '#4fa84a', 0, 1.8, 0)); const a1 = cyl(0.15, 0.15, 0.6, '#4fa84a', 0.45, 1.1, 0, 8); g.add(a1); g.add(box(0.4, 0.22, 0.22, '#4fa84a', 0.25, 0.85, 0)); g.add(sph(0.15, '#4fa84a', 0.45, 1.4, 0)); const a2 = cyl(0.13, 0.13, 0.5, '#4fa84a', -0.42, 1.3, 0, 8); g.add(a2); g.add(box(0.35, 0.2, 0.2, '#4fa84a', -0.22, 1.08, 0)); g.add(sph(0.13, '#4fa84a', -0.42, 1.55, 0)); g.add(sph(0.12, '#ff8fc7', 0, 2.05, 0)); },
  balloon: (g) => { const b = sph(0.75, '#ff6b6b', 0, 1.55, 0); b.scale.y = 1.15; g.add(b); g.add(tor(0.73, 0.06, '#ffcc33', Math.PI * 2, 0, 1.55, 0)); const t = tor(0.73, 0.06, '#5fa8ff', Math.PI * 2, 0, 1.55, 0); t.rotation.x = Math.PI / 2; g.add(t); g.add(box(0.4, 0.3, 0.4, '#a0693a', 0, 0.25, 0)); for (const x of [-0.15, 0.15]) g.add(cyl(0.015, 0.015, 0.6, '#5a3a1a', x, 0.65, 0)); },
  hat: (g) => { g.add(cyl(1.0, 1.0, 0.08, '#a0693a', 0, 0.3, 0, 20)); const c = cyl(0.45, 0.55, 0.6, '#a0693a', 0, 0.62, 0); g.add(c); g.add(cyl(0.56, 0.56, 0.12, '#4a3020', 0, 0.4, 0)); },
  derrick: (g) => { const t = mesh(new THREE.CylinderGeometry(0.15, 0.7, 2.1, 4, 1, true), '#5a5070', 0, 1.05, 0); (t.material as THREE.Material).side = THREE.DoubleSide; g.add(t); g.add(box(1.2, 0.1, 1.2, '#3a3450', 0, 0.05, 0)); g.add(box(0.3, 0.3, 0.3, '#ffcc33', 0, 2.15, 0)); },
  wheat: (g) => { for (const [x, z, r] of [[0, 0, 0], [0.35, 0.1, 0.2], [-0.3, -0.1, -0.15]]) { const s = cyl(0.04, 0.04, 1.4, '#d9b526', x, 0.7, z); s.rotation.z = r; g.add(s); const h = sph(0.17, '#e8c84a', x - Math.sin(r) * 0.7, 1.55, z); h.scale.y = 2; h.rotation.z = r; g.add(h); } },
  sunflower: (g) => { g.add(cyl(0.06, 0.06, 1.5, '#4f9d4a', 0, 0.75, 0)); const head = new THREE.Group(); head.position.set(0, 1.6, 0.05); head.rotation.x = 0.3; for (let i = 0; i < 10; i++) { const p = sph(0.18, '#ffcc33', Math.cos((i / 10) * Math.PI * 2) * 0.4, Math.sin((i / 10) * Math.PI * 2) * 0.4, 0); p.scale.set(1, 1.6, 0.4); p.rotation.z = (i / 10) * Math.PI * 2 - Math.PI / 2; head.add(p); } const c = cyl(0.3, 0.3, 0.12, '#6b4a2b', 0, 0, 0.05); c.rotation.x = Math.PI / 2; head.add(c); g.add(head); const l = sph(0.2, '#5cbf4a', 0.25, 0.8, 0); l.scale.set(1.5, 0.4, 0.8); g.add(l); },
  corn: (g) => { g.add(cyl(0.07, 0.07, 1.2, '#4f9d4a', 0, 0.6, 0)); const cob = mesh(new THREE.CapsuleGeometry(0.25, 0.7, 4, 10), '#ffd84a', 0.25, 1.2, 0); cob.rotation.z = -0.3; g.add(cob); for (const s of [-1, 1]) { const l = box(0.15, 1.0, 0.05, '#5cbf4a', 0.25 + s * 0.2, 1.0, 0); l.rotation.z = -0.3 + s * 0.35; g.add(l); } },
  windmill: (g) => { const t = mesh(new THREE.CylinderGeometry(0.06, 0.45, 1.9, 4, 1, true), '#8a8fa0', 0, 0.95, 0); (t.material as THREE.Material).side = THREE.DoubleSide; g.add(t); const hub = new THREE.Group(); hub.position.set(0, 1.95, 0.15); hub.name = 'spin'; for (let i = 0; i < 8; i++) { const b = box(0.12, 0.6, 0.03, '#e8e3da', 0, 0.3, 0); const p = new THREE.Group(); p.rotation.z = (i / 8) * Math.PI * 2; p.add(b); hub.add(p); } g.add(hub); g.add(box(0.05, 0.3, 0.6, '#8a8fa0', 0, 1.95, -0.35)); },
  canoe: (g) => { const c = sph(0.5, '#e8642b', 0, 0.25, 0); c.scale.set(2.4, 0.6, 0.8); g.add(c); const p = cyl(0.04, 0.04, 1.4, '#a0693a', 0.3, 0.7, 0); p.rotation.z = 0.8; g.add(p); g.add(tor(0.9, 0.04, '#5fa8ff', Math.PI * 2, 0, 0.05, 0)); },
  cheese: (g) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(1.4, 0); s.lineTo(0, 0.9); s.closePath(); const w = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: false }), '#ffcc33', -0.6, 0, 0.45); w.rotation.x = -Math.PI / 2; g.add(w); for (const [x, z] of [[-0.2, 0.1], [0.1, -0.1]]) g.add(sph(0.1, '#e8a91f', x, 0.92, z)); },
  car: (g) => { g.add(box(1.8, 0.45, 0.9, '#5fa8ff', 0, 0.45, 0)); g.add(box(1.0, 0.4, 0.8, '#5fa8ff', -0.1, 0.85, 0)); g.add(box(0.95, 0.3, 0.82, '#bfeaf5', -0.1, 0.86, 0)); for (const x of [-0.55, 0.55]) for (const z of [-0.45, 0.45]) { const w = cyl(0.22, 0.22, 0.15, '#2a2140', x, 0.22, z, 14); w.rotation.x = Math.PI / 2; g.add(w); } },
  skyscraper: (g) => { g.add(box(0.7, 2.2, 0.7, '#5a5070', 0, 1.1, 0)); g.add(box(0.45, 0.5, 0.45, '#5a5070', 0, 2.45, 0)); g.add(cyl(0.03, 0.03, 0.6, '#d9dde6', 0.1, 2.95, 0)); g.add(box(0.5, 1.4, 0.5, '#7f8fa8', 0.7, 0.7, 0.2)); for (let y = 0.4; y < 2.1; y += 0.35) g.add(box(0.72, 0.08, 0.72, '#ffe14d', 0, y, 0)); },
  flag: (g) => { g.add(cyl(0.05, 0.05, 2.2, '#c9d1dd', 0, 1.1, 0)); const tex = checkerTexture(); const f = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.75), new THREE.MeshToonMaterial({ map: tex, side: THREE.DoubleSide })); f.position.set(0.58, 1.8, 0); f.userData.noOutline = true; g.add(f); },
  buckeye: (g) => { g.add(sph(0.75, '#6b3a1f', 0, 0.75, 0)); const s = sph(0.42, '#d9b98a', 0, 1.2, 0.35); s.scale.set(1, 0.6, 0.6); g.add(s); },
  horseshoe: (g) => { const h = tor(0.7, 0.18, '#b8c0cc', Math.PI * 1.3, 0, 1.0, 0); h.rotation.z = -Math.PI * 0.15 - Math.PI / 2 + Math.PI; g.add(h); },
  guitar: (g) => { const b1 = sph(0.55, '#e8642b', 0, 0.6, 0); b1.scale.z = 0.35; g.add(b1); const b2 = sph(0.42, '#e8642b', 0, 1.15, 0); b2.scale.z = 0.35; g.add(b2); g.add(cyl(0.15, 0.15, 0.05, '#2a2140', 0, 0.85, 0.2).rotateX(Math.PI / 2)); g.add(box(0.15, 1.1, 0.1, '#6b4a2b', 0, 1.9, 0)); g.add(box(0.25, 0.3, 0.12, '#4a3020', 0, 2.5, 0)); },
  rocket: (g) => { g.add(cyl(0.35, 0.35, 1.5, '#ffffff', 0, 1.0, 0)); g.add(cone(0.35, 0.6, '#e8423f', 0, 2.05, 0)); for (let i = 0; i < 3; i++) { const f = box(0.08, 0.5, 0.4, '#e8423f', 0, 0.45, 0); const p = new THREE.Group(); p.rotation.y = (i / 3) * Math.PI * 2; f.position.z = 0.4; p.add(f); g.add(p); } g.add(cyl(0.15, 0.15, 0.05, '#5fa8ff', 0, 1.4, 0.34).rotateX(Math.PI / 2)); g.add(cone(0.25, 0.4, '#ffcc33', 0, 0.1, 0).rotateX(Math.PI)); },
  riverboat: (g) => { g.add(box(1.8, 0.35, 0.8, '#ffffff', 0, 0.3, 0)); g.add(box(1.2, 0.4, 0.7, '#ffffff', -0.1, 0.7, 0)); g.add(box(1.25, 0.06, 0.75, '#e8423f', -0.1, 0.93, 0)); for (const x of [-0.4, 0.2]) g.add(cyl(0.1, 0.1, 0.7, '#2a2140', x, 1.25, 0)); const w = tor(0.35, 0.08, '#e8423f', Math.PI * 2, -1.0, 0.45, 0); w.rotation.y = Math.PI / 2; g.add(w); },
  trumpet: (g) => { const t = cyl(0.08, 0.08, 1.4, '#ffcc33', 0, 1.2, 0); t.rotation.z = Math.PI / 2; g.add(t); const bell = cone(0.4, 0.5, '#ffcc33', 0.85, 1.2, 0, 16); bell.rotation.z = Math.PI / 2; g.add(bell); for (const x of [-0.2, 0, 0.2]) g.add(cyl(0.05, 0.05, 0.3, '#e8a91f', x, 1.42, 0)); g.add(cyl(0.05, 0.05, 1.0, '#c9c4b8', 0, 0.5, 0)); },
  diamond: (g) => { const d = mesh(new THREE.OctahedronGeometry(0.75, 0), '#9fe8ff', 0, 1.1, 0); d.scale.y = 1.3; g.add(d); },
  crab: (g) => { const b = sph(0.6, '#e8423f', 0, 0.45, 0); b.scale.set(1.3, 0.55, 1); g.add(b); for (const s of [-1, 1]) { g.add(sph(0.22, '#e8423f', s * 0.95, 0.75, 0.45)); g.add(cyl(0.05, 0.05, 0.4, '#e8423f', s * 0.75, 0.6, 0.3)); for (let i = 0; i < 3; i++) { const l = cyl(0.04, 0.04, 0.5, '#e8423f', s * 0.8, 0.25, -0.3 + i * 0.25); l.rotation.z = s * 0.9; g.add(l); } g.add(sph(0.08, '#2a2140', s * 0.2, 0.85, 0.4)); } },
  teapot: (g) => { const b = sph(0.6, '#5fa8ff', 0, 0.6, 0); b.scale.y = 0.85; g.add(b); g.add(sph(0.12, '#ffffff', 0, 1.15, 0)); const s = cyl(0.06, 0.12, 0.6, '#5fa8ff', 0.7, 0.75, 0); s.rotation.z = -0.8; g.add(s); const h = tor(0.25, 0.06, '#5fa8ff', Math.PI * 2, -0.65, 0.65, 0); g.add(h); },
  sailboat: (g) => { const hull = box(1.4, 0.3, 0.5, '#a0693a', 0, 0.2, 0); g.add(hull); g.add(cyl(0.04, 0.04, 1.8, '#6b4a2b', 0, 1.2, 0)); const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.9, 0); s.lineTo(0, 1.4); s.closePath(); const sail = mesh(new THREE.ShapeGeometry(s), '#ffffff', 0.05, 0.5, 0); (sail.material as THREE.Material).side = THREE.DoubleSide; sail.userData.noOutline = true; g.add(sail); },
  lightbulb: (g) => { g.add(sph(0.6, '#fff6b0', 0, 1.35, 0)); g.add(cyl(0.3, 0.3, 0.45, '#b8c0cc', 0, 0.6, 0)); g.add(cyl(0.15, 0.25, 0.25, '#5a5070', 0, 0.25, 0)); },
  bell: (g) => { g.add(mesh(new THREE.CylinderGeometry(0.4, 0.8, 1.2, 16, 1, true), '#c99a3a', 0, 0.8, 0)); g.add(sph(0.4, '#c99a3a', 0, 1.4, 0)); g.add(sph(0.15, '#6b4a2b', 0, 0.25, 0)); g.add(box(1.4, 0.15, 0.15, '#6b4a2b', 0, 1.9, 0)); g.add(box(0.03, 0.6, 0.02, '#2a2140', 0.25, 0.9, 0.75)); },
  badlands: (g) => { const cols = ['#d98c5f', '#f2c49b', '#c96f4a', '#e8b08a']; cols.forEach((c, i) => g.add(cyl(1.0 - i * 0.18, 1.1 - i * 0.18, 0.35, c, 0, 0.18 + i * 0.35, 0, 7))); },
  maple: (g) => { g.add(cyl(0.14, 0.18, 0.8, '#8a5a2b', 0, 0.4, 0)); g.add(sph(0.7, '#e8642b', 0, 1.3, 0)); g.add(sph(0.5, '#e8423f', 0.45, 1.1, 0.2)); g.add(sph(0.45, '#ffab3a', -0.4, 1.2, -0.1)); },
  house: (g) => { g.add(box(1.6, 0.9, 0.9, '#e8e3da', 0, 0.45, 0)); const r = cone(1.2, 0.7, '#8a3a2b', 0, 1.25, 0, 4); r.rotation.y = Math.PI / 4; r.scale.z = 0.6; g.add(r); for (const x of [-0.5, 0, 0.5]) g.add(cyl(0.07, 0.07, 0.9, '#ffffff', x, 0.45, 0.5)); g.add(box(0.3, 0.45, 0.05, '#4a3020', 0, 0.22, 0.47)); },
  biplane: (g) => { const b = mesh(new THREE.CapsuleGeometry(0.2, 1.0, 4, 8), '#e8e3da', 0, 1.2, 0); b.rotation.z = Math.PI / 2; g.add(b); g.add(box(0.4, 0.05, 1.8, '#e8e3da', 0.15, 1.0, 0)); g.add(box(0.4, 0.05, 1.8, '#e8e3da', 0.15, 1.45, 0)); for (const z of [-0.7, 0.7]) g.add(cyl(0.02, 0.02, 0.45, '#6b4a2b', 0.15, 1.22, z)); g.add(cyl(0.03, 0.03, 0.9, '#c9c4b8', 0, 0.5, 0)); },
};

export const PROP_EMOJI: Record<string, string> = {
  pine: '🌲', apple: '🍎', wagon: '🛞', bridge: '🌉', snowpeak: '🏔️', mountain: '⛰️', greenpeak: '⛰️', volcano: '🌋', lighthouse: '🗼',
  submarine: '🚢', star: '⭐', palm: '🌴', peach: '🍑', potato: '🥔', bison: '🦬', geyser: '💨', pickaxe: '⛏️', redarch: '🏜️', arch: '🌈',
  cactus: '🌵', balloon: '🎈', hat: '🤠', derrick: '🛢️', wheat: '🌾', sunflower: '🌻', corn: '🌽', windmill: '🌬️', canoe: '🛶', cheese: '🧀',
  car: '🚗', skyscraper: '🏙️', flag: '🏁', buckeye: '🌰', horseshoe: '🐎', guitar: '🎸', rocket: '🚀', riverboat: '⛴️', trumpet: '🎺',
  diamond: '💎', crab: '🦀', teapot: '🫖', sailboat: '⛵', lightbulb: '💡', bell: '🔔', badlands: '🪨', maple: '🍁', house: '🏛️', biplane: '🛩️',
};

let checker: THREE.Texture | null = null;
function checkerTexture() {
  if (checker) return checker;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g.fillStyle = (x + y) % 2 ? '#2a2140' : '#ffffff'; g.fillRect(x * 11, y * 16, 11, 16); }
  checker = new THREE.CanvasTexture(c);
  checker.colorSpace = THREE.SRGBColorSpace;
  checker.userData.shared = true;
  return checker;
}

/** Build a landmark prop. Geometry is merged per material to keep draw calls low. */
export function buildProp(key: PropKey | string, scale = 1): THREE.Group {
  const raw = new THREE.Group();
  (BUILDERS[key as PropKey] ?? BUILDERS.star)(raw);
  raw.updateMatrixWorld(true);
  // merge meshes by material (static props) but keep animated parts separate
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const keepSeparate: THREE.Object3D[] = [];
  raw.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let p: THREE.Object3D | null = m;
    while (p) { if (p.name === 'spin') { keepSeparate.push(p); return; } p = p.parent; }
    if (m.userData.noOutline) { keepSeparate.push(m); return; }
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const mat = m.material as THREE.Material;
    const list = groups.get(mat) ?? [];
    const g2 = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g2.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g2.deleteAttribute(k);
    if (!g2.attributes.uv) g2.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g2.attributes.position.count) * 2), 2));
    list.push(g2);
    groups.set(mat, list);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of groups) {
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    out.add(mesh);
  }
  addOutline(out, 0.05);
  for (const o of [...new Set(keepSeparate)]) {
    o.removeFromParent();
    out.add(o);
    if (o.name === 'spin') addOutline(o, 0.04);
    o.updateMatrix();
  }
  // dispose the unmerged sources
  raw.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !keepSeparate.includes(m) && !keepSeparate.some((k) => k === m.parent || k === m.parent?.parent)) m.geometry.dispose(); });
  out.scale.setScalar(scale);
  out.userData.spin = out.getObjectByName('spin');
  return out;
}

export const PROP_KEYS_BUILT = Object.keys(BUILDERS);
