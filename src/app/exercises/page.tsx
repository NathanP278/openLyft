'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import { Building2, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import { SPRING_PILL, triggerHaptic, usePillLayoutId } from '@/lib/motion';
import { db } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { hasConfiguredGymEquipment, isExerciseAvailableInGym } from '@/lib/equipment/gym-filter';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { filterAndRankExercises } from '@/lib/exercises/catalog-search';
import { formatEquipment } from '@/lib/exercises/format';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { CalisthenicsLadderStrip } from '@/components/exercises/calisthenics-ladder-strip';
import { CustomExerciseSheet } from '@/components/exercises/custom-exercise-sheet';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { GymProfileSheet } from '@/components/settings/gym-profile-sheet';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import {
  MUSCLES_22,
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
  'sled',
  'cardio',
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
  const viewTabPillId = usePillLayoutId('exercises-view-tab-pill');
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleSlug | ''>('');
  const [equipment, setEquipment] = useState<EquipmentKind | ''>('');
  const [view, setView] = useState<'library' | 'custom' | 'favorites' | 'progressions'>('library');
  const [usedOnly, setUsedOnly] = useState(false);
  const [selected, setSelected] = useState<CatalogExercise | null>(null);
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [editingCustom, setEditingCustom] = useState<CustomExercise | null>(null);
  const [confirmDeleteCustom, setConfirmDeleteCustom] = useState<CustomExercise | null>(null);
  const confirmDeleteRef = useDialogA11y(Boolean(confirmDeleteCustom), () =>
    setConfirmDeleteCustom(null),
  );
  const [gymSheetOpen, setGymSheetOpen] = useState(false);
  const [showAllOutsideGym, setShowAllOutsideGym] = useState(false);

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const gymProfiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const configs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const workouts = useLiveQuery(() => db.workouts.toArray(), [], []);

  useEffect(() => {
    let cancelled = false;
    void loadExerciseCatalog()
      .then((items) => {
        if (!cancelled) setCatalog(items);
      })
      .catch(() => {});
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

  const customById = useMemo(() => {
    const map = new Map<string, CustomExercise>();
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [customExercises]);

  const combined = useMemo(() => {
    const map = new Map<string, CatalogExercise>();
    for (const ex of catalog) map.set(ex.id, ex);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return Array.from(map.values());
  }, [catalog, customExercises]);

  const calisthenicsEnabled = settings?.modules.calisthenics !== false;
  const activeView = view === 'progressions' && !calisthenicsEnabled ? 'library' : view;
  const favouritesOnly = activeView === 'favorites';

  const activeGym = useMemo(
    () => (gymProfiles ?? []).find((g) => g.id === settings?.activeGymId) ?? null,
    [gymProfiles, settings?.activeGymId],
  );
  const gymFilterEligible = hasConfiguredGymEquipment(activeGym);
  const applyGymFilter = gymFilterEligible && !showAllOutsideGym && activeView !== 'custom';

  const sourceList = useMemo(() => {
    if (activeView === 'custom') {
      return [...(customExercises ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    const base = activeView === 'library' ? catalog : combined;
    return applyGymFilter
      ? base.filter((ex) => isExerciseAvailableInGym(ex, activeGym))
      : base;
  }, [activeView, customExercises, catalog, combined, applyGymFilter, activeGym]);

  const gymMatchedCount = useMemo(() => {
    if (!gymFilterEligible) return catalog.length;
    return catalog.filter((ex) => isExerciseAvailableInGym(ex, activeGym)).length;
  }, [gymFilterEligible, catalog, activeGym]);

  const filtered = useMemo(() => {
    if (activeView === 'custom' && !query.trim()) {
      const customMatches = sourceList.filter((ex) => {
        if (muscle && ex.primaryMuscle !== muscle && !ex.secondaryMuscles.includes(muscle)) {
          return false;
        }
        if (equipment && ex.equipment !== equipment) return false;
        if (usedOnly && !usedIds.has(ex.id)) return false;
        return true;
      });
      return customMatches.slice(0, 150);
    }
    const ranked = filterAndRankExercises(sourceList, query, {
      muscle: muscle || undefined,
      equipment: equipment || undefined,
      favouritesOnly,
      favIds,
      usedIds,
    });
    return (usedOnly ? ranked.filter((ex) => usedIds.has(ex.id)) : ranked).slice(0, 150);
  }, [activeView, sourceList, query, muscle, equipment, favouritesOnly, usedOnly, favIds, usedIds]);

  const toggleFav = async (exerciseId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await toggleExerciseFavourite(exerciseId);
  };

  const handleDeleteCustom = async (target: CustomExercise) => {
    await db.customExercises.delete(target.id);
    if (selected?.id === target.id) setSelected(null);
    setConfirmDeleteCustom(null);
  };

  const combinedById = useMemo(() => {
    const map = new Map(combined.map((ex) => [ex.id, ex]));
    if (selected && !map.has(selected.id)) {
      map.set(selected.id, selected);
    }
    return map;
  }, [combined, selected]);
  const effectiveSettings = settings ?? createDefaultUserSettings(0);

  const hasActiveFilters = Boolean(query || muscle || equipment || usedOnly);
  const clearFilters = () => {
    setQuery('');
    setMuscle('');
    setEquipment('');
    if (view === 'favorites') setView('library');
    setUsedOnly(false);
  };

  const viewTabs: ReadonlyArray<{ id: 'library' | 'custom' | 'favorites' | 'progressions'; label: string }> =
    calisthenicsEnabled
      ? [
          { id: 'library', label: 'Library' },
          { id: 'custom', label: 'Custom' },
          { id: 'favorites', label: 'Favorites' },
          { id: 'progressions', label: 'Progressions' },
        ]
      : [
          { id: 'library', label: 'Library' },
          { id: 'custom', label: 'Custom' },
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setGymSheetOpen(true)}
            className="touch-target h-9 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1.5"
          >
            <Building2 className="w-3.5 h-3.5 text-cobalt" aria-hidden="true" />
            <span className="max-w-[140px] truncate">
              {activeGym ? `Gym: ${activeGym.name}` : 'Gym Profile'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingCustom(null);
              setCustomSheetOpen(true);
            }}
            className="touch-target h-9 px-3.5 rounded-lg liquid-pill-primary text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Custom Exercise</span>
          </button>
        </div>
      </header>

      {gymFilterEligible && activeGym && activeView !== 'custom' && activeView !== 'progressions' ? (
        <div className="rounded-xl border border-border bg-surface-sub px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {applyGymFilter
              ? `Filtered by "${activeGym.name}" · Showing ${gymMatchedCount} of ${catalog.length} exercises`
              : `Showing all ${catalog.length} exercises (ignoring "${activeGym.name}")`}
          </span>
          <button
            type="button"
            onClick={() => setShowAllOutsideGym((v) => !v)}
            className="touch-target px-2.5 py-1 rounded-md liquid-pill-glass text-xs font-semibold text-cobalt"
          >
            {applyGymFilter ? 'Show all' : `Filter by ${activeGym.name}`}
          </button>
        </div>
      ) : null}

      {/* View Switcher */}
      <div
        role="tablist"
        aria-label="Exercise library views"
        className={`grid sm:inline-flex w-full sm:w-auto rounded-lg p-1 bg-surface-sub border border-border gap-1 ${
          viewTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
        }`}
      >
        {viewTabs.map((tab) => {
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(6);
                setView(tab.id);
              }}
              className={`relative touch-target h-8 px-2 sm:px-3.5 rounded-md text-xs font-medium transition-colors ${
                active
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active ? (
                <motion.span
                  layoutId={viewTabPillId}
                  transition={SPRING_PILL}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md segmented-pill-active"
                />
              ) : null}
              <span className="relative z-10 block truncate">
                {tab.label}
                {tab.id === 'custom' && (customExercises?.length ?? 0) > 0 ? (
                  <span className="ml-1.5 text-[11px] text-muted-foreground tabular-nums">
                    {customExercises?.length}
                  </span>
                ) : null}
                {tab.id === 'favorites' && favIds.size > 0 ? (
                  <span className="ml-1.5 text-[11px] text-muted-foreground tabular-nums">
                    {favIds.size}
                  </span>
                ) : null}
              </span>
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
          {/* Search & Filters — unified single-row toolbar on md+ */}
          <section className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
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
                className="liquid-input-well w-full h-9 pl-10 pr-4 rounded-lg text-sm text-foreground"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setUsedOnly((v) => !v)}
                aria-pressed={usedOnly}
                className={`touch-target h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center transition-colors ${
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
                className="liquid-input-well h-9 px-3 rounded-lg text-xs font-medium text-foreground cursor-pointer"
              >
                <option value="">All Muscles</option>
                {MUSCLES_22.map((m) => (
                  <option key={m} value={m}>
                    {MUSCLE_METADATA[m].label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Equipment filter"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value as EquipmentKind | '')}
                className="liquid-input-well h-9 px-3 rounded-lg text-xs font-medium text-foreground cursor-pointer"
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

          {/* Exercise List — responsive 1/2/3-column hairline grid eliminates horizontal waste */}
          <section className="surface-glass-card rounded-xl overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-foreground">
                  {activeView === 'custom' && !query && !muscle && !equipment && !usedOnly
                    ? 'No custom exercises yet'
                    : activeView === 'favorites' && !query && !muscle && !equipment && !usedOnly
                      ? 'No favorite exercises yet'
                      : 'No matching exercises'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {activeView === 'custom' && !query && !muscle && !equipment && !usedOnly
                    ? 'Create your own custom lifts with photos, secondary muscles, and form cues.'
                    : activeView === 'favorites' && !query && !muscle && !equipment && !usedOnly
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
                    onClick={() => {
                      setEditingCustom(null);
                      setCustomSheetOpen(true);
                    }}
                    className="touch-target h-9 px-4 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
                  >
                    Create Custom Exercise
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-border">
                {filtered.map((ex) => {
                  const isFav = favIds.has(ex.id);
                  const customRecord = customById.get(ex.id);
                  return (
                    <div
                      key={ex.id}
                      className="exercise-search-row bg-card flex items-center gap-2 px-3.5 py-2.5 hover:bg-surface-elevated/70 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setSelected(ex)}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left touch-target"
                      >
                        <ExerciseArt
                          slug={ex.artSlug}
                          photoDataUrl={customRecord?.photoDataUrl}
                          size={40}
                          animate={false}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground truncate">{ex.name}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {MUSCLE_METADATA[ex.primaryMuscle].label} · {formatEquipment(ex.equipment)}
                          </p>
                        </div>
                      </button>
                      {customRecord ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCustom(customRecord);
                              setCustomSheetOpen(true);
                            }}
                            aria-label={`Edit ${customRecord.name}`}
                            className="touch-target w-8 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCustom(customRecord)}
                            aria-label={`Delete ${customRecord.name}`}
                            className="touch-target w-8 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-coral transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : null}
                      <button
                        type="button"
                        onClick={(e) => void toggleFav(ex.id, e)}
                        aria-label={`${isFav ? 'Unfavorite' : 'Favorite'} ${ex.name}`}
                        aria-pressed={isFav}
                        className="touch-target w-8 h-8 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-amber transition-colors shrink-0"
                      >
                        <Star className={`w-4 h-4 ${isFav ? 'fill-amber text-amber' : ''}`} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Create / Edit Custom Exercise Modal */}
      <CustomExerciseSheet
        open={customSheetOpen}
        initialExercise={editingCustom}
        onSaved={(saved) => {
          setCustomSheetOpen(false);
          setEditingCustom(null);
          setView('custom');
          if (selected?.id === saved.id) setSelected(saved);
        }}
        onClose={() => {
          setCustomSheetOpen(false);
          setEditingCustom(null);
        }}
      />

      {/* Delete Custom Exercise Confirmation */}
      {confirmDeleteCustom ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete custom exercise"
          className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--surface-scrim)]"
          onClick={() => setConfirmDeleteCustom(null)}
        >
          <div
            ref={confirmDeleteRef}
            tabIndex={-1}
            className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-sm rounded-xl p-5 overflow-y-auto overscroll-contain space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 className="text-base font-bold text-foreground">
                Delete &ldquo;{confirmDeleteCustom.name}&rdquo;?
              </h2>
              <p className="text-xs text-muted-foreground">
                Past workout logs keep the exercise name and history safely.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCustom(null)}
                className="touch-target h-9 px-3.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground"
              >
                Cancel
              </button>
              <button
                type="button"
                aria-label="Confirm delete"
                onClick={() => void handleDeleteCustom(confirmDeleteCustom)}
                className="touch-target h-9 px-4 rounded-lg bg-coral/15 border border-coral/35 text-xs font-semibold text-coral hover:bg-coral/25"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Gym Profiles Modal */}
      <GymProfileSheet open={gymSheetOpen} onClose={() => setGymSheetOpen(false)} />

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
        onEditCustom={
          selected && customById.has(selected.id)
            ? () => {
                const rec = customById.get(selected.id);
                if (!rec) return;
                setSelected(null);
                setEditingCustom(rec);
                setCustomSheetOpen(true);
              }
            : undefined
        }
        onDeleteCustom={
          selected && customById.has(selected.id)
            ? () => {
                const rec = customById.get(selected.id);
                if (!rec) return;
                setSelected(null);
                setConfirmDeleteCustom(rec);
              }
            : undefined
        }
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
