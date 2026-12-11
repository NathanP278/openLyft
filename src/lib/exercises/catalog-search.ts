import type { CatalogExercise, EquipmentKind, MuscleSlug } from '@/types/exercise';

export interface ExerciseSearchFilters {
  muscle?: MuscleSlug;
  equipment?: EquipmentKind;
  favouritesOnly?: boolean;
  usedIds?: Set<string>;
  favIds?: Set<string>;
}

function scoreExercise(
  ex: CatalogExercise,
  query: string,
  tokens: string[],
  filters?: ExerciseSearchFilters
): number {
  let score = 0;

  if (query.length > 0) {
    const name = ex.name.toLowerCase();
    const id = ex.id.toLowerCase();
    const aliases = ex.aliases.map((a) => a.toLowerCase());
    const primarySpaced = ex.primaryMuscle.replace(/-/g, ' ');
    const secondarySpaced = ex.secondaryMuscles.map((m) => m.replace(/-/g, ' '));
    const equipSpaced = ex.equipment.replace(/-/g, ' ');
    const haystack = [
      name,
      id,
      ...aliases,
      ex.primaryMuscle,
      primarySpaced,
      ...ex.secondaryMuscles,
      ...secondarySpaced,
      ex.equipment,
      equipSpaced,
    ].join(' ');

    for (const token of tokens) {
      if (!haystack.includes(token)) return -1;
    }

    const nameWords = name.split(/[\s\-()]+/).filter(Boolean);
    if (name === query || id === query) score += 1000;
    else if (aliases.includes(query)) score += 900;
    else if (name.startsWith(query)) score += 700;
    else if (aliases.some((a) => a.startsWith(query))) score += 600;
    else if (nameWords.some((w) => w.startsWith(query))) score += 500;
    else if (name.includes(query)) score += 350;
    else if (aliases.some((a) => a.includes(query))) score += 250;

    if (tokens.length > 1 && tokens.every((t) => nameWords.some((w) => w.startsWith(t)))) {
      score += 200;
    }
    if (
      ex.primaryMuscle === query ||
      primarySpaced === query ||
      tokens.some((t) => primarySpaced.includes(t))
    ) {
      score += 120;
    }
    if (
      ex.equipment === query ||
      equipSpaced === query ||
      tokens.some((t) => equipSpaced.includes(t))
    ) {
      score += 80;
    }
    if (secondarySpaced.some((m) => tokens.some((t) => m.includes(t)))) {
      score += 40;
    }
  }

  if (filters?.muscle && ex.primaryMuscle === filters.muscle) score += 30;
  if (filters?.favIds?.has(ex.id)) score += 20;
  if (filters?.usedIds?.has(ex.id)) score += 10;
  return score;
}

export function filterAndRankExercises(
  catalog: CatalogExercise[],
  query: string,
  filters?: ExerciseSearchFilters
): CatalogExercise[] {
  const normalized = query.trim().toLowerCase();
  const tokens = normalized ? normalized.split(/\s+/).filter(Boolean) : [];
  const scored: Array<{ exercise: CatalogExercise; score: number }> = [];

  for (const exercise of catalog) {
    if (
      filters?.muscle &&
      exercise.primaryMuscle !== filters.muscle &&
      !exercise.secondaryMuscles.includes(filters.muscle)
    ) {
      continue;
    }
    if (filters?.equipment && exercise.equipment !== filters.equipment) continue;
    if (filters?.favouritesOnly && !filters.favIds?.has(exercise.id)) continue;

    const score = scoreExercise(exercise, normalized, tokens, filters);
    if (score >= 0) scored.push({ exercise, score });
  }

  scored.sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name));
  return scored.map((entry) => entry.exercise);
}
