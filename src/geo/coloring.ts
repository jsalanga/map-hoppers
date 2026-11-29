/**
 * Graph colouring (DSATUR) so neighbouring regions never share a colour.
 */
export const CANDY_PALETTE = [
  '#ff6b6b', // coral
  '#ffc93c', // sunflower
  '#4ecdc4', // teal
  '#a78bfa', // lilac
  '#7bd96a', // lime
  '#ff9f43', // tangerine
  '#5fa8ff', // sky
  '#ff8fc7', // bubblegum
];

export function colorGraph(nodes: string[], neighbors: Record<string, string[]>, palette = CANDY_PALETTE): Record<string, string> {
  const color: Record<string, number> = {};
  const remaining = new Set(nodes);
  const degree = (n: string) => (neighbors[n] ?? []).filter((m) => remaining.has(m) || m in color).length;
  const saturation = (n: string) => new Set((neighbors[n] ?? []).filter((m) => m in color).map((m) => color[m])).size;

  while (remaining.size) {
    let best = '';
    let bs = -1, bd = -1;
    for (const n of remaining) {
      const s = saturation(n), d = degree(n);
      if (s > bs || (s === bs && d > bd) || (s === bs && d === bd && n < best)) {
        best = n; bs = s; bd = d;
      }
    }
    const used = new Set((neighbors[best] ?? []).filter((m) => m in color).map((m) => color[m]));
    // rotate the starting colour by name hash for variety while staying valid
    let start = 0;
    for (const ch of best) start = (start + ch.charCodeAt(0)) % palette.length;
    let c = -1;
    for (let i = 0; i < palette.length; i++) {
      const k = (start + i) % palette.length;
      if (!used.has(k)) { c = k; break; }
    }
    if (c < 0) throw new Error(`palette too small to colour ${best}`);
    color[best] = c;
    remaining.delete(best);
  }
  return Object.fromEntries(nodes.map((n) => [n, palette[color[n]]]));
}
