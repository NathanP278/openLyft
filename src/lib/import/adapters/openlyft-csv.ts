import { lbToKg } from '@/lib/units';
import {
  computeWorkoutFingerprint,
  isPoundUnit,
  parseCsvNumber,
  parseDelimitedRows,
  parseFlexibleDate,
  round2,
  rpeToRir,
  type ImportedExercise,
  type ImportedSet,
  type ImportedSideData,
  type ImportedWorkout,
  type RawImportParseResult,
} from '../types';

function headerMap(headers: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  headers.forEach((h, i) => {
    out[h.trim().toLowerCase()] = i;
  });
  return out;
}

export function isOpenLyftCsv(headers: string[]): boolean {
  const h = new Set(headers.map((x) => x.trim().toLowerCase()));
  return (
    h.has('date') &&
    h.has('workout_name') &&
    h.has('duration_sec') &&
    h.has('exercise') &&
    h.has('set_order') &&
    h.has('phase') &&
    h.has('set_type') &&
    h.has('partial_reps')
  );
}

export function parseOpenLyftCsv(text: string): RawImportParseResult {
  const rows = parseDelimitedRows(text);
  if (rows.length < 2) return { format: 'openlyft-csv', workouts: [], weights: [] };

  const col = headerMap(rows[0]);
  const get = (row: string[], key: string): string => {
    const idx = col[key];
    return idx != null && idx < row.length ? row[idx].trim() : '';
  };

  interface OpenLyftBlock {
    exercise: ImportedExercise;
    seenOrders: Set<number>;
  }
  interface Bucket {
    workout: ImportedWorkout;
    blocks: OpenLyftBlock[];
  }
  const buckets = new Map<string, Bucket>();

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(get(r, 'date'));
    const exName = get(r, 'exercise');
    if (!dateInfo || !exName) continue;

    const workoutName = get(r, 'workout_name') || `Workout (${dateInfo.date})`;
    const durationSec = Math.max(0, Math.round(parseCsvNumber(get(r, 'duration_sec')) ?? 0));
    const key = `${dateInfo.date}|${workoutName}|${durationSec}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        workout: {
          fingerprint: '',
          date: dateInfo.date,
          startedAt: dateInfo.ms,
          finishedAt: dateInfo.ms + durationSec * 1000,
          durationSec,
          name: workoutName,
          exercises: [],
        },
        blocks: [],
      };
      buckets.set(key, bucket);
    }

    const rawSetOrder = parseCsvNumber(get(r, 'set_order'));
    const setOrder = rawSetOrder != null ? Math.trunc(rawSetOrder) : null;
    const lastBlock = bucket.blocks[bucket.blocks.length - 1];
    let block: OpenLyftBlock;
    if (
      lastBlock &&
      lastBlock.exercise.sourceName === exName &&
      !(setOrder !== null && lastBlock.seenOrders.has(setOrder))
    ) {
      block = lastBlock;
    } else {
      block = { exercise: { sourceName: exName, sets: [] }, seenOrders: new Set<number>() };
      bucket.blocks.push(block);
    }
    if (setOrder !== null) block.seenOrders.add(setOrder);
    const ex = block.exercise;

    const phaseRaw = get(r, 'phase').toLowerCase();
    const phase: ImportedSet['phase'] = phaseRaw === 'warmup' ? 'warmup' : 'work';
    const typeRaw = get(r, 'set_type').toLowerCase();
    const type: ImportedSet['type'] =
      typeRaw === 'drop' || typeRaw === 'dropset'
        ? 'drop'
        : typeRaw === 'failure'
          ? 'failure'
          : typeRaw === 'restpause' || typeRaw === 'rest_pause'
            ? 'restPause'
            : typeRaw === 'cluster'
              ? 'cluster'
              : 'normal';

    const unit = get(r, 'unit').toLowerCase();
    const isLb = isPoundUnit(unit);
    const rawW = parseCsvNumber(get(r, 'weight'));
    const weightKg = rawW != null ? round2(isLb ? lbToKg(rawW) : rawW) : null;
    const rawReps = parseCsvNumber(get(r, 'reps'));
    const reps = rawReps != null ? Math.round(rawReps) : null;
    const rawPartial = parseCsvNumber(get(r, 'partial_reps'));
    const partialReps = rawPartial != null ? Math.round(rawPartial) : null;
    const rawDurSet = parseCsvNumber(get(r, 'duration_sec_set'));
    const durationSecSet = rawDurSet != null ? Math.round(rawDurSet) : null;
    const rawDistM = parseCsvNumber(get(r, 'distance_m'));
    const distanceM = rawDistM != null ? Math.round(rawDistM) : null;
    const rawRir = parseCsvNumber(get(r, 'rir'));
    const rawRpe = parseCsvNumber(get(r, 'rpe'));
    const rir = rawRir != null ? round2(rawRir) : rpeToRir(rawRpe);
    const sideRaw = get(r, 'side').toUpperCase();
    const note = get(r, 'note') || null;

    // Reconstruct unilateral sides (L then R) into a single set
    if (sideRaw === 'L' || sideRaw === 'R') {
      const sideData: ImportedSideData = {
        weightKg,
        reps,
        durationSec: durationSecSet,
        rir,
        done: true,
      };
      const prevSet = ex.sets[ex.sets.length - 1];
      if (
        sideRaw === 'R' &&
        prevSet &&
        prevSet.sides &&
        prevSet.sides.L &&
        !prevSet.sides.R &&
        prevSet.phase === phase &&
        prevSet.type === type
      ) {
        prevSet.sides.R = sideData;
        continue;
      }
      ex.sets.push({
        phase,
        type,
        weightKg,
        reps,
        partialReps,
        durationSec: durationSecSet,
        distanceM,
        rir,
        note,
        sides: sideRaw === 'L' ? { L: sideData } : { R: sideData },
      });
      continue;
    }

    // Reconstruct drop-set child rows exported by exportWorkoutsCsv
    if (type === 'drop' && note === 'drop set' && ex.sets.length > 0 && weightKg != null && reps != null) {
      const parentSet = ex.sets[ex.sets.length - 1];
      if (!parentSet.drops) parentSet.drops = [];
      parentSet.drops.push({ weightKg, reps });
      continue;
    }

    ex.sets.push({
      phase,
      type,
      weightKg,
      reps,
      partialReps,
      durationSec: durationSecSet,
      distanceM,
      rir,
      note,
    });
  }

  const workouts = Array.from(buckets.values())
    .map((b) => {
      b.workout.exercises = b.blocks
        .map((blk) => blk.exercise)
        .filter((e) => e.sets.length > 0);
      b.workout.fingerprint = computeWorkoutFingerprint(b.workout.date, b.workout.exercises);
      return b.workout;
    })
    .filter((w) => w.exercises.length > 0);

  return { format: 'openlyft-csv', workouts, weights: [] };
}
