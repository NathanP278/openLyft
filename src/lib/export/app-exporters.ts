import { kgToLb, round2, type WeightUnit } from '@/lib/units';
import { escapeCsvField } from '@/lib/export/csv-export';
import { rirToRpe } from '@/lib/import/types';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession, WorkoutSet } from '@/types/workout';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MUSCLE_TO_FITNOTES_CATEGORY: Record<MuscleSlug, string> = {
  chest: 'Chest',
  'front-delts': 'Shoulders',
  'side-delts': 'Shoulders',
  'rear-delts': 'Shoulders',
  trapezius: 'Back',
  neck: 'Neck',
  'upper-back': 'Back',
  lats: 'Back',
  'lower-back': 'Back',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearm: 'Forearms',
  abs: 'Abs',
  obliques: 'Abs',
  serratus: 'Abs',
  quadriceps: 'Legs',
  hamstring: 'Legs',
  gluteal: 'Legs',
  calves: 'Legs',
  adductors: 'Legs',
  'hip-flexors': 'Legs',
  tibialis: 'Legs',
};

function csvRow(fields: Array<string | number | null | undefined>): string {
  return fields.map(escapeCsvField).join(',');
}

function formatWeightForUnit(
  weightKg: number | null | undefined,
  unit: WeightUnit,
): number | null {
  if (weightKg == null || !Number.isFinite(weightKg)) return null;
  return round2(unit === 'lb' ? kgToLb(weightKg) : weightKg);
}

function formatDistanceForUnit(
  distanceM: number | null | undefined,
  unit: WeightUnit,
): number | null {
  if (distanceM == null || !Number.isFinite(distanceM) || distanceM <= 0) return null;
  return unit === 'lb'
    ? round2(distanceM / 1609.344)
    : round2(distanceM / 1000);
}

function effectiveReps(s: WorkoutSet): number | null {
  if (s.reps != null) return s.reps;
  if (s.clusters && s.clusters.length > 0) {
    return s.clusters.reduce((acc, c) => acc + (c.reps ?? 0), 0);
  }
  return null;
}

interface FlatExportSet {
  phase: WorkoutSet['phase'];
  type: WorkoutSet['type'];
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rir: number | null;
  note: string | null;
}

function expandSetRows(s: WorkoutSet, exerciseNote?: string | null): FlatExportSet[] {
  const rows: FlatExportSet[] = [];
  if (s.sides) {
    for (const sideKey of ['L', 'R'] as const) {
      const side = s.sides[sideKey];
      if (!side?.done) continue;
      rows.push({
        phase: s.phase,
        type: s.type,
        weightKg: side.weightKg ?? s.weightKg ?? null,
        reps: side.reps ?? null,
        durationSec: side.durationSec ?? null,
        distanceM: s.distanceM ?? null,
        rir: side.rir ?? s.rir ?? null,
        note: s.note ?? exerciseNote ?? null,
      });
    }
    return rows;
  }

  if (!s.done) return rows;
  rows.push({
    phase: s.phase,
    type: s.type,
    weightKg: s.weightKg ?? null,
    reps: effectiveReps(s),
    durationSec: s.durationSec ?? null,
    distanceM: s.distanceM ?? null,
    rir: s.rir ?? null,
    note: s.note ?? exerciseNote ?? null,
  });

  for (const drop of s.drops ?? []) {
    rows.push({
      phase: s.phase,
      type: 'drop',
      weightKg: drop.weightKg,
      reps: drop.reps,
      durationSec: null,
      distanceM: null,
      rir: null,
      note: 'drop set',
    });
  }
  return rows;
}

function anchorLocalDate(sessionDate: string, epochMs?: number): Date {
  const [y, m, d] = sessionDate.split('-').map(Number);
  const ref = epochMs && Number.isFinite(epochMs) ? new Date(epochMs) : null;
  const hh = ref && !Number.isNaN(ref.getTime()) ? ref.getHours() : 12;
  const mm = ref && !Number.isNaN(ref.getTime()) ? ref.getMinutes() : 0;
  const ss = ref && !Number.isNaN(ref.getTime()) ? ref.getSeconds() : 0;
  return new Date(y || 2026, (m || 1) - 1, d || 1, hh, mm, ss);
}

function formatHevyTimestamp(d: Date): string {
  const dd = String(d.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS[d.getMonth()] ?? 'Jan';
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy}, ${hh}:${mm}`;
}

function formatStrongTimestamp(sessionDate: string, d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${sessionDate} ${hh}:${mm}:${ss}`;
}

function formatStrongDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = Math.round(safe / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function formatFitNotesTime(sec: number | null): string {
  if (sec == null || sec <= 0) return '';
  const total = Math.round(sec);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(s)}` : `${pad(mins)}:${pad(s)}`;
}

export function exportHevyCsv(
  sessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
): string {
  const weightHeader = unit === 'lb' ? 'weight_lbs' : 'weight_kg';
  const distHeader = unit === 'lb' ? 'distance_miles' : 'distance_km';
  const header = csvRow([
    'title',
    'start_time',
    'end_time',
    'description',
    'exercise_title',
    'superset_id',
    'exercise_notes',
    'set_index',
    'set_type',
    weightHeader,
    'reps',
    distHeader,
    'duration_seconds',
    'rpe',
  ]);

  const lines: string[] = [header];
  const ordered = [...sessions].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  for (const session of ordered) {
    const startDate = anchorLocalDate(session.date, session.startedAt);
    const endDate = new Date(startDate.getTime() + Math.max(0, session.durationSec ?? 0) * 1000);
    const startStr = formatHevyTimestamp(startDate);
    const endStr = formatHevyTimestamp(endDate);

    const supersetMap = new Map<string, number>();
    let nextSuperset = 1;

    for (const ex of session.exercises ?? []) {
      let supersetId: number | null = null;
      if (ex.supersetGroupId) {
        if (!supersetMap.has(ex.supersetGroupId)) {
          supersetMap.set(ex.supersetGroupId, nextSuperset++);
        }
        supersetId = supersetMap.get(ex.supersetGroupId)!;
      }

      let setIdx = 0;
      for (const s of ex.sets ?? []) {
        const expanded = expandSetRows(s, ex.note);
        for (const row of expanded) {
          const setType =
            row.phase === 'warmup'
              ? 'warmup'
              : row.type === 'drop'
                ? 'dropset'
                : row.type === 'failure'
                  ? 'failure'
                  : 'normal';
          const rpe = rirToRpe(row.rir);
          lines.push(
            csvRow([
              session.name,
              startStr,
              endStr,
              session.note ?? null,
              ex.nameSnapshot,
              supersetId,
              ex.note ?? null,
              setIdx,
              setType,
              formatWeightForUnit(row.weightKg, unit),
              row.reps,
              formatDistanceForUnit(row.distanceM, unit),
              row.durationSec,
              rpe,
            ]),
          );
          setIdx += 1;
        }
      }
    }
  }

  return lines.join('\r\n');
}

export function exportStrongCsv(
  sessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
): string {
  const weightHeader = unit === 'lb' ? 'Weight (lbs)' : 'Weight';
  const header = csvRow([
    'Date',
    'Workout Name',
    'Duration',
    'Exercise Name',
    'Set Order',
    weightHeader,
    'Reps',
    'Distance',
    'Seconds',
    'Notes',
    'Workout Notes',
    'RPE',
  ]);

  const lines: string[] = [header];
  const ordered = [...sessions].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  for (const session of ordered) {
    const startDate = anchorLocalDate(session.date, session.startedAt);
    const dateStr = formatStrongTimestamp(session.date, startDate);
    const durStr = formatStrongDuration(session.durationSec ?? 0);

    for (const ex of session.exercises ?? []) {
      let workingOrder = 0;
      for (const s of ex.sets ?? []) {
        const expanded = expandSetRows(s, ex.note);
        for (const row of expanded) {
          let setOrder: string;
          if (row.phase === 'warmup') {
            setOrder = 'W';
          } else if (row.type === 'drop') {
            setOrder = 'D';
          } else if (row.type === 'failure') {
            setOrder = 'F';
          } else {
            workingOrder += 1;
            setOrder = String(workingOrder);
          }

          const rpe = rirToRpe(row.rir);
          lines.push(
            csvRow([
              dateStr,
              session.name,
              durStr,
              ex.nameSnapshot,
              setOrder,
              formatWeightForUnit(row.weightKg, unit) ?? 0,
              row.reps ?? 0,
              row.distanceM ?? 0,
              row.durationSec ?? 0,
              row.note ?? null,
              session.note ?? null,
              rpe,
            ]),
          );
        }
      }
    }
  }

  return lines.join('\r\n');
}

export function exportFitNotesCsv(
  sessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
  catalogById: Map<string, CatalogExercise> = new Map(),
): string {
  const weightHeader = unit === 'lb' ? 'Weight (lbs)' : 'Weight (kgs)';
  const header = csvRow([
    'Date',
    'Exercise',
    'Category',
    weightHeader,
    'Reps',
    'Distance',
    'Distance Unit',
    'Time',
    'Comment',
  ]);

  const lines: string[] = [header];
  const ordered = [...sessions].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  for (const session of ordered) {
    for (const ex of session.exercises ?? []) {
      const primary = catalogById.get(ex.exerciseId)?.primaryMuscle;
      const category = primary ? (MUSCLE_TO_FITNOTES_CATEGORY[primary] ?? 'Other') : 'Other';

      for (const s of ex.sets ?? []) {
        const expanded = expandSetRows(s, ex.note);
        for (const row of expanded) {
          const dist = formatDistanceForUnit(row.distanceM, unit);
          const distUnit = dist != null ? (unit === 'lb' ? 'mi' : 'km') : '';
          lines.push(
            csvRow([
              session.date,
              ex.nameSnapshot,
              category,
              formatWeightForUnit(row.weightKg, unit) ?? 0,
              row.reps ?? 0,
              dist ?? '',
              distUnit,
              formatFitNotesTime(row.durationSec),
              row.note ?? '',
            ]),
          );
        }
      }
    }
  }

  return lines.join('\r\n');
}
