import { MUSCLES_21, MUSCLE_LABELS, type MuscleSlug } from '@/lib/muscles/muscles';
import { getTodayIsoDate } from '@/lib/units';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutExercise, WorkoutSession } from '@/types/workout';

export type RadarAxis = 'back' | 'chest' | 'core' | 'shoulders' | 'arms' | 'legs';

export const RADAR_AXES: readonly {
  key: RadarAxis;
  label: string;
  muscles: readonly MuscleSlug[];
}[] = [
  {
    key: 'back',
    label: 'Back',
    muscles: ['lats', 'upper-back', 'trapezius', 'lower-back'],
  },
  {
    key: 'chest',
    label: 'Chest',
    muscles: ['chest'],
  },
  {
    key: 'core',
    label: 'Core',
    muscles: ['abs', 'obliques', 'serratus'],
  },
  {
    key: 'shoulders',
    label: 'Shoulders',
    muscles: ['front-delts', 'side-delts', 'rear-delts'],
  },
  {
    key: 'arms',
    label: 'Arms',
    muscles: ['biceps', 'triceps', 'forearm'],
  },
  {
    key: 'legs',
    label: 'Legs',
    muscles: [
      'quadriceps',
      'hamstring',
      'gluteal',
      'adductors',
      'calves',
      'hip-flexors',
      'tibialis',
    ],
  },
] as const;

export interface MuscleDistributionRow {
  slug: MuscleSlug;
  label: string;
  sets: number;
  target?: number;
  normalized: number;
}

export interface MuscleSetDistribution {
  rows: MuscleDistributionRow[];
  mapValues: Partial<Record<MuscleSlug, number>>;
  radarGroups: Record<RadarAxis, number>;
  totalWeightedSets: number;
}

export interface SevenDayStripItem {
  weekdayLetter: string;
  dayNumber: number;
  dateIso: string;
  hasWorkout: boolean;
  isToday: boolean;
}

const PRIMARY_WEIGHT = 1.0;
const SECONDARY_WEIGHT = 0.5;
const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function flattenExercises(source: WorkoutSession[] | WorkoutExercise[]): WorkoutExercise[] {
  const out: WorkoutExercise[] = [];
  for (const item of source) {
    if ('exercises' in item) {
      for (const ex of item.exercises) out.push(ex);
    } else {
      out.push(item);
    }
  }
  return out;
}

function parseLocalIsoDate(dateIso: string): Date {
  const parts = dateIso.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeMuscleSetDistribution(
  source: WorkoutSession[] | WorkoutExercise[],
  catalogById: Map<string, CatalogExercise>,
  options?: {
    weeklyGoals?: Partial<Record<MuscleSlug, number>>;
    includeZero?: boolean;
  },
): MuscleSetDistribution {
  const totals = new Map<MuscleSlug, number>();
  const exercises = flattenExercises(source);

  for (const ex of exercises) {
    const meta = catalogById.get(ex.exerciseId);
    if (!meta) continue;
    const workingSets = ex.sets.filter((s) => s.done && s.phase !== 'warmup').length;
    if (workingSets <= 0) continue;

    const seen = new Set<MuscleSlug>();
    totals.set(meta.primaryMuscle, (totals.get(meta.primaryMuscle) ?? 0) + workingSets * PRIMARY_WEIGHT);
    seen.add(meta.primaryMuscle);

    for (const sec of meta.secondaryMuscles) {
      if (seen.has(sec)) continue;
      seen.add(sec);
      totals.set(sec, (totals.get(sec) ?? 0) + workingSets * SECONDARY_WEIGHT);
    }
  }

  let maxSets = 0;
  let totalWeightedSets = 0;
  const roundedBySlug = new Map<MuscleSlug, number>();
  for (const slug of MUSCLES_21) {
    const val = round1(totals.get(slug) ?? 0);
    roundedBySlug.set(slug, val);
    if (val > maxSets) maxSets = val;
    totalWeightedSets += val;
  }
  totalWeightedSets = round1(totalWeightedSets);

  const weeklyGoals = options?.weeklyGoals;
  const includeZero = options?.includeZero ?? false;
  const rows: MuscleDistributionRow[] = [];
  const mapValues: Partial<Record<MuscleSlug, number>> = {};

  for (const slug of MUSCLES_21) {
    const sets = roundedBySlug.get(slug) ?? 0;
    const rawGoal = weeklyGoals?.[slug];
    const hasValidGoal = typeof rawGoal === 'number' && Number.isFinite(rawGoal) && rawGoal > 0;
    const normalized =
      sets <= 0
        ? 0
        : hasValidGoal
          ? Math.min(1, sets / rawGoal)
          : maxSets > 0
            ? sets / maxSets
            : 0;

    if (sets > 0) {
      mapValues[slug] = normalized;
    }
    if (sets > 0 || includeZero) {
      rows.push({
        slug,
        label: MUSCLE_LABELS[slug],
        sets,
        ...(hasValidGoal ? { target: rawGoal } : {}),
        normalized,
      });
    }
  }

  rows.sort((a, b) => (b.sets !== a.sets ? b.sets - a.sets : a.label.localeCompare(b.label)));

  const radarGroups: Record<RadarAxis, number> = {
    back: 0,
    chest: 0,
    core: 0,
    shoulders: 0,
    arms: 0,
    legs: 0,
  };
  for (const axis of RADAR_AXES) {
    let sum = 0;
    for (const slug of axis.muscles) {
      sum += roundedBySlug.get(slug) ?? 0;
    }
    radarGroups[axis.key] = round1(sum);
  }

  return {
    rows,
    mapValues,
    radarGroups,
    totalWeightedSets,
  };
}

export function computeLast7DaysStrip(
  sessions: WorkoutSession[],
  endDateIso?: string,
  todayIso?: string,
): SevenDayStripItem[] {
  const defaultToday = getTodayIsoDate();
  const resolvedToday = todayIso ?? defaultToday;
  const endDate = parseLocalIsoDate(endDateIso ?? defaultToday);
  const trainedDates = new Set(sessions.map((s) => s.date));

  const items: SevenDayStripItem[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - offset);
    const dateIso = toLocalIsoDate(d);
    items.push({
      weekdayLetter: WEEKDAY_LETTERS[d.getDay()],
      dayNumber: d.getDate(),
      dateIso,
      hasWorkout: trainedDates.has(dateIso),
      isToday: dateIso === resolvedToday,
    });
  }
  return items;
}
