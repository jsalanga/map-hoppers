import type { LoadedPack } from '../geo/pack';

const cache = new Map<string, string>();

/** SVG silhouette of an entity's shape, fitted to a square viewBox. */
export function silhouetteSvg(pack: LoadedPack, code: string, fill = '#5a5070', stroke = '#2a2140') {
  const key = `${pack.id}/${code}/${fill}/${stroke}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const polys = pack.geo.shapes[code];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of polys) for (const [x, y] of p[0]) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  const w = maxX - minX, hgt = maxY - minY;
  const size = Math.max(w, hgt);
  const pad = size * 0.08;
  const ox = minX - (size - w) / 2 - pad, oy = minY - (size - hgt) / 2 - pad;
  const vb = size + pad * 2;
  const d = polys
    .map((p) => p.map((ring) => 'M' + ring.map(([x, y]) => `${(x - ox).toFixed(1)},${(y - oy).toFixed(1)}`).join('L') + 'Z').join(''))
    .join('');
  const sw = (vb / 100) * 2.4;
  const svg = `<svg viewBox="0 0 ${vb.toFixed(1)} ${vb.toFixed(1)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="${stroke}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round"/></svg>`;
  cache.set(key, svg);
  return svg;
}
