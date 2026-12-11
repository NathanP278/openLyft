'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Download, ExternalLink, Link2, Upload } from 'lucide-react';
import { GlassSwitch } from '@/components/ui/glass-switch';
import { db } from '@/lib/db/openlyft-db';
import { isLocalOnlyMode } from '@/lib/db/cloud-sync';
import {
  buildWeightDeepLink,
  exportOpenCaloryWeightHandoff,
  importOpenCaloryWeights,
} from '@/lib/suite/handoff';
import type { UserSettings } from '@/types/settings';
import type { SuiteBridgeStatus, WeightLogEntry } from '@/types/suite';

function triggerDownload(content: string, filename: string, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface SuiteBridgePanelProps {
  settings: UserSettings;
}

export function SuiteBridgePanel({ settings }: SuiteBridgePanelProps) {
  const [status, setStatus] = useState<SuiteBridgeStatus>({
    configured: false,
    mode: 'file-only',
  });
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deepLinkOrigin, setDeepLinkOrigin] = useState('');

  useEffect(() => {
    if (isLocalOnlyMode()) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/suite/status', { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = (await res.json()) as SuiteBridgeStatus;
        if (active) setStatus(data);
      } catch {
        // Default to file-only when offline
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function updateBridgePref(patch: Partial<UserSettings['suiteBridge']>) {
    const fresh = (await db.userSettings.get('active')) ?? settings;
    await db.userSettings.put({
      ...fresh,
      suiteBridge: { ...fresh.suiteBridge, ...patch },
      updatedAt: Date.now(),
    });
  }

  async function handleRestBridgeSync() {
    if (isLocalOnlyMode()) {
      setFeedback('Disabled in Local-Only Mode. Use JSON/CSV handoff below.');
      return;
    }
    setSyncing(true);
    setFeedback(null);
    try {
      const [weightLogs, trainingDays] = await Promise.all([
        db.weightLogs.toArray(),
        db.trainingDays.toArray(),
      ]);
      const res = await fetch('/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: settings.suiteBridge.syncWeight,
          pushTrainingDays: settings.suiteBridge.pushTrainingDays,
          weightLogs,
          trainingDays,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        pulledWeights?: WeightLogEntry[];
        pushedWeights?: number;
        pushedTrainingDays?: number;
        syncedAt?: number;
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? `Bridge sync failed (HTTP ${res.status}).`);
        return;
      }

      let mergedCount = 0;
      if (Array.isArray(data.pulledWeights) && data.pulledWeights.length > 0) {
        await db.transaction('rw', [db.weightLogs], async () => {
          for (const entry of data.pulledWeights!) {
            const existing = await db.weightLogs.get(entry.id);
            if (!existing || entry.updatedAt > existing.updatedAt) {
              await db.weightLogs.put(entry);
              mergedCount += 1;
            }
          }
        });
      }

      await updateBridgePref({ lastSyncedAt: data.syncedAt ?? Date.now() });
      setFeedback(
        `Synced with openCalory: merged ${mergedCount} weigh-in(s), pushed ${data.pushedWeights ?? 0} weigh-in(s) & ${data.pushedTrainingDays ?? 0} training day(s).`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'openSuite bridge sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleExportHandoff() {
    const weights = await db.weightLogs.toArray();
    const json = exportOpenCaloryWeightHandoff(weights, false);
    const exportedCount = (JSON.parse(json) as { tables: { weightLogs: unknown[] } }).tables.weightLogs.length;
    triggerDownload(json, 'opensuite-weight-handoff.json');
    setFeedback(`Exported ${exportedCount} weigh-in(s) in openCalory v2 merge-safe JSON.`);
  }

  async function handleImportHandoff(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importOpenCaloryWeights(text);
      setFeedback(`Imported ${res.imported} new and updated ${res.updated} weigh-ins from openCalory.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to import openCalory weigh-ins.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleOpenDeepLink() {
    if (!deepLinkOrigin.trim()) return;
    const latest = (await db.weightLogs.orderBy('date').reverse().first()) ?? null;
    if (!latest) {
      setFeedback('Log a bodyweight entry in Stats first to hand it off.');
      return;
    }
    try {
      const url = buildWeightDeepLink(deepLinkOrigin, {
        weightKg: latest.weightKg,
        date: latest.date,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : 'Enter a valid openCalory URL (e.g. https://calory.example.com).',
      );
    }
  }

  const effectiveMode = isLocalOnlyMode() ? 'file-only' : status.mode;
  const tierLabel =
    effectiveMode === 'shared-db'
      ? 'Tier 1 · Shared Turso DB'
      : effectiveMode === 'rest-bridge'
        ? `Tier 2 · REST Bridge (${status.peerHost ?? 'configured'})`
        : 'Tier 3 · Local File Handoff';

  return (
    <section className="surface-glass-card rounded-3xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-cobalt" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">openSuite Link (openCalory)</h2>
        </div>
        <span className="surface-glass-pill rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-cobalt">
          {tierLabel}
        </span>
      </div>

      <p className="text-xs text-muted-foreground leading-relaxed">
        Sync bodyweight &amp; training days with your sibling <strong>openCalory</strong> deployment.
        Nutrition stays in openCalory; server bridge secrets live strictly in server environment variables.
      </p>

      {effectiveMode === 'rest-bridge' && (
        <div className="space-y-3 rounded-2xl border border-border/50 bg-surface-sub/40 p-3.5">
          {status.peerHost && (
            <div className="text-xs text-muted-foreground">
              Connected peer: <span className="font-mono text-foreground">{status.peerHost}</span>
            </div>
          )}
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-foreground font-medium">Sync bodyweight</span>
              <GlassSwitch
                ariaLabel="Sync bodyweight"
                checked={settings.suiteBridge.syncWeight}
                onChange={() =>
                  void updateBridgePref({ syncWeight: !settings.suiteBridge.syncWeight })
                }
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-foreground font-medium">Push training days</span>
              <GlassSwitch
                ariaLabel="Push training days"
                checked={settings.suiteBridge.pushTrainingDays}
                onChange={() =>
                  void updateBridgePref({ pushTrainingDays: !settings.suiteBridge.pushTrainingDays })
                }
              />
            </div>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={handleRestBridgeSync}
            className="touch-target inline-flex items-center gap-2 rounded-full liquid-pill-primary px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            {syncing ? 'Syncing with openCalory…' : 'Sync openSuite Now'}
          </button>
        </div>
      )}

      {effectiveMode === 'shared-db' && (
        <div className="rounded-2xl border border-border/50 bg-surface-sub/40 p-3 text-xs text-muted-foreground">
          Detected shared <code className="font-mono">food_logs</code> and{' '}
          <code className="font-mono">weight_logs</code> tables in your Turso database. Bodyweight and
          training days share automatically on every cloud sync.
        </div>
      )}

      <div className="space-y-2.5 pt-1">
        <div className="text-xs font-medium text-muted-foreground">
          Local-Only &amp; Manual Handoff (openCalory v0.3.2+ Compatible)
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportHandoff}
            className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Weight Handoff JSON
          </button>
          <label className="touch-target inline-flex items-center gap-1.5 rounded-full liquid-pill-glass px-3.5 py-2 text-xs font-medium text-foreground cursor-pointer">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import openCalory Weights
            <input
              type="file"
              accept=".json,.csv"
              onChange={handleImportHandoff}
              className="hidden"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="url"
            aria-label="openCalory URL"
            value={deepLinkOrigin}
            onChange={(e) => setDeepLinkOrigin(e.target.value)}
            placeholder="https://your-opencalory-url.example"
            className="liquid-input-well flex-1 min-w-0 rounded-xl px-3.5 py-2 text-xs text-foreground"
          />
          <button
            type="button"
            onClick={handleOpenDeepLink}
            className="touch-target inline-flex items-center justify-center gap-1.5 rounded-full liquid-pill-glass px-4 py-2 text-xs font-medium text-foreground shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Send Latest Weight
          </button>
        </div>
      </div>

      {feedback && <p className="text-xs text-cobalt">{feedback}</p>}
    </section>
  );
}
