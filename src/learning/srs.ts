/**
 * Leitner-style spaced repetition (boxes 0–5). Pure functions only — no DOM, no storage.
 *
 * A card is due when enough play *sessions* AND a minimum amount of time have passed
 * (so a burst of sessions in one evening doesn't make everything due), OR when a long
 * time has passed (so a kid coming back after a break gets reviews).
 */
export const MAX_BOX = 5;
export const MASTERED_BOX = 3;

/** sessions that must pass before a card in box b is due */
export const SESSION_GAP = [0, 1, 2, 3, 5, 8] as const;
/** minimum hours that must also pass (burst protection) */
export const MIN_HOURS = [0, 0.05, 2, 12, 48, 120] as const;
/** after this many hours a card is due regardless of sessions */
export const MAX_HOURS = [0, 24, 72, 168, 336, 720] as const;

export interface SrsCard {
  box: number;
  /** session number when last answered */
  lastSession: number;
  /** ms timestamp when last answered */
  lastAt: number;
  seen: number;
  correct: number;
  wrong: number;
}

export interface SrsClock {
  session: number;
  now: number;
}

const HOUR = 3_600_000;

export function newCard(clock: SrsClock): SrsCard {
  return { box: 0, lastSession: clock.session, lastAt: clock.now, seen: 0, correct: 0, wrong: 0 };
}

/** Correct → up one box. Wrong → down two boxes (never below 0). Returns a new card. */
export function review(card: SrsCard | undefined, correct: boolean, clock: SrsClock): SrsCard {
  const c = card ?? newCard(clock);
  const box = correct ? Math.min(MAX_BOX, c.box + 1) : Math.max(0, c.box - 2);
  return {
    box,
    lastSession: clock.session,
    lastAt: clock.now,
    seen: c.seen + 1,
    correct: c.correct + (correct ? 1 : 0),
    wrong: c.wrong + (correct ? 0 : 1),
  };
}

export function sessionsSince(card: SrsCard, clock: SrsClock) {
  return Math.max(0, clock.session - card.lastSession);
}
export function hoursSince(card: SrsCard, clock: SrsClock) {
  return Math.max(0, (clock.now - card.lastAt) / HOUR);
}

export function isDue(card: SrsCard | undefined, clock: SrsClock): boolean {
  if (!card) return true;
  const b = clamp(card.box);
  const s = sessionsSince(card, clock);
  const h = hoursSince(card, clock);
  return (s >= SESSION_GAP[b] && h >= MIN_HOURS[b]) || h >= MAX_HOURS[b];
}

/**
 * How overdue a card is: 1 = just due, 2 = twice the interval, 0 = not due yet.
 * Box 0 cards that have been seen count as 1 (always worth reviewing).
 */
export function overdueRatio(card: SrsCard | undefined, clock: SrsClock): number {
  if (!card) return 1;
  const b = clamp(card.box);
  if (b === 0) return card.seen > 0 ? 1 + Math.min(2, sessionsSince(card, clock) * 0.5) : 1;
  if (!isDue(card, clock)) return 0;
  return Math.max(sessionsSince(card, clock) / SESSION_GAP[b], hoursSince(card, clock) / MAX_HOURS[b]);
}

export const DUSTY_RATIO = 1.5;
/** Dusty = learned before (seen) and clearly overdue. */
export function isDusty(card: SrsCard | undefined, clock: SrsClock): boolean {
  return !!card && card.seen > 0 && card.box > 0 && overdueRatio(card, clock) >= DUSTY_RATIO;
}

export function isMastered(card: SrsCard | undefined) {
  return !!card && card.box >= MASTERED_BOX;
}
export function isHolo(card: SrsCard | undefined) {
  return !!card && card.box >= MAX_BOX;
}

/** Higher = needs practice more. Combines low box and overdueness. */
export function weakness(card: SrsCard | undefined, clock: SrsClock): number {
  if (!card) return MAX_BOX + 2;
  const accuracyPenalty = card.seen > 0 ? card.wrong / card.seen : 0;
  return MAX_BOX - card.box + 2 * Math.min(overdueRatio(card, clock), 3) + accuracyPenalty;
}

function clamp(b: number) {
  return Math.max(0, Math.min(MAX_BOX, Math.round(b)));
}
