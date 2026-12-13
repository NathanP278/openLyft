import { generateId } from '@/lib/db/openlyft-db';
import type { ActiveWorkoutDraft, Routine, RoutineSlot } from '@/types/workout';

function countDraftWorkingSets(sets: ActiveWorkoutDraft['exercises'][number]['sets']): number {
  return sets.filter((s) => s.phase !== 'warmup').length;
}

export function hasRoutineDiverged(routine: Routine, draft: ActiveWorkoutDraft): boolean {
  if (routine.slots.length !== draft.exercises.length) return true;
  for (let i = 0; i < routine.slots.length; i++) {
    const slot = routine.slots[i];
    const ex = draft.exercises[i];
    if (slot.exerciseId !== ex.exerciseId) return true;
    const draftWorkSets = countDraftWorkingSets(ex.sets);
    if (slot.sets !== draftWorkSets) return true;
    if ((slot.supersetGroupId ?? null) !== (ex.supersetGroupId ?? null)) return true;
  }
  return false;
}

export function buildUpdatedRoutineFromDraft(
  routine: Routine,
  draft: ActiveWorkoutDraft,
  nowMs: number = Date.now(),
): Routine {
  const usedSlotIds = new Set<string>();
  const slots: RoutineSlot[] = draft.exercises.map((ex, idx) => {
    const exactIndexSlot =
      routine.slots[idx]?.exerciseId === ex.exerciseId && !usedSlotIds.has(routine.slots[idx].id)
        ? routine.slots[idx]
        : undefined;
    const fallbackSlot =
      exactIndexSlot ??
      routine.slots.find((s) => s.exerciseId === ex.exerciseId && !usedSlotIds.has(s.id));
    if (fallbackSlot) usedSlotIds.add(fallbackSlot.id);

    const workingCount = Math.max(1, countDraftWorkingSets(ex.sets));
    const warmupCount = ex.sets.filter((s) => s.phase === 'warmup').length;
    const firstRest = ex.sets.find((s) => s.phase !== 'warmup' && s.restSecOverride != null)?.restSecOverride;

    return {
      id: fallbackSlot?.id ?? generateId('slot'),
      exerciseId: ex.exerciseId,
      nameSnapshot: ex.nameSnapshot,
      sets: workingCount,
      warmupSets: warmupCount,
      repsMin: fallbackSlot?.repsMin ?? 8,
      repsMax: fallbackSlot?.repsMax ?? 12,
      targetWeightKg: fallbackSlot?.targetWeightKg ?? null,
      targetDurationSec: fallbackSlot?.targetDurationSec ?? null,
      targetRir: fallbackSlot?.targetRir ?? null,
      restSec: firstRest ?? fallbackSlot?.restSec ?? 90,
      supersetGroupId: ex.supersetGroupId ?? null,
      supersetMode: ex.supersetGroupId ? (ex.supersetMode ?? 'superset') : null,
      note: fallbackSlot?.note ?? null,
    };
  });

  return {
    ...routine,
    slots,
    updatedAt: nowMs,
  };
}
