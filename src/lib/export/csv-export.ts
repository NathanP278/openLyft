import { kgToLb, round2, type WeightUnit } from '@/lib/units';
import type { WeightLogEntry } from '@/types/suite';
import type { WorkoutSession, WorkoutSet } from '@/types/workout';

// Neutralize formula triggers even when preceded by leading whitespace or line feeds
const FORMULA_LEAD_RE = /^[\t\r\n]|^\s*[=+\-@]/;

export function neutralizeFormulaCell(raw: string): string {
  return FORMULA_LEAD_RE.test(raw) ? `'${raw}` : raw;
}

export function escapeCsvField(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const safe = neutralizeFormulaCell(String(value));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function csvRow(fields: Array<string | number | null | undefined>): string {
  return fields.map(escapeCsvField).join(',');
}

function formatWeightForUnit(weightKg: number | null | undefined, unit: WeightUnit): number | null {
  if (weightKg == null || !Number.isFinite(weightKg)) return null;
  return round2(unit === 'lb' ? kgToLb(weightKg) : weightKg);
}

function effectiveReps(s: WorkoutSet): number | null {
  if (s.reps != null) return s.reps;
  if (s.clusters && s.clusters.length > 0) {
    return s.clusters.reduce((acc, c) => acc + (c.reps ?? 0), 0);
  }
  return null;
}

export function exportWorkoutsCsv(
  sessions: WorkoutSession[],
  unit: WeightUnit = 'kg',
): string {
  const header = csvRow([
    'date',
    'workout_name',
    'duration_sec',
    'exercise',
    'set_order',
    'phase',
    'set_type',
    'weight',
    'unit',
    'reps',
    'partial_reps',
    'duration_sec_set',
    'distance_m',
    'rir',
    'rpe',
    'side',
    'note',
  ]);

  const lines: string[] = [header];
  const ordered = [...sessions].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));

  for (const session of ordered) {
    for (const ex of session.exercises ?? []) {
      let setIdx = 0;
      for (const s of ex.sets ?? []) {
        if (s.sides) {
          for (const sideKey of ['L', 'R'] as const) {
            const side = s.sides[sideKey];
            if (!side?.done) continue;
            setIdx += 1;
            const rir = side.rir ?? s.rir ?? null;
            lines.push(
              csvRow([
                session.date,
                session.name,
                session.durationSec ?? 0,
                ex.nameSnapshot,
                setIdx,
                s.phase,
                s.type,
                formatWeightForUnit(side.weightKg ?? s.weightKg, unit),
                unit,
                side.reps ?? null,
                s.partialReps ?? null,
                side.durationSec ?? null,
                s.distanceM ?? null,
                rir,
                rir != null ? round2(10 - rir) : null,
                sideKey,
                s.note ?? ex.note ?? null,
              ]),
            );
          }
          continue;
        }

        if (!s.done) continue;
        setIdx += 1;
        const rir = s.rir ?? null;
        lines.push(
          csvRow([
            session.date,
            session.name,
            session.durationSec ?? 0,
            ex.nameSnapshot,
            setIdx,
            s.phase,
            s.type,
            formatWeightForUnit(s.weightKg, unit),
            unit,
            effectiveReps(s),
            s.partialReps ?? null,
            s.durationSec ?? null,
            s.distanceM ?? null,
            rir,
            rir != null ? round2(10 - rir) : null,
            null,
            s.note ?? ex.note ?? null,
          ]),
        );

        for (const drop of s.drops ?? []) {
          setIdx += 1;
          lines.push(
            csvRow([
              session.date,
              session.name,
              session.durationSec ?? 0,
              ex.nameSnapshot,
              setIdx,
              s.phase,
              'drop',
              formatWeightForUnit(drop.weightKg, unit),
              unit,
              drop.reps,
              null,
              null,
              null,
              null,
              null,
              null,
              'drop set',
            ]),
          );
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
  const ordered = [...weightLogs].sort(
    (a, b) => a.date.localeCompare(b.date) || a.recordedAt.localeCompare(b.recordedAt),
  );
  const lines: string[] = [header];
  for (const w of ordered) {
    const kg = round2(w.weightKg);
    const lb = round2(kgToLb(kg));
    const source = w.source === 'openlyft' && !allowOpenLyftSource ? 'manual' : w.source;
    lines.push(
      csvRow([
        w.date,
        w.recordedAt,
        w.id,
        kg,
        lb,
        source,
        w.note ?? '',
      ]),
    );
  }
  return lines.join('\r\n');
}
