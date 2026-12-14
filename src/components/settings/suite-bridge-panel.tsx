'use client';

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeftRight, Download, ExternalLink, Link2, RefreshCw, Upload } from 'lucide-react';
import { GlassSwitch } from '@/components/ui/glass-switch';
import { useLocalOnlyConfig } from '@/lib/config/local-only';
import { db } from '@/lib/db/openlyft-db';
import {
  getLastCloudSyncedAt,
  syncWithServer,
  useSyncAuthLocked,
} from '@/lib/db/cloud-sync';
import { getSuiteStatus, runSuiteBridgeSync } from '@/lib/suite/auto-sync';
import {
  buildWeightDeepLink,
  exportOpenCaloryWeightHandoff,
  importOpenCaloryWeights,
} from '@/lib/suite/handoff';
import type { UserSettings } from '@/types/settings';
import type { SuiteBridgeStatus } from '@/types/suite';

function formatSyncTimestamp(ts: number | null | undefined): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) {
    return 'Not synced yet';
  }
  return new Date(ts).toLocaleString();
}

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
  const { isLocalOnly } = useLocalOnlyConfig();
  const syncAuthLocked = useSyncAuthLocked();
  const weightCount = useLiveQuery(() => db.weightLogs.count(), [], 0);
  const trainingDayCount = useLiveQuery(() => db.trainingDays.count(), [], 0);

  const [status, setStatus] = useState<SuiteBridgeStatus>({
    configured: false,
    mode: 'file-only',
  });
  const [lastCloudSync, setLastCloudSync] = useState<number | null>(() => getLastCloudSyncedAt());
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deepLinkOrigin, setDeepLinkOrigin] = useState('');

  useEffect(() => {
    if (isLocalOnly) return;
    let active = true;
    void getSuiteStatus(true)
      .then((data) => {
        if (active) {
          setStatus(data);
          setLastCloudSync(getLastCloudSyncedAt());
        }
      })
      .catch(() => {
        // Default to file-only when offline
      });
    return () => {
      active = false;
    };
  }, [isLocalOnly, syncAuthLocked]);

  async function updateBridgePref(patch: Partial<UserSettings['suiteBridge']>) {
    const fresh = (await db.userSettings.get('active')) ?? settings;
    const now = Date.now();
    await db.userSettings.put({
      ...fresh,
      suiteBridge: { ...fresh.suiteBridge, enabled: true, ...patch },
      updatedAt: Math.max(now, fresh.updatedAt + 1),
    });
  }

  async function handleSharedDbSync() {
    if (isLocalOnly) {
      setFeedback('Disabled in Local-Only Mode. Use JSON/CSV handoff below.');
      return;
    }
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await syncWithServer();
      setLastCloudSync(res.syncedAt ?? getLastCloudSyncedAt());
      setFeedback(
        res.configured
          ? `Synced shared openCalory DB (${res.counts.weightLogs ?? weightCount} weigh-in(s), ${res.counts.trainingDays ?? trainingDayCount} training day(s)).`
          : `${res.label} — data stays safely in local IndexedDB.`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Shared DB sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleRestBridgeSync() {
    if (isLocalOnly) {
      setFeedback('Disabled in Local-Only Mode. Use JSON/CSV handoff below.');
      return;
    }
    setSyncing(true);
    setFeedback(null);
    try {
      const outcome = await runSuiteBridgeSync({ force: true });
      if (!outcome.ok) {
        setFeedback(outcome.error ?? 'openSuite bridge sync failed.');
        return;
      }
      if (outcome.skipped) {
        setFeedback('Enable "Sync bodyweight" or "Push training days" to sync with openCalory.');
        return;
      }
      setFeedback(
        `Synced with openCalory: merged ${outcome.mergedWeights} weigh-in(s), pushed ${outcome.pushedWeights} weigh-in(s) & ${outcome.pushedTrainingDays} training day(s).`,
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

  const effectiveMode = isLocalOnly ? 'file-only' : status.mode;
  const tierLabel =
    effectiveMode === 'shared-db'
      ? 'Tier 1 · Shared Turso DB'
      : effectiveMode === 'rest-bridge'
        ? `Tier 2 · REST Bridge (${status.peerHost ?? 'configured'})`
        : 'Tier 3 · Local File Handoff';
  const autoSyncActive =
    settings.suiteBridge.syncWeight || settings.suiteBridge.pushTrainingDays;

  return (
    <section
      aria-labelledby="opensuite-link-heading"
      className="surface-glass-card rounded-xl p-5 h-full flex flex-col justify-between gap-4"
    >
      <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-cobalt" aria-hidden="true" />
          <h2 id="opensuite-link-heading" className="text-sm font-semibold text-foreground">
            openSuite Link (openCalory)
          </h2>
        </div>
        <span className="surface-glass-pill rounded-md px-2 py-0.5 text-[11px] font-semibold text-cobalt">
          {tierLabel}
        </span>
      </div>

      <p className="text-xs text-muted-foreground leading-relaxed">
        Sync bodyweight &amp; training days with your sibling <strong>openCalory</strong> deployment.
        Nutrition stays in openCalory; server bridge secrets live strictly in server environment variables.
      </p>

      {effectiveMode === 'rest-bridge' && (
        <div className="space-y-3 rounded-lg border border-border bg-surface-sub p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {status.peerHost ? (
              <div className="text-xs text-muted-foreground">
                Connected peer: <span className="font-mono text-foreground">{status.peerHost}</span>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">REST Bridge connected</div>
            )}
            <span className="surface-glass-pill rounded-md px-2 py-0.5 text-[11px] font-semibold text-cobalt">
              {autoSyncActive ? 'Auto-sync active' : 'Auto-sync paused'}
            </span>
          </div>
          <div className="text-[11px] text-muted-foreground">
            Last synced: {formatSyncTimestamp(settings.suiteBridge.lastSyncedAt)}
          </div>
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
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-50"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            {syncing ? 'Syncing with openCalory…' : 'Sync openSuite Now'}
          </button>
        </div>
      )}

      {effectiveMode === 'shared-db' && (
        <div className="space-y-3 rounded-lg border border-border bg-surface-sub p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-foreground">Shared openCalory DB</span>
            <span className="surface-glass-pill rounded-md px-2 py-0.5 text-[11px] font-semibold text-cobalt">
              Auto-sync active
            </span>
          </div>
          <p className="text-muted-foreground">
            Detected shared openCalory tables in your Turso database. Bodyweight and training days
            sync atomically on every cloud sync.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
            <span className="font-medium text-foreground">
              {`${weightCount} ${weightCount === 1 ? 'weigh-in' : 'weigh-ins'}`}
            </span>
            <span className="font-medium text-foreground">
              {`${trainingDayCount} ${trainingDayCount === 1 ? 'training day' : 'training days'}`}
            </span>
            <span>Last synced: {formatSyncTimestamp(lastCloudSync)}</span>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={handleSharedDbSync}
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing…' : 'Sync Now'}
          </button>
        </div>
      )}

      </div>

      <div className="space-y-2.5 pt-1">
        <div className="text-xs font-medium text-muted-foreground">
          Local-Only &amp; Manual Handoff (openCalory v0.3.2+ Compatible)
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportHandoff}
            className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Weight Handoff JSON
          </button>
          <label className="touch-target inline-flex items-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3 text-xs font-medium text-foreground cursor-pointer">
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
            className="liquid-input-well flex-1 min-w-0 rounded-lg px-3 py-2 text-xs text-foreground"
          />
          <button
            type="button"
            onClick={handleOpenDeepLink}
            className="touch-target inline-flex items-center justify-center gap-1.5 rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-medium text-foreground shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Send Latest Weight
          </button>
        </div>
        {feedback && <p className="text-xs text-cobalt">{feedback}</p>}
      </div>
    </section>
  );
}
