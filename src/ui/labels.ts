/** DOM elements pinned to 3D positions (labels, level nodes, floating text). */
import * as THREE from 'three';
import type { Stage } from '../core/stage';

interface Pin {
  el: HTMLElement;
  pos: () => THREE.Vector3;
  offsetY: number;
}

export class PinLayer {
  readonly el: HTMLElement;
  private pins = new Set<Pin>();
  private off: () => void;

  constructor(private stage: Stage, parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    parent.append(this.el);
    this.off = stage.onUpdate(() => this.layout());
  }

  add(el: HTMLElement, pos: THREE.Vector3 | (() => THREE.Vector3), offsetY = 0) {
    const pin: Pin = { el, pos: typeof pos === 'function' ? pos : () => pos, offsetY };
    this.pins.add(pin);
    this.el.append(el);
    this.place(pin);
    return () => this.remove(el);
  }

  remove(el: HTMLElement) {
    for (const p of this.pins) if (p.el === el) this.pins.delete(p);
    el.remove();
  }

  /** Text that floats up from a 3D point and fades. */
  float(text: string, pos: THREE.Vector3, cls = '') {
    const s = this.stage.toScreen(pos);
    const el = document.createElement('div');
    el.className = `float-text ${cls}`;
    el.textContent = text;
    el.style.left = `${s.x}px`;
    el.style.top = `${s.y}px`;
    this.el.append(el);
    setTimeout(() => el.remove(), 1200);
  }

  clear() {
    for (const p of this.pins) p.el.remove();
    this.pins.clear();
  }

  destroy() {
    this.clear();
    this.off();
    this.el.remove();
  }

  private place(p: Pin) {
    const s = this.stage.toScreen(p.pos());
    p.el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + p.offsetY).toFixed(1)}px) translate(-50%, -50%)`;
    p.el.style.visibility = s.visible ? 'visible' : 'hidden';
  }

  private layout() {
    for (const p of this.pins) this.place(p);
  }
}
