import { describe, it, expect } from 'vitest';
import { review, isDue, overdueRatio, isDusty, isMastered, isHolo, newCard, weakness, MAX_BOX, SESSION_GAP, MAX_HOURS, MIN_HOURS, type SrsCard } from '../../src/learning/srs';

const H = 3_600_000;
const clock = (session: number, hours: number) => ({ session, now: hours * H });

describe('srs.review', () => {
  it('moves up one box on correct', () => {
    let c = review(undefined, true, clock(1, 0));
    expect(c.box).toBe(1);
    c = review(c, true, clock(2, 1));
    expect(c.box).toBe(2);
  });
  it('drops two boxes on wrong, never below 0', () => {
    let c: SrsCard = { ...newCard(clock(1, 0)), box: 4 };
    c = review(c, false, clock(2, 0));
    expect(c.box).toBe(2);
    c = review(c, false, clock(3, 0));
    expect(c.box).toBe(0);
    c = review(c, false, clock(4, 0));
    expect(c.box).toBe(0);
  });
  it('caps at the top box', () => {
    let c: SrsCard = { ...newCard(clock(1, 0)), box: MAX_BOX };
    c = review(c, true, clock(2, 0));
    expect(c.box).toBe(MAX_BOX);
  });
  it('tracks counts and last-seen', () => {
    const c = review(review(undefined, true, clock(1, 0)), false, clock(3, 5));
    expect(c).toMatchObject({ seen: 2, correct: 1, wrong: 1, lastSession: 3, lastAt: 5 * H });
  });
  it('does not mutate the input card', () => {
    const c = { ...newCard(clock(1, 0)), box: 2 };
    const copy = { ...c };
    review(c, true, clock(2, 0));
    expect(c).toEqual(copy);
  });
});

describe('srs scheduling (sessions + time)', () => {
  it('unseen cards are due', () => {
    expect(isDue(undefined, clock(0, 0))).toBe(true);
  });
  it('box 0 is always due', () => {
    const c = review(undefined, false, clock(1, 0));
    expect(isDue(c, clock(1, 0))).toBe(true);
  });
  it('higher boxes need more sessions before they come back', () => {
    for (let b = 1; b <= MAX_BOX; b++) {
      const c: SrsCard = { box: b, lastSession: 10, lastAt: 0, seen: 3, correct: 3, wrong: 0 };
      const enoughTime = MIN_HOURS[b] + 0.01;
      expect(isDue(c, clock(10 + SESSION_GAP[b] - 1, enoughTime))).toBe(false);
      expect(isDue(c, clock(10 + SESSION_GAP[b], enoughTime))).toBe(true);
    }
  });
  it('a burst of sessions in a short time does not make high boxes due (min hours)', () => {
    const c: SrsCard = { box: 4, lastSession: 1, lastAt: 0, seen: 4, correct: 4, wrong: 0 };
    expect(isDue(c, clock(20, 1))).toBe(false);
    expect(isDue(c, clock(20, MIN_HOURS[4]))).toBe(true);
  });
  it('a long absence makes a card due even with no sessions', () => {
    const c: SrsCard = { box: 3, lastSession: 5, lastAt: 0, seen: 3, correct: 3, wrong: 0 };
    expect(isDue(c, clock(5, MAX_HOURS[3] - 1))).toBe(false);
    expect(isDue(c, clock(5, MAX_HOURS[3]))).toBe(true);
  });
  it('overdue ratio grows with time and is 0 when not due', () => {
    const c: SrsCard = { box: 2, lastSession: 1, lastAt: 0, seen: 2, correct: 2, wrong: 0 };
    expect(overdueRatio(c, clock(1, 1))).toBe(0);
    const r1 = overdueRatio(c, clock(3, 3));
    const r2 = overdueRatio(c, clock(6, 3));
    expect(r1).toBeGreaterThanOrEqual(1);
    expect(r2).toBeGreaterThan(r1);
  });
  it('dusty = seen, learned and clearly overdue', () => {
    const c: SrsCard = { box: 2, lastSession: 1, lastAt: 0, seen: 2, correct: 2, wrong: 0 };
    expect(isDusty(c, clock(2, 3))).toBe(false);
    expect(isDusty(c, clock(5, 3))).toBe(true);
    expect(isDusty(undefined, clock(99, 9999))).toBe(false);
  });
  it('mastery at box 3, holographic at box 5', () => {
    expect(isMastered({ box: 2 } as SrsCard)).toBe(false);
    expect(isMastered({ box: 3 } as SrsCard)).toBe(true);
    expect(isHolo({ box: 4 } as SrsCard)).toBe(false);
    expect(isHolo({ box: 5 } as SrsCard)).toBe(true);
  });
  it('weak cards rank above strong ones', () => {
    const now = clock(3, 2);
    const weak: SrsCard = { box: 0, lastSession: 2, lastAt: 0, seen: 3, correct: 0, wrong: 3 };
    const strong: SrsCard = { box: 5, lastSession: 2, lastAt: 0, seen: 5, correct: 5, wrong: 0 };
    expect(weakness(weak, now)).toBeGreaterThan(weakness(strong, now));
  });
});
