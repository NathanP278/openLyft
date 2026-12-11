import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  formatIsoDateLocal,
  parseFlexibleDate,
  round2,
  rpeToRir,
  type ImportedExercise,
  type ImportedSet,
  type ImportedWeight,
  type ImportedWorkout,
  type RawImportParseResult,
} from './types';

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function isOpenGymJson(obj: unknown): obj is Record<string, unknown> {
  if (!isRecord(obj)) return false;
  if (!Array.isArray(obj.workouts)) return false;
  // openGym backups carry `routines` or `customEx` or `workouts[].entries`
  const hasEntries = obj.workouts.some((w) => isRecord(w) && Array.isArray(w.entries));
  return hasEntries || (Array.isArray(obj.routines) && (typeof obj.unit === 'string' || Array.isArray(obj.customEx)));
}

export function parseOpenGymJson(backup: Record<string, unknown>): RawImportParseResult {
  const isLb = String(backup.unit ?? 'kg').trim().toLowerCase().startsWith('lb');
  const toKg = (val: unknown): number | null => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    return round2(isLb ? lbToKg(val) : val);
  };

  const customNames = new Map<string, string>();
  if (Array.isArray(backup.customEx)) {
    for (const item of backup.customEx) {
      if (!isRecord(item)) continue;
      if (typeof item.id === 'string' && typeof item.n === 'string' && item.n.trim()) {
        customNames.set(item.id, item.n.trim());
      }
    }
  }

  const workouts: ImportedWorkout[] = [];
  for (const rawW of Array.isArray(backup.workouts) ? backup.workouts : []) {
    if (!isRecord(rawW)) continue;
    const startNum = typeof rawW.start === 'number' && Number.isFinite(rawW.start) ? rawW.start : null;
    const endNum = typeof rawW.end === 'number' && Number.isFinite(rawW.end) ? rawW.end : null;
    const parsedDay = typeof rawW.d === 'string' ? parseFlexibleDate(rawW.d) : null;

    let date: string | null = parsedDay?.date ?? null;
    const startedAt = startNum ?? parsedDay?.ms ?? null;
    if (!date && startedAt != null) {
      date = formatIsoDateLocal(new Date(startedAt));
    }
    if (!date || startedAt == null) continue;

    const finishedAt = endNum && endNum >= startedAt ? endNum : startedAt;
    const durationSec = Math.min(24 * 3600, Math.max(0, Math.round((finishedAt - startedAt) / 1000)));
    const exercises: ImportedExercise[] = [];

    for (const rawEntry of Array.isArray(rawW.entries) ? rawW.entries : []) {
      if (!isRecord(rawEntry) || typeof rawEntry.id !== 'string') continue;
      const sourceId = rawEntry.id;
      const sourceName =
        (typeof rawEntry.name === 'string' && rawEntry.name.trim()) ||
        customNames.get(sourceId) ||
        sourceId;

      const sets: ImportedSet[] = [];
      for (const rawSet of Array.isArray(rawEntry.sets) ? rawEntry.sets : []) {
        if (!isRecord(rawSet)) continue;
        const isWarmup = rawSet.phase === 'warmup' || rawSet.warmup === true;
        const rpeVal = typeof rawSet.rpe === 'number' ? rawSet.rpe : null;
        const rirVal = typeof rawSet.rir === 'number' ? rawSet.rir : rpeToRir(rpeVal);

        // Handle unilateral sides if present
        if (isRecord(rawSet.sides)) {
          for (const sideKey of ['L', 'R'] as const) {
            const side = rawSet.sides[sideKey];
            if (!isRecord(side) || side.done !== true) continue;
            sets.push({
              phase: isWarmup ? 'warmup' : 'work',
              type: 'normal',
              weightKg: toKg(side.w),
              reps: typeof side.r === 'number' ? Math.round(side.r) : null,
              durationSec: typeof side.sec === 'number' ? Math.round(side.sec) : null,
              rir: rirVal,
            });
          }
          continue;
        }

        if (rawSet.done !== true) continue;
        sets.push({
          phase: isWarmup ? 'warmup' : 'work',
          type: rawSet.fail === true ? 'failure' : 'normal',
          weightKg: toKg(rawSet.w),
          reps: typeof rawSet.r === 'number' ? Math.round(rawSet.r) : null,
          durationSec: typeof rawSet.sec === 'number' ? Math.round(rawSet.sec) : null,
          rir: rirVal,
          note: typeof rawSet.note === 'string' ? rawSet.note : null,
        });
      }

      if (sets.length > 0) {
        exercises.push({
          sourceId,
          sourceName,
          note: typeof rawEntry.note === 'string' ? rawEntry.note : null,
          sets,
        });
      }
    }

    if (exercises.length > 0) {
      workouts.push({
        fingerprint: computeWorkoutFingerprint(date, exercises),
        date,
        startedAt,
        finishedAt,
        durationSec,
        name: (typeof rawW.name === 'string' && rawW.name.trim()) || 'openGym Workout',
        note: typeof rawW.note === 'string' ? rawW.note : null,
        exercises,
      });
    }
  }

  const weights: ImportedWeight[] = [];
  if (Array.isArray(backup.bodyweight)) {
    for (const rawBw of backup.bodyweight) {
      if (!isRecord(rawBw)) continue;
      const d = typeof rawBw.d === 'string' ? parseFlexibleDate(rawBw.d) : null;
      const wKg = toKg(rawBw.w);
      if (d && wKg != null && wKg > 0) {
        weights.push({ date: d.date, weightKg: wKg });
      }
    }
  }

  return { format: 'opengym-json', workouts, weights };
}
