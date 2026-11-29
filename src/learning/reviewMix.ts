/**
 * Builds the list of prompts for a round: the current world's states plus 25–35% review
 * states from earlier worlds, prioritising weak and overdue ones.
 */
import { weakness, type SrsCard, type SrsClock } from './srs';
import { shuffle, type Rng } from './rng';

export const REVIEW_RATIO = 0.3;
export const MIN_REVIEW_RATIO = 0.25;
export const MAX_REVIEW_RATIO = 0.35;

export interface MixInput {
  /** states of the world being played */
  current: string[];
  /** states from earlier worlds that are eligible for review */
  reviewPool: string[];
  /** total prompts wanted */
  size: number;
  cards: Record<string, SrsCard | undefined>;
  clock: SrsClock;
  rng: Rng;
  ratio?: number;
}

export interface MixedRound {
  items: string[];
  review: Set<string>;
}

/** Number of review items for a round of `size` (0 if there is no pool). */
export function reviewCount(size: number, poolSize: number, ratio = REVIEW_RATIO): number {
  if (poolSize === 0 || size < 2) return 0;
  const r = Math.min(MAX_REVIEW_RATIO, Math.max(MIN_REVIEW_RATIO, ratio));
  let n = Math.round(size * r);
  // keep within the 25–35% band after rounding where possible
  while (n / size < MIN_REVIEW_RATIO && n < size - 1) n++;
  while (n / size > MAX_REVIEW_RATIO && n > 1) n--;
  return Math.max(1, Math.min(n, poolSize, size - 1));
}

/** Rank pool by weakness (+ tiny jitter so equal states vary between rounds). */
export function rankForReview(pool: string[], cards: Record<string, SrsCard | undefined>, clock: SrsClock, rng: Rng) {
  return pool
    .map((code) => ({ code, w: weakness(cards[code], clock) + rng() * 0.25 }))
    .sort((a, b) => b.w - a.w)
    .map((x) => x.code);
}

export function mixRound(input: MixInput): MixedRound {
  const { current, reviewPool, size, cards, clock, rng } = input;
  const nReview = reviewCount(size, reviewPool.length, input.ratio);
  const review = rankForReview(reviewPool, cards, clock, rng).slice(0, nReview);
  const nCurrent = size - review.length;

  // Fill current-world slots: every state at least once, weakest first, then repeat as needed.
  const ranked = rankForReview(current, cards, clock, rng);
  const cur: string[] = [];
  while (cur.length < nCurrent && ranked.length) cur.push(ranked[cur.length % ranked.length]);

  // Shuffle, avoiding the same state twice in a row: weighted-random pick among states that
  // differ from the previous one, forced to the most-remaining state when it would otherwise run out of gaps.
  const pool = shuffle([...cur, ...review], rng);
  const counts = new Map<string, number>();
  for (const c of pool) counts.set(c, (counts.get(c) ?? 0) + 1);
  const order = [...new Set(pool)];
  const items: string[] = [];
  while (items.length < pool.length) {
    const last = items[items.length - 1];
    const remaining = pool.length - items.length;
    const options = order.filter((c) => counts.get(c)! > 0 && c !== last);
    let choice: string;
    if (!options.length) choice = order.find((c) => counts.get(c)! > 0)!;
    else {
      const max = options.reduce((a, b) => (counts.get(b)! > counts.get(a)! ? b : a));
      if (counts.get(max)! * 2 > remaining) choice = max;
      else {
        const total = options.reduce((t, c) => t + counts.get(c)!, 0);
        let r = rng() * total;
        choice = options[options.length - 1];
        for (const c of options) { r -= counts.get(c)!; if (r < 0) { choice = c; break; } }
      }
    }
    counts.set(choice, counts.get(choice)! - 1);
    items.push(choice);
  }
  return { items, review: new Set(review) };
}
