/** Grown-up gate: hold a button for 3 seconds. Resolves true if passed. */
import { h, button, overlay } from './dom';
import { sfx } from '../audio/sfx';

export const GATE_MS = 3000;

export function grownUpGate(reason = 'Grown-ups only'): Promise<boolean> {
  return new Promise((resolve) => {
    let close = () => {};
    let timer = 0;
    let start = 0;
    let raf = 0;
    const ring = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="none" stroke="#e5e1ea" stroke-width="7"/><circle class="prog" cx="50" cy="50" r="46" fill="none" stroke="#2bb3c0" stroke-width="7" stroke-linecap="round" stroke-dasharray="289" stroke-dashoffset="289"/></svg>`;
    const hold = h('button', { type: 'button', class: 'btn gate-hold', html: `${ring}<span>Hold me<br/>3 seconds</span>`, 'data-testid': 'gate-hold' });
    const prog = () => hold.querySelector('.prog') as SVGCircleElement;
    const reset = () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      prog().style.strokeDashoffset = '289';
    };
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / GATE_MS);
      prog().style.strokeDashoffset = String(289 * (1 - k));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    hold.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      start = performance.now();
      raf = requestAnimationFrame(tick);
      timer = window.setTimeout(() => { sfx.unlock(); close(); resolve(true); }, GATE_MS);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) hold.addEventListener(ev, reset);
    const panel = h('div', { class: 'panel', style: 'text-align:center;display:flex;flex-direction:column;gap:16px;align-items:center' },
      h('h2', {}, `🔐 ${reason}`),
      h('p', { class: 'muted', style: 'margin:0' }, 'Press and hold the button for 3 seconds.'),
      hold,
      button('Cancel', () => { reset(); close(); resolve(false); }, { class: 'small', sound: 'back' }),
    );
    close = overlay(panel);
  });
}
