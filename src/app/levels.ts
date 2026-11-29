/**
 * World/level node paths, unlock rules, and review pools — all derived from the pack.
 */
import type { LoadedPack } from '../geo/pack';
import type { Profile } from '../storage/profiles';

export type LevelKind = 'meet' | 'blaster' | 'drop' | 'courier' | 'nameit' | 'boss' | 'shape' | 'grandboss' | 'dustoff' | 'explore';

export interface LevelSpec {
  key: string;
  worldId: string;
  worldIndex: number; // pack.worlds index, or worlds.length for the finale
  kind: LevelKind;
  title: string;
  icon: string;
  /** the states this level teaches */
  codes: string[];
  /** states from earlier worlds that may be mixed in for review */
  reviewPool: string[];
  /** number of prompts */
  size: number;
}

export const WORLD_PATH: { kind: LevelKind; title: string; icon: string }[] = [
  { kind: 'meet', title: 'Meet', icon: '👋' },
  { kind: 'blaster', title: 'Blaster', icon: '🎯' },
  { kind: 'drop', title: 'Drop', icon: '🧩' },
  { kind: 'courier', title: 'Courier', icon: '✈️' },
  { kind: 'nameit', title: 'Name It', icon: '💬' },
  { kind: 'boss', title: 'Boss', icon: '👾' },
];

export const GRAND_PATH: { kind: LevelKind; title: string; icon: string }[] = [
  { kind: 'blaster', title: 'Coast to Coast', icon: '🎯' },
  { kind: 'shape', title: 'Shape Shot', icon: '🔷' },
  { kind: 'grandboss', title: 'Grand Boss', icon: '👑' },
];

function sizeFor(kind: LevelKind, n: number) {
  switch (kind) {
    case 'meet': return n;
    case 'drop': return n; // pieces; review pieces are added on top
    case 'boss': return Math.max(8, Math.round(n * 1.5));
    case 'grandboss': return 16;
    case 'blaster':
    case 'shape': return 10;
    case 'courier': return Math.min(8, Math.max(5, n + 1));
    default: return Math.max(8, n + 3);
  }
}

export function worldLevels(pack: LoadedPack, worldIndex: number): LevelSpec[] {
  if (worldIndex >= pack.worlds.length) return grandLevels(pack);
  const w = pack.worlds[worldIndex];
  const reviewPool = pack.worlds.slice(0, worldIndex).flatMap((x) => x.entities);
  return WORLD_PATH.map((p) => ({
    key: `${w.id}:${p.kind}`,
    worldId: w.id,
    worldIndex,
    kind: p.kind,
    title: p.title,
    icon: p.icon,
    codes: w.entities,
    reviewPool,
    size: sizeFor(p.kind, w.entities.length),
  }));
}

export function grandLevels(pack: LoadedPack): LevelSpec[] {
  const id = pack.finale.id;
  return GRAND_PATH.map((p) => ({
    key: `${id}:${p.kind}`,
    worldId: id,
    worldIndex: pack.worlds.length,
    kind: p.kind,
    title: p.title,
    icon: p.icon,
    codes: pack.allCodes,
    reviewPool: [],
    size: sizeFor(p.kind, pack.allCodes.length),
  }));
}

export function stars(profile: Profile, key: string) {
  return profile.levels[key] ?? 0;
}

export const BOSS_UNLOCK_STARS = 2;

export function isWorldUnlocked(pack: LoadedPack, profile: Profile, worldIndex: number) {
  if (worldIndex === 0) return true;
  const prev = worldIndex - 1 < pack.worlds.length ? pack.worlds[worldIndex - 1].id : null;
  if (!prev) return false;
  return stars(profile, `${prev}:boss`) >= BOSS_UNLOCK_STARS;
}

export function isLevelUnlocked(pack: LoadedPack, profile: Profile, level: LevelSpec) {
  if (!isWorldUnlocked(pack, profile, level.worldIndex)) return false;
  const path = worldLevels(pack, level.worldIndex);
  const i = path.findIndex((l) => l.key === level.key);
  return i <= 0 || stars(profile, path[i - 1].key) >= 1;
}

/** Highest unlocked world index (finale = worlds.length). */
export function frontierWorld(pack: LoadedPack, profile: Profile) {
  let i = 0;
  while (i < pack.worlds.length && isWorldUnlocked(pack, profile, i + 1)) i++;
  return i;
}

export function worldStars(pack: LoadedPack, profile: Profile, worldIndex: number) {
  const ls = worldLevels(pack, worldIndex);
  return { got: ls.reduce((s, l) => s + stars(profile, l.key), 0), max: ls.length * 3 };
}

export function totalStars(profile: Profile) {
  return Object.values(profile.levels).reduce((a, b) => a + b, 0);
}

/** States in unlocked worlds — eligible for dust/review. */
export function unlockedCodes(pack: LoadedPack, profile: Profile) {
  const out: string[] = [];
  pack.worlds.forEach((w, i) => {
    if (isWorldUnlocked(pack, profile, i)) out.push(...w.entities);
  });
  return out;
}
