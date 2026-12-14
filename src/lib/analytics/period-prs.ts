import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { REP_MAX_RUNGS } from '@/lib/analytics/exercise-stats';
import { computeWorkingVolumeKg } from '@/lib/workout/training-days';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { WorkoutSession } from '@/types/workout';

export interface MonthlyPrEntry {
  exerciseId: string;
  exerciseName: string;
  kind: '1rm' | 'rep-max' | 'session-volume';
  value: number;
  detail: string;
  date: string;
  workoutId: string;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function recordRepMax(
  table: Map<string, Map<number, number>>,
  exId: string,
  weightKg: number,
  reps: number,
): void {
  let byRung = table.get(exId);
  if (!byRung) {
    byRung = new Map<number, number>();
    table.set(exId, byRung);
  }
  for (const rung of REP_MAX_RUNGS) {
    if (reps >= rung && weightKg > (byRung.get(rung) ?? 0)) {
      byRung.set(rung, weightKg);
    }
  }
}

export function detectPeriodPrs(
  periodSessions: WorkoutSession[],
  priorSessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
): MonthlyPrEntry[] {
  const bestPrior1RM = new Map<string, number>();
  const bestPriorSessionVol = new Map<string, number>();
  const bestPriorRepMax = new Map<string, Map<number, number>>();

  for (const session of priorSessions) {
    const volByEx = new Map<string, number>();
    for (const ex of session.exercises) {
      const exVol = computeWorkingVolumeKg({
        exercises: [ex],
        bodyWeightKgSnapshot: session.bodyWeightKgSnapshot,
      });
      volByEx.set(ex.exerciseId, (volByEx.get(ex.exerciseId) ?? 0) + exVol);
      for (const s of ex.sets) {
        const eff = effectiveSetWeightAndReps(s, {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: session.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        });
        if (!eff || eff.weightKg <= 0) continue;
        recordRepMax(bestPriorRepMax, ex.exerciseId, eff.weightKg, eff.reps);
        const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
        if (e1rm && e1rm > (bestPrior1RM.get(ex.exerciseId) ?? 0)) {
          bestPrior1RM.set(ex.exerciseId, e1rm);
        }
      }
    }
    for (const [exId, vol] of volByEx.entries()) {
      if (vol > (bestPriorSessionVol.get(exId) ?? 0)) {
        bestPriorSessionVol.set(exId, vol);
      }
    }
  }

  const running1RM = new Map(bestPrior1RM);
  const runningVol = new Map(bestPriorSessionVol);
  const runningRepMax = new Map<string, Map<number, number>>();
  for (const [k, v] of bestPriorRepMax.entries()) runningRepMax.set(k, new Map(v));

  const prsByKey = new Map<string, MonthlyPrEntry>();

  const ordered = [...periodSessions].sort((a, b) => a.finishedAt - b.finishedAt);
  for (const session of ordered) {
    const sessionVolByEx = new Map<string, { name: string; vol: number }>();

    for (const ex of session.exercises) {
      const exVol = computeWorkingVolumeKg({
        exercises: [ex],
        bodyWeightKgSnapshot: session.bodyWeightKgSnapshot,
      });
      const prevEntry = sessionVolByEx.get(ex.exerciseId);
      sessionVolByEx.set(ex.exerciseId, {
        name: ex.nameSnapshot,
        vol: round2((prevEntry?.vol ?? 0) + exVol),
      });

      let bestSetE1rm = 0;
      let bestSetDetail = '';
      for (const s of ex.sets) {
        const eff = effectiveSetWeightAndReps(s, {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: session.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        });
        if (!eff || eff.weightKg <= 0) continue;

        const prevRungs = runningRepMax.get(ex.exerciseId);
        let bestNewRung: number | null = null;
        for (const rung of REP_MAX_RUNGS) {
          if (eff.reps >= rung && eff.weightKg > (prevRungs?.get(rung) ?? 0)) {
            bestNewRung = rung;
          }
        }
        if (bestNewRung !== null) {
          recordRepMax(runningRepMax, ex.exerciseId, eff.weightKg, eff.reps);
          if (bestPriorRepMax.has(ex.exerciseId)) {
            prsByKey.set(`${ex.exerciseId}:rm:${bestNewRung}`, {
              exerciseId: ex.exerciseId,
              exerciseName: ex.nameSnapshot,
              kind: 'rep-max',
              value: eff.weightKg,
              detail: `${bestNewRung}RM · ${formatWeight(eff.weightKg, unit)} × ${eff.reps}`,
              date: session.date,
              workoutId: session.id,
            });
          }
        }

        const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
        if (e1rm && e1rm > bestSetE1rm) {
          bestSetE1rm = e1rm;
          bestSetDetail = `${formatWeight(eff.weightKg, unit)} × ${eff.reps}`;
        }
      }

      const prev1RM = running1RM.get(ex.exerciseId) ?? 0;
      if (bestSetE1rm > prev1RM) {
        running1RM.set(ex.exerciseId, bestSetE1rm);
        prsByKey.set(`${ex.exerciseId}:1rm`, {
          exerciseId: ex.exerciseId,
          exerciseName: ex.nameSnapshot,
          kind: '1rm',
          value: bestSetE1rm,
          detail: `Est. 1RM ${formatWeight(bestSetE1rm, unit)} (${bestSetDetail})`,
          date: session.date,
          workoutId: session.id,
        });
      }
    }

    for (const [exId, { name, vol }] of sessionVolByEx.entries()) {
      const prevVol = runningVol.get(exId) ?? 0;
      if (vol > 0 && prevVol > 0 && vol > prevVol) {
        runningVol.set(exId, vol);
        prsByKey.set(`${exId}:vol`, {
          exerciseId: exId,
          exerciseName: name,
          kind: 'session-volume',
          value: vol,
          detail: `Session volume ${formatWeight(vol, unit)}`,
          date: session.date,
          workoutId: session.id,
        });
      } else if (vol > prevVol) {
        runningVol.set(exId, vol);
      }
    }
  }

  return Array.from(prsByKey.values()).sort((a, b) => b.date.localeCompare(a.date));
}
