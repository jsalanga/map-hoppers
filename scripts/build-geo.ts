/**
 * Converts us-atlas `states-albers-10m` TopoJSON into the compact geometry file
 * referenced by packs/us-states.json.
 *
 *   npx tsx scripts/build-geo.ts
 *
 * Output: packs/us-states.geo.json
 *   { width, height, shapes: { [code]: Polygon[] }, neighbors: { [code]: code[] }, decor: { [id]: Polygon[] } }
 *   Polygon = Ring[] (first ring outer, rest holes); Ring = [x, y][] in projected pixels (975 × 610 canvas).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { feature, neighbors } from 'topojson-client';
import { presimplify, simplify } from 'topojson-simplify';
import type { Topology, GeometryCollection } from 'topojson-specification';

const root = resolve(import.meta.dirname, '..');
const topo = JSON.parse(
  readFileSync(resolve(root, 'node_modules/us-atlas/states-albers-10m.json'), 'utf8'),
) as Topology;
const pack = JSON.parse(readFileSync(resolve(root, 'packs/us-states.json'), 'utf8'));
const fipsToCode = new Map<string, string>(pack.entities.map((e: any) => [e.id, e.code]));

const statesObj = topo.objects.states as GeometryCollection;

// Neighbors from the full-resolution topology (shared arcs).
const nb = neighbors(statesObj.geometries as any);
const neighborMap: Record<string, string[]> = {};
statesObj.geometries.forEach((g, i) => {
  const code = fipsToCode.get(String(g.id));
  if (!code) return;
  neighborMap[code] = nb[i]
    .map((j) => fipsToCode.get(String(statesObj.geometries[j].id)))
    .filter((c): c is string => !!c)
    .sort();
});

// Simplify: drop vertices with triangle area below the threshold (px²).
const MIN_WEIGHT = Number(process.env.GEO_MIN_WEIGHT ?? 0.35);
const simple = simplify(presimplify(topo as any), MIN_WEIGHT) as unknown as Topology;
const fc = feature(simple, simple.objects.states as GeometryCollection) as any;

const r = (n: number) => Math.round(n * 10) / 10;
type Ring = [number, number][];

function cleanRing(ring: number[][]): Ring {
  const out: Ring = [];
  for (const [x, y] of ring) {
    const p: [number, number] = [r(x), r(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  // drop closing duplicate
  if (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (a[0] === b[0] && a[1] === b[1]) out.pop();
  }
  return out;
}

function ringArea(ring: Ring) {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a / 2);
}

function toPolygons(geom: any): Ring[][] {
  const polys: number[][][][] = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  return polys
    .map((p) => p.map(cleanRing).filter((ring) => ring.length >= 3))
    .filter((p) => p.length > 0 && ringArea(p[0]) > 0.6) // drop specks of islands
    .map((p) => [p[0], ...p.slice(1).filter((h) => ringArea(h) > 0.6)]);
}

const shapes: Record<string, Ring[][]> = {};
const decor: Record<string, Ring[][]> = {};
let verts = 0;
for (const f of fc.features) {
  const code = fipsToCode.get(String(f.id));
  const polys = toPolygons(f.geometry);
  polys.forEach((p) => p.forEach((ring) => (verts += ring.length)));
  if (code) shapes[code] = polys;
  else decor[String(f.properties.name).replace(/\s+/g, '')] = polys;
}

// Nation outline (used for the coastline foam), simplified harder.
const nationSimple = simplify(presimplify(topo as any), MIN_WEIGHT * 3) as unknown as Topology;
const nation = feature(nationSimple, nationSimple.objects.nation as any) as any;
decor.nation = (nation.features ?? [nation]).flatMap((f: any) => toPolygons(f.geometry));

const out = { width: 975, height: 610, source: 'us-atlas@3 states-albers-10m', shapes, neighbors: neighborMap, decor };
const json = JSON.stringify(out);
writeFileSync(resolve(root, 'packs/us-states.geo.json'), json);
console.log(`wrote packs/us-states.geo.json: ${Object.keys(shapes).length} shapes, ${verts} vertices, ${(json.length / 1024).toFixed(1)} KB`);
