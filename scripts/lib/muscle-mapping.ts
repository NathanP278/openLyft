import { isMuscleSlug } from '../../src/lib/muscles/muscles';
import type { DumbbellLoadMode, EquipmentKind, MuscleSlug } from '../../src/types/exercise';

export const OPENGYM_MUSCLE_ALIAS: Record<string, MuscleSlug | null> = {
  abs: 'abs',
  abdominals: 'abs',
  core: 'abs',
  'lower abs': 'abs',
  pectorals: 'chest',
  chest: 'chest',
  'upper chest': 'chest',
  biceps: 'biceps',
  brachialis: 'biceps',
  triceps: 'triceps',
  forearms: 'forearm',
  forearm: 'forearm',
  wrists: 'forearm',
  'wrist flexors': 'forearm',
  'wrist extensors': 'forearm',
  'grip muscles': 'forearm',
  'front delts': 'front-delts',
  'front-delts': 'front-delts',
  'side delts': 'side-delts',
  'side-delts': 'side-delts',
  'rear delts': 'rear-delts',
  'rear-delts': 'rear-delts',
  'rear deltoids': 'rear-delts',
  'rotator cuff': 'rear-delts',
  lats: 'lats',
  'latissimus dorsi': 'lats',
  'upper back': 'upper-back',
  'upper-back': 'upper-back',
  rhomboids: 'upper-back',
  back: 'upper-back',
  traps: 'trapezius',
  trapezius: 'trapezius',
  'levator scapulae': 'trapezius',
  neck: 'neck',
  'neck flexors': 'neck',
  'neck extensors': 'neck',
  cervical: 'neck',
  splenius: 'neck',
  sternocleidomastoid: 'neck',
  spine: 'lower-back',
  'lower back': 'lower-back',
  'lower-back': 'lower-back',
  obliques: 'obliques',
  'serratus anterior': 'serratus',
  serratus: 'serratus',
  quads: 'quadriceps',
  quadriceps: 'quadriceps',
  hamstrings: 'hamstring',
  hamstring: 'hamstring',
  glutes: 'gluteal',
  gluteal: 'gluteal',
  abductors: 'gluteal',
  adductors: 'adductors',
  groin: 'adductors',
  'inner thighs': 'adductors',
  calves: 'calves',
  soleus: 'calves',
  'hip flexors': 'hip-flexors',
  'hip-flexors': 'hip-flexors',
  shins: 'tibialis',
  tibialis: 'tibialis',
  ankles: null,
  feet: null,
  hands: null,
  'ankle stabilizers': null,
  'cardiovascular system': null,
};

export const OPENGYM_EQUIPMENT_MAP: Record<string, EquipmentKind> = {
  barbell: 'barbell',
  'olympic barbell': 'barbell',
  landmine: 'barbell',
  dumbbell: 'dumbbell',
  cable: 'cable',
  'leverage machine': 'machine',
  assisted: 'machine',
  'smith machine': 'smith',
  kettlebell: 'kettlebell',
  'ez barbell': 'ez-bar',
  'trap bar': 'trap-bar',
  band: 'band',
  'resistance band': 'band',
  'body weight': 'bodyweight',
  weighted: 'bodyweight',
  'suspension trainer': 'bodyweight',
  'wheel roller': 'bodyweight',
  'sled machine': 'sled',
  'stationary bike': 'cardio',
  'elliptical machine': 'cardio',
  'stepmill machine': 'cardio',
  'skierg machine': 'cardio',
  'upper body ergometer': 'cardio',
};

export const UNDERREPRESENTED_MUSCLES = new Set<MuscleSlug>([
  'rear-delts',
  'side-delts',
  'front-delts',
  'lats',
  'upper-back',
  'adductors',
  'hip-flexors',
  'tibialis',
  'serratus',
  'lower-back',
  'neck',
]);

export const EACH_SIDE_RE =
  /\b(single[- ]?(arm|leg)|one[- ]?(arm|leg)|unilateral|bulgarian|split squat|lunge|step[- ]?up|side plank|suitcase|concentration curl|kickback|bayesian|pistol|shrimp|cossack|archer|lateral neck|side[- ]?lying.*neck)\b/i;

export const HOLD_NAME_RE =
  /\b(hold|plank|wall sit|l-sit|dead hang|arch hang|farmer.?s? (walk|carry)|suitcase carry|isometric|bridge hold|hang)\b/i;

const DB_TOTAL_RE =
  /\b(goblet|pullover|sumo squat|french press|two[- ]?hand|woodchop|russian twist|halo|svend|neck)\b/i;

const CARDIO_NAME_RE =
  /treadmill|elliptical|stationary bike|air bike|assault bike|rowing machine|stair|skierg|vertical climber|outdoor run|outdoor cycling|outdoor walk|outdoor hike|swim\b/i;

export function classifyShoulder(name: string): { primary: MuscleSlug; extraSecondary?: MuscleSlug } {
  if (
    /rear|reverse (fly|pec)|face pull|pull-?apart|external rotation|y-?t-?w|w-?raise|prone.*(raise|fly)|bent.?over.*(raise|fly)/i.test(
      name,
    )
  ) {
    return { primary: 'rear-delts' };
  }
  if (/lateral|side raise|upright row|lu raise|y raise|egyptian|lean.?away/i.test(name)) {
    return { primary: 'side-delts' };
  }
  if (/press|handstand|pike|push press|jerk|thruster/i.test(name)) {
    return { primary: 'front-delts', extraSecondary: 'side-delts' };
  }
  return { primary: 'front-delts' };
}

export function classifyBack(name: string): { primary: MuscleSlug; extraSecondary?: MuscleSlug } {
  if (
    /pulldown|pull-?up|chin-?up|pullover|straight.?arm|\blat\b|front lever|muscle-?up|skin the cat|hang|climber|swim/i.test(
      name,
    )
  ) {
    return { primary: 'lats', extraSecondary: 'upper-back' };
  }
  return { primary: 'upper-back', extraSecondary: 'lats' };
}

export function mapGymManeMuscle(
  raw: string,
  name: string,
  isPrimary: boolean,
): { slug: MuscleSlug; extra?: MuscleSlug } {
  if (isPrimary) {
    if (/\btibialis\b/i.test(name)) return { slug: 'tibialis' };
    if (/\bserratus\b/i.test(name)) return { slug: 'serratus' };
    if (/\bhip flexor\b/i.test(name)) return { slug: 'hip-flexors' };
    if (/\badductor|groin|copenhagen\b/i.test(name)) return { slug: 'adductors' };
    if (/\bneck (curl|flexion|extension|bridge|raise|harness|hold|isometric|lateral)\b|\blateral neck\b|\bwrestler.?s? bridge\b/i.test(name)) {
      return { slug: 'neck' };
    }
  }
  switch (raw) {
    case 'chest':
      return { slug: 'chest' };
    case 'shoulders': {
      const split = classifyShoulder(name);
      return { slug: split.primary, extra: isPrimary ? split.extraSecondary : undefined };
    }
    case 'back': {
      const split = classifyBack(name);
      return { slug: split.primary, extra: isPrimary ? split.extraSecondary : undefined };
    }
    case 'trapezius':
      return { slug: 'trapezius' };
    case 'neck':
      return { slug: 'neck' };
    case 'lowerback':
      return { slug: 'lower-back' };
    case 'biceps':
      return { slug: 'biceps' };
    case 'triceps':
      return { slug: 'triceps' };
    case 'forearm':
      return { slug: 'forearm' };
    case 'abdomen':
      return { slug: 'abs' };
    case 'obliques':
      return { slug: 'obliques' };
    case 'quads':
      return { slug: 'quadriceps' };
    case 'hamstrings':
      return { slug: 'hamstring' };
    case 'glutes':
      return { slug: 'gluteal' };
    case 'calves':
      return { slug: 'calves' };
    default:
      return { slug: 'abs' };
  }
}

export function mapGymManeEquipment(raw: string, name: string, mode: string): EquipmentKind {
  if (mode === 'cardio' || CARDIO_NAME_RE.test(name)) return 'cardio';
  if (/\bsmith\b/i.test(name)) return 'smith';
  if (/\bsled\b/i.test(name)) return 'sled';
  if (/\b(ez[- ]?bar|ez barbell)\b/i.test(name)) return 'ez-bar';
  if (/\b(trap[- ]?bar|hex[- ]?bar)\b/i.test(name)) return 'trap-bar';

  switch (raw) {
    case 'Barbell':
      return 'barbell';
    case 'Dumbbell':
      return 'dumbbell';
    case 'Cable':
      return 'cable';
    case 'Machine':
      return 'machine';
    case 'Kettlebell':
      return 'kettlebell';
    case 'Band':
      return 'band';
    case 'Bodyweight':
    case 'Rings':
    case 'Weighted':
      return 'bodyweight';
    default:
      return 'other';
  }
}

export function inferDbLoadDefault(
  equipment: EquipmentKind,
  name: string,
): DumbbellLoadMode | undefined {
  if (equipment !== 'dumbbell') return undefined;
  return DB_TOTAL_RE.test(name) ? 'total' : 'each';
}

export function resolveOpenGymMuscle(raw: string | undefined, name: string): MuscleSlug | null {
  if (!raw) return null;
  const key = raw.toLowerCase().trim();
  if (isMuscleSlug(key)) return key;
  if (key === 'delts' || key === 'shoulders' || key === 'deltoids') {
    return classifyShoulder(name).primary;
  }
  return OPENGYM_MUSCLE_ALIAS[key] ?? null;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function titleCase(value: string): string {
  return value
    .trim()
    .replace(/(^|[\s(/\-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`)
    .replace(/\b(Db|Ez|Rdl|Sldl|T-Bar|V-Bar|L-Sit|Hiit)\b/g, (m) => m.toUpperCase());
}
