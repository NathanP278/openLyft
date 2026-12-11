'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Search, Star, X } from 'lucide-react';
import {
  DURATION_EXIT,
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
} from '@/lib/motion';
import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { filterAndRankExercises } from '@/lib/exercises/catalog-search';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { CalisthenicsLadderStrip } from '@/components/exercises/calisthenics-ladder-strip';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { BodyMap } from '@/components/muscles/body-map';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  MUSCLES_21,
  type CatalogExercise,
  type CustomExercise,
  type EquipmentKind,
  type MuscleSlug,
} from '@/types/exercise';

const EQUIPMENT_LABELS: Record<EquipmentKind, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  cable: 'Cable',
  machine: 'Machine',
  bodyweight: 'Bodyweight',
  smith: 'Smith Machine',
  kettlebell: 'Kettlebell',
  'ez-bar': 'EZ Bar',
  'trap-bar': 'Trap Bar',
  band: 'Resistance Band',
  sled: 'Sled',
  cardio: 'Cardio',
  other: 'Other',
};

function formatEquipment(eq: EquipmentKind): string {
  return EQUIPMENT_LABELS[eq] ?? eq.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const EQUIPMENT_LIST: readonly EquipmentKind[] = [
  'barbell',
  'dumbbell',
  'cable',
  'machine',
  'bodyweight',
  'smith',
  'kettlebell',
  'ez-bar',
  'trap-bar',
  'band',
  'other',
];

async function toggleExerciseFavourite(exerciseId: string): Promise<void> {
  const existing = await db.exerciseConfigs.get(exerciseId);
  await db.exerciseConfigs.put({
    ...(existing ?? { id: exerciseId }),
    id: exerciseId,
    favourite: !existing?.favourite,
    updatedAt: Date.now(),
  });
}

export default function ExercisesPage() {
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleSlug | ''>('');
  const [equipment, setEquipment] = useState<EquipmentKind | ''>('');
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [usedOnly, setUsedOnly] = useState(false);
  const [selected, setSelected] = useState<CatalogExercise | null>(null);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleSlug>('chest');
  const [customEquip, setCustomEquip] = useState<EquipmentKind>('dumbbell');

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const configs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const workouts = useLiveQuery(() => db.workouts.toArray(), [], []);

  useEffect(() => {
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setCatalog(items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const favIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of configs ?? []) if (c.favourite) set.add(c.id);
    return set;
  }, [configs]);

  const usedIds = useMemo(() => {
    const set = new Set<string>();
    for (const w of workouts ?? []) {
      for (const ex of w.exercises) set.add(ex.exerciseId);
    }
    return set;
  }, [workouts]);

  const combined = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const ex of catalog) map.set(ex.id, ex);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return Array.from(map.values());
  }, [catalog, customExercises]);

  const filtered = useMemo(() => {
    const ranked = filterAndRankExercises(combined, query, {
      muscle: muscle || undefined,
      equipment: equipment || undefined,
      favouritesOnly,
      favIds,
      usedIds,
    });
    return (usedOnly ? ranked.filter((ex) => usedIds.has(ex.id)) : ranked).slice(0, 150);
  }, [combined, query, muscle, equipment, favouritesOnly, usedOnly, favIds, usedIds]);

  const toggleFav = async (exerciseId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await toggleExerciseFavourite(exerciseId);
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    const now = Date.now();
    const baseSlug = `custom-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || generateId('ex')}`;
    const existing = await db.customExercises.get(baseSlug);
    const slug = existing ? `${baseSlug}-${generateId().slice(0, 6)}` : baseSlug;
    const record: CustomExercise = {
      id: slug,
      name: trimmed,
      aliases: [],
      instructions: [],
      primaryMuscle: customMuscle,
      secondaryMuscles: [],
      equipment: customEquip,
      isCustom: true,
      createdAt: now,
      updatedAt: now,
    };
    await db.customExercises.put(record);
    setCustomName('');
    setShowCustomForm(false);
    setSelected(record);
  };

  const combinedById = useMemo(
    () => new Map(combined.map((ex) => [ex.id, ex])),
    [combined],
  );
  const selectedMapValues = useMemo(() => {
    if (!selected) return {};
    const vals: Partial<Record<MuscleSlug, number>> = { [selected.primaryMuscle]: 1 };
    for (const sec of selected.secondaryMuscles) vals[sec] = 0.45;
    return vals;
  }, [selected]);

  const detailDialogRef = useDialogA11y(Boolean(selected), () => setSelected(null));

  const hasActiveFilters = Boolean(query || muscle || equipment || favouritesOnly || usedOnly);
  const clearFilters = () => {
    setQuery('');
    setMuscle('');
    setEquipment('');
    setFavouritesOnly(false);
    setUsedOnly(false);
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Exercise Library</h1>
          <p className="text-xs text-muted-foreground tabular-nums">
            {combined.length} exercises available offline
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCustomForm((v) => !v)}
          className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Custom Exercise</span>
        </button>
      </header>

      {showCustomForm ? (
        <form onSubmit={handleCreateCustom} className="surface-glass-card rounded-2xl p-4 space-y-3">
          <input
            type="text"
            required
            aria-label="Custom exercise name"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Exercise name"
            className="liquid-input-well w-full px-3.5 py-2.5 rounded-xl text-sm text-foreground"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              aria-label="Primary muscle"
              value={customMuscle}
              onChange={(e) => setCustomMuscle(e.target.value as MuscleSlug)}
              className="liquid-input-well px-3 py-2 rounded-xl text-xs text-foreground"
            >
              {MUSCLES_21.map((m) => (
                <option key={m} value={m}>
                  {MUSCLE_METADATA[m].label}
                </option>
              ))}
            </select>
            <select
              aria-label="Equipment"
              value={customEquip}
              onChange={(e) => setCustomEquip(e.target.value as EquipmentKind)}
              className="liquid-input-well px-3 py-2 rounded-xl text-xs text-foreground"
            >
              {EQUIPMENT_LIST.map((eq) => (
                <option key={eq} value={eq}>
                  {formatEquipment(eq)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="px-3.5 py-2 rounded-full liquid-pill-glass text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
            >
              Save Exercise
            </button>
          </div>
        </form>
      ) : null}

      {/* Search & Filters */}
      <section className="space-y-2.5">
        <div className="relative">
          <Search
            className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, alias, muscle, or equipment..."
            aria-label="Search exercise library"
            className="liquid-input-well w-full pl-10 pr-4 py-2.5 rounded-2xl text-sm text-foreground"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFavouritesOnly((v) => !v)}
            aria-pressed={favouritesOnly}
            className={`touch-target h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center ${
              favouritesOnly ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
            }`}
          >
            Favorites
          </button>
          <button
            type="button"
            onClick={() => setUsedOnly((v) => !v)}
            aria-pressed={usedOnly}
            className={`touch-target h-9 px-3.5 rounded-full text-xs font-medium inline-flex items-center ${
              usedOnly ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
            }`}
          >
            Already Used
          </button>
          <select
            aria-label="Muscle filter"
            value={muscle}
            onChange={(e) => setMuscle(e.target.value as MuscleSlug | '')}
            className="touch-target liquid-pill-glass h-9 px-3.5 rounded-full !text-xs font-medium text-foreground"
          >
            <option value="">All Muscles</option>
            {MUSCLES_21.map((m) => (
              <option key={m} value={m}>
                {MUSCLE_METADATA[m].label}
              </option>
            ))}
          </select>
          <select
            aria-label="Equipment filter"
            value={equipment}
            onChange={(e) => setEquipment(e.target.value as EquipmentKind | '')}
            className="touch-target liquid-pill-glass h-9 px-3.5 rounded-full !text-xs font-medium text-foreground"
          >
            <option value="">All Equipment</option>
            {EQUIPMENT_LIST.map((eq) => (
              <option key={eq} value={eq}>
                {formatEquipment(eq)}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Calisthenics Ladders Preview when module active */}
      {settings?.modules.calisthenics !== false && !query && !muscle && !equipment ? (
        <CalisthenicsLadderStrip
          catalogById={combinedById}
          onSelectExercise={setSelected}
        />
      ) : null}

      {/* Exercise List */}
      <section className="surface-glass-card rounded-3xl divide-y divide-border/40 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-foreground">No matching exercises</p>
            <p className="text-xs text-muted-foreground">
              Try a different search term, clear your active filters, or create a custom movement.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="touch-target px-4 py-2 rounded-full liquid-pill-primary text-xs font-semibold"
                >
                  Clear Filters
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setShowCustomForm(true)}
                className="touch-target px-4 py-2 rounded-full liquid-pill-glass text-xs font-medium text-foreground"
              >
                Create Custom Exercise
              </button>
            </div>
          </div>
        ) : (
          filtered.map((ex) => {
            const isFav = favIds.has(ex.id);
            return (
              <div
                key={ex.id}
                className="exercise-search-row flex items-center gap-2 px-3 py-2.5 hover:bg-surface-sub/50 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setSelected(ex)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left touch-target"
                >
                  <ExerciseArt slug={ex.artSlug} size={44} animate={false} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{ex.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {MUSCLE_METADATA[ex.primaryMuscle].label} · {formatEquipment(ex.equipment)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={(e) => void toggleFav(ex.id, e)}
                  aria-label={`${isFav ? 'Unfavorite' : 'Favorite'} ${ex.name}`}
                  aria-pressed={isFav}
                  className="touch-target w-9 h-9 rounded-full inline-flex items-center justify-center text-muted-foreground hover:text-amber"
                >
                  <Star className={`w-4 h-4 ${isFav ? 'fill-amber text-amber' : ''}`} aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </section>

      {/* Exercise Detail Sheet */}
      <AnimatePresence>
        {selected ? (
          <motion.div
            key={selected.id}
            role="dialog"
            aria-modal="true"
            aria-label={selected.name}
            initial={isTestEnvironment() ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={isTestEnvironment() ? undefined : { opacity: 0 }}
            transition={{ duration: DURATION_EXIT, ease: EASE_EXPRESSIVE }}
            className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]"
            onClick={() => setSelected(null)}
          >
            <motion.div
              ref={detailDialogRef}
              tabIndex={-1}
              initial={isTestEnvironment() ? false : { opacity: 0, y: 28, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={isTestEnvironment() ? undefined : { opacity: 0, y: 18, scale: 0.97 }}
              transition={SPRING_SHEET}
              className="surface-elevated-sheet w-full sm:max-w-lg max-h-[86dvh] rounded-t-3xl sm:rounded-3xl p-5 overflow-y-auto space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">{selected.name}</h2>
                <p className="text-xs text-muted-foreground">
                  {MUSCLE_METADATA[selected.primaryMuscle].label} · {formatEquipment(selected.equipment)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => void toggleFav(selected.id, e)}
                  aria-label={`${favIds.has(selected.id) ? 'Unfavorite' : 'Favorite'} ${selected.name}`}
                  aria-pressed={favIds.has(selected.id)}
                  className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-amber"
                >
                  <Star
                    className={`w-4 h-4 ${favIds.has(selected.id) ? 'fill-amber text-amber' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  aria-label="Close exercise details"
                  onClick={() => setSelected(null)}
                  className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 items-center">
              <div className="surface-glass-card rounded-2xl p-4 flex items-center justify-center">
                <ExerciseArt slug={selected.artSlug} size={132} animate />
              </div>
              <div className="max-w-[160px] mx-auto w-full">
                <BodyMap
                  mode="volume"
                  sex={settings?.bodyMapSex ?? 'male'}
                  values={selectedMapValues}
                />
              </div>
            </div>

            {selected.instructions.length > 0 ? (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Form Cues
                </h3>
                <ol className="list-decimal list-inside space-y-1 text-xs text-foreground/90 leading-relaxed">
                  {selected.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            ) : null}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
