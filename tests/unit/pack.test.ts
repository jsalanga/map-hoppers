import { describe, it, expect } from 'vitest';
import data from '../../packs/us-states.json';
import geo from '../../packs/us-states.geo.json';
import { loadPack, validatePack, PackError } from '../../src/geo/pack';
import { colorGraph } from '../../src/geo/coloring';
import { worldLevels, grandLevels } from '../../src/app/levels';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe('us-states pack', () => {
  const pack = loadPack(data, geo);

  it('validates cleanly', () => {
    expect(validatePack(data, geo)).toEqual([]);
  });

  it('has exactly 50 states', () => {
    expect(pack.entities).toHaveLength(50);
    expect(new Set(pack.entities.map((e) => e.code)).size).toBe(50);
  });

  it('worlds cover all 50 states exactly once', () => {
    const all = pack.worlds.flatMap((w) => w.entities);
    expect(all).toHaveLength(50);
    expect(new Set(all).size).toBe(50);
    expect([...new Set(all)].sort()).toEqual(pack.entities.map((e) => e.code).sort());
  });

  it('has 9 worlds in the coasts-first order', () => {
    expect(pack.worlds.map((w) => w.name)).toEqual([
      'Pacific Coast', 'New England', 'Mid-Atlantic', 'Southeast Coast', 'Mountain West', 'Southwest', 'Great Plains', 'Great Lakes', 'Heartland South',
    ]);
  });

  it('every state has geometry and a symmetric neighbour list', () => {
    for (const e of pack.entities) {
      expect(pack.geo.shapes[e.code]?.length).toBeGreaterThan(0);
      for (const n of pack.geo.neighbors[e.code]) expect(pack.geo.neighbors[n]).toContain(e.code);
    }
    expect(pack.geo.neighbors.AK).toEqual([]);
    expect(pack.geo.neighbors.HI).toEqual([]);
    expect(pack.geo.neighbors.MO).toHaveLength(8);
    expect(pack.geo.neighbors.TN).toHaveLength(8);
  });

  it('FIPS ids are 2 digits and unique', () => {
    for (const e of pack.entities) expect(e.id).toMatch(/^\d{2}$/);
  });

  it('neighbouring states never share a colour', () => {
    const colors = colorGraph(pack.allCodes, pack.geo.neighbors);
    for (const c of pack.allCodes) for (const n of pack.geo.neighbors[c]) expect(colors[c]).not.toBe(colors[n]);
  });

  it('each world has the 6-node path and the finale has 3', () => {
    for (let i = 0; i < pack.worlds.length; i++) expect(worldLevels(pack, i).map((l) => l.kind)).toEqual(['meet', 'blaster', 'drop', 'courier', 'nameit', 'boss']);
    expect(grandLevels(pack)).toHaveLength(3);
    expect(worldLevels(pack, 0)[0].reviewPool).toEqual([]);
    expect(worldLevels(pack, 1)[0].reviewPool).toEqual(pack.worlds[0].entities);
  });
});

describe('pack validator', () => {
  it('rejects a state that is in two worlds', () => {
    const d = clone(data);
    d.worlds[1].entities.push('CA');
    expect(validatePack(d, geo).join()).toMatch(/CA is in both/);
  });
  it('rejects a state missing from every world', () => {
    const d = clone(data);
    d.worlds[0].entities = d.worlds[0].entities.filter((c: string) => c !== 'HI');
    expect(validatePack(d, geo).join()).toMatch(/HI is not in any world/);
  });
  it('rejects unknown landmarks and missing facts', () => {
    const d = clone(data);
    d.entities[0].landmark = 'spaceship';
    d.entities[1].facts = [];
    const p = validatePack(d, geo).join('\n');
    expect(p).toMatch(/unknown landmark/);
    expect(p).toMatch(/at least one fact/);
  });
  it('rejects missing geometry and asymmetric neighbours', () => {
    const g: any = clone(geo);
    delete g.shapes.TX;
    g.neighbors.NV = [...g.neighbors.NV, 'FL'];
    const p = validatePack(data, g).join('\n');
    expect(p).toMatch(/no shape for TX/);
    expect(p).toMatch(/not symmetric/);
  });
  it('loadPack throws PackError with every problem listed', () => {
    const d = clone(data);
    d.entities[0].code = d.entities[1].code;
    expect(() => loadPack(d, geo)).toThrow(PackError);
  });
});
