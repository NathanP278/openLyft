'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, Star } from 'lucide-react';
import { db, generateId } from '@/lib/db/openlyft-db';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { filterAndRankExercises } from '@/lib/exercises/catalog-search';
import { formatEquipment } from '@/lib/exercises/format';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { CalisthenicsLadderStrip } from '@/components/exercises/calisthenics-ladder-strip';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import {
  MUSCLES_21,
  type CatalogExercise,
  type CustomExercise,
  type EquipmentKind,
  type MuscleSlug,
} from '@/types/exercise';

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
  const [view, setView] = useState<'library' | 'favorites' | 'progressions'>('library');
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

  const calisthenicsEnabled = settings?.modules.calisthenics !== false;
  const activeView = view === 'progressions' && !calisthenicsEnabled ? 'library' : view;
  const favouritesOnly = activeView === 'favorites';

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

  const combinedById = useMemo(() => {
    const map = new Map(combined.map((ex) => [ex.id, ex]));
    if (selected && !map.has(selected.id)) {
      map.set(selected.id, selected);
    }
    return map;
  }, [combined, selected]);
  const effectiveSettings = settings ?? createDefaultUserSettings(0);

  const hasActiveFilters = Boolean(query || muscle || equipment || favouritesOnly || usedOnly);
  const clearFilters = () => {
    setQuery('');
    setMuscle('');
    setEquipment('');
    if (view === 'favorites') setView('library');
    setUsedOnly(false);
  };

  const viewTabs: ReadonlyArray<{ id: 'library' | 'favorites' | 'progressions'; label: string }> =
    calisthenicsEnabled
      ? [
          { id: 'library', label: 'Library' },
          { id: 'favorites', label: 'Favorites' },
          { id: 'progressions', label: 'Progressions' },
        ]
      : [
          { id: 'library', label: 'Library' },
          { id: 'favorites', label: 'Favorites' },
        ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Exercise Library</h1>
          <p className="text-xs text-muted-foreground tabular-nums">
            {combined.length} exercises available offline
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCustomForm((v) => !v)}
          className="touch-target h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Custom Exercise</span>
        </button>
      </header>

      {showCustomForm ? (
        <form onSubmit={handleCreateCustom} className="surface-glass-card rounded-xl p-4 space-y-3">
          <input
            type="text"
            required
            aria-label="Custom exercise name"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Exercise name"
            className="liquid-input-well w-full px-3.5 py-2.5 rounded-lg text-sm text-foreground"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              aria-label="Primary muscle"
              value={customMuscle}
              onChange={(e) => setCustomMuscle(e.target.value as MuscleSlug)}
              className="liquid-input-well px-3 py-2 rounded-lg text-xs text-foreground"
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
              className="liquid-input-well px-3 py-2 rounded-lg text-xs text-foreground"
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
              className="touch-target h-9 px-3.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="touch-target h-9 px-4 rounded-lg liquid-pill-primary text-xs font-semibold"
            >
              Save Exercise
            </button>
          </div>
        </form>
      ) : null}

      {/* View Switcher */}
      <div
        role="tablist"
        aria-label="Exercise library views"
        className="inline-flex rounded-lg p-1 bg-surface-sub border border-border gap-1"
      >
        {viewTabs.map((tab) => {
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setView(tab.id)}
              className={`touch-target h-8 px-3.5 rounded-md text-xs font-medium transition-colors ${
                active
                  ? 'bg-surface-elevated text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
              {tab.id === 'favorites' && favIds.size > 0 ? (
                <span className="ml-1.5 text-[11px] text-muted-foreground tabular-nums">
                  {favIds.size}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {activeView === 'progressions' ? (
        <CalisthenicsLadderStrip
          catalogById={combinedById}
          onSelectExercise={setSelected}
        />
      ) : (
        <>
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
                placeholder="Search exercises, muscles, or equipment…"
                aria-label="Search exercise library"
                className="liquid-input-well w-full pl-10 pr-4 py-2.5 rounded-lg text-sm text-foreground"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUsedOnly((v) => !v)}
                aria-pressed={usedOnly}
                className={`touch-target h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center transition-colors ${
                  usedOnly
                    ? 'liquid-pill-primary'
                    : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
                }`}
              >
                Already Used
              </button>
              <select
                aria-label="Muscle filter"
                value={muscle}
                onChange={(e) => setMuscle(e.target.value as MuscleSlug | '')}
                className="liquid-input-well px-3 py-2 rounded-lg text-xs font-medium text-foreground cursor-pointer"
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
                className="liquid-input-well px-3 py-2 rounded-lg text-xs font-medium text-foreground cursor-pointer"
              >
                <option value="">All Equipment</option>
                {EQUIPMENT_LIST.map((eq) => (
                  <option key={eq} value={eq}>
                    {formatEquipment(eq)}
                  </option>
                ))}
              </select>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="touch-target h-9 px-2.5 rounded-lg text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  Reset
                </button>
              ) : null}
            </div>
          </section>

          {/* Exercise List */}
          <section className="surface-glass-card rounded-xl divide-y divide-border overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-foreground">
                  {activeView === 'favorites' && !query && !muscle && !equipment && !usedOnly
                    ? 'No favorite exercises yet'
                    : 'No matching exercises'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeView === 'favorites' && !query && !muscle && !equipment && !usedOnly
                    ? 'Star exercises in the Library tab to pin them here for quick access.'
                    : 'Try a different search term, clear your active filters, or create a custom movement.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="touch-target h-9 px-4 rounded-lg liquid-pill-primary text-xs font-semibold"
                    >
                      Clear Filters
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setShowCustomForm(true)}
                    className="touch-target h-9 px-4 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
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
                    className="exercise-search-row flex items-center gap-2 px-4 py-2.5 hover:bg-surface-elevated/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(ex)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left touch-target"
                    >
                      <ExerciseArt slug={ex.artSlug} size={40} animate={false} />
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
                      className="touch-target w-9 h-9 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-amber transition-colors"
                    >
                      <Star className={`w-4 h-4 ${isFav ? 'fill-amber text-amber' : ''}`} aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}
          </section>
        </>
      )}

      {/* Unified Exercise Detail Sheet */}
      <ExerciseDetailSheet
        exerciseId={selected?.id ?? null}
        catalogById={combinedById}
        sessions={workouts ?? []}
        unit={effectiveSettings.weightUnit}
        effortScale={effectiveSettings.effortScale ?? 'rir'}
        bodyMapSex={effectiveSettings.bodyMapSex}
        isFavorite={selected ? favIds.has(selected.id) : false}
        onToggleFavorite={selected ? () => void toggleExerciseFavourite(selected.id) : undefined}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
