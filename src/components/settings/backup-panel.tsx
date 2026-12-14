'use client';

import React, { useState } from 'react';
import { Archive, Download, FileSpreadsheet, FileText, FileUp, Upload } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import {
  exportFitNotesCsv,
  exportHevyCsv,
  exportStrongCsv,
} from '@/lib/export/app-exporters';
import { exportWeighInsCsv, exportWorkoutsCsv } from '@/lib/export/csv-export';
import { encodeWorkoutFit } from '@/lib/export/fit-export';
import {
  exportAllRoutinesAsHevyText,
  exportRoutinesJson,
} from '@/lib/export/routine-export';
import { getTodayIsoDate, type WeightUnit } from '@/lib/units';

type WorkoutExportFormat =
  | 'hevy-csv'
  | 'strong-csv'
  | 'fitnotes-csv'
  | 'openlyft-csv'
  | 'json-backup'
  | 'garmin-fit';

function downloadBlob(data: BlobPart, filename: string, mime: string) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface BackupPanelProps {
  weightUnit: WeightUnit;
  onOpenImportWizard: () => void;
}

export function BackupPanel({ weightUnit, onOpenImportWizard }: BackupPanelProps) {
  const [exportFormat, setExportFormat] = useState<WorkoutExportFormat>('hevy-csv');
  const [unitOverride, setUnitOverride] = useState<WeightUnit | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [status, setStatus] = useState<string | null>(null);
  const [statusIsError, setStatusIsError] = useState(false);

  const effectiveUnit = unitOverride ?? weightUnit;
  const unitDisabled = exportFormat === 'json-backup';

  const setOkStatus = (msg: string) => {
    setStatusIsError(false);
    setStatus(msg);
  };
  const setErrStatus = (err: unknown, fallback: string) => {
    setStatusIsError(true);
    setStatus(err instanceof Error ? err.message : fallback);
  };

  async function handleExportSelectedWorkouts() {
    try {
      const today = getTodayIsoDate();
      if (exportFormat === 'json-backup') {
        const json = await exportBackupJson();
        downloadBlob(json, `openlyft-backup-${today}.json`, 'application/json');
        setOkStatus('Exported full openLyft JSON backup (canonical kg).');
        return;
      }

      if (exportFormat === 'garmin-fit') {
        const latest = await db.workouts.orderBy('startedAt').reverse().first();
        if (!latest) {
          setOkStatus('Log a workout first to export a Garmin .FIT file.');
          return;
        }
        const catalog = await loadExerciseCatalog().catch(() => []);
        const catalogById = new Map(catalog.map((c) => [c.id, c]));
        const bytes = encodeWorkoutFit(latest, { unit: effectiveUnit, catalogById });
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        downloadBlob(copy.buffer, `openlyft-${latest.date}.fit`, 'application/octet-stream');
        setOkStatus(`Exported "${latest.name}" (${latest.date}) as Garmin .FIT.`);
        return;
      }

      const sessions = await db.workouts.toArray();
      if (sessions.length === 0) {
        setOkStatus('No workouts logged yet to export.');
        return;
      }

      if (exportFormat === 'hevy-csv') {
        const csv = exportHevyCsv(sessions, effectiveUnit);
        downloadBlob(csv, `openlyft-hevy-${effectiveUnit}-${today}.csv`, 'text/csv;charset=utf-8');
        setOkStatus(`Exported ${sessions.length} workout(s) in Hevy CSV (${effectiveUnit}).`);
        return;
      }

      if (exportFormat === 'strong-csv') {
        const csv = exportStrongCsv(sessions, effectiveUnit);
        const unitTag = effectiveUnit === 'lb' ? 'lbs' : 'kg';
        downloadBlob(csv, `openlyft-strong-${unitTag}-${today}.csv`, 'text/csv;charset=utf-8');
        setOkStatus(`Exported ${sessions.length} workout(s) in Strong CSV (${effectiveUnit}).`);
        return;
      }

      if (exportFormat === 'fitnotes-csv') {
        const [catalog, customs] = await Promise.all([
          loadExerciseCatalog().catch(() => []),
          db.customExercises.toArray(),
        ]);
        const catalogById = new Map([...catalog, ...customs].map((c) => [c.id, c]));
        const csv = exportFitNotesCsv(sessions, effectiveUnit, catalogById);
        downloadBlob(csv, `openlyft-fitnotes-${effectiveUnit}-${today}.csv`, 'text/csv;charset=utf-8');
        setOkStatus(`Exported ${sessions.length} workout(s) in FitNotes CSV (${effectiveUnit}).`);
        return;
      }

      const csv = exportWorkoutsCsv(sessions, effectiveUnit);
      downloadBlob(csv, `openlyft-workouts-${effectiveUnit}-${today}.csv`, 'text/csv;charset=utf-8');
      setOkStatus(`Exported ${sessions.length} workout(s) as formula-safe OpenLyft CSV (${effectiveUnit}).`);
    } catch (err) {
      setErrStatus(err, 'Failed to export workouts.');
    }
  }

  async function handleExportRoutinesJson() {
    try {
      const [routines, folders] = await Promise.all([
        db.routines.orderBy('order').toArray(),
        db.routineFolders.orderBy('order').toArray(),
      ]);
      if (routines.length === 0) {
        setOkStatus('No routines saved yet to export.');
        return;
      }
      const today = getTodayIsoDate();
      const json = exportRoutinesJson(routines, folders);
      downloadBlob(json, `openlyft-routines-${today}.json`, 'application/json');
      setOkStatus(`Exported ${routines.length} routine(s) and ${folders.length} folder(s) as JSON.`);
    } catch (err) {
      setErrStatus(err, 'Failed to export routines JSON.');
    }
  }

  async function handleExportRoutinesText() {
    try {
      const [routines, catalog, customs] = await Promise.all([
        db.routines.orderBy('order').toArray(),
        loadExerciseCatalog().catch(() => []),
        db.customExercises.toArray(),
      ]);
      if (routines.length === 0) {
        setOkStatus('No routines saved yet to export.');
        return;
      }
      const catalogById = new Map([...catalog, ...customs].map((c) => [c.id, c]));
      const text = exportAllRoutinesAsHevyText(routines, catalogById, effectiveUnit);
      const today = getTodayIsoDate();
      downloadBlob(text, `openlyft-routines-${today}.txt`, 'text/plain;charset=utf-8');
      setOkStatus(`Exported ${routines.length} routine(s) as Hevy-style shareable text.`);
    } catch (err) {
      setErrStatus(err, 'Failed to export routines text.');
    }
  }

  async function handleRestoreJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importBackupJson(text, restoreMode);
      setOkStatus(
        `Restored backup (${restoreMode}): ${res.counts.workouts ?? 0} workouts, ${res.counts.routines ?? 0} routines.`,
      );
    } catch (err) {
      setErrStatus(err, 'Failed to restore openLyft backup.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleExportWeighInsCsv() {
    try {
      const weights = await db.weightLogs.toArray();
      if (weights.length === 0) {
        setOkStatus('No weigh-ins logged yet to export.');
        return;
      }
      const today = getTodayIsoDate();
      const csv = exportWeighInsCsv(weights);
      downloadBlob(csv, `openlyft-weigh-ins-${today}.csv`, 'text/csv;charset=utf-8');
      setOkStatus(`Exported ${weights.length} weigh-in(s) in openCalory CSV format.`);
    } catch (err) {
      setErrStatus(err, 'Failed to export weigh-ins CSV.');
    }
  }

  return (
    <section className="surface-glass-card rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Archive className="h-4 w-4 text-cobalt" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-foreground">Data Portability, Import &amp; Exports</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 lg:gap-6 items-start">
        {/* Column 1: Import & Restore */}
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-foreground">Import From Other Apps</div>
            <button
              type="button"
              onClick={onOpenImportWizard}
              className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              Import Workouts &amp; Routines (Hevy, Strong, FitNotes, JEFIT, CSV…)
            </button>
          </div>

          <div className="space-y-2 border-t border-border pt-3.5">
            <div className="text-xs font-semibold text-foreground">Restore openLyft Backup</div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-muted-foreground">Restore mode:</span>
                <div role="group" aria-label="Restore mode" className="inline-flex gap-0.5 rounded-lg p-0.5 bg-surface-sub border border-border">
                  {(['merge', 'replace'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={restoreMode === m}
                      onClick={() => setRestoreMode(m)}
                      className={`touch-target h-8 rounded-md px-3 text-xs font-medium capitalize transition-colors ${
                        restoreMode === m ? 'bg-surface-elevated text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <label className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground cursor-pointer focus-within:ring-2 focus-within:ring-cobalt">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Restore openLyft JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={handleRestoreJson}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Column 2: Exports */}
        <div className="space-y-4 border-t border-border pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
          {/* Export Workouts Selector + Unit Toggle */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-foreground">Export Workouts</div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="backup-export-workout-format">
                Export workout format
              </label>
              <select
                id="backup-export-workout-format"
                aria-label="Export workout format"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as WorkoutExportFormat)}
                className="liquid-input-well h-9 px-3 rounded-lg text-xs font-medium text-foreground cursor-pointer"
              >
                <option value="hevy-csv">Hevy CSV</option>
                <option value="strong-csv">Strong CSV</option>
                <option value="fitnotes-csv">FitNotes CSV</option>
                <option value="openlyft-csv">OpenLyft CSV</option>
                <option value="json-backup">JSON Backup</option>
                <option value="garmin-fit">Garmin .FIT (Latest)</option>
              </select>

              <div
                role="group"
                aria-label="Export weight unit"
                className="inline-flex gap-0.5 rounded-lg p-0.5 bg-surface-sub border border-border"
              >
                {(['kg', 'lb'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    disabled={unitDisabled}
                    aria-pressed={effectiveUnit === u}
                    onClick={() => setUnitOverride(u)}
                    className={`touch-target h-8 rounded-md px-3 text-xs font-semibold uppercase disabled:opacity-40 transition-colors ${
                      effectiveUnit === u ? 'bg-surface-elevated text-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void handleExportSelectedWorkouts()}
                className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export Workouts
              </button>
            </div>
          </div>

          {/* Export Routines + Weigh-Ins CSV */}
          <div className="space-y-2 border-t border-border pt-3.5">
            <div className="text-xs font-semibold text-foreground">Export Routines &amp; Weigh-Ins</div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportRoutinesJson()}
                className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Routines JSON
              </button>
              <button
                type="button"
                onClick={() => void handleExportRoutinesText()}
                className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Routines Shareable Text
              </button>
              <button
                type="button"
                onClick={() => void handleExportWeighInsCsv()}
                className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                Weigh-Ins CSV
              </button>
            </div>
          </div>
        </div>
      </div>

      {status && (
        <p
          role="status"
          aria-live="polite"
          className={`text-xs ${statusIsError ? 'text-destructive font-medium' : 'text-muted-foreground'}`}
        >
          {status}
        </p>
      )}
    </section>
  );
}
