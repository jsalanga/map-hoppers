/**
 * Profile model, migrations, and the store (IndexedDB-backed).
 */
import type { SrsCard } from '../learning/srs';
import { TIERS, type Tier } from '../learning/scoring';
import type { KV } from './db';

export const PROFILE_SCHEMA = 2;
export const MAX_PROFILES = 6;

export interface ProfileSettings {
  voice: boolean;
  reduceMotion: boolean;
  musicVolume: number;
  sfxVolume: number;
  musicMuted: boolean;
  sfxMuted: boolean;
}

export interface Profile {
  schemaVersion: number;
  id: string;
  name: string;
  avatar: string;
  tier: Tier;
  createdAt: number;
  settings: ProfileSettings;
  coins: number;
  /** best stars per level key, e.g. "w1:blaster" */
  levels: Record<string, number>;
  srs: Record<string, SrsCard>;
  session: { count: number; lastAt: number };
  cosmetics: { owned: string[]; equipped: { plane: string; decal: string; hat: string; trail: string } };
  /** world ids whose unlock animation has already played */
  unlocksSeen: string[];
  milestones: number[];
  stats: { answers: number; correct: number; levelsPlayed: number; playMs: number };
}

export function defaultSettings(tier: Tier): ProfileSettings {
  return {
    voice: TIERS[tier].voiceDefault,
    reduceMotion: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    musicVolume: 0.5,
    sfxVolume: 0.8,
    musicMuted: false,
    sfxMuted: false,
  };
}

export function newProfile(name: string, avatar: string, tier: Tier, now = Date.now()): Profile {
  return {
    schemaVersion: PROFILE_SCHEMA,
    id: `p_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: sanitizeName(name),
    avatar,
    tier,
    createdAt: now,
    settings: defaultSettings(tier),
    coins: 0,
    levels: {},
    srs: {},
    session: { count: 0, lastAt: 0 },
    cosmetics: { owned: ['plane:red', 'decal:none', 'hat:none', 'trail:none'], equipped: { plane: 'plane:red', decal: 'decal:none', hat: 'hat:none', trail: 'trail:none' } },
    unlocksSeen: ['w1'],
    milestones: [],
    stats: { answers: 0, correct: 0, levelsPlayed: 0, playMs: 0 },
  };
}

/** First name / nickname only: strip anything unusual, limit length. */
export function sanitizeName(name: string) {
  return name.replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Explorer';
}

/** migrations[v] upgrades a profile from schema v to v+1 */
const migrations: Record<number, (p: any) => any> = {
  // v1 had no cosmetics trail/unlocksSeen
  1: (p) => ({
    ...p,
    cosmetics: { ...p.cosmetics, equipped: { trail: 'trail:none', ...p.cosmetics?.equipped } },
    unlocksSeen: p.unlocksSeen ?? ['w1'],
    schemaVersion: 2,
  }),
};

export function migrateProfile(raw: any): Profile {
  let p = { ...raw };
  let v = p.schemaVersion ?? 1;
  while (v < PROFILE_SCHEMA) {
    const m = migrations[v];
    if (!m) throw new Error(`no migration from profile schema ${v}`);
    p = m(p);
    v = p.schemaVersion;
  }
  // fill any new defaults defensively
  const base = newProfile(p.name ?? 'Explorer', p.avatar ?? 'fox', p.tier ?? 'explorer', p.createdAt ?? Date.now());
  return {
    ...base,
    ...p,
    settings: { ...base.settings, ...p.settings },
    stats: { ...base.stats, ...p.stats },
    cosmetics: { owned: p.cosmetics?.owned ?? base.cosmetics.owned, equipped: { ...base.cosmetics.equipped, ...p.cosmetics?.equipped } },
    id: p.id ?? base.id,
  };
}

const SESSION_GAP_MS = 30 * 60 * 1000;
/** Starts a new SRS session if this is a new visit (≥ 30 min since last activity). */
export function touchSession(p: Profile, now = Date.now(), force = false) {
  if (force || now - p.session.lastAt >= SESSION_GAP_MS) p.session.count += 1;
  p.session.lastAt = now;
}

export class ProfileStore {
  constructor(private kv: KV) {}

  async list(): Promise<Profile[]> {
    const all = await this.kv.getAll<any>('profiles');
    return all.map(migrateProfile).sort((a, b) => a.createdAt - b.createdAt);
  }
  async get(id: string) {
    const p = await this.kv.get<any>('profiles', id);
    return p ? migrateProfile(p) : undefined;
  }
  async save(p: Profile) {
    await this.kv.put('profiles', JSON.parse(JSON.stringify(p)));
  }
  async remove(id: string) {
    await this.kv.delete('profiles', id);
  }
  async getMeta<T>(key: string) {
    return this.kv.get<T>('meta', key);
  }
  async setMeta(key: string, value: unknown) {
    await this.kv.put('meta', value, key);
  }

  async exportAll() {
    return JSON.stringify({ app: 'map-hoppers', exportVersion: 1, exportedAt: new Date().toISOString(), profiles: await this.list() }, null, 1);
  }

  /** Replaces profiles with those in the export (validated). Returns the count imported. */
  async importAll(json: string) {
    const data = JSON.parse(json);
    if (data?.app !== 'map-hoppers' || !Array.isArray(data.profiles)) throw new Error('That file is not a Map Hoppers backup.');
    const profiles = data.profiles.slice(0, MAX_PROFILES).map(migrateProfile);
    for (const p of profiles) if (typeof p.id !== 'string' || typeof p.name !== 'string') throw new Error('Backup has a broken profile.');
    await this.kv.clear('profiles');
    for (const p of profiles) await this.save(p);
    return profiles.length;
  }
}
