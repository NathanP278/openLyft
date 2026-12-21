import { MUSCLES_22, type MuscleSlug } from '@/types/exercise';

export { MUSCLES_22 };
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
  neck: {
    slug: 'neck',
    label: 'Neck',
    region: 'pull',
    weeklyTargetSets: 6,
    recoveryHalfLifeHours: 24,
    isMinor: true,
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
  MUSCLES_22.map((slug) => [slug, MUSCLE_METADATA[slug].label]),
) as Record<MuscleSlug, string>;

export const MUSCLE_REGIONS: Record<MuscleRegion, readonly MuscleSlug[]> = {
  push: ['chest', 'front-delts', 'side-delts', 'triceps'],
  pull: ['lats', 'upper-back', 'trapezius', 'neck', 'rear-delts', 'lower-back', 'biceps', 'forearm'],
  legs: ['quadriceps', 'hamstring', 'gluteal', 'adductors', 'calves', 'hip-flexors', 'tibialis'],
  core: ['abs', 'obliques', 'serratus'],
};

const MUSCLE_SET = new Set<string>(MUSCLES_22);

export function isMuscleSlug(value: string): value is MuscleSlug {
  return MUSCLE_SET.has(value);
}

export function getMuscleLabel(slug: MuscleSlug): string {
  return MUSCLE_METADATA[slug].label;
}

export const INERT_BODY_PARTS = [
  'head',
  'hair',
  'hands',
  'feet',
  'knees',
  'ankles',
] as const;

export type InertBodyPart = (typeof INERT_BODY_PARTS)[number];
export type BodySex = 'male' | 'female';
export type BodySide = 'front' | 'back';

export function getBodyBaseArtUrl(sex: BodySex, side: BodySide): string {
  return `/art/body/${sex}-${side}.webp`;
}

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
    "M220.12 239.47q3.49 2.46 3.84 7.22q0.04 0.43 -0.34 0.65c-8.85 5.21 -21.59 6.6 -25.55 17.51c-2.05 5.64 -0.86 15.38 -1.27 20.99q-0.49 6.66 -5.08 12.47q-9.19 11.62 -12.24 14.78c-3.02 3.13 -6.04 1.56 -9.48 -0.42C166.43 280.53 173.53 252.16 187.67 233.9C198.06 230.41 208.93 231.6 220.12 239.47z",
    "M376.45 247.5q-0.84 -0.46 -0.62 -1.4c1.39 -5.86 5.14 -8.07 10.76 -10.55C397.23 230.86 406.59 231.35 415.06 234.84C424.42 253.05 430.36 280.53 426.79 314.39c-3.91 1.72 -6.02 -0.91 -8.7 -4c-5.15 -5.94 -11.93 -12.52 -14.18 -20.21c-3.48 -11.91 3.83 -24.42 -8.55 -33.35q-7.29 -5.26 -15.95 -8.05q-1.63 -0.52 -2.98 -1.28z",
  ],
  'side-delts': [
    "M170.01 312.67c-13.67 -7.86 -22.12 -22.56 -19.97 -38.32c1.82 -13.23 11.27 -22.86 21.33 -31.05C176.65 239.02 182.09 235.78 187.67 233.9C173.53 252.16 166.43 280.53 170.01 312.67z",
    "M415.06 234.84C424.24 238.62 432.37 245.92 439.93 253.94c18.38 19.5 10.47 50.04 -13.14 60.45C430.36 280.53 424.42 253.05 415.06 234.84z",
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
 * so all 22 muscles in `MUSCLES_22` resolve to non-empty SVG path arrays on both male and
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
