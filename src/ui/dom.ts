/** Minimal DOM helpers — no framework. */
import { sfx } from '../audio/sfx';

type Child = Node | string | number | null | undefined | false;
type Props = Record<string, any> & { class?: string; style?: Partial<CSSStyleDeclaration> | string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') typeof v === 'string' ? (el.style.cssText = v) : Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** A big, juicy button with a tap sound. */
export function button(label: Child | Child[], onClick: (e: MouseEvent) => void, opts: Props & { sound?: 'select' | 'back' | 'tap' | 'none' } = {}) {
  const { sound = 'select', class: cls = '', ...rest } = opts;
  return h('button', {
    type: 'button',
    class: `btn ${cls}`,
    onclick: (e: MouseEvent) => {
      if (sound !== 'none') sfx[sound]();
      onClick(e);
    },
    ...rest,
  }, ...(Array.isArray(label) ? label : [label]));
}

export const ui = () => document.getElementById('ui')!;

/** Replace the main UI layer with a screen element. */
export function mount(el: HTMLElement) {
  const root = ui();
  root.replaceChildren(el);
  return el;
}

/** Overlay (modal) on top of the current screen. Returns a close function. */
export function overlay(el: HTMLElement, opts: { onClose?: () => void; dismissable?: boolean } = {}) {
  const wrap = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true' }, el);
  const close = () => {
    wrap.classList.add('closing');
    setTimeout(() => wrap.remove(), 180);
    opts.onClose?.();
  };
  if (opts.dismissable) wrap.addEventListener('click', (e) => e.target === wrap && close());
  document.body.append(wrap);
  return close;
}

export function caption(text: string | null) {
  const c = document.getElementById('caption')!;
  if (!text) {
    c.classList.remove('show');
    return;
  }
  c.textContent = text;
  c.classList.add('show');
}

export interface ToastAction { label: string; onAction?: () => void; primary?: boolean }

/** Small message at the top of the screen. `ms: 0` keeps it until a button is tapped. */
export function toast(text: string, opts: { action?: string; onAction?: () => void; actions?: ToastAction[]; ms?: number; testId?: string } = {}) {
  const t = h('div', { class: 'toast', role: 'status' }, h('span', {}, text));
  if (opts.testId) t.dataset.testid = opts.testId;
  const close = () => { t.classList.add('closing'); setTimeout(() => t.remove(), 300); };
  const actions = opts.actions ?? (opts.action ? [{ label: opts.action, onAction: opts.onAction, primary: true }] : []);
  if (actions.length) {
    t.append(h('div', { class: 'toast-actions' }, ...actions.map((a) =>
      button(a.label, () => { close(); a.onAction?.(); }, { class: a.primary ? 'small go' : 'small ghost', sound: 'tap' }))));
  }
  document.getElementById('toasts')!.append(t);
  if (opts.ms !== 0) setTimeout(close, opts.ms ?? 3200);
  return t;
}

export function svg(markup: string, cls = '') {
  const s = h('span', { class: `svg ${cls}`, html: markup });
  return s;
}

/** Slot-machine style number roll. */
export function rollNumber(el: HTMLElement, from: number, to: number, ms = 900, onTick?: () => void) {
  const start = performance.now();
  let lastShown = from;
  const step = (now: number) => {
    const k = Math.min(1, (now - start) / ms);
    const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    if (v !== lastShown) { onTick?.(); lastShown = v; }
    el.textContent = String(v);
    el.classList.toggle('rolling', k < 1);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}
