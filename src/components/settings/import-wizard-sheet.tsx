'use client';

import React, { useMemo, useState } from 'react';
import { Check, FileUp, Search, X } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { useDialogA11y } from '@/lib/a11y/use-dialog-a11y';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { commitImportPreview, detectAndParseImport } from '@/lib/import/commit-import';
import type { ImportPreview } from '@/lib/import/types';
import type { CatalogExercise, CustomExercise } from '@/types/exercise';

export interface ImportWizardSheetProps {
  open: boolean;
  onClose: () => void;
}

export function ImportWizardSheet({ open, onClose }: ImportWizardSheetProps) {
  const [catalog, setCatalog] = useState<CatalogExercise[]>([]);
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mappings, setMappings] = useState<Record<string, string | 'custom'>>({});
  const [explicitOverrides, setExplicitOverrides] = useState<Record<string, string | 'custom'>>({});
  const [exerciseFilter, setExerciseFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const dialogRef = useDialogA11y(open, onClose);

  const filteredOptions = useMemo(() => {
    const q = exerciseFilter.trim().toLowerCase();
    const combined: Array<{ id: string; name: string; isCustom?: boolean }> = [
      ...customExercises.map((c) => ({ id: c.id, name: `${c.name} (Custom)`, isCustom: true })),
      ...catalog.map((c) => ({ id: c.id, name: c.name })),
    ];
    if (!q) return combined;
    return combined.filter((ex) => ex.name.toLowerCase().includes(q));
  }, [catalog, customExercises, exerciseFilter]);

  if (!open) return null;

  async function loadAllExercises(): Promise<{ cat: CatalogExercise[]; customs: CustomExercise[] }> {
    const [cat, customs] = await Promise.all([
      catalog.length > 0 ? Promise.resolve(catalog) : loadExerciseCatalog(),
      db.customExercises.toArray(),
    ]);
    if (catalog.length === 0) setCatalog(cat);
    setCustomExercises(customs);
    return { cat, customs };
  }

  async function runParse(input: { fileName: string; text?: string; bytes?: Uint8Array }) {
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const { cat, customs } = await loadAllExercises();
      const nextPreview = detectAndParseImport(input, cat, customs);
      const initialMappings: Record<string, string | 'custom'> = {};
      for (const m of nextPreview.exerciseMatches) {
        initialMappings[m.sourceKey] = m.matchedExerciseId ?? 'custom';
      }
      setMappings(initialMappings);
      setExplicitOverrides({});
      setExerciseFilter('');
      setPreview(nextPreview);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse file.');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    await runParse({ fileName: file.name, bytes });
    e.target.value = '';
  }

  async function handleParsePaste() {
    if (!pasteText.trim()) return;
    await runParse({ fileName: 'pasted.txt', text: pasteText });
  }

  async function handleCommit() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await commitImportPreview(preview, explicitOverrides, catalog);
      setSummary(
        `Imported ${res.importedWorkouts} workouts (${res.skippedDuplicates} duplicates skipped), created ${res.createdCustomExercises} custom exercises, imported ${res.importedWeights} weigh-ins.`,
      );
      setPreview(null);
      setPasteText('');
      setExplicitOverrides({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit import.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-viewport-overlay fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--surface-scrim)] p-3"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Import Workouts"
        onClick={(e) => e.stopPropagation()}
        className="modal-viewport-sheet surface-elevated-sheet w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-3xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileUp className="h-4 w-4 text-cobalt" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">Import from Other Gym Apps</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import wizard"
            className="touch-target w-9 h-9 rounded-full liquid-pill-glass inline-flex items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-muted-foreground">
          Supports Hevy CSV &amp; copied text, Strong CSV, FitNotes CSV &amp; binary{' '}
          <code>.fitnotes</code> SQLite backups, openGym JSON, and GymMane JSON. Nothing is saved
          until you review and confirm exercise mappings.
        </p>

        {!preview ? (
          <div className="space-y-3">
            <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border-focus/60 p-6 cursor-pointer hover:bg-surface-sub/40 transition-colors">
              <FileUp className="h-6 w-6 text-cobalt" aria-hidden="true" />
              <span className="text-xs font-medium text-foreground">Choose CSV, JSON, or .fitnotes / .db file</span>
              <input
                type="file"
                accept=".csv,.json,.fitnotes,.db,.sqlite,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <div className="space-y-2">
              <textarea
                rows={4}
                aria-label="Paste workout text or CSV"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Or paste a copied Hevy workout text or CSV snippet here…"
                className="liquid-input-well w-full rounded-xl p-3 text-xs text-foreground"
              />
              <button
                type="button"
                disabled={busy || !pasteText.trim()}
                onClick={handleParsePaste}
                className="touch-target rounded-full liquid-pill-primary px-4 py-2 text-xs font-semibold disabled:opacity-45"
              >
                {busy ? 'Analyzing…' : 'Preview Pasted Text'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl bg-surface-sub/60 p-3 text-xs space-y-1">
              <div className="font-semibold text-foreground">Detected format: {preview.format}</div>
              <div className="text-muted-foreground">
                {preview.workouts.length} workout(s) · {preview.weights.length} weigh-in(s) ·{' '}
                {preview.matchedCount} matched / {preview.unmatchedCount} unmatched exercises
              </div>
            </div>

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
              {preview.exerciseMatches.map((m) => {
                const selectedVal = mappings[m.sourceKey] ?? 'custom';
                const pinnedIds = new Set<string>();
                if (m.matchedExerciseId) pinnedIds.add(m.matchedExerciseId);
                if (selectedVal !== 'custom') pinnedIds.add(selectedVal);

                return (
                  <div
                    key={m.sourceKey}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-border/50 bg-surface-sub/35 p-3 text-xs"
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
                onClick={() => setPreview(null)}
                className="touch-target rounded-full liquid-pill-glass px-4 py-2 text-xs font-medium text-foreground"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleCommit}
                className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-primary px-4 py-2 text-xs font-semibold disabled:opacity-45"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? 'Importing…' : `Import ${preview.workouts.length} Workout(s)`}
              </button>
            </div>
          </div>
        )}

        {error && <p className="text-xs text-destructive">{error}</p>}
        {summary && <p className="text-xs text-cobalt font-medium">{summary}</p>}
      </div>
    </div>
  );
}
