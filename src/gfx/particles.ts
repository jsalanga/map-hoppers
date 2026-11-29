/**
 * Pooled instanced particles: confetti, sparkles, dust puffs, coin bursts.
 */
import * as THREE from 'three';
import type { Stage } from '../core/stage';

const MAX = 400;
const CONFETTI = ['#ff6b6b', '#ffcc33', '#4ecdc4', '#a78bfa', '#7bd96a', '#ff9f43', '#5fa8ff', '#ff8fc7'];

interface P { alive: boolean; pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Euler; spin: THREE.Vector3; life: number; max: number; size: number; gravity: number; drag: number }

export class Particles {
  private mesh: THREE.InstancedMesh;
  private ps: P[] = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(private stage: Stage) {
    const g = new THREE.PlaneGeometry(1, 1);
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, m, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    for (let i = 0; i < MAX; i++) {
      this.ps.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), life: 0, max: 1, size: 0.3, gravity: 9, drag: 0.98 });
      this.mesh.setColorAt(i, this.color.set('#fff'));
      this.hide(i);
    }
    this.mesh.renderOrder = 5;
    stage.scene.add(this.mesh);
    stage.onUpdate((dt) => this.update(dt));
  }

  private hide(i: number) {
    this.dummy.position.set(0, -999, 0);
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(i, this.dummy.matrix);
  }

  private spawn(n: number, init: (p: P, i: number) => string) {
    if (this.stage.reducedMotion) n = Math.ceil(n * 0.2);
    let made = 0;
    for (let i = 0; i < MAX && made < n; i++) {
      const p = this.ps[i];
      if (p.alive) continue;
      p.alive = true;
      p.life = 0;
      const col = init(p, made);
      this.mesh.setColorAt(i, this.color.set(col));
      made++;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  confetti(at: THREE.Vector3, n = 60, spread = 1) {
    this.spawn(n, (p) => {
      p.pos.copy(at);
      const a = Math.random() * Math.PI * 2;
      const s = (4 + Math.random() * 7) * spread;
      p.vel.set(Math.cos(a) * s * 0.6, 8 + Math.random() * 8, Math.sin(a) * s * 0.6);
      p.rot.set(Math.random() * 6, Math.random() * 6, 0);
      p.spin.set(Math.random() * 10 - 5, Math.random() * 10 - 5, 0);
      p.max = 1.4 + Math.random() * 0.8;
      p.size = 0.35 + Math.random() * 0.25;
      p.gravity = 16;
      p.drag = 0.96;
      return CONFETTI[Math.floor(Math.random() * CONFETTI.length)];
    });
  }

  sparkle(at: THREE.Vector3, color = '#fff6b0', n = 16) {
    this.spawn(n, (p) => {
      p.pos.copy(at);
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      p.vel.set(Math.cos(a) * s, 2 + Math.random() * 5, Math.sin(a) * s);
      p.rot.set(-Math.PI / 2, 0, Math.random() * 3);
      p.spin.set(0, 0, 6);
      p.max = 0.6 + Math.random() * 0.4;
      p.size = 0.3 + Math.random() * 0.2;
      p.gravity = 2;
      p.drag = 0.92;
      return color;
    });
  }

  puff(at: THREE.Vector3, color = '#d9d2c5', n = 14) {
    this.spawn(n, (p) => {
      p.pos.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2));
      p.vel.set((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3);
      p.rot.set(-Math.PI / 2, 0, Math.random() * 3);
      p.spin.set(0, 0, 2);
      p.max = 0.9 + Math.random() * 0.5;
      p.size = 0.6 + Math.random() * 0.5;
      p.gravity = -1;
      p.drag = 0.9;
      return color;
    });
  }

  private update(dt: number) {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const p = this.ps[i];
      if (!p.alive) continue;
      any = true;
      p.life += dt;
      if (p.life >= p.max) {
        p.alive = false;
        this.hide(i);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(Math.pow(p.drag, dt * 60));
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += p.spin.x * dt;
      p.rot.y += p.spin.y * dt;
      p.rot.z += p.spin.z * dt;
      const k = 1 - Math.pow(p.life / p.max, 3);
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.copy(p.rot);
      this.dummy.scale.setScalar(p.size * k);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
