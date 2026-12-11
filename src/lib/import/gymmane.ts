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

export function isGymManeJson(obj: unknown): obj is Record<string, unknown> {
  if (!isRecord(obj)) return false;
  const appTag = typeof obj.app === 'string' ? obj.app.toLowerCase() : '';
  if (appTag.includes('gymmane')) return true;
  const list = Array.isArray(obj.workouts) ? obj.workouts : Array.isArray(obj.sessions) ? obj.sessions : null;
  if (!list) return false;
  return list.some((w) => isRecord(w) && Array.isArray(w.exercises));
}

export function parseGymManeJson(doc: Record<string, unknown>): RawImportParseResult {
  const isLb = String(doc.unit ?? doc.weightUnit ?? 'kg').toLowerCase().startsWith('lb');
  const rawList = Array.isArray(doc.workouts)
    ? doc.workouts
    : Array.isArray(doc.sessions)
      ? doc.sessions
      : [];

  const workouts: ImportedWorkout[] = [];
  for (const rawW of rawList) {
    if (!isRecord(rawW)) continue;

    const rawDate =
      (typeof rawW.date === 'string' ? rawW.date : null) ??
      (typeof rawW.startedAt === 'string' ? rawW.startedAt : null);
    const parsedDate = rawDate ? parseFlexibleDate(rawDate) : null;
    const startedMs =
      typeof rawW.startedAt === 'number' && Number.isFinite(rawW.startedAt)
        ? rawW.startedAt
        : parsedDate?.ms ?? null;
    const date = parsedDate?.date ?? (startedMs != null ? formatIsoDateLocal(new Date(startedMs)) : null);
    if (!date || startedMs == null) continue;

    const durationSec =
      typeof rawW.durationSec === 'number' && Number.isFinite(rawW.durationSec)
        ? Math.max(0, Math.round(rawW.durationSec))
        : typeof rawW.durationSeconds === 'number' && Number.isFinite(rawW.durationSeconds)
          ? Math.max(0, Math.round(rawW.durationSeconds))
          : 0;

    const exercises: ImportedExercise[] = [];
    for (const rawEx of Array.isArray(rawW.exercises) ? rawW.exercises : []) {
      if (!isRecord(rawEx)) continue;
      const sourceId =
        typeof rawEx.exerciseId === 'string'
          ? rawEx.exerciseId
          : typeof rawEx.id === 'string'
            ? rawEx.id
            : undefined;
      const sourceName =
        (typeof rawEx.name === 'string' && rawEx.name.trim()) ||
        (typeof rawEx.title === 'string' && rawEx.title.trim()) ||
        sourceId ||
        '';
      if (!sourceName && !sourceId) continue;

      const sets: ImportedSet[] = [];
      for (const rawSet of Array.isArray(rawEx.sets) ? rawEx.sets : []) {
        if (!isRecord(rawSet)) continue;
        if (rawSet.done === false || rawSet.completed === false) continue;

        const wKgRaw =
          typeof rawSet.weightKg === 'number'
            ? rawSet.weightKg
            : typeof rawSet.weight === 'number'
              ? isLb
                ? lbToKg(rawSet.weight)
                : rawSet.weight
              : null;
        const reps = typeof rawSet.reps === 'number' ? Math.round(rawSet.reps) : null;
        const sec =
          typeof rawSet.durationSec === 'number'
            ? Math.round(rawSet.durationSec)
            : typeof rawSet.seconds === 'number'
              ? Math.round(rawSet.seconds)
              : null;
        const rir =
          typeof rawSet.rir === 'number'
            ? rawSet.rir
            : typeof rawSet.rpe === 'number'
              ? rpeToRir(rawSet.rpe)
              : null;

        sets.push({
          phase: rawSet.isWarmup === true || rawSet.phase === 'warmup' ? 'warmup' : 'work',
          type: rawSet.type === 'drop' || rawSet.type === 'failure' ? rawSet.type : 'normal',
          weightKg: wKgRaw != null ? round2(wKgRaw) : null,
          reps,
          durationSec: sec,
          rir,
          note: typeof rawSet.note === 'string' ? rawSet.note : null,
        });
      }

      if (sets.length > 0) {
        exercises.push({
          sourceId,
          sourceName,
          note: typeof rawEx.note === 'string' ? rawEx.note : null,
          sets,
        });
      }
    }

    if (exercises.length > 0) {
      workouts.push({
        fingerprint: computeWorkoutFingerprint(date, exercises),
        date,
        startedAt: startedMs,
        finishedAt: startedMs + durationSec * 1000,
        durationSec,
        name: (typeof rawW.name === 'string' && rawW.name.trim()) || 'GymMane Workout',
        note: typeof rawW.note === 'string' ? rawW.note : null,
        exercises,
      });
    }
  }

  const weights: ImportedWeight[] = [];
  const rawWeights = Array.isArray(doc.weights)
    ? doc.weights
    : Array.isArray(doc.bodyweights)
      ? doc.bodyweights
      : [];
  for (const rw of rawWeights) {
    if (!isRecord(rw)) continue;
    const d = typeof rw.date === 'string' ? parseFlexibleDate(rw.date) : null;
    const wVal =
      typeof rw.weightKg === 'number'
        ? rw.weightKg
        : typeof rw.weight === 'number'
          ? isLb
            ? lbToKg(rw.weight)
            : rw.weight
          : null;
    if (d && wVal != null && wVal > 0) {
      weights.push({ date: d.date, weightKg: round2(wVal) });
    }
  }

  return { format: 'gymmane-json', workouts, weights };
}
