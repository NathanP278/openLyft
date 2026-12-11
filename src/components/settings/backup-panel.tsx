'use client';

import React, { useState } from 'react';
import { Archive, Download, FileSpreadsheet, FileUp, Upload, Watch } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';
import { loadExerciseCatalog } from '@/lib/exercises/catalog-client';
import { exportWeighInsCsv, exportWorkoutsCsv } from '@/lib/export/csv-export';
import { encodeWorkoutFit } from '@/lib/export/fit-export';
import type { WeightUnit } from '@/lib/units';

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
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [status, setStatus] = useState<string | null>(null);

  async function handleExportJson() {
    const json = await exportBackupJson();
    const today = new Date().toISOString().slice(0, 10);
    downloadBlob(json, `openlyft-backup-${today}.json`, 'application/json');
    setStatus('Exported full openLyft JSON backup.');
  }

  async function handleRestoreJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importBackupJson(text, restoreMode);
      setStatus(
        `Restored backup (${restoreMode}): ${res.counts.workouts ?? 0} workouts, ${res.counts.routines ?? 0} routines.`,
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to restore openLyft backup.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleExportWorkoutsCsv() {
    const sessions = await db.workouts.toArray();
    const csv = exportWorkoutsCsv(sessions, weightUnit);
    downloadBlob(csv, `openlyft-workouts-${weightUnit}.csv`, 'text/csv;charset=utf-8');
    setStatus(`Exported ${sessions.length} workouts as formula-safe RFC-4180 CSV.`);
  }

  async function handleExportWeighInsCsv() {
    const weights = await db.weightLogs.toArray();
    const csv = exportWeighInsCsv(weights);
    downloadBlob(csv, 'openlyft-weigh-ins.csv', 'text/csv;charset=utf-8');
    setStatus(`Exported ${weights.length} weigh-ins in openCalory CSV format.`);
  }

  async function handleExportLatestFit() {
    const latest = await db.workouts.orderBy('startedAt').reverse().first();
    if (!latest) {
      setStatus('Log a workout first to export a Garmin .FIT file.');
      return;
    }
    const catalog = await loadExerciseCatalog().catch(() => []);
    const catalogById = new Map(catalog.map((c) => [c.id, c]));
    const bytes = encodeWorkoutFit(latest, { unit: weightUnit, catalogById });
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    downloadBlob(copy.buffer, `openlyft-${latest.date}.fit`, 'application/octet-stream');
    setStatus(`Exported "${latest.name}" (${latest.date}) as Garmin .FIT.`);
  }

  return (
    <section className="surface-glass-card rounded-3xl p-5 space-y-4">
      <div className="flex items-center gap-2">
        <Archive className="h-4 w-4 text-cobalt" aria-hidden="true" />
        <h2 className="text-base font-semibold text-foreground">Data Portability, Import &amp; Exports</h2>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onOpenImportWizard}
          className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-primary px-4 py-2 text-xs font-semibold"
        >
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          Import (Hevy / Strong / FitNotes / openGym / GymMane)
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-border/50 pt-3">
        <button
          type="button"
          onClick={handleExportJson}
          className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export JSON Backup
        </button>
        <button
          type="button"
          onClick={handleExportWorkoutsCsv}
          className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
          Workouts CSV
        </button>
        <button
          type="button"
          onClick={handleExportWeighInsCsv}
          className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
          Weigh-Ins CSV
        </button>
        <button
          type="button"
          onClick={handleExportLatestFit}
          className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground"
        >
          <Watch className="h-3.5 w-3.5" aria-hidden="true" />
          Latest Garmin .FIT
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border/50 pt-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">Restore mode:</span>
          <div role="group" aria-label="Restore mode" className="inline-flex gap-1 rounded-full p-1 surface-glass-pill">
            {(['merge', 'replace'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={restoreMode === m}
                onClick={() => setRestoreMode(m)}
                className={`touch-target rounded-full px-3 py-1 text-xs font-medium capitalize ${
                  restoreMode === m ? 'liquid-pill-primary' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        <label className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground cursor-pointer">
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Restore openLyft JSON
          <input
            type="file"
            accept=".json"
            onChange={handleRestoreJson}
            className="hidden"
          />
        </label>
      </div>

      {status && <p className="text-xs text-muted-foreground">{status}</p>}
    </section>
  );
}
