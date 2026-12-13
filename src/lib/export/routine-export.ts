import { formatWeight, type WeightUnit } from '@/lib/units';
import type { CatalogExercise } from '@/types/exercise';
import type { Routine, RoutineFolder } from '@/types/workout';

export interface OpenLyftRoutinesBundle {
  format: 'openlyft-routines';
  version: 1;
  folders: RoutineFolder[];
  routines: Routine[];
}

function formatRestCompact(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m > 0 && s > 0) return `${m}m ${s}s`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function exportRoutineAsHevyText(
  routine: Routine,
  catalogById: Map<string, CatalogExercise> = new Map(),
  unit: WeightUnit = 'kg',
): string {
  const lines: string[] = [routine.name.trim() || 'Untitled Routine'];
  if (routine.note?.trim()) {
    lines.push(`Notes: ${routine.note.trim()}`);
  }
  lines.push('');

  const supersetLetters = new Map<string, string>();
  let nextSupersetIdx = 0;
  const supersetLabel = (idx: number): string => {
    let n = idx;
    let out = '';
    do {
      out = String.fromCharCode(65 + (n % 26)) + out;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
  };

  routine.slots.forEach((slot, idx) => {
    const resolvedName =
      catalogById.get(slot.exerciseId)?.name ?? slot.nameSnapshot ?? slot.exerciseId;

    let supersetTag = '';
    if (slot.supersetGroupId) {
      let letter = supersetLetters.get(slot.supersetGroupId);
      if (!letter) {
        letter = supersetLabel(nextSupersetIdx++);
        supersetLetters.set(slot.supersetGroupId, letter);
      }
      supersetTag = ` [Superset ${letter}]`;
    }

    lines.push(`${idx + 1}. ${resolvedName}${supersetTag}`);

    const parts: string[] = [];
    if (slot.targetDurationSec && slot.targetDurationSec > 0) {
      parts.push(`${slot.sets} × ${slot.targetDurationSec}s hold`);
    } else if (slot.repsMin != null && slot.repsMax != null && slot.repsMax !== slot.repsMin) {
      parts.push(`${slot.sets} × ${slot.repsMin}–${slot.repsMax} reps`);
    } else if (slot.repsMin != null) {
      parts.push(`${slot.sets} × ${slot.repsMin} reps`);
    } else if (slot.repsMax != null) {
      parts.push(`${slot.sets} × ${slot.repsMax} reps`);
    } else {
      parts.push(`${slot.sets} sets`);
    }

    if (slot.targetWeightKg != null && slot.targetWeightKg > 0) {
      parts.push(`@ ${formatWeight(slot.targetWeightKg, unit)}`);
    }
    if (slot.targetRir != null) {
      parts.push(`RIR ${slot.targetRir}`);
    }
    if (slot.restSec != null && slot.restSec > 0) {
      parts.push(`Rest ${formatRestCompact(slot.restSec)}`);
    }
    if (slot.warmupSets && slot.warmupSets > 0) {
      parts.push(
        `${slot.warmupSets} warmup ${slot.warmupSets === 1 ? 'set' : 'sets'}`,
      );
    }

    lines.push(`   ${parts.join(' · ')}`);
    if (slot.note?.trim()) {
      lines.push(`   Note: ${slot.note.trim()}`);
    }
  });

  return lines.join('\n').trim();
}

export function exportAllRoutinesAsHevyText(
  routines: Routine[],
  catalogById: Map<string, CatalogExercise> = new Map(),
  unit: WeightUnit = 'kg',
): string {
  return routines
    .map((routine) => exportRoutineAsHevyText(routine, catalogById, unit))
    .join('\n\n---\n\n');
}

export function exportRoutinesJson(
  routines: Routine[],
  folders: RoutineFolder[] = [],
): string {
  const payload: OpenLyftRoutinesBundle = {
    format: 'openlyft-routines',
    version: 1,
    folders,
    routines,
  };
  return JSON.stringify(payload, null, 2);
}
