import { generateId } from '@/lib/db/openlyft-db';
import type { ActiveWorkoutDraft, Routine, RoutineSlot, WorkoutExercise } from '@/types/workout';

function countDraftWorkingSets(sets: ActiveWorkoutDraft['exercises'][number]['sets']): number {
  return sets.filter((s) => s.phase !== 'warmup').length;
}

interface CoalescedExercise {
  exercise: WorkoutExercise;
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
        combinedWorkSets: Math.max(1, curWork + nextWork),
        combinedWarmupSets: curWarm + nextWarm,
        replacedExerciseId: cur.exerciseId,
      });
      i += 1;
    } else {
      result.push({
        exercise: cur,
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
    const firstRest = ex.sets.find((s) => s.phase !== 'warmup' && s.restSecOverride != null)?.restSecOverride;

    return {
      id: fallbackSlot?.id ?? generateId('slot'),
      exerciseId: ex.exerciseId,
      nameSnapshot: ex.nameSnapshot,
      sets: workingCount,
      warmupSets: warmupCount,
      repsMin: fallbackSlot?.repsMin ?? 8,
      repsMax: fallbackSlot?.repsMax ?? 12,
      targetWeightKg: fallbackSlot?.exerciseId === ex.exerciseId ? (fallbackSlot.targetWeightKg ?? null) : null,
      targetDurationSec: fallbackSlot?.targetDurationSec ?? null,
      targetRir: fallbackSlot?.targetRir ?? null,
      restSec: firstRest ?? fallbackSlot?.restSec ?? 90,
      supersetGroupId: ex.supersetGroupId ?? null,
      supersetMode: ex.supersetGroupId ? (ex.supersetMode ?? 'superset') : null,
      note: fallbackSlot?.exerciseId === ex.exerciseId ? (fallbackSlot.note ?? null) : null,
    };
  });

  return {
    ...routine,
    slots,
    updatedAt: nowMs,
  };
}
