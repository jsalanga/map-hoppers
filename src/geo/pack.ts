/**
 * GeoPack: the data-driven content schema every game mode reads from.
 * Nothing outside this folder should know the pack is about US states.
 */
export type Ring = [number, number][];
export type Polygon = Ring[];

export const PROP_KEYS = [
  'rocket', 'snowpeak', 'cactus', 'diamond', 'bridge', 'mountain', 'submarine', 'star', 'palm', 'peach',
  'volcano', 'potato', 'skyscraper', 'flag', 'corn', 'sunflower', 'horseshoe', 'trumpet', 'lighthouse', 'crab',
  'teapot', 'car', 'canoe', 'riverboat', 'arch', 'bison', 'windmill', 'pickaxe', 'lightbulb', 'balloon',
  'apple', 'biplane', 'wheat', 'buckeye', 'derrick', 'wagon', 'bell', 'sailboat', 'badlands', 'guitar',
  'hat', 'redarch', 'maple', 'house', 'pine', 'greenpeak', 'cheese', 'geyser',
] as const;
export type PropKey = (typeof PROP_KEYS)[number];

export interface Entity {
  id: string;
  code: string;
  name: string;
  capital: string;
  nickname: string;
  facts: string[];
  landmark: PropKey;
}

export interface World {
  id: string;
  name: string;
  emoji: string;
  color: string;
  entities: string[];
}

export interface Finale {
  id: string;
  name: string;
  emoji: string;
  color: string;
}

export interface GeoPackData {
  id: string;
  version: number;
  title: string;
  entityNoun: string;
  geometry: string;
  smallEntities: string[];
  entities: Entity[];
  worlds: World[];
  finale: Finale;
}

export interface GeoFile {
  width: number;
  height: number;
  shapes: Record<string, Polygon[]>;
  neighbors: Record<string, string[]>;
  decor: Record<string, Polygon[]>;
}

export interface LoadedPack extends GeoPackData {
  geo: GeoFile;
  byCode: Map<string, Entity>;
  worldOf: Map<string, World>;
  /** index of the world (0-based) each entity belongs to */
  worldIndexOf: Map<string, number>;
  allCodes: string[];
}

export class PackError extends Error {
  constructor(public problems: string[]) {
    super(`Invalid pack:\n - ${problems.join('\n - ')}`);
  }
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/** Returns a list of problems; empty when the pack is valid. */
export function validatePack(data: unknown, geo: unknown): string[] {
  const p: string[] = [];
  const d = data as Partial<GeoPackData>;
  if (!d || typeof d !== 'object') return ['pack is not an object'];
  for (const k of ['id', 'title', 'entityNoun', 'geometry'] as const) if (!isStr(d[k])) p.push(`missing ${k}`);
  if (typeof d.version !== 'number') p.push('missing version');
  if (!Array.isArray(d.entities) || d.entities.length === 0) p.push('entities must be a non-empty array');
  if (!Array.isArray(d.worlds) || d.worlds.length === 0) p.push('worlds must be a non-empty array');
  if (p.length) return p;

  const codes = new Set<string>();
  const ids = new Set<string>();
  d.entities!.forEach((e, i) => {
    const where = `entities[${i}] (${(e as Entity)?.code ?? '?'})`;
    for (const k of ['id', 'code', 'name', 'capital', 'nickname'] as const) if (!isStr(e[k])) p.push(`${where}: missing ${k}`);
    if (!Array.isArray(e.facts) || e.facts.length === 0 || !e.facts.every(isStr)) p.push(`${where}: needs at least one fact`);
    if (!(PROP_KEYS as readonly string[]).includes(e.landmark)) p.push(`${where}: unknown landmark "${e.landmark}"`);
    if (codes.has(e.code)) p.push(`${where}: duplicate code`);
    if (ids.has(e.id)) p.push(`${where}: duplicate id`);
    codes.add(e.code);
    ids.add(e.id);
  });

  const seen = new Map<string, string>();
  const worldIds = new Set<string>();
  d.worlds!.forEach((w, i) => {
    if (!isStr(w.id) || !isStr(w.name)) p.push(`worlds[${i}]: missing id/name`);
    if (worldIds.has(w.id)) p.push(`worlds[${i}]: duplicate id ${w.id}`);
    worldIds.add(w.id);
    if (!/^#[0-9a-f]{6}$/i.test(w.color ?? '')) p.push(`worlds[${i}]: color must be #rrggbb`);
    if (!Array.isArray(w.entities) || w.entities.length < 2) p.push(`worlds[${i}]: needs at least 2 entities`);
    for (const c of w.entities ?? []) {
      if (!codes.has(c)) p.push(`worlds[${i}]: unknown entity ${c}`);
      if (seen.has(c)) p.push(`entity ${c} is in both ${seen.get(c)} and ${w.id}`);
      seen.set(c, w.id);
    }
  });
  for (const c of codes) if (!seen.has(c)) p.push(`entity ${c} is not in any world`);
  for (const s of d.smallEntities ?? []) if (!codes.has(s)) p.push(`smallEntities: unknown ${s}`);
  if (!d.finale || !isStr(d.finale.id) || !isStr(d.finale.name)) p.push('missing finale');

  const g = geo as Partial<GeoFile>;
  if (!g || typeof g !== 'object' || !g.shapes || !g.neighbors) {
    p.push('geometry file missing shapes/neighbors');
    return p;
  }
  for (const c of codes) {
    const polys = g.shapes[c];
    if (!Array.isArray(polys) || polys.length === 0) p.push(`geometry: no shape for ${c}`);
    const nb = g.neighbors[c];
    if (!Array.isArray(nb)) p.push(`geometry: no neighbor list for ${c}`);
    else for (const n of nb) {
      if (!codes.has(n)) p.push(`geometry: ${c} neighbor ${n} unknown`);
      else if (!g.neighbors[n]?.includes(c)) p.push(`geometry: neighbor ${c}↔${n} not symmetric`);
    }
  }
  return p;
}

export function loadPack(data: unknown, geo: unknown): LoadedPack {
  const problems = validatePack(data, geo);
  if (problems.length) throw new PackError(problems);
  const d = data as GeoPackData;
  const byCode = new Map(d.entities.map((e) => [e.code, e]));
  const worldOf = new Map<string, World>();
  const worldIndexOf = new Map<string, number>();
  d.worlds.forEach((w, i) => w.entities.forEach((c) => (worldOf.set(c, w), worldIndexOf.set(c, i))));
  return {
    ...d,
    geo: geo as GeoFile,
    byCode,
    worldOf,
    worldIndexOf,
    allCodes: d.worlds.flatMap((w) => w.entities),
  };
}

let cached: LoadedPack | null = null;
/** Loads the bundled default pack (no network at runtime). */
export async function loadDefaultPack(): Promise<LoadedPack> {
  if (cached) return cached;
  const [data, geo] = await Promise.all([
    import('../../packs/us-states.json').then((m) => m.default),
    import('../../packs/us-states.geo.json').then((m) => m.default),
  ]);
  cached = loadPack(data, geo);
  return cached;
}
