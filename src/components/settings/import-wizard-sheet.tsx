'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, ChevronUp, Columns3, FileUp, Search, X } from 'lucide-react';
import {
  OVERLAY_BACKDROP_VARIANTS,
  SHEET_PANEL_VARIANTS,
  isTestEnvironment,
} from '@/lib/motion';
import { db } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import {
  parseWithColumnMapping,
  saveColumnPreset,
} from '@/lib/import/column-mapper';
import { commitImportPreview, inspectImportInput } from '@/lib/import/commit-import';
import { commitRoutineImport } from '@/lib/import/routine-import';
import type {
  ColumnMapping,
  ColumnMappingRequest,
  ExerciseMatchCandidate,
  ImportPreview,
  RoutineImportPreview,
} from '@/lib/import/types';
import type { CatalogExercise, CustomExercise } from '@/types/exercise';

export interface ImportWizardSheetProps {
  open: boolean;
  onClose: () => void;
}

const FORMAT_LABELS: Record<string, string> = {
  'hevy-csv': 'Hevy CSV',
  'hevy-text': 'Hevy Workout Text',
  'strong-csv': 'Strong CSV',
  'fitnotes-csv': 'FitNotes CSV',
  'fitnotes-sqlite': 'FitNotes SQLite (.fitnotes)',
  'opengym-json': 'openGym JSON',
  'gymmane-json': 'GymMane JSON',
  'jefit-csv': 'JEFIT CSV',
  'repcount-csv': 'RepCount CSV',
  'alpha-progression-csv': 'Alpha Progression CSV',
  'strengthlog-csv': 'StrengthLog CSV',
  'lyfta-csv': 'Lyfta CSV',
  'openlyft-csv': 'OpenLyft CSV',
  'mapped-csv': 'Custom Mapped CSV/TSV',
  'openlyft-routines': 'OpenLyft Routines JSON',
  'hevy-routine-text': 'Shareable Routine Text',
  'generic-csv': 'Generic Workout CSV',
};

const OPTIONAL_COLUMN_FIELDS: ReadonlyArray<{
  key: keyof Omit<ColumnMapping, 'defaultWeightUnit'>;
  label: string;
}> = [
  { key: 'workoutName', label: 'Workout Name' },
  { key: 'startTime', label: 'Start Time' },
  { key: 'endTime', label: 'End Time' },
  { key: 'duration', label: 'Duration / Seconds' },
  { key: 'distance', label: 'Distance' },
  { key: 'setOrder', label: 'Set Order / Index' },
  { key: 'setType', label: 'Set Type (Warmup / Drop / Fail)' },
  { key: 'weightUnit', label: 'Weight Unit Column' },
  { key: 'rpe', label: 'RPE' },
  { key: 'rir', label: 'RIR' },
  { key: 'notes', label: 'Notes / Comment' },
  { key: 'supersetId', label: 'Superset ID' },
  { key: 'category', label: 'Category / Muscle Group' },
];

export function ImportWizardSheet({ open, onClose }: ImportWizardSheetProps) {
  return (
    <AnimatePresence>
      {open ? <ImportWizardSheetInner key="import-wizard-open" onClose={onClose} /> : null}
    </AnimatePresence>
  );
}

function escapeSampleCell(cell: string, delimiter: string): string {
  if (cell.includes(delimiter) || cell.includes('"') || cell.includes('\n') || cell.includes('\r')) {
    return `"${cell.replace(/"/g, '""')}"`;
  }
  return cell;
}

function ImportWizardSheetInner({ onClose }: { onClose: () => void }) {
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [routinePreview, setRoutinePreview] = useState<RoutineImportPreview | null>(null);
  const [columnRequest, setColumnRequest] = useState<ColumnMappingRequest | null>(null);
  const [colMap, setColMap] = useState<ColumnMapping>({
    date: '',
    exercise: '',
    defaultWeightUnit: 'kg',
  });
  const [showOptionalCols, setShowOptionalCols] = useState(false);
  const [savePresetChecked, setSavePresetChecked] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [mappings, setMappings] = useState<Record<string, string | 'custom'>>({});
  const [explicitOverrides, setExplicitOverrides] = useState<Record<string, string | 'custom'>>({});
  const [exerciseFilter, setExerciseFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const dialogRef = useDialogA11y(true, onClose);

  const filteredOptions = useMemo(() => {
    const q = exerciseFilter.trim().toLowerCase();
    const combined: Array<{ id: string; name: string; isCustom?: boolean }> = [
      ...customExercises.map((c) => ({ id: c.id, name: `${c.name} (Custom)`, isCustom: true })),
      ...catalog.map((c) => ({ id: c.id, name: c.name })),
    ];
    if (!q) return combined;
    return combined.filter((ex) => ex.name.toLowerCase().includes(q));
  }, [catalog, customExercises, exerciseFilter]);

  const mappedSamplePreview = useMemo(() => {
    if (!columnRequest) return [];
    const hasCore =
      Boolean(colMap.date) &&
      Boolean(colMap.exercise) &&
      Boolean(colMap.weight || colMap.reps || colMap.duration || colMap.distance);
    if (!hasCore) return [];
    try {
      const sampleSnippet = [
        columnRequest.headers
          .map((h) => escapeSampleCell(h, columnRequest.delimiter))
          .join(columnRequest.delimiter),
        ...columnRequest.sampleRows
          .slice(0, 3)
          .map((row) =>
            row
              .map((cell) => escapeSampleCell(cell, columnRequest.delimiter))
              .join(columnRequest.delimiter),
          ),
      ].join('\n');
      const parsed = parseWithColumnMapping(sampleSnippet, columnRequest.delimiter, colMap);
      const rows: Array<{
        date: string;
        exercise: string;
        weightKg: number | null;
        reps: number | null;
        durationSec: number | null;
        distanceM: number | null;
        type: string;
      }> = [];
      for (const w of parsed.workouts) {
        for (const ex of w.exercises) {
          for (const s of ex.sets) {
            rows.push({
              date: w.date,
              exercise: ex.sourceName,
              weightKg: s.weightKg ?? null,
              reps: s.reps ?? null,
              durationSec: s.durationSec ?? null,
              distanceM: s.distanceM ?? null,
              type: s.phase === 'warmup' ? 'warmup' : s.type,
            });
            if (rows.length >= 3) return rows;
          }
        }
      }
      return rows;
    } catch {
      return [];
    }
  }, [columnRequest, colMap]);

  async function loadAllExercises(): Promise<{ cat: CatalogExercise[]; customs: CustomExercise[] }> {
    const [cat, customs] = await Promise.all([
      catalog.length > 0 ? Promise.resolve(catalog) : loadExerciseCatalog(),
      db.customExercises.toArray(),
    ]);
    if (catalog.length === 0) setCatalog(cat);
    setCustomExercises(customs);
    return { cat, customs };
  }

  function seedExerciseMappings(matches: ExerciseMatchCandidate[]) {
    const initialMappings: Record<string, string | 'custom'> = {};
    for (const m of matches) {
      initialMappings[m.sourceKey] = m.matchedExerciseId ?? 'custom';
    }
    setMappings(initialMappings);
    setExplicitOverrides({});
    setExerciseFilter('');
  }

  function enterExercisePreview(nextPreview: ImportPreview, keepColumnRequest = false) {
    seedExerciseMappings(nextPreview.exerciseMatches);
    if (!keepColumnRequest) setColumnRequest(null);
    setRoutinePreview(null);
    setPreview(nextPreview);
  }

  function enterRoutinePreview(nextRoutinePreview: RoutineImportPreview) {
    seedExerciseMappings(nextRoutinePreview.exerciseMatches);
    setColumnRequest(null);
    setPreview(null);
    setRoutinePreview(nextRoutinePreview);
  }

  async function runParse(input: { fileName: string; text?: string; bytes?: Uint8Array }) {
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const { cat, customs } = await loadAllExercises();
      const inspected = inspectImportInput(input, cat, customs);
      if (inspected.kind === 'needs-column-mapping') {
        const req = inspected.request;
        setColumnRequest(req);
        setColMap({
          date: req.suggestedMapping.date ?? '',
          exercise: req.suggestedMapping.exercise ?? '',
          weight: req.suggestedMapping.weight,
          reps: req.suggestedMapping.reps,
          duration: req.suggestedMapping.duration,
          distance: req.suggestedMapping.distance,
          workoutName: req.suggestedMapping.workoutName,
          startTime: req.suggestedMapping.startTime,
          endTime: req.suggestedMapping.endTime,
          setOrder: req.suggestedMapping.setOrder,
          setType: req.suggestedMapping.setType,
          weightUnit: req.suggestedMapping.weightUnit,
          defaultWeightUnit: req.suggestedMapping.defaultWeightUnit ?? 'kg',
          rpe: req.suggestedMapping.rpe,
          rir: req.suggestedMapping.rir,
          notes: req.suggestedMapping.notes,
          supersetId: req.suggestedMapping.supersetId,
          category: req.suggestedMapping.category,
        });
        setShowOptionalCols(false);
        setSavePresetChecked(false);
        setPresetName(req.matchedPresetName ?? req.fileName.replace(/\.[^.]+$/, ''));
        setPreview(null);
        setRoutinePreview(null);
        return;
      }
      if (inspected.kind === 'workout') {
        enterExercisePreview(inspected.preview);
        return;
      }
      enterRoutinePreview(inspected.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse file.');
      setPreview(null);
      setRoutinePreview(null);
      setColumnRequest(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmColumnMapping() {
    if (!columnRequest) return;
    if (savePresetChecked && !presetName.trim()) {
      setError('Enter a name for the preset or uncheck "Save mapping preset".');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (savePresetChecked && presetName.trim()) {
        saveColumnPreset(presetName.trim(), columnRequest.headers, colMap);
      }
      const { cat, customs } = await loadAllExercises();
      const inspected = inspectImportInput(
        { fileName: columnRequest.fileName, text: columnRequest.rawText },
        cat,
        customs,
        colMap,
      );
      if (inspected.kind === 'workout') {
        enterExercisePreview(inspected.preview, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid column mapping.');
    } finally {
      setBusy(false);
    }
  }

  const updateColField = (
    key: keyof Omit<ColumnMapping, 'defaultWeightUnit'>,
    value: string,
  ) => {
    setColMap((prev) => ({
      ...prev,
      [key]: value || undefined,
    }));
  };

  const canContinueColumnMapping =
    Boolean(colMap.date) &&
    Boolean(colMap.exercise) &&
    Boolean(colMap.weight || colMap.reps || colMap.duration || colMap.distance) &&
    (!savePresetChecked || presetName.trim().length > 0);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      await runParse({ fileName: file.name, bytes });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read selected file.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleParsePaste() {
    if (!pasteText.trim()) return;
    await runParse({ fileName: 'pasted.txt', text: pasteText });
  }

  async function handleCommit() {
    if (routinePreview) {
      setBusy(true);
      setError(null);
      try {
        const res = await commitRoutineImport(routinePreview, explicitOverrides, catalog);
        setSummary(
          `Imported ${res.importedRoutines} routine(s) (${res.mergedFolders} folder(s) merged, ${res.createdFolders} created).`,
        );
        setRoutinePreview(null);
        setPasteText('');
        setExplicitOverrides({});
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to commit routine import.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await commitImportPreview(preview, explicitOverrides, catalog);
      setSummary(
        `Imported ${res.importedWorkouts} workouts (${res.skippedDuplicates} duplicates skipped), created ${res.createdCustomExercises} custom exercises, imported ${res.importedWeights} weigh-ins.`,
      );
      setPreview(null);
      setColumnRequest(null);
      setPasteText('');
      setExplicitOverrides({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit import.');
    } finally {
      setBusy(false);
    }
  }

  const activeMatches = preview?.exerciseMatches ?? routinePreview?.exerciseMatches ?? null;
  const nothingToImport = routinePreview
    ? routinePreview.routines.length === 0
    : preview
      ? preview.workouts.length === 0 && preview.weights.length === 0
      : false;
  const activeFormatKey = preview ? preview.format : routinePreview?.format;
  const activeFormatLabel = activeFormatKey
    ? (FORMAT_LABELS[activeFormatKey] ?? activeFormatKey)
    : '';

  const skipMotion = isTestEnvironment();

  return (
    <motion.div
      variants={OVERLAY_BACKDROP_VARIANTS}
      initial={skipMotion ? false : 'hidden'}
      animate="visible"
      exit={skipMotion ? undefined : 'hidden'}
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--surface-scrim)] p-3"
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-wizard-title"
        variants={SHEET_PANEL_VARIANTS}
        initial={skipMotion ? false : 'hidden'}
        animate="visible"
        exit={skipMotion ? undefined : 'hidden'}
        onClick={(e) => e.stopPropagation()}
        className="modal-viewport-sheet surface-elevated-sheet w-full max-w-xl max-h-[88vh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-cobalt" aria-hidden="true" />
            <h2 id="import-wizard-title" className="text-base font-semibold text-foreground">
              Import Workouts &amp; Routines
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import wizard"
            className="touch-target w-9 h-9 rounded-lg liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-muted-foreground">
          Supports Hevy, Strong, FitNotes (CSV &amp; <code>.fitnotes</code> SQLite), JEFIT,
          RepCount, Alpha Progression, StrengthLog, Lyfta, openGym, GymMane, OpenLyft CSV,
          OpenLyft Routines JSON, shareable routine text, and any custom CSV/TSV via column
          mapping. Nothing is saved until you confirm.
        </p>

        {!preview && !routinePreview && !columnRequest ? (
          <div className="space-y-3">
            <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-focus/60 p-6 cursor-pointer hover:bg-surface-sub transition-colors focus-within:ring-2 focus-within:ring-cobalt">
              <FileUp className="h-6 w-6 text-cobalt" aria-hidden="true" />
              <span className="text-xs font-medium text-foreground">Choose CSV, TSV, JSON, or .fitnotes / .db file</span>
              <input
                type="file"
                accept=".csv,.tsv,.json,.fitnotes,.db,.sqlite,.txt"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <div className="space-y-2">
              <textarea
                rows={4}
                aria-label="Paste workout text or CSV"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Or paste a copied Hevy workout text, routine template, or CSV/TSV snippet here…"
                className="liquid-input-well w-full rounded-lg p-3 text-xs text-foreground"
              />
              <button
                type="button"
                disabled={busy || !pasteText.trim()}
                onClick={handleParsePaste}
                className="touch-target rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-45"
              >
                {busy ? 'Analyzing…' : 'Preview Pasted Text'}
              </button>
            </div>
          </div>
        ) : columnRequest && !preview && !routinePreview ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface-sub/60 p-3 text-xs space-y-1">
              <div className="font-semibold text-foreground inline-flex items-center gap-1.5">
                <Columns3 className="h-3.5 w-3.5 text-cobalt" aria-hidden="true" />
                <span>Map Columns ({columnRequest.fileName})</span>
              </div>
              <div className="text-muted-foreground">
                Detected delimiter:{' '}
                <code>{columnRequest.delimiter === '\t' ? 'TAB' : columnRequest.delimiter}</code> ·{' '}
                {columnRequest.headers.length} columns
              </div>
              {columnRequest.matchedPresetName ? (
                <div className="text-emerald font-medium">
                  Auto-applied saved preset: {columnRequest.matchedPresetName}
                </div>
              ) : null}
            </div>

            <fieldset className="space-y-2.5">
              <legend className="text-xs font-semibold text-foreground">Required Fields</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    ['date', 'Date *'],
                    ['exercise', 'Exercise *'],
                    ['weight', 'Weight'],
                    ['reps', 'Reps'],
                  ] as const
                ).map(([fieldKey, label]) => (
                  <label key={fieldKey} className="space-y-1">
                    <span className="text-muted-foreground">{label}</span>
                    <select
                      aria-label={`Column for ${label.replace(' *', '')}`}
                      value={colMap[fieldKey] ?? ''}
                      onChange={(e) => updateColField(fieldKey, e.target.value)}
                      className="liquid-input-well w-full rounded-xl px-2.5 py-2 text-xs text-foreground"
                    >
                      <option value="">— Not mapped —</option>
                      {columnRequest.headers.map((h, idx) => (
                        <option key={`${idx}-${h}`} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                <span className="text-muted-foreground">Default weight unit</span>
                <div role="group" aria-label="Default import weight unit" className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5">
                  {(['kg', 'lb'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      aria-pressed={colMap.defaultWeightUnit === u}
                      onClick={() => setColMap((prev) => ({ ...prev, defaultWeightUnit: u }))}
                      className={`touch-target px-3 py-1 rounded-md text-xs font-semibold uppercase ${
                        colMap.defaultWeightUnit === u ? 'bg-surface-elevated text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            </fieldset>

            <div className="space-y-2">
              <button
                type="button"
                aria-expanded={showOptionalCols}
                onClick={() => setShowOptionalCols((v) => !v)}
                className="touch-target inline-flex items-center gap-1.5 text-xs font-medium text-cobalt hover:underline"
              >
                {showOptionalCols ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{showOptionalCols ? 'Hide optional columns' : 'Map optional columns (RPE, RIR, notes, set type…)'}</span>
              </button>

              {showOptionalCols ? (
                <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
                  <legend className="sr-only">Optional Fields</legend>
                  {OPTIONAL_COLUMN_FIELDS.map(({ key, label }) => (
                    <label key={key} className="space-y-1">
                      <span className="text-muted-foreground">{label}</span>
                      <select
                        aria-label={`Column for ${label}`}
                        value={colMap[key] ?? ''}
                        onChange={(e) => updateColField(key, e.target.value)}
                        className="liquid-input-well w-full rounded-xl px-2.5 py-2 text-xs text-foreground"
                      >
                        <option value="">— Not mapped —</option>
                        {columnRequest.headers.map((h, idx) => (
                          <option key={`${idx}-${h}`} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </fieldset>
              ) : null}
            </div>

            {mappedSamplePreview.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Parsed Preview (first {mappedSamplePreview.length} rows)
                </p>
                <div className="overflow-x-auto rounded-xl border border-border/50">
                  <table className="w-full text-left text-[11px] tabular-nums">
                    <thead className="bg-surface-sub/60 text-muted-foreground">
                      <tr>
                        <th className="px-2.5 py-1.5">Date</th>
                        <th className="px-2.5 py-1.5">Exercise</th>
                        <th className="px-2.5 py-1.5">Weight (kg)</th>
                        <th className="px-2.5 py-1.5">Reps</th>
                        <th className="px-2.5 py-1.5">Dur / Dist</th>
                        <th className="px-2.5 py-1.5">Type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/40">
                      {mappedSamplePreview.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-1.5 text-muted-foreground">{row.date}</td>
                          <td className="px-2.5 py-1.5 font-medium text-foreground">{row.exercise}</td>
                          <td className="px-2.5 py-1.5">{row.weightKg ?? '—'}</td>
                          <td className="px-2.5 py-1.5">{row.reps ?? '—'}</td>
                          <td className="px-2.5 py-1.5 text-muted-foreground">
                            {[
                              row.durationSec ? `${row.durationSec}s` : null,
                              row.distanceM ? `${row.distanceM}m` : null,
                            ]
                              .filter(Boolean)
                              .join(' / ') || '—'}
                          </td>
                          <td className="px-2.5 py-1.5 capitalize text-muted-foreground">{row.type}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : canContinueColumnMapping ? (
              <p className="text-xs text-amber">
                No sample rows parsed yet — verify that your Date and Exercise columns are mapped accurately.
              </p>
            ) : null}

            <div className="rounded-xl border border-border bg-surface-sub p-3 space-y-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savePresetChecked}
                  onChange={(e) => setSavePresetChecked(e.target.checked)}
                />
                <span className="font-medium text-foreground">Save mapping preset for future imports</span>
              </label>
              {savePresetChecked ? (
                <div className="space-y-1">
                  <input
                    type="text"
                    aria-label="Preset name"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Preset name (e.g. My Gym App)"
                    className="liquid-input-well w-full rounded-xl px-3 py-1.5 text-xs text-foreground"
                  />
                  {!presetName.trim() ? (
                    <p className="text-[11px] text-destructive">Enter a preset name to save.</p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setColumnRequest(null);
                  setError(null);
                }}
                className="touch-target rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-medium text-foreground"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy || !canContinueColumnMapping}
                onClick={handleConfirmColumnMapping}
                className="touch-target rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-45"
              >
                Continue to Exercise Mapping
              </button>
            </div>
          </div>
        ) : activeMatches ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-surface-sub/60 p-3 text-xs space-y-1">
              <div className="font-semibold text-foreground">
                Detected format: {activeFormatLabel}
              </div>
              {preview ? (
                <div className="text-muted-foreground">
                  {preview.workouts.length} workout(s) · {preview.weights.length} weigh-in(s) ·{' '}
                  {preview.matchedCount} matched / {preview.unmatchedCount} unmatched exercises
                </div>
              ) : routinePreview ? (
                <div className="text-muted-foreground">
                  {routinePreview.routines.length} routine(s) · {routinePreview.folders.length}{' '}
                  folder(s) · {routinePreview.exerciseMatches.length} exercise(s)
                </div>
              ) : null}
            </div>

            {preview && preview.warnings.length > 0 ? (
              <div
                role="alert"
                className="rounded-xl border border-amber/40 bg-amber/10 p-3 text-xs text-amber space-y-1"
              >
                {preview.warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            ) : null}

            {nothingToImport ? (
              <div
                role="alert"
                className="rounded-xl border border-amber/40 bg-amber/10 p-3 text-xs text-amber"
              >
                No importable rows were found with this mapping. Go back to check your input or column selections.
              </div>
            ) : null}

            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" aria-hidden="true" />
              <input
                type="search"
                aria-label="Filter target exercises"
                value={exerciseFilter}
                onChange={(e) => setExerciseFilter(e.target.value)}
                placeholder={`Filter all ${catalog.length + customExercises.length} exercises…`}
                className="liquid-input-well w-full rounded-xl pl-8 pr-3 py-2 text-xs text-foreground"
              />
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {activeMatches.map((m) => {
                const selectedVal = mappings[m.sourceKey] ?? 'custom';
                const pinnedIds = new Set<string>();
                if (m.matchedExerciseId) pinnedIds.add(m.matchedExerciseId);
                if (selectedVal !== 'custom') pinnedIds.add(selectedVal);

                return (
                  <div
                    key={m.sourceKey}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-border bg-surface-sub p-3 text-xs"
                  >
                    <div>
                      <div className="font-medium text-foreground">{m.sourceName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {m.occurrences}× · {m.confidence}
                      </div>
                    </div>
                    <select
                      aria-label={`Map ${m.sourceName}`}
                      value={selectedVal}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMappings((prev) => ({ ...prev, [m.sourceKey]: val }));
                        setExplicitOverrides((prev) => ({ ...prev, [m.sourceKey]: val }));
                      }}
                      className="liquid-input-well rounded-xl px-2.5 py-1.5 text-xs text-foreground max-w-[240px]"
                    >
                      <option value="custom">+ Create Custom Exercise</option>
                      {m.matchedExerciseId && (
                        <option value={m.matchedExerciseId}>
                          {m.matchedExerciseName ?? m.matchedExerciseId} (Matched)
                        </option>
                      )}
                      {selectedVal !== 'custom' &&
                        selectedVal !== m.matchedExerciseId && (
                          <option value={selectedVal}>
                            {catalog.find((c) => c.id === selectedVal)?.name ??
                              customExercises.find((c) => c.id === selectedVal)?.name ??
                              selectedVal}
                          </option>
                        )}
                      {filteredOptions
                        .filter((ex) => !pinnedIds.has(ex.id))
                        .map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.name}
                          </option>
                        ))}
                    </select>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setRoutinePreview(null);
                  setExerciseFilter('');
                  setError(null);
                }}
                className="touch-target rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-medium text-foreground"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy || nothingToImport}
                onClick={handleCommit}
                className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-45"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {busy
                  ? 'Importing…'
                  : routinePreview
                    ? `Import ${routinePreview.routines.length} Routine(s)`
                    : `Import ${preview?.workouts.length ?? 0} Workout(s)`}
              </button>
            </div>
          </div>
        ) : null}

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        {summary && (
          <p role="status" aria-live="polite" className="text-xs text-cobalt font-medium">
            {summary}
          </p>
        )}
      </motion.div>
    </motion.div>
  );
}
