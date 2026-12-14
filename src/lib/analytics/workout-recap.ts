import { computeWeeklyStreak, getIsoWeekKey } from '@/lib/analytics/streaks';
import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { formatWeight, getTodayIsoDate, round2, type WeightUnit } from '@/lib/units';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { RestDayEntry, WorkoutSession, WorkoutSet } from '@/types/workout';

export type RecapPrKind = 'e1rm' | 'weight' | 'reps' | 'volume';

export interface WorkoutPrHighlight {
  exerciseId: string;
  exerciseName: string;
  kind: RecapPrKind;
  valueLabel: string;
  deltaLabel: string;
}

export interface WorkoutRecapData {
  workoutNumber: number;
  prevMilestone: number;
  nextMilestone: number;
  isMilestoneHit: boolean;
  streak: {
    activeWeeklyStreak: number;
    thisWeekDays: number;
    weeklyGoalDays: number;
    goalMetThisWeek: boolean;
  };
  kpis: {
    durationSec: number;
    workingSets: number;
    totalReps: number;
    volumeKg: number;
    exerciseCount: number;
    prCount: number;
  };
  prs: WorkoutPrHighlight[];
  muscleSets: Partial<Record<MuscleSlug, number>>;
}

const MILESTONES = [5, 10, 25, 50, 100, 150, 200, 250, 500, 1000] as const;

function computeMilestones(workoutNumber: number): {
  prevMilestone: number;
  nextMilestone: number;
  isMilestoneHit: boolean;
} {
  if (workoutNumber <= 0) {
    return { prevMilestone: 0, nextMilestone: MILESTONES[0], isMilestoneHit: false };
  }

  for (let i = 0; i < MILESTONES.length; i++) {
    const m = MILESTONES[i];
    if (workoutNumber === m) {
      const next = i + 1 < MILESTONES.length ? MILESTONES[i + 1] : m + 250;
      return { prevMilestone: m, nextMilestone: next, isMilestoneHit: true };
    }
    if (workoutNumber < m) {
      const prev = i > 0 ? MILESTONES[i - 1] : 0;
      return { prevMilestone: prev, nextMilestone: m, isMilestoneHit: false };
    }
  }

  const isHit = workoutNumber % 250 === 0;
  const prevMilestone = Math.floor(workoutNumber / 250) * 250;
  const nextMilestone = prevMilestone + 250;
  return { prevMilestone, nextMilestone, isMilestoneHit: isHit };
}

function getSetReps(set: WorkoutSet): number {
  if (!set.done || set.phase === 'warmup') return 0;
  if (set.sides) {
    return (
      (set.sides.L.done ? Math.max(0, set.sides.L.reps ?? 0) : 0) +
      (set.sides.R.done ? Math.max(0, set.sides.R.reps ?? 0) : 0)
    );
  }
  if (set.reps != null) return Math.max(0, set.reps);
  return set.clusters?.reduce((sum, c) => sum + Math.max(0, c.reps), 0) ?? 0;
}

interface ExercisePriorBest {
  sessions: number;
  maxE1rm: number;
  maxWeight: number;
  maxVolume: number;
  maxUnweightedReps: number;
  weightReps: Array<{ weightKg: number; reps: number }>;
}

const PR_RANK: Record<RecapPrKind, number> = {
  e1rm: 4,
  weight: 3,
  reps: 2,
  volume: 1,
};

export function buildWorkoutRecap(
  session: WorkoutSession,
  allHistory: WorkoutSession[],
  restDays: RestDayEntry[],
  catalogMap: Map<string, CatalogExercise>,
  weeklyGoalDays: number,
  unit: WeightUnit,
  referenceDateIso: string = getTodayIsoDate(),
): WorkoutRecapData {
  // Deduplicate history including `session`
  const byId = new Map<string, WorkoutSession>();
  for (const s of allHistory) byId.set(s.id, s);
  byId.set(session.id, session);
  const deduped = Array.from(byId.values());

  const workoutNumber = deduped.length;
  const { prevMilestone, nextMilestone, isMilestoneHit } = computeMilestones(workoutNumber);

  // Streak anchored to referenceDateIso (today) to agree with Home and Stats Calendar
  const streakStats = computeWeeklyStreak(deduped, restDays, referenceDateIso);
  const currentWeekKey = getIsoWeekKey(referenceDateIso);
  const distinctWeekDates = new Set<string>();
  for (const s of deduped) {
    if (s.date <= referenceDateIso && getIsoWeekKey(s.date) === currentWeekKey) {
      distinctWeekDates.add(s.date);
    }
  }
  const thisWeekDays = distinctWeekDates.size;

  // Build prior bests strictly from sessions completed before `session` (deterministic ID tie-break)
  const priorBests = new Map<string, ExercisePriorBest>();
  for (const s of deduped) {
    if (
      s.id === session.id ||
      s.finishedAt > session.finishedAt ||
      (s.finishedAt === session.finishedAt && s.id.localeCompare(session.id) >= 0)
    ) {
      continue;
    }
    const seenInSession = new Set<string>();
    for (const ex of s.exercises) {
      const doneWork = ex.sets.filter((set) => set.done && set.phase !== 'warmup');
      if (doneWork.length === 0) continue;

      let best = priorBests.get(ex.exerciseId);
      if (!best) {
        best = {
          sessions: 0,
          maxE1rm: 0,
          maxWeight: 0,
          maxVolume: 0,
          maxUnweightedReps: 0,
          weightReps: [],
        };
        priorBests.set(ex.exerciseId, best);
      }
      if (!seenInSession.has(ex.exerciseId)) {
        seenInSession.add(ex.exerciseId);
        best.sessions += 1;
      }

      for (const set of doneWork) {
        const eff = effectiveSetWeightAndReps(set, {
          dbLoad: ex.dbLoadSnapshot,
          bodyweightKg: s.bodyWeightKgSnapshot,
          loadPct: ex.bodyweightLoadPctSnapshot,
          mode: ex.bodyweightModeSnapshot,
        });
        const reps = eff?.reps ?? getSetReps(set);
        const w = eff?.weightKg ?? 0;
        if (w > 0 && reps > 0) {
          if (w > best.maxWeight) best.maxWeight = w;
          const vol = w * reps;
          if (vol > best.maxVolume) best.maxVolume = vol;
          const e1rm = estimate1RM(w, reps, eff?.rir ?? set.rir ?? null) ?? 0;
          if (e1rm > best.maxE1rm) best.maxE1rm = e1rm;
          best.weightReps.push({ weightKg: w, reps });
        } else if (reps > 0) {
          if (reps > best.maxUnweightedReps) best.maxUnweightedReps = reps;
        }
      }
    }
  }

  // Evaluate PR highlights per exercise (deduplicated to highest-signal, highest-score PR per exercise)
  const bestPrByExercise = new Map<string, { item: WorkoutPrHighlight; score: number }>();
  const muscleSets: Partial<Record<MuscleSlug, number>> = {};
  let totalReps = 0;

  for (const ex of session.exercises) {
    const doneWork = ex.sets.filter((set) => set.done && set.phase !== 'warmup');
    if (doneWork.length === 0) continue;

    const meta = catalogMap.get(ex.exerciseId);
    if (meta) {
      muscleSets[meta.primaryMuscle] = round2((muscleSets[meta.primaryMuscle] ?? 0) + doneWork.length);
      for (const sec of meta.secondaryMuscles) {
        muscleSets[sec] = round2((muscleSets[sec] ?? 0) + doneWork.length * 0.5);
      }
    }

    const prior = priorBests.get(ex.exerciseId);
    const exerciseName = meta?.name ?? ex.nameSnapshot;

    for (const set of doneWork) {
      totalReps += getSetReps(set);
      if (!prior || prior.sessions === 0) continue;

      const eff = effectiveSetWeightAndReps(set, {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      });
      const reps = eff?.reps ?? getSetReps(set);
      const w = eff?.weightKg ?? 0;

      const consider = (candidate: WorkoutPrHighlight, score: number) => {
        const existing = bestPrByExercise.get(ex.exerciseId);
        if (
          !existing ||
          PR_RANK[candidate.kind] > PR_RANK[existing.item.kind] ||
          (PR_RANK[candidate.kind] === PR_RANK[existing.item.kind] && score > existing.score)
        ) {
          bestPrByExercise.set(ex.exerciseId, { item: candidate, score });
        }
      };

      if (w > 0 && reps > 0) {
        const e1rm = estimate1RM(w, reps, eff?.rir ?? set.rir ?? null);
        if (e1rm != null && prior.maxE1rm > 0 && e1rm > prior.maxE1rm + 0.05) {
          consider(
            {
              exerciseId: ex.exerciseId,
              exerciseName,
              kind: 'e1rm',
              valueLabel: `${formatWeight(w, unit)} × ${reps}`,
              deltaLabel: `+${formatWeight(round2(e1rm - prior.maxE1rm), unit)} e1RM`,
            },
            e1rm,
          );
        }
        if (prior.maxWeight > 0 && w > prior.maxWeight + 0.05) {
          consider(
            {
              exerciseId: ex.exerciseId,
              exerciseName,
              kind: 'weight',
              valueLabel: `${formatWeight(w, unit)} × ${reps}`,
              deltaLabel: `+${formatWeight(round2(w - prior.maxWeight), unit)} weight`,
            },
            w,
          );
        }
        const bestRepsAtOrAbove = prior.weightReps
          .filter((entry) => entry.weightKg >= w - 0.05)
          .reduce((max, entry) => Math.max(max, entry.reps), 0);
        if (bestRepsAtOrAbove > 0 && reps > bestRepsAtOrAbove) {
          consider(
            {
              exerciseId: ex.exerciseId,
              exerciseName,
              kind: 'reps',
              valueLabel: `${formatWeight(w, unit)} × ${reps}`,
              deltaLabel: `+${reps - bestRepsAtOrAbove} ${reps - bestRepsAtOrAbove === 1 ? 'rep' : 'reps'}`,
            },
            reps,
          );
        }
        const vol = w * reps;
        if (prior.maxVolume > 0 && vol > prior.maxVolume + 0.05) {
          consider(
            {
              exerciseId: ex.exerciseId,
              exerciseName,
              kind: 'volume',
              valueLabel: `${formatWeight(w, unit)} × ${reps}`,
              deltaLabel: `+${formatWeight(round2(vol - prior.maxVolume), unit)} set vol`,
            },
            vol,
          );
        }
      } else if (reps > 0 && prior.maxUnweightedReps > 0 && reps > prior.maxUnweightedReps) {
        consider(
          {
            exerciseId: ex.exerciseId,
            exerciseName,
            kind: 'reps',
            valueLabel: `${reps} reps`,
            deltaLabel: `+${reps - prior.maxUnweightedReps} ${reps - prior.maxUnweightedReps === 1 ? 'rep' : 'reps'}`,
          },
          reps,
        );
      }
    }
  }

  const prs = Array.from(bestPrByExercise.values()).map((entry) => entry.item);

  return {
    workoutNumber,
    prevMilestone,
    nextMilestone,
    isMilestoneHit,
    streak: {
      activeWeeklyStreak: streakStats.activeWeeklyStreak,
      thisWeekDays,
      weeklyGoalDays: Math.max(1, weeklyGoalDays),
      goalMetThisWeek: thisWeekDays >= Math.max(1, weeklyGoalDays),
    },
    kpis: {
      durationSec: Math.max(0, session.durationSec),
      workingSets: countWorkingSets(session),
      totalReps,
      volumeKg: computeWorkingVolumeKg(session),
      exerciseCount: session.exercises.filter((e) =>
        e.sets.some((s) => s.done && s.phase !== 'warmup'),
      ).length,
      prCount: prs.length,
    },
    prs,
    muscleSets,
  };
}
