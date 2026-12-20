'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Plus, Search, Star, X } from 'lucide-react';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import { db, generateId } from '@/lib/db/openlyft-db';
import { hasConfiguredGymEquipment, isExerciseAvailableInGym } from '@/lib/equipment/gym-filter';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { filterAndRankExercises } from '@/lib/exercises/catalog-search';
import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { ExerciseArt } from '@/components/exercises/exercise-art';
import { formatEquipment } from '@/lib/exercises/format';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import {
  MUSCLES_21,
  type CatalogExercise,
  type CustomExercise,
  type EquipmentKind,
  type MuscleSlug,
} from '@/types/exercise';

const EQUIPMENT_OPTIONS: readonly EquipmentKind[] = [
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

export interface ExercisePickerSheetProps {
  open: boolean;
  title?: string;
  catalog?: CatalogExercise[];
  initialMuscleFilter?: MuscleSlug | null;
  multiSelect?: boolean;
  alreadyAddedIds?: ReadonlySet<string>;
  zIndexClass?: string;
  onSelect: (exercise: CatalogExercise) => void;
  onSelectMany?: (exercises: CatalogExercise[]) => void;
  onClose: () => void;
}

export function ExercisePickerSheet(props: ExercisePickerSheetProps) {
  return (
    <AnimatePresence>
      {props.open ? (
        <ExercisePickerSheetInner
          key={`${props.title ?? ''}-${props.initialMuscleFilter ?? ''}`}
          {...props}
        />
      ) : null}
    </AnimatePresence>
  );
}

function ExercisePickerSheetInner({
  open,
  title = 'Choose Exercise',
  catalog: providedCatalog,
  initialMuscleFilter = null,
  multiSelect = false,
  alreadyAddedIds,
  zIndexClass = 'z-50',
  onSelect,
  onSelectMany,
  onClose,
}: ExercisePickerSheetProps) {
  const [loadedCatalog, setLoadedCatalog] = useState<CatalogExercise[]>([]);
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleSlug | ''>(initialMuscleFilter ?? '');
  const [equipmentFilter, setEquipmentFilter] = useState<EquipmentKind | ''>('');
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [usedOnly, setUsedOnly] = useState(false);
  const [showAllOutsideGym, setShowAllOutsideGym] = useState(false);
  const [selectedList, setSelectedList] = useState<CatalogExercise[]>([]);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState<MuscleSlug>('chest');
  const [customEquip, setCustomEquip] = useState<EquipmentKind>('dumbbell');

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const gymProfiles = useLiveQuery(() => db.gymProfiles.toArray(), [], []);
  const customExercises = useLiveQuery(() => db.customExercises.toArray(), [], []);
  const configs = useLiveQuery(() => db.exerciseConfigs.toArray(), [], []);
  const workouts = useLiveQuery(() => db.workouts.toArray(), [], []);

  useEffect(() => {
    if (providedCatalog || !open) return;
    let cancelled = false;
    void loadExerciseCatalog().then((items) => {
      if (!cancelled) setLoadedCatalog(items);
    });
    return () => {
      cancelled = true;
    };
  }, [open, providedCatalog]);

  const dialogRef = useDialogA11y(open, onClose);

  const favIds = useMemo(() => {
    const set = new Set<string>();
    for (const cfg of configs ?? []) {
      if (cfg.favourite) set.add(cfg.id);
    }
    return set;
  }, [configs]);

  const usedIds = useMemo(() => {
    const set = new Set<string>();
    for (const w of workouts ?? []) {
      for (const ex of w.exercises) set.add(ex.exerciseId);
    }
    return set;
  }, [workouts]);

  const activeGym = useMemo(
    () => (gymProfiles ?? []).find((g) => g.id === settings?.activeGymId) ?? null,
    [gymProfiles, settings?.activeGymId],
  );
  const gymFilterEligible = hasConfiguredGymEquipment(activeGym);
  const applyGymFilter = gymFilterEligible && !showAllOutsideGym;

  const customById = useMemo(() => {
    const map = new Map<string, CustomExercise>();
    for (const c of customExercises ?? []) map.set(c.id, c);
    return map;
  }, [customExercises]);

  const selectedIds = useMemo(() => new Set(selectedList.map((e) => e.id)), [selectedList]);

  const combined = useMemo<CatalogExercise[]>(() => {
    const map = new Map<string, CatalogExercise>();
    for (const ex of providedCatalog ?? loadedCatalog) map.set(ex.id, ex);
    for (const c of customExercises ?? []) map.set(c.id, c);
    return Array.from(map.values());
  }, [providedCatalog, loadedCatalog, customExercises]);

  const filteredResults = useMemo(() => {
    const pool = applyGymFilter
      ? combined.filter((ex) => customById.has(ex.id) || isExerciseAvailableInGym(ex, activeGym))
      : combined;
    const ranked = filterAndRankExercises(pool, query, {
      muscle: muscleFilter || undefined,
      equipment: equipmentFilter || undefined,
      favouritesOnly,
      favIds,
      usedIds,
    });
    return usedOnly ? ranked.filter((ex) => usedIds.has(ex.id)) : ranked;
  }, [
    combined,
    applyGymFilter,
    customById,
    activeGym,
    query,
    muscleFilter,
    equipmentFilter,
    favouritesOnly,
    usedOnly,
    favIds,
    usedIds,
  ]);

  const customResults = useMemo(
    () => filteredResults.filter((ex) => customById.has(ex.id)),
    [filteredResults, customById],
  );
  const libraryResults = useMemo(
    () => filteredResults.filter((ex) => !customById.has(ex.id)).slice(0, 120),
    [filteredResults, customById],
  );
  const results = useMemo(
    () => [...customResults, ...libraryResults],
    [customResults, libraryResults],
  );

  const toggleMultiSelection = (ex: CatalogExercise) => {
    setSelectedList((prev) =>
      prev.some((item) => item.id === ex.id)
        ? prev.filter((item) => item.id !== ex.id)
        : [...prev, ex],
    );
  };

  const toggleFavourite = async (exerciseId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const existing = await db.exerciseConfigs.get(exerciseId);
    await db.exerciseConfigs.put({
      ...(existing ?? { id: exerciseId }),
      id: exerciseId,
      favourite: !existing?.favourite,
      updatedAt: Date.now(),
    });
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    const now = Date.now();
    const baseSlug = `custom-${trimmed
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || generateId('ex')}`;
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
    if (multiSelect) {
      setSelectedList((prev) => [...prev, record]);
    } else {
      onSelect(record);
    }
  };

  const skipMotion = isTestEnvironment();

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      variants={OVERLAY_BACKDROP_VARIANTS}
      initial={skipMotion ? false : 'hidden'}
      animate="visible"
      exit={skipMotion ? undefined : 'hidden'}
      className={`modal-viewport-overlay fixed inset-0 ${zIndexClass} flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--surface-scrim)]`}
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        variants={SHEET_PANEL_VARIANTS}
        initial={skipMotion ? false : 'hidden'}
        animate="visible"
        exit={skipMotion ? undefined : 'hidden'}
        className="surface-elevated-sheet modal-viewport-sheet w-full sm:max-w-xl max-h-[88dvh] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-border">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="touch-target px-3 py-1.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Custom</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close exercise picker"
              className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {showCustomForm ? (
          <form onSubmit={handleCreateCustom} className="p-4 space-y-3 border-b border-border bg-surface-sub">
            <div className="space-y-1">
              <label htmlFor="custom-ex-name" className="text-xs font-medium text-muted-foreground">
                Exercise Name
              </label>
              <input
                id="custom-ex-name"
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g. Single-Arm Cable Pullover"
                className="liquid-input-well w-full px-3 py-2 rounded-lg text-sm text-foreground"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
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
                {EQUIPMENT_OPTIONS.map((eq) => (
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
                className="touch-target px-3.5 py-2 rounded-lg liquid-pill-glass text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="touch-target px-4 py-2 rounded-lg liquid-pill-primary text-xs font-semibold"
              >
                Create &amp; Add
              </button>
            </div>
          </form>
        ) : null}

        <div className="p-4 space-y-2.5 border-b border-border">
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
              aria-label="Search exercises"
              className="liquid-input-well w-full pl-10 pr-4 py-2 rounded-lg text-sm text-foreground"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {gymFilterEligible && activeGym ? (
              <button
                type="button"
                onClick={() => setShowAllOutsideGym((v) => !v)}
                className="touch-target h-8 px-2.5 rounded-lg bg-surface-sub border border-border text-[11px] font-semibold text-cobalt hover:border-border-focus"
              >
                {applyGymFilter ? `Gym: ${activeGym.name} · Show all` : `Filter: ${activeGym.name}`}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setFavouritesOnly((v) => !v)}
              aria-pressed={favouritesOnly}
              className={`touch-target h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center transition-colors ${
                favouritesOnly ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
              }`}
            >
              Favorites
            </button>
            <button
              type="button"
              onClick={() => setUsedOnly((v) => !v)}
              aria-pressed={usedOnly}
              className={`touch-target h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center transition-colors ${
                usedOnly ? 'liquid-pill-primary' : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
              }`}
            >
              Already Used
            </button>
            <select
              aria-label="Filter by muscle"
              value={muscleFilter}
              onChange={(e) => setMuscleFilter(e.target.value as MuscleSlug | '')}
              className="liquid-input-well px-3 py-1.5 rounded-lg text-xs font-medium text-foreground cursor-pointer"
            >
              <option value="">All Muscles</option>
              {MUSCLES_21.map((m) => (
                <option key={m} value={m}>
                  {MUSCLE_METADATA[m].label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by equipment"
              value={equipmentFilter}
              onChange={(e) => setEquipmentFilter(e.target.value as EquipmentKind | '')}
              className="liquid-input-well px-3 py-1.5 rounded-lg text-xs font-medium text-foreground cursor-pointer"
            >
              <option value="">All Equipment</option>
              {EQUIPMENT_OPTIONS.map((eq) => (
                <option key={eq} value={eq}>
                  {formatEquipment(eq)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-2">
          {results.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No matching exercises. Try clearing filters or create a custom exercise.
            </p>
          ) : (
            <>
              {customResults.length > 0 ? (
                <div className="space-y-0.5">
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    My Custom Exercises ({customResults.length})
                  </p>
                  <div className="divide-y divide-border">
                    {customResults.map((ex) => {
                      const isFav = favIds.has(ex.id);
                      const checked = selectedIds.has(ex.id);
                      const inRoutine = alreadyAddedIds?.has(ex.id);
                      const customRec = customById.get(ex.id);
                      return (
                        <div
                          key={ex.id}
                          className={`exercise-search-row flex items-center gap-2 px-2 py-2 rounded-lg transition-colors ${
                            multiSelect && checked ? 'bg-cobalt/10' : 'hover:bg-surface-elevated'
                          }`}
                        >
                          <button
                            type="button"
                            role={multiSelect ? 'checkbox' : undefined}
                            aria-checked={multiSelect ? checked : undefined}
                            aria-label={ex.name}
                            onClick={() => (multiSelect ? toggleMultiSelection(ex) : onSelect(ex))}
                            className="flex-1 min-w-0 flex items-center gap-3 text-left touch-target"
                          >
                            {multiSelect ? (
                              <span
                                className={`w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 ${
                                  checked
                                    ? 'bg-cobalt border-cobalt text-primary-foreground'
                                    : 'border-border bg-surface-sub'
                                }`}
                              >
                                {checked ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : null}
                              </span>
                            ) : null}
                            <ExerciseArt
                              slug={ex.artSlug}
                              photoDataUrl={customRec?.photoDataUrl}
                              size={40}
                              animate={false}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">{ex.name}</p>
                                <span className="px-1.5 py-0.5 rounded bg-cobalt/15 text-[10px] font-semibold text-cobalt shrink-0">
                                  Custom
                                </span>
                                {inRoutine ? (
                                  <span className="px-1.5 py-0.5 rounded bg-surface-sub border border-border text-[10px] font-medium text-muted-foreground shrink-0">
                                    In routine
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-xs text-muted-foreground truncate">
                                {MUSCLE_METADATA[ex.primaryMuscle].label} · {formatEquipment(ex.equipment)}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => void toggleFavourite(ex.id, e)}
                            aria-label={`${isFav ? 'Unfavorite' : 'Favorite'} ${ex.name}`}
                            aria-pressed={isFav}
                            className="touch-target w-9 h-9 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-amber"
                          >
                            <Star
                              className={`w-4 h-4 ${isFav ? 'fill-amber text-amber' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="divide-y divide-border">
                {libraryResults.map((ex) => {
                  const isFav = favIds.has(ex.id);
                  const checked = selectedIds.has(ex.id);
                  const inRoutine = alreadyAddedIds?.has(ex.id);
                  return (
                    <div
                      key={ex.id}
                      className={`exercise-search-row flex items-center gap-2 px-2 py-2 rounded-lg transition-colors ${
                        multiSelect && checked ? 'bg-cobalt/10' : 'hover:bg-surface-elevated'
                      }`}
                    >
                      <button
                        type="button"
                        role={multiSelect ? 'checkbox' : undefined}
                        aria-checked={multiSelect ? checked : undefined}
                        aria-label={ex.name}
                        onClick={() => (multiSelect ? toggleMultiSelection(ex) : onSelect(ex))}
                        className="flex-1 min-w-0 flex items-center gap-3 text-left touch-target"
                      >
                        {multiSelect ? (
                          <span
                            className={`w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-cobalt border-cobalt text-primary-foreground'
                                : 'border-border bg-surface-sub'
                            }`}
                          >
                            {checked ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : null}
                          </span>
                        ) : null}
                        <ExerciseArt slug={ex.artSlug} size={40} animate={false} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm font-medium text-foreground truncate">{ex.name}</p>
                            {inRoutine ? (
                              <span className="px-1.5 py-0.5 rounded bg-surface-sub border border-border text-[10px] font-medium text-muted-foreground shrink-0">
                                In routine
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {MUSCLE_METADATA[ex.primaryMuscle].label} · {formatEquipment(ex.equipment)}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => void toggleFavourite(ex.id, e)}
                        aria-label={`${isFav ? 'Unfavorite' : 'Favorite'} ${ex.name}`}
                        aria-pressed={isFav}
                        className="touch-target w-9 h-9 rounded-lg inline-flex items-center justify-center text-muted-foreground hover:text-amber"
                      >
                        <Star
                          className={`w-4 h-4 ${isFav ? 'fill-amber text-amber' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {multiSelect ? (
          <div className="px-4 py-3 border-t border-border bg-background/80 flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              disabled={selectedList.length === 0}
              onClick={() => setSelectedList([])}
              className="touch-target h-9 px-3 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={selectedList.length === 0}
              onClick={() => {
                if (selectedList.length === 0) return;
                if (onSelectMany) {
                  onSelectMany(selectedList);
                } else {
                  selectedList.forEach((ex) => onSelect(ex));
                }
              }}
              className="touch-target h-9 px-4 rounded-lg liquid-pill-primary text-xs font-semibold disabled:opacity-40"
            >
              Add {selectedList.length} {selectedList.length === 1 ? 'Exercise' : 'Exercises'}
            </button>
          </div>
        ) : null}
      </motion.div>
    </motion.div>
  );
}
