import { computeWeeklyStreak, getIsoWeekOrdinal } from '@/lib/analytics/streaks';
import { computeLast7DaysStrip, type SevenDayStripItem } from '@/lib/muscles/distribution';
import { computeEffectiveLoadKg } from '@/lib/training/bodyweight-load';
import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { formatWeight, getTodayIsoDate, round2, type WeightUnit } from '@/lib/units';
import { computeWorkingVolumeKg, countWorkingSets } from '@/lib/workout/training-days';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { RestDayEntry, WorkoutExercise, WorkoutSession, WorkoutSet } from '@/types/workout';

export type RecapPrKind = 'e1rm' | 'weight' | 'reps' | 'volume';

export interface WorkoutPrHighlight {
  exerciseId: string;
  exerciseName: string;
  kind: RecapPrKind;
  valueLabel: string;
  deltaLabel: string;
}

export interface WorkoutExerciseHighlight {
  exerciseId: string;
  exerciseName: string;
  workingSets: number;
  bestSetLabel: string;
  hasPr: boolean;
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
  last7Days: {
    trainedDays: number;
    strip: SevenDayStripItem[];
    muscleSets: Partial<Record<MuscleSlug, number>>;
  };
  exerciseHighlights: WorkoutExerciseHighlight[];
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
  let dropReps = 0;
  if (set.drops) {
    for (let i = 0; i < set.drops.length; i++) {
      const r = set.drops[i].reps;
      if (r > 0) dropReps += r;
    }
  }
  if (set.sides) {
    return (
      (set.sides.L.done ? Math.max(0, set.sides.L.reps ?? 0) : 0) +
      (set.sides.R.done ? Math.max(0, set.sides.R.reps ?? 0) : 0) +
      dropReps
    );
  }
  if (set.reps != null) return Math.max(0, set.reps) + dropReps;
  let clusterReps = 0;
  if (set.clusters) {
    for (let i = 0; i < set.clusters.length; i++) {
      const r = set.clusters[i].reps;
      if (r > 0) clusterReps += r;
    }
  }
  return clusterReps + dropReps;
}

function getSetDurationSec(set: WorkoutSet): number {
  if (set.sides) {
    const lDur = set.sides.L.done ? Math.max(0, set.sides.L.durationSec ?? 0) : 0;
    const rDur = set.sides.R.done ? Math.max(0, set.sides.R.durationSec ?? 0) : 0;
    return Math.max(lDur, rDur);
  }
  return Math.max(0, set.durationSec ?? 0);
}

function getRawLoggedWeightKg(set: WorkoutSet): number | null {
  if (set.sides) {
    const l = set.sides.L.done ? set.sides.L.weightKg : null;
    const r = set.sides.R.done ? set.sides.R.weightKg : null;
    if (l != null && r != null) return Math.max(l, r);
    return l ?? r ?? null;
  }
  return set.weightKg ?? null;
}

function resolveSetEffectiveMetrics(
  set: WorkoutSet,
  ex: WorkoutExercise,
  sessionBodyweightKg: number | null | undefined,
): { weightKg: number; reps: number; rir: number | null } {
  const eff = effectiveSetWeightAndReps(set, {
    dbLoad: ex.dbLoadSnapshot,
    bodyweightKg: sessionBodyweightKg,
    loadPct: ex.bodyweightLoadPctSnapshot,
    mode: ex.bodyweightModeSnapshot,
  });
  if (eff) {
    return {
      weightKg: eff.weightKg,
      reps: eff.reps,
      rir: eff.rir ?? set.rir ?? null,
    };
  }

  // Fallback for single-side-completed unilateral sets
  if (set.sides) {
    const activeSide = set.sides.L.done ? set.sides.L : set.sides.R.done ? set.sides.R : null;
    if (activeSide) {
      const sideReps = Math.max(0, activeSide.reps ?? 0);
      const sideRawW = activeSide.weightKg ?? 0;
      const sideEffW =
        ex.bodyweightModeSnapshot === 'bodyweight' || ex.bodyweightModeSnapshot === 'assisted'
          ? computeEffectiveLoadKg(
              ex.bodyweightModeSnapshot === 'assisted' ? Math.abs(sideRawW) : sideRawW,
              {
                bodyweightKg: sessionBodyweightKg ?? null,
                loadPct: ex.bodyweightLoadPctSnapshot ?? 1,
                mode: ex.bodyweightModeSnapshot,
              },
            )
          : Math.max(0, sideRawW);
      return { weightKg: sideEffW, reps: sideReps, rir: activeSide.rir ?? set.rir ?? null };
    }
  }

  // Fallback for weighted cluster sets (reps == null, clusters: [...])
  let clusterReps = 0;
  if (set.clusters) {
    for (let i = 0; i < set.clusters.length; i++) {
      const r = set.clusters[i].reps;
      if (r > 0) clusterReps += r;
    }
  }
  const fallbackReps = set.reps != null ? Math.max(0, set.reps) : clusterReps;
  const rawW = set.weightKg ?? 0;
  let fallbackW = 0;
  if (ex.bodyweightModeSnapshot === 'bodyweight' || ex.bodyweightModeSnapshot === 'assisted') {
    fallbackW = computeEffectiveLoadKg(
      ex.bodyweightModeSnapshot === 'assisted' ? Math.abs(rawW) : rawW,
      {
        bodyweightKg: sessionBodyweightKg ?? null,
        loadPct: ex.bodyweightLoadPctSnapshot ?? 1,
        mode: ex.bodyweightModeSnapshot,
      },
    );
  } else if (rawW > 0) {
    fallbackW = ex.dbLoadSnapshot === 'each' ? rawW * 2 : rawW;
  }
  return { weightKg: fallbackW, reps: fallbackReps, rir: set.rir ?? null };
}

function computeSetVolumeKg(
  set: WorkoutSet,
  ex: WorkoutExercise,
  sessionBodyweightKg: number | null | undefined,
  resolvedWeightKg: number,
  resolvedReps: number,
): number {
  if (set.sides) {
    const isBw =
      ex.bodyweightModeSnapshot === 'bodyweight' || ex.bodyweightModeSnapshot === 'assisted';
    const bwOpts = isBw
      ? {
          bodyweightKg: sessionBodyweightKg ?? null,
          loadPct: ex.bodyweightLoadPctSnapshot ?? 1,
          mode: ex.bodyweightModeSnapshot,
        }
      : null;
    const calcSide = (side: NonNullable<WorkoutSet['sides']>['L']): number => {
      if (!side.done) return 0;
      const sideReps = Math.max(0, side.reps ?? 0);
      if (sideReps <= 0) return 0;
      const rawW = side.weightKg ?? 0;
      const effW = bwOpts
        ? computeEffectiveLoadKg(
            ex.bodyweightModeSnapshot === 'assisted' ? Math.abs(rawW) : rawW,
            bwOpts,
          )
        : Math.max(0, rawW);
      return effW * sideReps;
    };
    return round2(calcSide(set.sides.L) + calcSide(set.sides.R));
  }
  return round2(resolvedWeightKg * resolvedReps);
}

function formatBestSetLabel(
  set: WorkoutSet,
  ex: WorkoutExercise,
  sessionBodyweightKg: number | null | undefined,
  unit: WeightUnit,
): string {
  const resolved = resolveSetEffectiveMetrics(set, ex, sessionBodyweightKg);
  const reps = resolved.reps;
  const dur = getSetDurationSec(set);
  const bwMode = ex.bodyweightModeSnapshot;
  const rawW = getRawLoggedWeightKg(set);

  if (bwMode === 'bodyweight' || bwMode === 'assisted') {
    const signedRaw = rawW ?? 0;
    let loadStr = 'BW';
    if (bwMode === 'assisted') {
      const assist = Math.abs(signedRaw);
      loadStr = assist > 0 ? `BW -${formatWeight(assist, unit)}` : 'BW';
    } else if (signedRaw > 0) {
      loadStr = `BW +${formatWeight(signedRaw, unit)}`;
    } else if (signedRaw < 0) {
      loadStr = `BW -${formatWeight(Math.abs(signedRaw), unit)}`;
    }
    if (reps > 0) return `${loadStr} × ${reps}`;
    if (dur > 0) return `${loadStr} × ${Math.round(dur)}s`;
    return loadStr;
  }

  const isEach = !set.sides && ex.dbLoadSnapshot === 'each';
  const displayW = isEach ? Math.max(0, rawW ?? 0) : resolved.weightKg;
  const loadLabel =
    displayW > 0 ? `${formatWeight(displayW, unit)}${isEach ? ' ea' : ''}` : null;

  if (loadLabel && reps > 0) {
    return `${loadLabel} × ${reps}`;
  }
  if (loadLabel && dur > 0) {
    return `${loadLabel} × ${Math.round(dur)}s`;
  }
  if (reps > 0) {
    return `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
  }
  if (dur > 0) {
    return `${Math.round(dur)}s`;
  }
  return 'Done';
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

export interface BuildWorkoutRecapOptions {
  historical?: boolean;
  referenceDateIso?: string;
}

export function buildWorkoutRecap(
  session: WorkoutSession,
  allHistory: WorkoutSession[],
  restDays: RestDayEntry[],
  catalogMap: Map<string, CatalogExercise>,
  weeklyGoalDays: number,
  unit: WeightUnit,
  referenceDateOrOpts?: string | BuildWorkoutRecapOptions,
  opts?: BuildWorkoutRecapOptions,
): WorkoutRecapData {
  const resolvedOpts: BuildWorkoutRecapOptions =
    typeof referenceDateOrOpts === 'object' && referenceDateOrOpts !== null
      ? referenceDateOrOpts
      : (opts ?? {});
  const isHistorical = Boolean(resolvedOpts.historical);
  const referenceDateIso = isHistorical
    ? session.date
    : typeof referenceDateOrOpts === 'string'
      ? referenceDateOrOpts
      : (resolvedOpts.referenceDateIso ?? getTodayIsoDate());

  // Deduplicate history including `session`
  const byId = new Map<string, WorkoutSession>();
  for (let i = 0; i < allHistory.length; i++) byId.set(allHistory[i].id, allHistory[i]);
  byId.set(session.id, session);
  const deduped = Array.from(byId.values());

  const isAtOrBeforeSession = (s: WorkoutSession): boolean =>
    s.id === session.id ||
    (s.finishedAt !== session.finishedAt
      ? s.finishedAt < session.finishedAt
      : s.id.localeCompare(session.id) <= 0);

  let workoutNumber = 0;
  const historicalSessions: WorkoutSession[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const s = deduped[i];
    if (isAtOrBeforeSession(s)) {
      workoutNumber += 1;
      if (isHistorical && s.date <= session.date) {
        historicalSessions.push(s);
      }
    }
  }
  const streakSessions = isHistorical ? historicalSessions : deduped;
  const { prevMilestone, nextMilestone, isMilestoneHit } = computeMilestones(workoutNumber);

  // Streak anchored to referenceDateIso (today in live mode, session.date in historical mode)
  const streakStats = computeWeeklyStreak(streakSessions, restDays, referenceDateIso);
  const currentWeekOrdinal = getIsoWeekOrdinal(referenceDateIso);
  const distinctWeekDates = new Set<string>();
  for (let i = 0; i < streakSessions.length; i++) {
    const s = streakSessions[i];
    if (s.date <= referenceDateIso && getIsoWeekOrdinal(s.date) === currentWeekOrdinal) {
      distinctWeekDates.add(s.date);
    }
  }
  const thisWeekDays = distinctWeekDates.size;

  // Only inspect prior history for exercises actually performed in this session!
  const targetExIds = new Set<string>();
  for (let i = 0; i < session.exercises.length; i++) {
    targetExIds.add(session.exercises[i].exerciseId);
  }

  // Build prior bests strictly from sessions completed before `session` (deterministic ID tie-break)
  const priorBests = new Map<string, ExercisePriorBest>();
  if (targetExIds.size > 0) {
    const seenInSession = new Set<string>();
    for (let i = 0; i < deduped.length; i++) {
      const s = deduped[i];
      if (s.id === session.id || !isAtOrBeforeSession(s)) {
        continue;
      }
      seenInSession.clear();
      const exList = s.exercises;
      for (let j = 0; j < exList.length; j++) {
        const ex = exList[j];
        if (!targetExIds.has(ex.exerciseId)) continue;

        let hasDoneWork = false;
        const exSets = ex.sets;
        for (let k = 0; k < exSets.length; k++) {
          if (exSets[k].done && exSets[k].phase !== 'warmup') {
            hasDoneWork = true;
            break;
          }
        }
        if (!hasDoneWork) continue;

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

        for (let k = 0; k < exSets.length; k++) {
          const set = exSets[k];
          if (!set.done || set.phase === 'warmup') continue;
          const resolved = resolveSetEffectiveMetrics(set, ex, s.bodyWeightKgSnapshot);
          const reps = resolved.reps;
          const w = resolved.weightKg;
          if (w > 0 && reps > 0) {
            if (w > best.maxWeight) best.maxWeight = w;
            const vol = computeSetVolumeKg(set, ex, s.bodyWeightKgSnapshot, w, reps);
            if (vol > best.maxVolume) best.maxVolume = vol;
            const e1rm = estimate1RM(w, reps, resolved.rir) ?? 0;
            if (e1rm > best.maxE1rm) best.maxE1rm = e1rm;
            best.weightReps.push({ weightKg: w, reps });
          } else if (reps > 0) {
            if (reps > best.maxUnweightedReps) best.maxUnweightedReps = reps;
          }
        }
      }
    }
  }

  // Evaluate PR highlights per exercise (deduplicated to highest-signal, highest-score PR per exercise)
  const bestPrByExercise = new Map<string, { item: WorkoutPrHighlight; score: number }>();
  const muscleSets: Partial<Record<MuscleSlug, number>> = {};
  const rawHighlights: Array<{
    exerciseId: string;
    exerciseName: string;
    workingSets: number;
    bestSetLabel: string;
  }> = [];
  let totalReps = 0;
  let activeExerciseCount = 0;

  for (let ei = 0; ei < session.exercises.length; ei++) {
    const ex = session.exercises[ei];
    const doneWork: WorkoutSet[] = [];
    for (let k = 0; k < ex.sets.length; k++) {
      const set = ex.sets[k];
      if (set.done && set.phase !== 'warmup') doneWork.push(set);
    }
    if (doneWork.length === 0) continue;
    activeExerciseCount += 1;

    const meta = catalogMap.get(ex.exerciseId);
    if (meta) {
      muscleSets[meta.primaryMuscle] = round2((muscleSets[meta.primaryMuscle] ?? 0) + doneWork.length);
      for (let si = 0; si < meta.secondaryMuscles.length; si++) {
        const sec = meta.secondaryMuscles[si];
        muscleSets[sec] = round2((muscleSets[sec] ?? 0) + doneWork.length * 0.5);
      }
    }

    const prior = priorBests.get(ex.exerciseId);
    const exerciseName = meta?.name ?? ex.nameSnapshot;

    let bestSet: WorkoutSet = doneWork[0];
    let bestWeightScore = -Infinity;
    let bestRepsScore = -1;
    let bestDurScore = -1;

    for (let k = 0; k < doneWork.length; k++) {
      const set = doneWork[k];
      totalReps += getSetReps(set);

      const resolved = resolveSetEffectiveMetrics(set, ex, session.bodyWeightKgSnapshot);
      const rankW = resolved.weightKg;
      const rankReps = resolved.reps;
      const rankDur = getSetDurationSec(set);
      const rawW = getRawLoggedWeightKg(set) ?? 0;
      const normalizedW =
        rankW > 0
          ? rankW
          : ex.bodyweightModeSnapshot === 'assisted'
            ? -Math.abs(rawW) - 0.001
            : -1e9;
      if (
        normalizedW > bestWeightScore ||
        (normalizedW === bestWeightScore && rankReps > bestRepsScore) ||
        (normalizedW === bestWeightScore && rankReps === bestRepsScore && rankDur > bestDurScore)
      ) {
        bestSet = set;
        bestWeightScore = normalizedW;
        bestRepsScore = rankReps;
        bestDurScore = rankDur;
      }

      if (!prior || prior.sessions === 0) continue;

      const reps = resolved.reps;
      const w = resolved.weightKg;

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
        const e1rm = estimate1RM(w, reps, resolved.rir);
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
        let bestRepsAtOrAbove = 0;
        const wr = prior.weightReps;
        const minW = w - 0.05;
        for (let wi = 0; wi < wr.length; wi++) {
          const entry = wr[wi];
          if (entry.weightKg >= minW && entry.reps > bestRepsAtOrAbove) {
            bestRepsAtOrAbove = entry.reps;
          }
        }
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
        const vol = computeSetVolumeKg(set, ex, session.bodyWeightKgSnapshot, w, reps);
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

    rawHighlights.push({
      exerciseId: ex.exerciseId,
      exerciseName,
      workingSets: doneWork.length,
      bestSetLabel: formatBestSetLabel(bestSet, ex, session.bodyWeightKgSnapshot, unit),
    });
  }

  const prs = Array.from(bestPrByExercise.values()).map((entry) => entry.item);
  const exerciseHighlights: WorkoutExerciseHighlight[] = rawHighlights.map((h) => ({
    ...h,
    hasPr: bestPrByExercise.has(h.exerciseId),
  }));

  // Trailing 7-day strip & cumulative muscle map anchored to session.date
  const windowSessions = isHistorical ? streakSessions : deduped;
  const strip = computeLast7DaysStrip(windowSessions, session.date, referenceDateIso);
  const windowStartIso = strip[0]?.dateIso ?? session.date;
  let trainedDays = 0;
  for (let i = 0; i < strip.length; i++) if (strip[i].hasWorkout) trainedDays++;

  const last7DaysMuscleSets: Partial<Record<MuscleSlug, number>> = {};
  for (let i = 0; i < windowSessions.length; i++) {
    const s = windowSessions[i];
    if (s.date < windowStartIso || s.date > session.date) continue;
    const exList = s.exercises;
    for (let j = 0; j < exList.length; j++) {
      const ex = exList[j];
      let doneWorkCount = 0;
      for (let k = 0; k < ex.sets.length; k++) {
        if (ex.sets[k].done && ex.sets[k].phase !== 'warmup') doneWorkCount++;
      }
      if (doneWorkCount <= 0) continue;
      const meta = catalogMap.get(ex.exerciseId);
      if (!meta) continue;
      last7DaysMuscleSets[meta.primaryMuscle] = round2(
        (last7DaysMuscleSets[meta.primaryMuscle] ?? 0) + doneWorkCount,
      );
      for (let si = 0; si < meta.secondaryMuscles.length; si++) {
        const sec = meta.secondaryMuscles[si];
        last7DaysMuscleSets[sec] = round2(
          (last7DaysMuscleSets[sec] ?? 0) + doneWorkCount * 0.5,
        );
      }
    }
  }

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
      exerciseCount: activeExerciseCount,
      prCount: prs.length,
    },
    prs,
    muscleSets,
    last7Days: {
      trainedDays,
      strip,
      muscleSets: last7DaysMuscleSets,
    },
    exerciseHighlights,
  };
}
