import { generateId } from '@/lib/db/openlyft-db';
import type {
  ActiveWorkoutDraft,
  Routine,
  RoutineSlot,
  WorkoutExercise,
  WorkoutSet,
} from '@/types/workout';

function countDraftWorkingSets(sets: ActiveWorkoutDraft['exercises'][number]['sets']): number {
  return sets.filter((s) => s.phase !== 'warmup').length;
}

interface CoalescedExercise {
  exercise: WorkoutExercise;
  swappedOutSets: WorkoutSet[];
  combinedWorkSets: number;
  combinedWarmupSets: number;
  replacedExerciseId?: string;
}

function coalesceDraftExercises(exercises: WorkoutExercise[]): CoalescedExercise[] {
  const result: CoalescedExercise[] = [];
  for (let i = 0; i < exercises.length; i++) {
    const cur = exercises[i];
    const next = exercises[i + 1];
    if (next && next.swappedFrom === cur.exerciseId) {
      const curWork = countDraftWorkingSets(cur.sets);
      const nextWork = countDraftWorkingSets(next.sets);
      const curWarm = cur.sets.filter((s) => s.phase === 'warmup').length;
      const nextWarm = next.sets.filter((s) => s.phase === 'warmup').length;
      result.push({
        exercise: next,
        swappedOutSets: cur.sets,
        combinedWorkSets: Math.max(1, curWork + nextWork),
        combinedWarmupSets: curWarm + nextWarm,
        replacedExerciseId: cur.exerciseId,
      });
      i += 1;
    } else {
      result.push({
        exercise: cur,
        swappedOutSets: [],
        combinedWorkSets: countDraftWorkingSets(cur.sets),
        combinedWarmupSets: cur.sets.filter((s) => s.phase === 'warmup').length,
        replacedExerciseId: cur.swappedFrom ?? undefined,
      });
    }
  }
  return result;
}

export function hasRoutineDiverged(routine: Routine, draft: ActiveWorkoutDraft): boolean {
  const coalesced = coalesceDraftExercises(draft.exercises);
  if (routine.slots.length !== coalesced.length) return true;
  for (let i = 0; i < routine.slots.length; i++) {
    const slot = routine.slots[i];
    const item = coalesced[i];
    if (slot.exerciseId !== item.exercise.exerciseId) return true;
    if (slot.sets !== item.combinedWorkSets) return true;
    if ((slot.supersetGroupId ?? null) !== (item.exercise.supersetGroupId ?? null)) return true;
  }
  return false;
}

export function buildUpdatedRoutineFromDraft(
  routine: Routine,
  draft: ActiveWorkoutDraft,
  nowMs: number = Date.now(),
): Routine {
  const coalesced = coalesceDraftExercises(draft.exercises);
  const usedSlotIds = new Set<string>();
  const slots: RoutineSlot[] = coalesced.map((item, idx) => {
    const ex = item.exercise;
    const matchSlotByEx = (exerciseId: string): RoutineSlot | undefined => {
      if (routine.slots[idx]?.exerciseId === exerciseId && !usedSlotIds.has(routine.slots[idx].id)) {
        return routine.slots[idx];
      }
      return routine.slots.find((s) => s.exerciseId === exerciseId && !usedSlotIds.has(s.id));
    };

    const fallbackSlot =
      matchSlotByEx(ex.exerciseId) ??
      (item.replacedExerciseId ? matchSlotByEx(item.replacedExerciseId) : undefined);
    if (fallbackSlot) usedSlotIds.add(fallbackSlot.id);

    const workingCount = Math.max(1, item.combinedWorkSets);
    const warmupCount = item.combinedWarmupSets;
    const workSets = ex.sets.filter((s) => s.phase !== 'warmup');
    const firstRest = workSets.find((s) => s.restSecOverride != null)?.restSecOverride;
    const sameExerciseAsFallback = fallbackSlot?.exerciseId === ex.exerciseId;

    const isHoldExercise =
      workSets.length > 0 &&
      workSets.every((s) => {
        const hasDur = s.sides
          ? (s.sides.L.durationSec ?? 0) > 0 || (s.sides.R.durationSec ?? 0) > 0
          : (s.durationSec ?? 0) > 0;
        const hasReps = s.sides
          ? s.sides.L.reps != null || s.sides.R.reps != null
          : s.reps != null;
        return hasDur && !hasReps;
      });

    const firstHoldSec = workSets[0]?.sides
      ? (workSets[0].sides.L.durationSec ?? workSets[0].sides.R.durationSec ?? null)
      : (workSets[0]?.durationSec ?? null);

    const combinedSets = [
      ...item.swappedOutSets.map((set) => ({ set, fromSwappedOut: true })),
      ...ex.sets.map((set) => ({ set, fromSwappedOut: false })),
    ];

    const rebuiltTargets = combinedSets.map(({ set: s, fromSwappedOut }) => {
      const loggedReps = s.sides ? (s.sides.L.reps ?? s.sides.R.reps ?? null) : (s.reps ?? null);
      const minReps = isHoldExercise
        ? null
        : (loggedReps ?? fallbackSlot?.repsMin ?? 8);
      const rawMax = isHoldExercise
        ? null
        : (fallbackSlot?.repsMax ?? loggedReps ?? 12);
      const maxReps =
        minReps != null && rawMax != null ? Math.max(minReps, rawMax) : rawMax;

      return {
        phase: s.phase,
        type: s.phase === 'warmup' ? ('normal' as const) : s.type,
        targetWeightKg: fromSwappedOut
          ? null
          : s.sides
            ? (s.sides.L.weightKg ?? s.sides.R.weightKg ?? null)
            : (s.weightKg ?? null),
        repsMin: minReps,
        repsMax: maxReps,
        targetDurationSec: isHoldExercise
          ? (s.sides
              ? (s.sides.L.durationSec ?? s.sides.R.durationSec ?? firstHoldSec ?? 30)
              : (s.durationSec ?? firstHoldSec ?? 30))
          : null,
      };
    });

    const rebuiltWorkWeights = rebuiltTargets
      .filter((t) => t.phase === 'work')
      .map((t) => t.targetWeightKg)
      .filter((w): w is number => typeof w === 'number' && w > 0);
    const syncedTargetWeightKg =
      rebuiltWorkWeights.length > 0
        ? Math.max(...rebuiltWorkWeights)
        : sameExerciseAsFallback
          ? (fallbackSlot.targetWeightKg ?? null)
          : null;

    return {
      id: fallbackSlot?.id ?? generateId('slot'),
      exerciseId: ex.exerciseId,
      nameSnapshot: ex.nameSnapshot,
      sets: workingCount,
      warmupSets: warmupCount,
      repsMin: isHoldExercise ? null : (fallbackSlot?.repsMin ?? 8),
      repsMax: isHoldExercise ? null : (fallbackSlot?.repsMax ?? 12),
      targetWeightKg: syncedTargetWeightKg,
      targetDurationSec: isHoldExercise
        ? (firstHoldSec ?? (sameExerciseAsFallback ? (fallbackSlot.targetDurationSec ?? 30) : 30))
        : sameExerciseAsFallback
          ? (fallbackSlot.targetDurationSec ?? null)
          : null,
      targetRir: fallbackSlot?.targetRir ?? null,
      restSec: firstRest ?? fallbackSlot?.restSec ?? 90,
      supersetGroupId: ex.supersetGroupId ?? null,
      supersetMode: ex.supersetGroupId ? (ex.supersetMode ?? 'superset') : null,
      note: sameExerciseAsFallback ? (fallbackSlot.note ?? null) : null,
      setTargets: rebuiltTargets.length > 0 ? rebuiltTargets : undefined,
    };
  });

  return {
    ...routine,
    slots,
    updatedAt: nowMs,
  };
}

export function summarizeRoutineDivergence(routine: Routine, updatedRoutine: Routine): string[] {
  const summary: string[] = [];
  if (updatedRoutine.slots.length !== routine.slots.length) {
    summary.push(`Exercises changed (${routine.slots.length} → ${updatedRoutine.slots.length})`);
  }
  const maxLen = Math.max(routine.slots.length, updatedRoutine.slots.length);
  for (let i = 0; i < maxLen; i++) {
    const prev = routine.slots[i];
    const next = updatedRoutine.slots[i];
    if (!prev && next) {
      summary.push(`Added ${next.nameSnapshot}`);
    } else if (prev && !next) {
      summary.push(`Removed ${prev.nameSnapshot}`);
    } else if (prev && next) {
      if (prev.exerciseId !== next.exerciseId) {
        summary.push(`Swapped ${prev.nameSnapshot} → ${next.nameSnapshot}`);
      } else {
        if (prev.sets !== next.sets) {
          summary.push(`${next.nameSnapshot}: ${prev.sets} → ${next.sets} sets`);
        }
        if ((prev.supersetGroupId ?? null) !== (next.supersetGroupId ?? null)) {
          summary.push(`${next.nameSnapshot}: superset grouping updated`);
        }
      }
    }
  }
  return summary;
}
