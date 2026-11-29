/** Star scoring and coin rewards — pure. */
export type Tier = 'junior' | 'explorer' | 'ace';

export interface AnswerEvent {
  code: string;
  correct: boolean;
  /** first attempt at this prompt in the round (only these count for stars and SRS) */
  firstTry: boolean;
  ms: number;
  review?: boolean;
}

export interface LevelResult {
  answers: AnswerEvent[];
  completed: boolean;
  maxCombo: number;
  coinsCollected: number;
  /** override for modes like Meet where stars are fixed */
  starsOverride?: number;
}

export interface TierTuning {
  timerMs: number | null;
  choices: number;
  hintAfterMisses: number | null;
  comboMultiplier: boolean;
  voiceDefault: boolean;
  distractors: 'far' | 'random' | 'neighbors';
}

export const TIERS: Record<Tier, TierTuning> = {
  junior: { timerMs: null, choices: 3, hintAfterMisses: 2, comboMultiplier: false, voiceDefault: true, distractors: 'far' },
  explorer: { timerMs: 12_000, choices: 4, hintAfterMisses: 3, comboMultiplier: false, voiceDefault: true, distractors: 'random' },
  ace: { timerMs: 7_000, choices: 6, hintAfterMisses: null, comboMultiplier: true, voiceDefault: false, distractors: 'neighbors' },
};

export const TIER_LABEL: Record<Tier, string> = { junior: 'Junior', explorer: 'Explorer', ace: 'Ace' };
export const TIER_AGES: Record<Tier, string> = { junior: '5–7', explorer: '8–10', ace: '11–13' };

export function tierForAge(age: number): Tier {
  if (age <= 7) return 'junior';
  if (age <= 10) return 'explorer';
  return 'ace';
}

export function firstTryAccuracy(answers: AnswerEvent[]): number {
  const first = answers.filter((a) => a.firstTry);
  if (first.length === 0) return 0;
  return first.filter((a) => a.correct).length / first.length;
}

export function starsFor(result: LevelResult, tier: Tier): number {
  if (!result.completed) return 0;
  if (result.starsOverride != null) return result.starsOverride;
  const acc = firstTryAccuracy(result.answers);
  let stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : 1;
  const timer = TIERS[tier].timerMs;
  if (stars === 3 && tier === 'ace' && timer) {
    const first = result.answers.filter((a) => a.firstTry && a.correct);
    const avg = first.reduce((s, a) => s + a.ms, 0) / Math.max(1, first.length);
    if (avg > timer * 0.6) stars = 2;
  }
  return stars;
}

/** Combo multiplier for Ace (×1..×4), 1 otherwise. */
export function comboMultiplier(combo: number, tier: Tier): number {
  if (!TIERS[tier].comboMultiplier) return 1;
  return Math.min(4, 1 + Math.floor(combo / 3));
}

export function coinsForAnswer(correct: boolean, combo: number, tier: Tier): number {
  if (!correct) return 0;
  return 1 * comboMultiplier(combo, tier) + (combo >= 5 ? 1 : 0);
}

export function coinsForStars(stars: number, firstClear: boolean): number {
  const base = [0, 5, 10, 20][stars] ?? 0;
  return firstClear ? base * 2 : base;
}
