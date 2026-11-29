import { describe, it, expect } from 'vitest';
import { starsFor, firstTryAccuracy, comboMultiplier, coinsForAnswer, coinsForStars, tierForAge, type AnswerEvent, type LevelResult } from '../../src/learning/scoring';

const ans = (correct: boolean, firstTry = true, ms = 1000): AnswerEvent => ({ code: 'CA', correct, firstTry, ms });
const res = (answers: AnswerEvent[], completed = true): LevelResult => ({ answers, completed, maxCombo: 0, coinsCollected: 0 });

describe('stars', () => {
  it('0 stars if not completed', () => {
    expect(starsFor(res([ans(true)], false), 'explorer')).toBe(0);
  });
  it('3 / 2 / 1 stars by first-try accuracy', () => {
    expect(starsFor(res(Array(10).fill(0).map((_, i) => ans(i < 9))), 'explorer')).toBe(3);
    expect(starsFor(res(Array(10).fill(0).map((_, i) => ans(i < 7))), 'explorer')).toBe(2);
    expect(starsFor(res(Array(10).fill(0).map((_, i) => ans(i < 3))), 'explorer')).toBe(1);
  });
  it('retries do not count toward accuracy', () => {
    const a = [ans(false), ans(true, false), ans(true), ans(true)];
    expect(firstTryAccuracy(a)).toBeCloseTo(2 / 3);
  });
  it('Ace needs speed for 3 stars', () => {
    const fast = res(Array(10).fill(0).map(() => ans(true, true, 2000)));
    const slow = res(Array(10).fill(0).map(() => ans(true, true, 6500)));
    expect(starsFor(fast, 'ace')).toBe(3);
    expect(starsFor(slow, 'ace')).toBe(2);
    expect(starsFor(slow, 'junior')).toBe(3);
  });
  it('respects an override (Meet)', () => {
    expect(starsFor({ ...res([]), starsOverride: 2 }, 'junior')).toBe(2);
  });
});

describe('coins & combos', () => {
  it('combo multiplier only for Ace, capped at x4', () => {
    expect(comboMultiplier(9, 'explorer')).toBe(1);
    expect(comboMultiplier(0, 'ace')).toBe(1);
    expect(comboMultiplier(3, 'ace')).toBe(2);
    expect(comboMultiplier(30, 'ace')).toBe(4);
  });
  it('no coins for wrong answers', () => {
    expect(coinsForAnswer(false, 5, 'ace')).toBe(0);
    expect(coinsForAnswer(true, 1, 'junior')).toBe(1);
  });
  it('first clears pay double', () => {
    expect(coinsForStars(3, true)).toBe(2 * coinsForStars(3, false));
    expect(coinsForStars(0, true)).toBe(0);
  });
  it('age bands map to tiers', () => {
    expect([5, 7, 8, 10, 11, 13].map(tierForAge)).toEqual(['junior', 'junior', 'explorer', 'explorer', 'ace', 'ace']);
  });
});
