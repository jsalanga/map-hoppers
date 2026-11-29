import { describe, it, expect } from 'vitest';
import { mixRound, reviewCount, MIN_REVIEW_RATIO, MAX_REVIEW_RATIO } from '../../src/learning/reviewMix';
import { makeRng } from '../../src/learning/rng';
import type { SrsCard } from '../../src/learning/srs';

const clock = { session: 10, now: 100 * 3_600_000 };
const current = ['ME', 'NH', 'VT', 'MA', 'RI', 'CT'];
const pool = ['WA', 'OR', 'CA', 'AK', 'HI'];

describe('reviewCount', () => {
  it('is zero without a review pool (World 1)', () => {
    expect(reviewCount(10, 0)).toBe(0);
  });
  it('stays within 25–35% for typical round sizes', () => {
    for (const size of [8, 9, 10, 12, 16, 20]) {
      const n = reviewCount(size, 50);
      expect(n / size).toBeGreaterThanOrEqual(MIN_REVIEW_RATIO);
      expect(n / size).toBeLessThanOrEqual(MAX_REVIEW_RATIO);
    }
  });
  it('never exceeds the pool or leaves no room for new states', () => {
    expect(reviewCount(10, 1)).toBe(1);
    expect(reviewCount(3, 10)).toBeLessThan(3);
  });
});

describe('mixRound', () => {
  it('returns the requested size with ~30% review from earlier worlds', () => {
    const r = mixRound({ current, reviewPool: pool, size: 10, cards: {}, clock, rng: makeRng(1) });
    expect(r.items).toHaveLength(10);
    const reviewItems = r.items.filter((c) => pool.includes(c));
    expect(reviewItems.length).toBe(3);
    expect([...r.review].every((c) => pool.includes(c))).toBe(true);
  });
  it('covers every current state at least once', () => {
    const r = mixRound({ current, reviewPool: pool, size: 10, cards: {}, clock, rng: makeRng(2) });
    for (const c of current) expect(r.items).toContain(c);
  });
  it('prioritises weak/overdue review states', () => {
    const strong: SrsCard = { box: 5, lastSession: 10, lastAt: clock.now, seen: 6, correct: 6, wrong: 0 };
    const weak: SrsCard = { box: 0, lastSession: 2, lastAt: 0, seen: 4, correct: 1, wrong: 3 };
    const cards = { WA: strong, OR: strong, CA: weak, AK: strong, HI: weak };
    for (let seed = 0; seed < 20; seed++) {
      const r = mixRound({ current, reviewPool: pool, size: 7, cards, clock, rng: makeRng(seed) });
      expect(r.review.has('CA')).toBe(true);
      expect(r.review.has('HI')).toBe(true);
    }
  });
  it('avoids the same state twice in a row when possible', () => {
    for (let seed = 0; seed < 30; seed++) {
      const r = mixRound({ current: ['A', 'B', 'C'], reviewPool: ['X'], size: 9, cards: {}, clock, rng: makeRng(seed) });
      for (let i = 1; i < r.items.length; i++) expect(r.items[i]).not.toBe(r.items[i - 1]);
    }
  });
  it('is deterministic for a seed', () => {
    const a = mixRound({ current, reviewPool: pool, size: 10, cards: {}, clock, rng: makeRng(42) });
    const b = mixRound({ current, reviewPool: pool, size: 10, cards: {}, clock, rng: makeRng(42) });
    expect(a.items).toEqual(b.items);
  });
});
