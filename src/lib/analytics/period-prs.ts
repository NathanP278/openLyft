import { REP_MAX_RUNGS } from '@/lib/analytics/exercise-stats';
import { computeEffectiveLoadKg } from '@/lib/training/bodyweight-load';
import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { WorkoutExercise, WorkoutSession } from '@/types/workout';

export interface MonthlyPrEntry {
  exerciseId: string;
  exerciseName: string;
  kind: '1rm' | 'rep-max' | 'session-volume';
  value: number;
  detail: string;
  date: string;
  workoutId: string;
}

const RUNG_COUNT = REP_MAX_RUNGS.length;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeExerciseWorkingVolKg(
  exercise: WorkoutExercise,
  bodyweightKg?: number | null,
): number {
  const bwMode = exercise.bodyweightModeSnapshot ?? 'none';
  const bwPct = exercise.bodyweightLoadPctSnapshot ?? 0;
  const isBw = bwMode !== 'none' && bwPct > 0;
  const bwOpts = isBw ? { bodyweightKg, loadPct: bwPct, mode: bwMode } : null;
  const multiplier = !isBw && exercise.dbLoadSnapshot === 'each' ? 2 : 1;

  let total = 0;
  const sets = exercise.sets;
  for (let i = 0; i < sets.length; i++) {
    const set = sets[i];
    if (!set.done || set.phase === 'warmup') continue;

    if (set.sides) {
      const l = set.sides.L;
      const r = set.sides.R;
      const lReps = l.done ? Math.max(0, l.reps ?? 0) : 0;
      const rReps = r.done ? Math.max(0, r.reps ?? 0) : 0;
      if (lReps > 0) {
        const lWeight = bwOpts
          ? computeEffectiveLoadKg(l.weightKg, bwOpts)
          : Math.max(0, l.weightKg ?? 0);
        total += lWeight * lReps;
      }
      if (rReps > 0) {
        const rWeight = bwOpts
          ? computeEffectiveLoadKg(r.weightKg, bwOpts)
          : Math.max(0, r.weightKg ?? 0);
        total += rWeight * rReps;
      }
      continue;
    }

    let baseReps = 0;
    if (set.reps !== null && set.reps !== undefined) {
      baseReps = set.reps > 0 ? set.reps : 0;
    } else if (set.clusters && set.clusters.length > 0) {
      for (let c = 0; c < set.clusters.length; c++) {
        const cr = set.clusters[c].reps;
        if (cr > 0) baseReps += cr;
      }
    }

    const drops = set.drops;
    if (baseReps <= 0 && (!drops || drops.length === 0)) continue;

    const baseWeight = bwOpts
      ? computeEffectiveLoadKg(set.weightKg, bwOpts)
      : Math.max(0, set.weightKg ?? 0);
    total += baseWeight * baseReps * multiplier;

    if (drops && drops.length > 0) {
      for (let d = 0; d < drops.length; d++) {
        const drop = drops[d];
        const dropWeight = bwOpts
          ? computeEffectiveLoadKg(drop.weightKg, bwOpts)
          : Math.max(0, drop.weightKg);
        const dr = drop.reps > 0 ? drop.reps : 0;
        total += dropWeight * dr * multiplier;
      }
    }
  }
  return round2(total);
}

interface SessionPriorExerciseSummary {
  exerciseId: string;
  sessionVol: number;
  best1RM: number;
  hasValidRepMax: boolean;
  repMax: Float64Array;
}

const sessionPriorSummaryCache = new WeakMap<WorkoutSession, SessionPriorExerciseSummary[]>();

function getSessionPriorSummaries(session: WorkoutSession): SessionPriorExerciseSummary[] {
  const cached = sessionPriorSummaryCache.get(session);
  if (cached) return cached;

  const byEx = new Map<string, SessionPriorExerciseSummary>();
  const exList = session.exercises;
  for (let j = 0; j < exList.length; j++) {
    const ex = exList[j];
    const exVol = computeExerciseWorkingVolKg(ex, session.bodyWeightKgSnapshot);
    let summary = byEx.get(ex.exerciseId);
    if (!summary) {
      summary = {
        exerciseId: ex.exerciseId,
        sessionVol: 0,
        best1RM: 0,
        hasValidRepMax: false,
        repMax: new Float64Array(RUNG_COUNT),
      };
      byEx.set(ex.exerciseId, summary);
    }
    summary.sessionVol += exVol;

    const effOpts = {
      dbLoad: ex.dbLoadSnapshot,
      bodyweightKg: session.bodyWeightKgSnapshot,
      loadPct: ex.bodyweightLoadPctSnapshot,
      mode: ex.bodyweightModeSnapshot,
    };
    const repMax = summary.repMax;
    const sets = ex.sets;
    for (let k = 0; k < sets.length; k++) {
      const eff = effectiveSetWeightAndReps(sets[k], effOpts);
      if (!eff || eff.weightKg <= 0) continue;
      summary.hasValidRepMax = true;
      const w = eff.weightKg;
      const reps = eff.reps;
      for (let r = 0; r < RUNG_COUNT; r++) {
        if (reps < REP_MAX_RUNGS[r]) break;
        if (w > repMax[r]) repMax[r] = w;
      }
      const e1rm = estimate1RM(w, reps, eff.rir);
      if (e1rm && e1rm > summary.best1RM) {
        summary.best1RM = e1rm;
      }
    }
  }

  const out = Array.from(byEx.values());
  sessionPriorSummaryCache.set(session, out);
  return out;
}

interface ExercisePrState {
  hasPriorRepMax: boolean;
  best1RM: number;
  bestVol: number;
  repMax: Float64Array;
}

export function detectPeriodPrs(
  periodSessions: WorkoutSession[],
  priorSessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
): MonthlyPrEntry[] {
  if (periodSessions.length === 0) return [];

  // Only exercises present in `periodSessions` can ever produce a PR during the period
  const stateByEx = new Map<string, ExercisePrState>();
  for (let i = 0; i < periodSessions.length; i++) {
    const exList = periodSessions[i].exercises;
    for (let j = 0; j < exList.length; j++) {
      const exId = exList[j].exerciseId;
      if (!stateByEx.has(exId)) {
        stateByEx.set(exId, {
          hasPriorRepMax: false,
          best1RM: 0,
          bestVol: 0,
          repMax: new Float64Array(RUNG_COUNT),
        });
      }
    }
  }
  if (stateByEx.size === 0) return [];

  for (let i = 0; i < priorSessions.length; i++) {
    const summaries = getSessionPriorSummaries(priorSessions[i]);
    for (let j = 0; j < summaries.length; j++) {
      const sum = summaries[j];
      const st = stateByEx.get(sum.exerciseId);
      if (!st) continue;
      if (sum.sessionVol > st.bestVol) st.bestVol = sum.sessionVol;
      if (sum.best1RM > st.best1RM) st.best1RM = sum.best1RM;
      if (sum.hasValidRepMax) {
        st.hasPriorRepMax = true;
        const dst = st.repMax;
        const src = sum.repMax;
        for (let r = 0; r < RUNG_COUNT; r++) {
          if (src[r] > dst[r]) dst[r] = src[r];
        }
      }
    }
  }

  const prsByKey = new Map<string, MonthlyPrEntry>();
  const ordered = periodSessions.slice().sort((a, b) => a.finishedAt - b.finishedAt);
  const sessionVolByEx = new Map<string, { name: string; vol: number }>();

  for (let i = 0; i < ordered.length; i++) {
    const session = ordered[i];
    sessionVolByEx.clear();

    const exList = session.exercises;
    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      const st = stateByEx.get(ex.exerciseId)!;
      const exVol = computeExerciseWorkingVolKg(ex, session.bodyWeightKgSnapshot);
      const prevEntry = sessionVolByEx.get(ex.exerciseId);
      if (prevEntry) {
        prevEntry.name = ex.nameSnapshot;
        prevEntry.vol = round2(prevEntry.vol + exVol);
      } else {
        sessionVolByEx.set(ex.exerciseId, { name: ex.nameSnapshot, vol: round2(exVol) });
      }

      const effOpts = {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      };
      const repMax = st.repMax;
      let bestSetE1rm = 0;
      let bestSetWeight = 0;
      let bestSetReps = 0;

      const sets = ex.sets;
      for (let k = 0; k < sets.length; k++) {
        const eff = effectiveSetWeightAndReps(sets[k], effOpts);
        if (!eff || eff.weightKg <= 0) continue;

        const w = eff.weightKg;
        const reps = eff.reps;
        let bestNewRung = -1;
        for (let r = 0; r < RUNG_COUNT; r++) {
          if (reps < REP_MAX_RUNGS[r]) break;
          if (w > repMax[r]) {
            bestNewRung = REP_MAX_RUNGS[r];
          }
        }
        if (bestNewRung !== -1) {
          for (let r = 0; r < RUNG_COUNT; r++) {
            if (reps < REP_MAX_RUNGS[r]) break;
            if (w > repMax[r]) repMax[r] = w;
          }
          if (st.hasPriorRepMax) {
            prsByKey.set(`${ex.exerciseId}:rm:${bestNewRung}`, {
              exerciseId: ex.exerciseId,
              exerciseName: ex.nameSnapshot,
              kind: 'rep-max',
              value: w,
              detail: `${bestNewRung}RM · ${formatWeight(w, unit)} × ${reps}`,
              date: session.date,
              workoutId: session.id,
            });
          }
        }

        const e1rm = estimate1RM(w, reps, eff.rir);
        if (e1rm && e1rm > bestSetE1rm) {
          bestSetE1rm = e1rm;
          bestSetWeight = w;
          bestSetReps = reps;
        }
      }

      if (bestSetE1rm > st.best1RM) {
        st.best1RM = bestSetE1rm;
        prsByKey.set(`${ex.exerciseId}:1rm`, {
          exerciseId: ex.exerciseId,
          exerciseName: ex.nameSnapshot,
          kind: '1rm',
          value: bestSetE1rm,
          detail: `Est. 1RM ${formatWeight(bestSetE1rm, unit)} (${formatWeight(bestSetWeight, unit)} × ${bestSetReps})`,
          date: session.date,
          workoutId: session.id,
        });
      }
    }

    for (const [exId, entry] of sessionVolByEx.entries()) {
      const st = stateByEx.get(exId)!;
      const vol = entry.vol;
      const prevVol = st.bestVol;
      if (vol > 0 && prevVol > 0 && vol > prevVol) {
        st.bestVol = vol;
        prsByKey.set(`${exId}:vol`, {
          exerciseId: exId,
          exerciseName: entry.name,
          kind: 'session-volume',
          value: vol,
          detail: `Session volume ${formatWeight(vol, unit)}`,
          date: session.date,
          workoutId: session.id,
        });
      } else if (vol > prevVol) {
        st.bestVol = vol;
      }
    }
  }

  return Array.from(prsByKey.values()).sort((a, b) =>
    a.date === b.date ? 0 : b.date < a.date ? -1 : 1,
  );
}
