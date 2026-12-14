import { kgToLb, round2, type WeightUnit } from '@/lib/units';
import { rirToRpe } from '@/lib/import/types';
import type { WeightLogEntry } from '@/types/suite';
import type { WorkoutSession, WorkoutSet } from '@/types/workout';

// Neutralize formula triggers even when preceded by leading whitespace or line feeds
const FORMULA_LEAD_RE = /^[\t\r\n]|^\s*[=+\-@]/;
const CSV_ESCAPE_RE = /[",\r\n]/;
const QUOTE_RE = /"/g;

export function neutralizeFormulaCell(raw: string): string {
  if (raw.length === 0) return raw;
  const c0 = raw.charCodeAt(0);
  // Fast ASCII reject for common safe leading characters (letters & digits)
  if ((c0 >= 65 && c0 <= 90) || (c0 >= 97 && c0 <= 122) || (c0 >= 48 && c0 <= 57)) {
    return raw;
  }
  return FORMULA_LEAD_RE.test(raw) ? `'${raw}` : raw;
}

export function escapeCsvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const safe = neutralizeFormulaCell(String(value));
  if (CSV_ESCAPE_RE.test(safe)) {
    return `"${safe.replace(QUOTE_RE, '""')}"`;
  }
  return safe;
}

function formatWeightForUnit(weightKg: number | null | undefined, unit: WeightUnit): string {
  if (weightKg == null || !Number.isFinite(weightKg)) return '';
  return String(round2(unit === 'lb' ? kgToLb(weightKg) : weightKg));
}

function formatNumCell(n: number | null | undefined): string {
  return n != null && Number.isFinite(n) ? String(n) : '';
}

function effectiveReps(s: WorkoutSet): number | null {
  if (s.reps != null) return s.reps;
  if (s.clusters && s.clusters.length > 0) {
    let sum = 0;
    for (let i = 0; i < s.clusters.length; i++) sum += s.clusters[i].reps ?? 0;
    return sum;
  }
  return null;
}

const WORKOUT_CSV_HEADER =
  'date,workout_name,duration_sec,exercise,set_order,phase,set_type,weight,unit,reps,partial_reps,duration_sec_set,distance_m,rir,rpe,side,note';

export function exportWorkoutsCsv(
  sessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
): string {
  const lines: string[] = [WORKOUT_CSV_HEADER];
  const ordered = sessions.slice().sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  for (let si = 0; si < ordered.length; si++) {
    const session = ordered[si];
    const dateCell = escapeCsvField(session.date);
    const nameCell = escapeCsvField(session.name);
    const durCell = formatNumCell(session.durationSec ?? 0);
    const sessionPrefix = `${dateCell},${nameCell},${durCell},`;

    const exercises = session.exercises;
    if (!exercises) continue;

    for (let ei = 0; ei < exercises.length; ei++) {
      const ex = exercises[ei];
      const exNameCell = escapeCsvField(ex.nameSnapshot);
      const exPrefix = `${sessionPrefix}${exNameCell},`;
      const exNote = ex.note ?? null;
      const exNoteCell = exNote != null ? escapeCsvField(exNote) : '';

      const sets = ex.sets;
      if (!sets) continue;
      let setIdx = 0;

      for (let ki = 0; ki < sets.length; ki++) {
        const s = sets[ki];
        if (s.sides) {
          for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
            const sideKey = sideIdx === 0 ? 'L' : 'R';
            const side = s.sides[sideKey];
            if (!side?.done) continue;
            setIdx += 1;
            const rir = side.rir ?? s.rir ?? null;
            const noteCell = s.note != null ? escapeCsvField(s.note) : exNoteCell;
            lines.push(
              `${exPrefix}${setIdx},${s.phase},${s.type},${formatWeightForUnit(side.weightKg ?? s.weightKg, unit)},${unit},${formatNumCell(side.reps)},${formatNumCell(s.partialReps)},${formatNumCell(side.durationSec)},${formatNumCell(s.distanceM)},${formatNumCell(rir)},${formatNumCell(rirToRpe(rir))},${sideKey},${noteCell}`,
            );
          }
          continue;
        }

        if (!s.done) continue;
        setIdx += 1;
        const rir = s.rir ?? null;
        const noteCell = s.note != null ? escapeCsvField(s.note) : exNoteCell;
        lines.push(
          `${exPrefix}${setIdx},${s.phase},${s.type},${formatWeightForUnit(s.weightKg, unit)},${unit},${formatNumCell(effectiveReps(s))},${formatNumCell(s.partialReps)},${formatNumCell(s.durationSec)},${formatNumCell(s.distanceM)},${formatNumCell(rir)},${formatNumCell(rirToRpe(rir))},,${noteCell}`,
        );

        const drops = s.drops;
        if (drops && drops.length > 0) {
          for (let d = 0; d < drops.length; d++) {
            const drop = drops[d];
            setIdx += 1;
            lines.push(
              `${exPrefix}${setIdx},${s.phase},drop,${formatWeightForUnit(drop.weightKg, unit)},${unit},${formatNumCell(drop.reps)},,,,,,,drop set`,
            );
          }
        }
      }
    }
  }

  return lines.join('\r\n');
}

/**
 * Matches openCalory's exact weigh-in CSV schema:
 * `date,recordedAt,id,weightKg,weightLb,source,note`
 */
export function exportWeighInsCsv(
  weightLogs: WeightLogEntry[],
  allowOpenLyftSource = false,
): string {
  const header = 'date,recordedAt,id,weightKg,weightLb,source,note';
  const ordered = weightLogs.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.recordedAt !== b.recordedAt) return a.recordedAt < b.recordedAt ? -1 : 1;
    return 0;
  });
  const lines = new Array<string>(ordered.length + 1);
  lines[0] = header;
  for (let i = 0; i < ordered.length; i++) {
    const w = ordered[i];
    const kg = round2(w.weightKg);
    const lb = round2(kgToLb(kg));
    const source = w.source === 'openlyft' && !allowOpenLyftSource ? 'manual' : w.source;
    lines[i + 1] = `${escapeCsvField(w.date)},${escapeCsvField(w.recordedAt)},${escapeCsvField(w.id)},${kg},${lb},${escapeCsvField(source)},${escapeCsvField(w.note ?? '')}`;
  }
  return lines.join('\r\n');
}
