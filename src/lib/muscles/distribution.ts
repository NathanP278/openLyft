import { MUSCLES_22, MUSCLE_LABELS, type MuscleSlug } from '@/lib/muscles/muscles';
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
    muscles: ['lats', 'upper-back', 'trapezius', 'neck', 'lower-back'],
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

const MUSCLE_COUNT = MUSCLES_22.length;
const MUSCLE_INDEX = new Map<MuscleSlug, number>(MUSCLES_22.map((m, i) => [m, i]));
const MUSCLE_LABEL_RANK: Record<string, number> = (() => {
  const sorted = [...MUSCLES_22].sort((a, b) => MUSCLE_LABELS[a].localeCompare(MUSCLE_LABELS[b]));
  const ranks: Record<string, number> = {};
  for (let i = 0; i < sorted.length; i++) ranks[sorted[i]] = i;
  return ranks;
})();
const RADAR_AXIS_INDICES: ReadonlyArray<{ key: RadarAxis; indices: Int8Array }> = RADAR_AXES.map(
  (axis) => ({
    key: axis.key,
    indices: Int8Array.from(axis.muscles.map((m) => MUSCLE_INDEX.get(m)!)),
  }),
);

interface DistExerciseMuscles {
  primaryIdx: number;
  secondaryIndices: Int8Array;
  rawPrimary: MuscleSlug;
  rawSecondary: MuscleSlug[];
  rawSecondaryLen: number;
}

const distMuscleCache = new WeakMap<CatalogExercise, DistExerciseMuscles>();

function getDistExerciseMuscles(meta: CatalogExercise): DistExerciseMuscles {
  const cached = distMuscleCache.get(meta);
  if (
    cached &&
    cached.rawPrimary === meta.primaryMuscle &&
    cached.rawSecondary === meta.secondaryMuscles &&
    cached.rawSecondaryLen === meta.secondaryMuscles.length
  ) {
    return cached;
  }

  const primaryIdx = MUSCLE_INDEX.get(meta.primaryMuscle) ?? -1;
  let seenMask = primaryIdx >= 0 ? 1 << primaryIdx : 0;
  const sec = meta.secondaryMuscles;
  const deduped: number[] = [];
  for (let i = 0; i < sec.length; i++) {
    const idx = MUSCLE_INDEX.get(sec[i]);
    if (idx === undefined) continue;
    const bit = 1 << idx;
    if ((seenMask & bit) !== 0) continue;
    seenMask |= bit;
    deduped.push(idx);
  }
  const built: DistExerciseMuscles = {
    primaryIdx,
    secondaryIndices: Int8Array.from(deduped),
    rawPrimary: meta.primaryMuscle,
    rawSecondary: sec,
    rawSecondaryLen: sec.length,
  };
  distMuscleCache.set(meta, built);
  return built;
}

function accumulateExerciseIntoTotals(
  ex: WorkoutExercise,
  catalogById: Map<string, CatalogExercise>,
  totals: Float64Array,
): void {
  const meta = catalogById.get(ex.exerciseId);
  if (!meta) return;
  let workingSets = 0;
  const sets = ex.sets;
  for (let k = 0; k < sets.length; k++) {
    const s = sets[k];
    if (s.done && s.phase !== 'warmup') workingSets++;
  }
  if (workingSets <= 0) return;

  const mInfo = getDistExerciseMuscles(meta);
  if (mInfo.primaryIdx >= 0) {
    totals[mInfo.primaryIdx] += workingSets * PRIMARY_WEIGHT;
  }
  const secIndices = mInfo.secondaryIndices;
  const secCredit = workingSets * SECONDARY_WEIGHT;
  for (let i = 0; i < secIndices.length; i++) {
    totals[secIndices[i]] += secCredit;
  }
}

export function computeMuscleSetDistribution(
  source: WorkoutSession[] | WorkoutExercise[],
  catalogById: Map<string, CatalogExercise>,
  options?: {
    weeklyGoals?: Partial<Record<MuscleSlug, number>>;
    includeZero?: boolean;
  },
): MuscleSetDistribution {
  const totals = new Float64Array(MUSCLE_COUNT);

  for (let i = 0; i < source.length; i++) {
    const item = source[i];
    if ('exercises' in item) {
      const exList = item.exercises;
      for (let j = 0; j < exList.length; j++) {
        accumulateExerciseIntoTotals(exList[j], catalogById, totals);
      }
    } else {
      accumulateExerciseIntoTotals(item, catalogById, totals);
    }
  }

  let maxSets = 0;
  let totalWeightedSets = 0;
  const rounded = new Float64Array(MUSCLE_COUNT);
  for (let i = 0; i < MUSCLE_COUNT; i++) {
    const val = round1(totals[i]);
    rounded[i] = val;
    if (val > maxSets) maxSets = val;
    totalWeightedSets += val;
  }
  totalWeightedSets = round1(totalWeightedSets);

  const weeklyGoals = options?.weeklyGoals;
  const includeZero = options?.includeZero ?? false;
  const rows: MuscleDistributionRow[] = [];
  const mapValues: Partial<Record<MuscleSlug, number>> = {};

  for (let i = 0; i < MUSCLE_COUNT; i++) {
    const slug = MUSCLES_22[i];
    const sets = rounded[i];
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

  rows.sort((a, b) => (b.sets !== a.sets ? b.sets - a.sets : MUSCLE_LABEL_RANK[a.slug] - MUSCLE_LABEL_RANK[b.slug]));

  const radarGroups: Record<RadarAxis, number> = {
    back: 0,
    chest: 0,
    core: 0,
    shoulders: 0,
    arms: 0,
    legs: 0,
  };
  for (let a = 0; a < RADAR_AXIS_INDICES.length; a++) {
    const axis = RADAR_AXIS_INDICES[a];
    const indices = axis.indices;
    let sum = 0;
    for (let j = 0; j < indices.length; j++) {
      sum += rounded[indices[j]];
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
  const defaultToday = !todayIso || !endDateIso ? getTodayIsoDate() : '';
  const resolvedToday = todayIso ?? defaultToday;
  const endDate = parseLocalIsoDate(endDateIso ?? defaultToday);
  const endYear = endDate.getFullYear();
  const endMonth = endDate.getMonth();
  const endDay = endDate.getDate();

  const items = new Array<SevenDayStripItem>(7);
  for (let idx = 0; idx < 7; idx++) {
    const d = new Date(endYear, endMonth, endDay - (6 - idx));
    const dateIso = toLocalIsoDate(d);
    items[idx] = {
      weekdayLetter: WEEKDAY_LETTERS[d.getDay()],
      dayNumber: d.getDate(),
      dateIso,
      hasWorkout: false,
      isToday: dateIso === resolvedToday,
    };
  }

  const startIso = items[0].dateIso;
  const lastIso = items[6].dateIso;
  let foundMask = 0;
  for (let i = 0; i < sessions.length; i++) {
    const d = sessions[i].date;
    if (d < startIso || d > lastIso) continue;
    for (let j = 0; j < 7; j++) {
      if ((foundMask & (1 << j)) === 0 && items[j].dateIso === d) {
        items[j].hasWorkout = true;
        foundMask |= 1 << j;
        if (foundMask === 0x7f) return items;
        break;
      }
    }
  }
  return items;
}
