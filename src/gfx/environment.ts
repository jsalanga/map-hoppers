import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './toon';
import type { Stage } from '../core/stage';

/** Lights + drifting toon clouds. */
export class Environment {
  readonly sun: THREE.DirectionalLight;
  readonly clouds = new THREE.Group();

  constructor(stage: Stage) {
    const hemi = new THREE.HemisphereLight('#fffaf0', '#7aa7c7', 1.6);
    const sun = new THREE.DirectionalLight('#ffffff', 2.2);
    sun.position.set(-30, 80, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -60;
    sun.shadow.camera.right = 60;
    sun.shadow.camera.top = 45;
    sun.shadow.camera.bottom = -45;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 200;
    sun.shadow.bias = -0.0008;
    sun.shadow.radius = 4;
    this.sun = sun;
    stage.scene.add(hemi, sun, sun.target);

    const cloudGeom = makeCloudGeometry();
    const mat = toon('#ffffff');
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Mesh(cloudGeom, mat);
      c.position.set(rnd(-60, 60), rnd(10, 16), rnd(-40, 40));
      c.scale.setScalar(rnd(1.2, 2.4));
      c.rotation.y = rnd(0, Math.PI);
      c.userData.speed = rnd(0.6, 1.4);
      c.userData.phase = rnd(0, 6);
      c.userData.baseY = c.position.y;
      c.raycast = () => {};
      this.clouds.add(c);
    }
    stage.scene.add(this.clouds);
    stage.onUpdate((dt, t) => {
      for (const c of this.clouds.children) {
        c.position.x += dt * c.userData.speed * (stage.reducedMotion ? 0.3 : 1);
        if (c.position.x > 75) c.position.x = -75;
        c.position.y = c.userData.baseY + Math.sin(t * 0.8 + c.userData.phase) * 0.4;
      }
    });
  }

  /** Keep the shadow frustum centred on what the camera is looking at. */
  focusShadows(center: THREE.Vector3, radius: number) {
    const s = this.sun;
    s.target.position.copy(center);
    s.position.copy(center).add(new THREE.Vector3(-30, 80, 40));
    const r = Math.max(15, radius);
    s.shadow.camera.left = -r; s.shadow.camera.right = r;
    s.shadow.camera.top = r; s.shadow.camera.bottom = -r;
    s.shadow.camera.updateProjectionMatrix();
  }
}

export function makeCloudGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const puffs = [[0, 0, 0, 1.6], [1.6, -0.2, 0.2, 1.2], [-1.5, -0.3, -0.1, 1.1], [0.6, 0.7, -0.2, 1.1], [-0.6, 0.5, 0.4, 1]];
  for (const [x, y, z, r] of puffs) parts.push(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}
