import { MUSCLES_21, MUSCLE_METADATA } from '@/lib/muscles/muscles';
import {
  effectiveSetWeightAndReps,
  estimate1RM,
  isHardSet,
  rirWeightFor,
} from '@/lib/training/effort';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
const ACUTE_WINDOW_MS = 7 * DAY_MS;
const CHRONIC_WINDOW_MS = 28 * DAY_MS;
const ANCHOR_WINDOW_MS = 90 * DAY_MS;

const NOVICE_PRIOR_WEEKLY_SETS = 4;
const SESSION_EFFECTIVE_CAP = 12;
const SATURATION_SCALE = 8;
const READY_FATIGUE_THRESHOLD = 0.25;
const READY_V_THRESHOLD = -Math.log(1 - READY_FATIGUE_THRESHOLD); // ln(4/3)

export type RecoveryStatus = 'ready' | 'recovering' | 'fatigued';

export interface MuscleRecoveryState {
  slug: MuscleSlug;
  fatigue: number; // [0, 1]
  readinessPct: number; // [0, 100]
  status: RecoveryStatus;
  hoursToReady: number;
  weeklyHardSets: number;
  weeklyTarget: number;
  daysSinceTrained: number | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function buildRollingE1rmAnchors(
  sessions: WorkoutSession[],
  nowMs: number,
): Map<string, number> {
  const anchors = new Map<string, number>();
  const cutoff = nowMs - ANCHOR_WINDOW_MS;

  for (const session of sessions) {
    if (session.finishedAt < cutoff || session.finishedAt > nowMs) continue;
    for (const ex of session.exercises) {
      for (const s of ex.sets) {
        const eff = effectiveSetWeightAndReps(s, {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: session.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        });
        if (!eff || eff.weightKg <= 0) continue;
        const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
        if (e1rm && e1rm > (anchors.get(ex.exerciseId) ?? 0)) {
          anchors.set(ex.exerciseId, e1rm);
        }
      }
    }
  }
  return anchors;
}

function inferSetEffortWeight(
  weightKg: number,
  reps: number,
  rir: number | null,
  anchorE1rm: number | undefined,
): number {
  if (rir !== null && rir !== undefined) return rirWeightFor(rir);
  if (anchorE1rm && anchorE1rm > 0 && weightKg > 0 && reps > 0) {
    const implied1RM = estimate1RM(weightKg, Math.min(12, reps), null);
    if (implied1RM) {
      const ratio = implied1RM / anchorE1rm;
      if (ratio >= 0.92) return 1.0;
      if (ratio >= 0.82) return 0.9;
      if (ratio >= 0.72) return 0.75;
      return 0.55;
    }
  }
  return rirWeightFor(null);
}

/**
 * Computes 21-muscle ACWR-modulated fatigue decay and weekly hard-set landmarks.
 * - Warm-up sets are strictly excluded.
 * - Primary muscle receives 1.0 credit; secondary muscles receive `secondaryWeight` (default 0.5).
 * - Uses novice prior (4 sets/wk) and ACWR clamp [0.5, 2.0] so fatigue stays finite in [0, 1].
 */
export function computeMuscleRecovery(
  sessions: WorkoutSession[],
  catalogById: Map<string, CatalogExercise>,
  weeklyTargets: Partial<Record<MuscleSlug, number>> = {},
  nowMs: number = Date.now(),
  secondaryWeight = 0.5,
): Record<MuscleSlug, MuscleRecoveryState> {
  const anchors = buildRollingE1rmAnchors(sessions, nowMs);

  const decayedLoad = new Map<MuscleSlug, number>();
  const acute7d = new Map<MuscleSlug, number>();
  const chronic28d = new Map<MuscleSlug, number>();
  const weeklyHard = new Map<MuscleSlug, number>();
  const lastTrainedAt = new Map<MuscleSlug, number>();

  for (const session of sessions) {
    const ageMs = nowMs - session.finishedAt;
    if (ageMs < 0 || ageMs > CHRONIC_WINDOW_MS) continue;
    const hoursAgo = ageMs / HOUR_MS;
    const isWithin7d = ageMs <= ACUTE_WINDOW_MS;

    const sessionEffective = new Map<MuscleSlug, number>();
    const sessionHard = new Map<MuscleSlug, number>();

    for (const ex of session.exercises) {
      const meta = catalogById.get(ex.exerciseId);
      if (!meta) continue;
      const anchor = anchors.get(ex.exerciseId);

      for (const s of ex.sets) {
        if (!s.done || s.phase === 'warmup') continue;
        const eff = effectiveSetWeightAndReps(s, {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: session.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        });
        const hasHoldWork =
          !eff &&
          ((s.durationSec ?? 0) > 0 ||
            Boolean(
              s.sides &&
                s.sides.L.done &&
                s.sides.R.done &&
                Math.min(s.sides.L.durationSec ?? 0, s.sides.R.durationSec ?? 0) > 0,
            ));
        if (!eff && !hasHoldWork) continue;

        const effortWeight = eff
          ? inferSetEffortWeight(eff.weightKg, eff.reps, eff.rir, anchor)
          : rirWeightFor(s.rir);
        const hard = isHardSet(s);

        const addToMuscle = (slug: MuscleSlug, credit: number) => {
          sessionEffective.set(slug, (sessionEffective.get(slug) ?? 0) + credit * effortWeight);
          if (hard) sessionHard.set(slug, (sessionHard.get(slug) ?? 0) + credit);
        };

        addToMuscle(meta.primaryMuscle, 1.0);
        const seen = new Set<MuscleSlug>([meta.primaryMuscle]);
        for (const sec of meta.secondaryMuscles) {
          if (seen.has(sec)) continue;
          seen.add(sec);
          addToMuscle(sec, secondaryWeight);
        }
      }
    }

    for (const [slug, effLoad] of sessionEffective.entries()) {
      const capped = Math.min(SESSION_EFFECTIVE_CAP, effLoad);
      const halfLife = MUSCLE_METADATA[slug].recoveryHalfLifeHours;
      const decayFactor = Math.pow(2, -hoursAgo / halfLife);

      decayedLoad.set(slug, (decayedLoad.get(slug) ?? 0) + capped * decayFactor);
      chronic28d.set(slug, (chronic28d.get(slug) ?? 0) + capped);
      if (isWithin7d) {
        acute7d.set(slug, (acute7d.get(slug) ?? 0) + capped);
      }

      const prevLast = lastTrainedAt.get(slug);
      if (!prevLast || session.finishedAt > prevLast) {
        lastTrainedAt.set(slug, session.finishedAt);
      }
    }

    if (isWithin7d) {
      for (const [slug, hardCount] of sessionHard.entries()) {
        weeklyHard.set(slug, (weeklyHard.get(slug) ?? 0) + hardCount);
      }
    }
  }

  const output = {} as Record<MuscleSlug, MuscleRecoveryState>;
  for (const slug of MUSCLES_21) {
    const meta = MUSCLE_METADATA[slug];
    const target = weeklyTargets[slug] ?? meta.weeklyTargetSets;
    const rawDecayed = decayedLoad.get(slug) ?? 0;

    const chronicWeekly = Math.max(NOVICE_PRIOR_WEEKLY_SETS, (chronic28d.get(slug) ?? 0) / 4);
    const acute = acute7d.get(slug) ?? 0;
    const acwr = clamp(acute / chronicWeekly, 0.5, 2.0);
    const modulator = 0.7 + 0.3 * acwr;

    const v = (rawDecayed * modulator) / SATURATION_SCALE;
    const fatigue = rawDecayed <= 0 ? 0 : clamp(1 - Math.exp(-v), 0, 1);
    const readinessPct = Math.round((1 - fatigue) * 100);
    const status: RecoveryStatus =
      fatigue < READY_FATIGUE_THRESHOLD
        ? 'ready'
        : fatigue < 0.6
          ? 'recovering'
          : 'fatigued';

    const hoursToReady =
      v <= READY_V_THRESHOLD
        ? 0
        : Math.ceil(meta.recoveryHalfLifeHours * Math.log2(v / READY_V_THRESHOLD));

    const lastAt = lastTrainedAt.get(slug);
    const daysSinceTrained =
      lastAt !== undefined ? Math.max(0, Math.floor((nowMs - lastAt) / DAY_MS)) : null;

    output[slug] = {
      slug,
      fatigue: round2(fatigue),
      readinessPct,
      status,
      hoursToReady,
      weeklyHardSets: round2(weeklyHard.get(slug) ?? 0),
      weeklyTarget: target,
      daysSinceTrained,
    };
  }

  return output;
}
