import {
  filterAndRankExercises,
  type ExerciseSearchFilters,
} from '@/lib/exercises/catalog-search';
import type { EquipmentKind, MuscleSlug } from '@/types/exercise';
import { DeterministicHasher, loadRealCatalog } from './fixture';

const QUERIES: ReadonlyArray<{ q: string; muscle?: MuscleSlug; equipment?: EquipmentKind; favOnly?: boolean }> = [
  { q: 'bench press', muscle: 'chest', equipment: 'barbell' },
  { q: 'incline dumbbell' },
  { q: 'barbell squat', muscle: 'quadriceps' },
  { q: 'romanian deadlift' },
  { q: 'lat pulldown', muscle: 'lats' },
  { q: 'cable fly', equipment: 'cable' },
  { q: 'lateral raise', muscle: 'side-delts' },
  { q: 'tricep pushdown' },
  { q: 'bicep curl', muscle: 'biceps', equipment: 'dumbbell' },
  { q: 'hammer curl' },
  { q: 'bulgarian split' },
  { q: 'hip thrust' },
  { q: 'leg press' },
  { q: 'calf raise' },
  { q: 'pull up' },
  { q: 'dip' },
  { q: 'row' },
  { q: 'press', muscle: 'chest' },
  { q: 'curl', muscle: 'biceps', equipment: 'dumbbell' },
  { q: 'raise', muscle: 'side-delts' },
  { q: 'squat', muscle: 'quadriceps', equipment: 'barbell' },
  { q: 'cable', equipment: 'cable' },
  { q: 'machine', equipment: 'machine' },
  { q: 'smith', equipment: 'smith' },
  { q: 'kettlebell swing' },
  { q: 'plank' },
  { q: 'face pull' },
  { q: 'shrug' },
  { q: 'deadlift' },
  { q: 'overhead press' },
  { q: 'rdl' },
  { q: 'skull crusher' },
  { q: 'b' },
  { q: 'be' },
  { q: 'ben' },
  { q: 'benc' },
  { q: 'bench' },
  { q: '', muscle: 'lats' },
  { q: '', muscle: 'chest', favOnly: true },
  { q: '' },
];

export function runCatalogSearchBench(): string {
  const catalog = loadRealCatalog();
  const favIds = new Set(catalog.filter((_, i) => i % 11 === 0).map((e) => e.id));
  const usedIds = new Set(catalog.filter((_, i) => i % 7 === 0).map((e) => e.id));
  const hasher = new DeterministicHasher();

  // Compact representative slice so Fast Anything retains small replay witnesses
  const sampleCatalog = catalog.slice(0, 16);
  const sampleFavs = new Set(sampleCatalog.slice(0, 4).map((e) => e.id));
  const sampleUsed = new Set(sampleCatalog.slice(2, 6).map((e) => e.id));
  for (const q of ['press', 'curl', 'squat', 'barbell', '']) {
    const r = filterAndRankExercises(sampleCatalog, q, { favIds: sampleFavs, usedIds: sampleUsed });
    hasher.updateNum(r.length);
  }

  let totalMatched = 0;
  for (let round = 0; round < 6; round++) {
    for (const item of QUERIES) {
      const filters: ExerciseSearchFilters = {
        muscle: item.muscle,
        equipment: item.equipment,
        favouritesOnly: item.favOnly,
        favIds,
        usedIds,
      };
      const results = filterAndRankExercises(catalog, item.q, filters);
      totalMatched += results.length;
      hasher.updateNum(results.length);
      const topN = Math.min(5, results.length);
      for (let i = 0; i < topN; i++) {
        hasher.updateStr(results[i].id);
      }
    }
  }

  return `catalog-search:matched=${totalMatched}:hash=${hasher.hex()}`;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('catalog-search.ts');
if (isMain) {
  console.log(runCatalogSearchBench());
}
