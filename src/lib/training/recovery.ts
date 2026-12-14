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

const MUSCLE_COUNT = MUSCLES_21.length;
const MUSCLE_INDEX = new Map<MuscleSlug, number>(MUSCLES_21.map((m, i) => [m, i]));
const HALF_LIFE_HOURS = Float64Array.from(
  MUSCLES_21,
  (m) => MUSCLE_METADATA[m].recoveryHalfLifeHours,
);
const LN2_OVER_HALF_LIFE = Float64Array.from(
  MUSCLES_21,
  (m) => Math.LN2 / MUSCLE_METADATA[m].recoveryHalfLifeHours,
);
const DEFAULT_WEEKLY_TARGETS = Float64Array.from(
  MUSCLES_21,
  (m) => MUSCLE_METADATA[m].weeklyTargetSets,
);

interface PrecomputedExerciseMuscles {
  primaryIdx: number;
  secondaryIndices: Int8Array;
  rawPrimary: MuscleSlug;
  rawSecondary: MuscleSlug[];
  rawSecondaryLen: number;
}

const exerciseMuscleCache = new WeakMap<CatalogExercise, PrecomputedExerciseMuscles>();

function getPrecomputedExerciseMuscles(meta: CatalogExercise): PrecomputedExerciseMuscles {
  const cached = exerciseMuscleCache.get(meta);
  if (
    cached &&
    cached.rawPrimary === meta.primaryMuscle &&
    cached.rawSecondary === meta.secondaryMuscles &&
    cached.rawSecondaryLen === meta.secondaryMuscles.length
  ) {
    return cached;
  }

  const primaryIdx = MUSCLE_INDEX.get(meta.primaryMuscle) ?? -1;
  let seenMask = primaryIdx >= 0 ? 1 << primaryIdx : 0;
  const sec = meta.secondaryMuscles;
  const deduped: number[] = [];
  for (let i = 0; i < sec.length; i++) {
    const idx = MUSCLE_INDEX.get(sec[i]);
    if (idx === undefined) continue;
    const bit = 1 << idx;
    if ((seenMask & bit) !== 0) continue;
    seenMask |= bit;
    deduped.push(idx);
  }
  const built: PrecomputedExerciseMuscles = {
    primaryIdx,
    secondaryIndices: Int8Array.from(deduped),
    rawPrimary: meta.primaryMuscle,
    rawSecondary: sec,
    rawSecondaryLen: sec.length,
  };
  exerciseMuscleCache.set(meta, built);
  return built;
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
  const decayedLoad = new Float64Array(MUSCLE_COUNT);
  const acute7d = new Float64Array(MUSCLE_COUNT);
  const chronic28d = new Float64Array(MUSCLE_COUNT);
  const weeklyHard = new Float64Array(MUSCLE_COUNT);
  const lastTrainedAt = new Float64Array(MUSCLE_COUNT);
  let hasLastTrainedMask = 0;

  // Collect chronic-window sessions first and detect if any unrated sets need 90-day e1RM anchors
  const chronicSessions: WorkoutSession[] = [];
  let unratedExIds: Set<string> | null = null;
  for (let i = 0; i < sessions.length; i++) {
    const session = sessions[i];
    const ageMs = nowMs - session.finishedAt;
    if (ageMs < 0 || ageMs > CHRONIC_WINDOW_MS) continue;
    chronicSessions.push(session);
    const exercises = session.exercises;
    for (let j = 0; j < exercises.length; j++) {
      const ex = exercises[j];
      if (!catalogById.has(ex.exerciseId)) continue;
      const sets = ex.sets;
      for (let k = 0; k < sets.length; k++) {
        const s = sets[k];
        if (!s.done || s.phase === 'warmup') continue;
        if (s.sides) {
          if (s.sides.L.rir == null && s.sides.R.rir == null && s.rir == null) {
            if (!unratedExIds) unratedExIds = new Set();
            unratedExIds.add(ex.exerciseId);
            break;
          }
        } else if (s.rir == null) {
          if (!unratedExIds) unratedExIds = new Set();
          unratedExIds.add(ex.exerciseId);
          break;
        }
      }
    }
  }

  let anchors: Map<string, number> | null = null;
  if (unratedExIds && unratedExIds.size > 0) {
    anchors = new Map<string, number>();
    const cutoff = nowMs - ANCHOR_WINDOW_MS;
    for (let i = 0; i < sessions.length; i++) {
      const session = sessions[i];
      if (session.finishedAt < cutoff || session.finishedAt > nowMs) continue;
      const exercises = session.exercises;
      for (let j = 0; j < exercises.length; j++) {
        const ex = exercises[j];
        if (!unratedExIds.has(ex.exerciseId)) continue;
        const opts = {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: session.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        };
        const sets = ex.sets;
        let curBest = anchors.get(ex.exerciseId) ?? 0;
        for (let k = 0; k < sets.length; k++) {
          const eff = effectiveSetWeightAndReps(sets[k], opts);
          if (!eff || eff.weightKg <= 0) continue;
          const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
          if (e1rm && e1rm > curBest) curBest = e1rm;
        }
        if (curBest > 0) anchors.set(ex.exerciseId, curBest);
      }
    }
  }

  const sessionEffective = new Float64Array(MUSCLE_COUNT);
  const sessionHard = new Float64Array(MUSCLE_COUNT);

  for (let i = 0; i < chronicSessions.length; i++) {
    const session = chronicSessions[i];
    const ageMs = nowMs - session.finishedAt;
    const hoursAgo = ageMs / HOUR_MS;
    const isWithin7d = ageMs <= ACUTE_WINDOW_MS;

    let touchedEffMask = 0;
    let touchedHardMask = 0;

    const exercises = session.exercises;
    for (let j = 0; j < exercises.length; j++) {
      const ex = exercises[j];
      const meta = catalogById.get(ex.exerciseId);
      if (!meta) continue;
      const anchor = anchors ? anchors.get(ex.exerciseId) : undefined;
      const mInfo = getPrecomputedExerciseMuscles(meta);
      const pIdx = mInfo.primaryIdx;
      const secIndices = mInfo.secondaryIndices;
      const secLen = secIndices.length;

      const opts = {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      };

      const sets = ex.sets;
      for (let k = 0; k < sets.length; k++) {
        const s = sets[k];
        if (!s.done || s.phase === 'warmup') continue;
        const eff = effectiveSetWeightAndReps(s, opts);
        if (!eff) {
          const hasHoldWork =
            (s.durationSec ?? 0) > 0 ||
            Boolean(
              s.sides &&
                s.sides.L.done &&
                s.sides.R.done &&
                Math.min(s.sides.L.durationSec ?? 0, s.sides.R.durationSec ?? 0) > 0,
            );
          if (!hasHoldWork) continue;
        }

        const effortWeight = eff
          ? inferSetEffortWeight(eff.weightKg, eff.reps, eff.rir, anchor)
          : rirWeightFor(s.rir);
        const hard = isHardSet(s);

        if (pIdx >= 0) {
          const bit = 1 << pIdx;
          if ((touchedEffMask & bit) === 0) {
            touchedEffMask |= bit;
            sessionEffective[pIdx] = effortWeight;
          } else {
            sessionEffective[pIdx] += effortWeight;
          }
          if (hard) {
            if ((touchedHardMask & bit) === 0) {
              touchedHardMask |= bit;
              sessionHard[pIdx] = 1.0;
            } else {
              sessionHard[pIdx] += 1.0;
            }
          }
        }

        const secEffort = secondaryWeight * effortWeight;
        for (let si = 0; si < secLen; si++) {
          const sIdx = secIndices[si];
          const bit = 1 << sIdx;
          if ((touchedEffMask & bit) === 0) {
            touchedEffMask |= bit;
            sessionEffective[sIdx] = secEffort;
          } else {
            sessionEffective[sIdx] += secEffort;
          }
          if (hard) {
            if ((touchedHardMask & bit) === 0) {
              touchedHardMask |= bit;
              sessionHard[sIdx] = secondaryWeight;
            } else {
              sessionHard[sIdx] += secondaryWeight;
            }
          }
        }
      }
    }

    if (touchedEffMask !== 0) {
      let mask = touchedEffMask;
      while (mask !== 0) {
        const lsb = mask & -mask;
        const idx = 31 - Math.clz32(lsb);
        mask ^= lsb;

        const effLoad = sessionEffective[idx];
        const capped = effLoad < SESSION_EFFECTIVE_CAP ? effLoad : SESSION_EFFECTIVE_CAP;
        const decayFactor = Math.exp(-hoursAgo * LN2_OVER_HALF_LIFE[idx]);

        decayedLoad[idx] += capped * decayFactor;
        chronic28d[idx] += capped;
        if (isWithin7d) {
          acute7d[idx] += capped;
        }

        if (
          (hasLastTrainedMask & lsb) === 0 ||
          lastTrainedAt[idx] === 0 ||
          session.finishedAt > lastTrainedAt[idx]
        ) {
          hasLastTrainedMask |= lsb;
          lastTrainedAt[idx] = session.finishedAt;
        }
      }
    }

    if (isWithin7d && touchedHardMask !== 0) {
      let mask = touchedHardMask;
      while (mask !== 0) {
        const lsb = mask & -mask;
        const idx = 31 - Math.clz32(lsb);
        mask ^= lsb;
        weeklyHard[idx] += sessionHard[idx];
      }
    }
  }

  const output = {} as Record<MuscleSlug, MuscleRecoveryState>;
  for (let i = 0; i < MUSCLE_COUNT; i++) {
    const slug = MUSCLES_21[i];
    const target = weeklyTargets[slug] ?? DEFAULT_WEEKLY_TARGETS[i];
    const rawDecayed = decayedLoad[i];

    const chronicWeekly = Math.max(NOVICE_PRIOR_WEEKLY_SETS, chronic28d[i] * 0.25);
    const acute = acute7d[i];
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
        : Math.ceil(HALF_LIFE_HOURS[i] * Math.log2(v / READY_V_THRESHOLD));

    const daysSinceTrained =
      (hasLastTrainedMask & (1 << i)) !== 0
        ? Math.max(0, Math.floor((nowMs - lastTrainedAt[i]) / DAY_MS))
        : null;

    output[slug] = {
      slug,
      fatigue: round2(fatigue),
      readinessPct,
      status,
      hoursToReady,
      weeklyHardSets: round2(weeklyHard[i]),
      weeklyTarget: target,
      daysSinceTrained,
    };
  }

  return output;
}
