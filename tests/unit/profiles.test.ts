import { describe, it, expect } from 'vitest';
import { migrateProfile, newProfile, sanitizeName, touchSession, PROFILE_SCHEMA, ProfileStore } from '../../src/storage/profiles';
import { MemoryKV } from '../../src/storage/db';

describe('profiles', () => {
  it('sanitises names to a short first name/nickname', () => {
    expect(sanitizeName('  Ada <script>  ')).toBe('Ada script');
    expect(sanitizeName('')).toBe('Explorer');
    expect(sanitizeName('Bartholomew-Jones the Third').length).toBeLessThanOrEqual(14);
  });
  it('migrates a v1 profile', () => {
    const v1 = { schemaVersion: 1, id: 'p1', name: 'Kai', avatar: 'cat', tier: 'ace', createdAt: 1, cosmetics: { owned: [], equipped: { plane: 'plane:sky' } }, levels: { 'w1:meet': 3 }, srs: {} };
    const p = migrateProfile(v1);
    expect(p.schemaVersion).toBe(PROFILE_SCHEMA);
    expect(p.cosmetics.equipped.trail).toBe('trail:none');
    expect(p.cosmetics.equipped.plane).toBe('plane:sky');
    expect(p.levels['w1:meet']).toBe(3);
    expect(p.unlocksSeen).toEqual(['w1']);
  });
  it('starts a new session only after 30 minutes idle', () => {
    const p = newProfile('Kai', 'cat', 'ace', 0);
    touchSession(p, 0, true);
    expect(p.session.count).toBe(1);
    touchSession(p, 10 * 60_000);
    expect(p.session.count).toBe(1);
    touchSession(p, 50 * 60_000);
    expect(p.session.count).toBe(2);
  });
  it('round-trips export/import', async () => {
    const store = new ProfileStore(new MemoryKV());
    const p = newProfile('Mia', 'owl', 'junior');
    p.coins = 42;
    await store.save(p);
    const json = await store.exportAll();
    const store2 = new ProfileStore(new MemoryKV());
    expect(await store2.importAll(json)).toBe(1);
    expect((await store2.list())[0]).toMatchObject({ name: 'Mia', coins: 42 });
    await expect(store2.importAll('{"nope":1}')).rejects.toThrow(/not a Map Hoppers backup/);
  });
});
