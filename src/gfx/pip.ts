/**
 * 3D models built from primitives: Pip the fox pilot (original mascot) and the player's plane.
 */
import * as THREE from 'three';
import { toon, addOutline } from './toon';
import { AVATARS } from './avatars';

const S = (r: number, w = 16, hgt = 12) => new THREE.SphereGeometry(r, w, hgt);

export function buildPip() {
  const g = new THREE.Group();
  const orange = toon('#ff7a2e');
  const cream = toon('#fff4e6');
  const ink = toon('#2a2140');
  const red = toon('#e8564a');
  const lens = toon('#bfeaf5');
  const brown = toon('#6b4a2b');

  const body = new THREE.Mesh(S(0.55), orange);
  body.scale.set(1, 1.1, 0.9);
  body.position.y = 0.6;
  const belly = new THREE.Mesh(S(0.4), cream);
  belly.position.set(0, 0.55, 0.22);
  belly.scale.set(1, 1.1, 0.6);
  const head = new THREE.Group();
  head.position.y = 1.45;
  const skull = new THREE.Mesh(S(0.5), orange);
  const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.5, 14), cream);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, -0.08, 0.5);
  const nose = new THREE.Mesh(S(0.08), ink);
  nose.position.set(0, -0.08, 0.76);
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 4), orange);
  earL.position.set(-0.28, 0.48, 0);
  earL.rotation.z = 0.35;
  const earR = earL.clone();
  earR.position.x = 0.28;
  earR.rotation.z = -0.35;
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 24), brown);
  strap.rotation.x = Math.PI / 2;
  strap.position.y = 0.12;
  const gogL = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 16), lens);
  gogL.rotation.x = Math.PI / 2;
  gogL.position.set(-0.17, 0.12, 0.44);
  const gogR = gogL.clone();
  gogR.position.x = 0.17;
  const eyeL = new THREE.Mesh(S(0.06), ink);
  eyeL.position.set(-0.17, 0.1, 0.5);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.17;
  head.add(skull, muzzle, nose, earL, earR, strap, gogL, gogR, eyeL, eyeR);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.11, 8, 20), red);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.05;
  const tailEnd = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.45, 0.06), red);
  tailEnd.position.set(0.3, 0.85, -0.25);
  tailEnd.rotation.z = -0.6;
  tailEnd.name = 'scarfTail';
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 12), orange);
  tail.position.set(0, 0.45, -0.55);
  tail.rotation.x = -2.1;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.25, 12), cream);
  tip.position.set(0, 0.2, -0.92);
  tip.rotation.x = -2.1;
  g.add(body, belly, head, scarf, tailEnd, tail, tip);
  [noOutline(eyeL), noOutline(eyeR), noOutline(nose)];
  addOutline(g, 0.035);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.userData.head = head;
  return g;
}

function noOutline(m: THREE.Object3D) {
  m.userData.noOutline = true;
  return m;
}

export const PLANE_COLORS: Record<string, string> = {
  'plane:red': '#ff5a4e', 'plane:sky': '#5fa8ff', 'plane:sun': '#ffcc33', 'plane:mint': '#4ecdc4',
  'plane:grape': '#a78bfa', 'plane:bubblegum': '#ff8fc7', 'plane:lime': '#7bd96a', 'plane:night': '#3a3f6b',
};

export interface PlaneLook { plane: string; decal: string; hat: string; trail: string; avatar: string }

/** A cute cartoon plane with the player's avatar as pilot. */
export function buildPlane(look: PlaneLook) {
  const g = new THREE.Group();
  const main = toon(PLANE_COLORS[look.plane] ?? '#ff5a4e');
  const white = toon('#fffdf8');
  const ink = toon('#2a2140');
  const accent = toon(look.decal === 'decal:stars' ? '#ffcc33' : look.decal === 'decal:hearts' ? '#ff6fa8' : look.decal === 'decal:bolt' ? '#ffe14d' : look.decal === 'decal:stripes' ? '#fffdf8' : '#fffdf8');

  const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.5, 6, 14), main);
  fuselage.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.4, 14), white);
  nose.rotation.x = Math.PI / 2;
  nose.position.z = 1.2;
  const prop = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.05), ink);
  prop.position.z = 1.42;
  prop.name = 'prop';
  prop.userData.noOutline = true;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.75), main);
  wing.position.set(0, -0.1, 0.2);
  const wing2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 0.45), main);
  wing2.position.set(0, 0.05, -1.05);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 0.5), main);
  fin.position.set(0, 0.35, -1.05);
  g.add(fuselage, nose, prop, wing, wing2, fin);

  // decal on the wings
  if (look.decal !== 'decal:none') {
    for (const x of [-1.15, 1.15]) {
      let d: THREE.Mesh;
      if (look.decal === 'decal:stripes') d = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 0.78), accent);
      else if (look.decal === 'decal:bolt') d = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), accent);
      else d = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.17, look.decal === 'decal:stars' ? 5 : 16), accent);
      d.position.set(x, -0.08, 0.2);
      d.userData.noOutline = true;
      g.add(d);
    }
  }

  // pilot head (avatar colours)
  const a = AVATARS.find((x) => x.id === look.avatar) ?? AVATARS[0];
  const head = new THREE.Mesh(S(0.34), toon(a.face));
  head.position.set(0, 0.5, 0.15);
  const earMat = toon(a.ear);
  for (const x of [-0.2, 0.2]) {
    const ear = new THREE.Mesh(look.avatar === 'bunny' ? new THREE.CapsuleGeometry(0.07, 0.3, 4, 8) : S(0.11), earMat);
    ear.position.set(x, 0.8, 0.12);
    g.add(ear);
  }
  const eyeL = new THREE.Mesh(S(0.05), ink);
  eyeL.position.set(-0.11, 0.55, 0.45);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;
  [eyeL, eyeR].forEach(noOutline);
  g.add(head, eyeL, eyeR);
  if (look.hat !== 'hat:none') {
    const hatCol = look.hat === 'hat:crown' ? '#ffcc33' : look.hat === 'hat:party' ? '#ff8fc7' : look.hat === 'hat:beanie' ? '#7bd96a' : look.hat === 'hat:explorer' ? '#e8c84a' : look.hat === 'hat:propeller' ? '#ff6b6b' : '#3a7bd5';
    const hat = look.hat === 'hat:party'
      ? new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 12), toon(hatCol))
      : look.hat === 'hat:crown'
        ? new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.22, 6, 1, true), toon(hatCol))
        : new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), toon(hatCol));
    hat.position.set(0, look.hat === 'hat:party' ? 0.98 : 0.74, 0.15);
    if (look.hat === 'hat:crown') (hat.material as THREE.Material).side = THREE.DoubleSide;
    g.add(hat);
  }
  addOutline(g, 0.04);
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.userData.prop = prop;
  return g;
}

/** Trail particles colours for cosmetics. */
export const TRAILS: Record<string, string[]> = {
  'trail:none': [],
  'trail:sparkle': ['#fff6b0', '#ffffff'],
  'trail:rainbow': ['#ff6b6b', '#ffcc33', '#7bd96a', '#5fa8ff', '#a78bfa'],
  'trail:bubbles': ['#bfeaf5', '#e3f7ff'],
  'trail:hearts': ['#ff8fc7', '#ff6fa8'],
};
