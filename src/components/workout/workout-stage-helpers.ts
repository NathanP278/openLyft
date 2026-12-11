import { generateId } from '@/lib/db/openlift-db';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { PreviousSetHint } from '@/components/workout/set-row';
import type { CatalogExercise } from '@/types/exercise';
import type { ActiveWorkoutDraft, WorkoutSession } from '@/types/workout';

export function buildPrevHintsMap(
  workouts: WorkoutSession[],
): Map<string, PreviousSetHint[]> {
  const map = new Map<string, PreviousSetHint[]>();
  const ordered = [...workouts].sort((a, b) => b.finishedAt - a.finishedAt);
  for (const session of ordered) {
    for (const ex of session.exercises) {
      if (map.has(ex.exerciseId)) continue;
      const doneSets = ex.sets.filter((s) => s.done && s.phase !== 'warmup');
      if (doneSets.length > 0) {
        map.set(
          ex.exerciseId,
          doneSets.map((s) => ({ weightKg: s.weightKg, reps: s.reps })),
        );
      }
    }
  }
  return map;
}

export function formatNextSetSummary(
  draft: ActiveWorkoutDraft | null | undefined,
  unit: WeightUnit,
): string {
  if (!draft) return 'No active sets';
  for (const ex of draft.exercises) {
    const idx = ex.sets.findIndex((s) => !s.done);
    if (idx !== -1) {
      const s = ex.sets[idx];
      const w = s.weightKg != null ? ` · ${formatWeight(s.weightKg, unit)}` : '';
      const r = s.reps != null ? ` × ${s.reps}` : '';
      return `${ex.nameSnapshot} · Set ${idx + 1}${w}${r}`;
    }
  }
  return 'All sets complete!';
}

export function appendExerciseToDraft(
  draft: ActiveWorkoutDraft,
  exercise: CatalogExercise,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  return {
    ...draft,
    exercises: [
      ...draft.exercises,
      {
        id: generateId('wex'),
        exerciseId: exercise.id,
        nameSnapshot: exercise.name,
        dbLoadSnapshot: exercise.dbLoadDefault,
        gymIdSnapshot: draft.gymId ?? null,
        sets: Array.from({ length: 3 }, () => ({
          id: generateId('set'),
          phase: 'work' as const,
          type: 'normal' as const,
          weightKg: null,
          reps: exercise.hold ? null : 10,
          durationSec: exercise.hold ? 30 : null,
          done: false,
          weightOrigin: 'plan' as const,
        })),
      },
    ],
    updatedAt: now,
  };
}

export function appendSetToExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const ex = draft.exercises[exIdx];
  if (!ex) return draft;
  const last = ex.sets[ex.sets.length - 1];
  const fresh = {
    id: generateId('set'),
    phase: 'work' as const,
    type: 'normal' as const,
    weightKg: last?.weightKg ?? null,
    reps: last?.reps ?? 10,
    done: false,
    restSecOverride: last?.restSecOverride ?? null,
    weightOrigin: 'plan' as const,
  };
  return {
    ...draft,
    exercises: draft.exercises.map((e, i) =>
      i === exIdx ? { ...e, sets: [...e.sets, fresh] } : e,
    ),
    updatedAt: now,
  };
}

export function getNowMs(): number {
  return Date.now();
}

export function togglePauseDraft(
  draft: ActiveWorkoutDraft,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  if (draft.pausedAt) {
    const addedPause = Math.max(0, Math.round((now - draft.pausedAt) / 1000));
    return {
      ...draft,
      pausedAt: null,
      pausedSec: draft.pausedSec + addedPause,
      updatedAt: now,
    };
  }
  return { ...draft, pausedAt: now, updatedAt: now };
}

export function duplicateSetInExercise(
  draft: ActiveWorkoutDraft,
  exIdx: number,
  setIdx: number,
  now: number = Date.now(),
): ActiveWorkoutDraft {
  const ex = draft.exercises[exIdx];
  const src = ex?.sets[setIdx];
  if (!ex || !src) return draft;
  const copy = { ...src, id: generateId('set'), done: false, completedAt: null };
  const nextSets = [...ex.sets];
  nextSets.splice(setIdx + 1, 0, copy);
  return {
    ...draft,
    exercises: draft.exercises.map((e, i) =>
      i === exIdx ? { ...e, sets: nextSets } : e,
    ),
    updatedAt: now,
  };
}
