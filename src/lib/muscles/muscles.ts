import { MUSCLES_21, type MuscleSlug } from '@/types/exercise';

export { MUSCLES_21 };
export type { MuscleSlug };

export type MuscleRegion = 'push' | 'pull' | 'legs' | 'core';

export interface MuscleMetadata {
  readonly slug: MuscleSlug;
  readonly label: string;
  readonly region: MuscleRegion;
  readonly weeklyTargetSets: number;
  readonly recoveryHalfLifeHours: number;
  readonly isMinor?: boolean;
}

export const MUSCLE_METADATA: Record<MuscleSlug, MuscleMetadata> = {
  chest: {
    slug: 'chest',
    label: 'Chest',
    region: 'push',
    weeklyTargetSets: 12,
    recoveryHalfLifeHours: 30,
  },
  'front-delts': {
    slug: 'front-delts',
    label: 'Front Delts',
    region: 'push',
    weeklyTargetSets: 8,
    recoveryHalfLifeHours: 24,
  },
  'side-delts': {
    slug: 'side-delts',
    label: 'Side Delts',
    region: 'push',
    weeklyTargetSets: 12,
    recoveryHalfLifeHours: 24,
  },
  'rear-delts': {
    slug: 'rear-delts',
    label: 'Rear Delts',
    region: 'pull',
    weeklyTargetSets: 10,
    recoveryHalfLifeHours: 24,
  },
  lats: {
    slug: 'lats',
    label: 'Lats',
    region: 'pull',
    weeklyTargetSets: 12,
    recoveryHalfLifeHours: 30,
  },
  'upper-back': {
    slug: 'upper-back',
    label: 'Upper Back',
    region: 'pull',
    weeklyTargetSets: 12,
    recoveryHalfLifeHours: 30,
  },
  trapezius: {
    slug: 'trapezius',
    label: 'Traps',
    region: 'pull',
    weeklyTargetSets: 8,
    recoveryHalfLifeHours: 30,
  },
  'lower-back': {
    slug: 'lower-back',
    label: 'Lower Back',
    region: 'pull',
    weeklyTargetSets: 6,
    recoveryHalfLifeHours: 48,
  },
  biceps: {
    slug: 'biceps',
    label: 'Biceps',
    region: 'pull',
    weeklyTargetSets: 10,
    recoveryHalfLifeHours: 24,
  },
  triceps: {
    slug: 'triceps',
    label: 'Triceps',
    region: 'push',
    weeklyTargetSets: 10,
    recoveryHalfLifeHours: 24,
  },
  forearm: {
    slug: 'forearm',
    label: 'Forearms',
    region: 'pull',
    weeklyTargetSets: 6,
    recoveryHalfLifeHours: 24,
    isMinor: true,
  },
  abs: {
    slug: 'abs',
    label: 'Abs',
    region: 'core',
    weeklyTargetSets: 10,
    recoveryHalfLifeHours: 24,
  },
  obliques: {
    slug: 'obliques',
    label: 'Obliques',
    region: 'core',
    weeklyTargetSets: 6,
    recoveryHalfLifeHours: 24,
  },
  serratus: {
    slug: 'serratus',
    label: 'Serratus',
    region: 'core',
    weeklyTargetSets: 4,
    recoveryHalfLifeHours: 24,
    isMinor: true,
  },
  quadriceps: {
    slug: 'quadriceps',
    label: 'Quads',
    region: 'legs',
    weeklyTargetSets: 12,
    recoveryHalfLifeHours: 48,
  },
  hamstring: {
    slug: 'hamstring',
    label: 'Hamstrings',
    region: 'legs',
    weeklyTargetSets: 10,
    recoveryHalfLifeHours: 48,
  },
  gluteal: {
    slug: 'gluteal',
    label: 'Glutes',
    region: 'legs',
    weeklyTargetSets: 12,
    recoveryHalfLifeHours: 48,
  },
  adductors: {
    slug: 'adductors',
    label: 'Adductors',
    region: 'legs',
    weeklyTargetSets: 6,
    recoveryHalfLifeHours: 48,
    isMinor: true,
  },
  calves: {
    slug: 'calves',
    label: 'Calves',
    region: 'legs',
    weeklyTargetSets: 10,
    recoveryHalfLifeHours: 48,
  },
  'hip-flexors': {
    slug: 'hip-flexors',
    label: 'Hip Flexors',
    region: 'legs',
    weeklyTargetSets: 4,
    recoveryHalfLifeHours: 24,
    isMinor: true,
  },
  tibialis: {
    slug: 'tibialis',
    label: 'Shins',
    region: 'legs',
    weeklyTargetSets: 4,
    recoveryHalfLifeHours: 24,
    isMinor: true,
  },
};

export const MUSCLE_LABELS: Record<MuscleSlug, string> = Object.fromEntries(
  MUSCLES_21.map((slug) => [slug, MUSCLE_METADATA[slug].label]),
) as Record<MuscleSlug, string>;

export const MUSCLE_REGIONS: Record<MuscleRegion, readonly MuscleSlug[]> = {
  push: ['chest', 'front-delts', 'side-delts', 'triceps'],
  pull: ['lats', 'upper-back', 'trapezius', 'rear-delts', 'lower-back', 'biceps', 'forearm'],
  legs: ['quadriceps', 'hamstring', 'gluteal', 'adductors', 'calves', 'hip-flexors', 'tibialis'],
  core: ['abs', 'obliques', 'serratus'],
};

const MUSCLE_SET = new Set<string>(MUSCLES_21);

export function isMuscleSlug(value: string): value is MuscleSlug {
  return MUSCLE_SET.has(value);
}

export function getMuscleLabel(slug: MuscleSlug): string {
  return MUSCLE_METADATA[slug].label;
}

export const INERT_BODY_PARTS = [
  'head',
  'hair',
  'neck',
  'hands',
  'feet',
  'knees',
  'ankles',
] as const;

export type InertBodyPart = (typeof INERT_BODY_PARTS)[number];
export type BodySex = 'male' | 'female';
export type BodySide = 'front' | 'back';

export interface SplitBodyView {
  readonly vb: string;
  readonly p: Partial<Record<MuscleSlug, readonly string[]>>;
  readonly inert: Partial<Record<InertBodyPart, readonly string[]>>;
}

export interface SplitBodySexViews {
  readonly front: SplitBodyView;
  readonly back: SplitBodyView;
}

export interface SplitBodyGeometry {
  readonly male: SplitBodySexViews;
  readonly female: SplitBodySexViews;
}

const INERT_PART_SET = new Set<string>(INERT_BODY_PARTS);

function isInertBodyPart(value: string): value is InertBodyPart {
  return INERT_PART_SET.has(value);
}

type IndexSplitRule = Readonly<Record<string, Partial<Record<MuscleSlug, readonly number[]>>>>;

// Mirrors openGym's body-geometry.js index remapping for split deltoids, lats, and serratus.
const BODY_SPLIT: Record<BodySex, Record<BodySide, IndexSplitRule>> = {
  male: {
    front: {
      obliques: {
        obliques: [6, 7, 14, 15],
        serratus: [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13],
      },
    },
    back: {
      deltoids: { 'rear-delts': [0, 1] },
      'upper-back': { lats: [1, 5], 'upper-back': [0, 2, 3, 4] },
    },
  },
  female: {
    front: {
      deltoids: { 'side-delts': [0, 2], 'front-delts': [1, 3] },
      obliques: {
        obliques: [4, 8],
        serratus: [0, 1, 2, 3, 5, 6, 7, 9, 10, 11],
      },
    },
    back: {
      deltoids: { 'rear-delts': [0, 1] },
      'upper-back': { lats: [1, 3], 'upper-back': [0, 2] },
    },
  },
};

// The raw MIT male front view draws each shoulder as a single deltoid shape. Subdividing
// those two outer shoulder arcs along the anterior-lateral seam gives the male view
// dedicated `front-delts` and `side-delts` contours matching the female front split.
const MALE_FRONT_DELT_PARTITION: Readonly<{
  readonly 'front-delts': readonly string[];
  readonly 'side-delts': readonly string[];
}> = {
  'front-delts': [
    'M274.06 311.69q3.94 2.77 4.33 8.14.04.48-.38.73c-9.98 5.88-24.35 7.45-28.82 19.75-2.31 6.36-.97 17.35-1.43 23.68q-.55 7.51-5.73 14.07-10.37 13.11-13.81 16.67c-3.41 3.53-6.81 1.76-10.69-.47C213.5 358 221.5 326 237.46 305.41C249.17 301.47 261.44 302.81 274.06 311.69z',
    'M450.39 320.75q-.95-.52-.7-1.58c1.57-6.61 5.8-9.1 12.14-11.9C473.83 301.98 484.39 302.53 493.94 306.47C504.5 327 511.2 358 507.18 396.2c-4.41 1.94-6.79-1.03-9.81-4.51-5.81-6.7-13.46-14.12-15.99-22.8-3.93-13.43 4.32-27.54-9.64-37.62q-8.22-5.93-17.99-9.08-1.84-.59-3.36-1.44z',
  ],
  'side-delts': [
    'M217.53 394.26c-15.42-8.87-24.95-25.45-22.52-43.22 2.05-14.92 12.71-25.79 24.06-35.02C225.02 311.18 231.16 307.53 237.46 305.41C221.5 326 213.5 358 217.53 394.26z',
    'M493.94 306.47C504.3 310.73 513.47 318.96 522 328.01c20.73 21.99 11.81 56.44-14.82 68.19C511.2 358 504.5 327 493.94 306.47z',
  ],
};

function buildSplitView(
  raw: { readonly vb: string; readonly p: Readonly<Record<string, readonly string[]>> },
  sex: BodySex,
  side: BodySide,
): SplitBodyView {
  const working: Record<string, string[]> = {};
  for (const [key, paths] of Object.entries(raw.p)) {
    working[key] = [...paths];
  }

  const rules = BODY_SPLIT[sex][side];
  for (const [fromKey, targetMap] of Object.entries(rules)) {
    delete working[fromKey];
    for (const targetSlug of Object.keys(targetMap)) {
      delete working[targetSlug];
    }
  }
  for (const [fromKey, targetMap] of Object.entries(rules)) {
    const sourcePaths = raw.p[fromKey] ?? [];
    for (const [targetSlug, indices] of Object.entries(targetMap)) {
      if (!indices) continue;
      const picked = indices
        .map((idx) => sourcePaths[idx])
        .filter((d): d is string => Boolean(d));
      working[targetSlug] = [...(working[targetSlug] ?? []), ...picked];
    }
  }

  if (sex === 'male' && side === 'front' && working.deltoids?.length) {
    delete working.deltoids;
    working['front-delts'] = [...MALE_FRONT_DELT_PARTITION['front-delts']];
    working['side-delts'] = [...MALE_FRONT_DELT_PARTITION['side-delts']];
  }

  const muscles: Partial<Record<MuscleSlug, readonly string[]>> = {};
  const inert: Partial<Record<InertBodyPart, readonly string[]>> = {};

  for (const [key, paths] of Object.entries(working)) {
    if (paths.length === 0) continue;
    if (isInertBodyPart(key)) {
      inert[key] = paths;
    } else if (isMuscleSlug(key)) {
      muscles[key] = paths;
    }
  }

  return { vb: raw.vb, p: muscles, inert };
}

let cachedGeometry: SplitBodyGeometry | null = null;
let pendingGeometry: Promise<SplitBodyGeometry> | null = null;

/** Synchronous cache read for already-loaded anatomical geometry (returns null before first load). */
export function peekSplitBodyPaths(): SplitBodyGeometry | null {
  return cachedGeometry;
}

/**
 * Dynamically loads MIT MuscleMap geometry (`./body-paths`) and splits compound regions
 * so all 21 muscles in `MUSCLES_21` resolve to non-empty SVG path arrays on both male and
 * female silhouettes while inert silhouette parts stay separated in `inert`.
 */
export function splitBodyPaths(): Promise<SplitBodyGeometry> {
  if (cachedGeometry) return Promise.resolve(cachedGeometry);
  if (!pendingGeometry) {
    pendingGeometry = import('./body-paths')
      .then((mod) => {
        const raw = mod.BODY_PATHS;
        const geometry: SplitBodyGeometry = {
          male: {
            front: buildSplitView(raw.male.front, 'male', 'front'),
            back: buildSplitView(raw.male.back, 'male', 'back'),
          },
          female: {
            front: buildSplitView(raw.female.front, 'female', 'front'),
            back: buildSplitView(raw.female.back, 'female', 'back'),
          },
        };
        cachedGeometry = geometry;
        return geometry;
      })
      .catch((error: unknown) => {
        pendingGeometry = null;
        throw error;
      });
  }
  return pendingGeometry;
}
