'use client';

import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  DownloadCloud,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { cacheDb } from '@/lib/db/openlyft-db';
import {
  inspectOfflineReadiness,
  prepareFullOfflineVault,
  promptPwaInstall,
  subscribeSwStatus,
  useCanPromptPwaInstall,
  type OfflineReadinessSnapshot,
} from '@/lib/pwa/offline-readiness';

function formatBytesMb(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

export function OfflineArtPanel() {
  const cachedArtCount = useLiveQuery(() => cacheDb.exerciseArtCache.count(), [], 0);
  const cachedCatalogCount = useLiveQuery(() => cacheDb.exercises.count(), [], 0);
  const canInstallPwa = useCanPromptPwaInstall();

  const [snapshot, setSnapshot] = useState<OfflineReadinessSnapshot | null>(null);
  const [busyMode, setBusyMode] = useState<'idle' | 'app' | 'art'>('idle');
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadSnapshot = () => {
      void inspectOfflineReadiness().then((next) => {
        if (!cancelled) setSnapshot(next);
      });
    };
    loadSnapshot();
    const unsub = subscribeSwStatus(loadSnapshot);
    window.addEventListener('online', loadSnapshot);
    window.addEventListener('offline', loadSnapshot);
    return () => {
      cancelled = true;
      unsub();
      window.removeEventListener('online', loadSnapshot);
      window.removeEventListener('offline', loadSnapshot);
    };
  }, [cachedArtCount, cachedCatalogCount]);

  async function handleVerifyAppCache() {
    setBusyMode('app');
    setProgress('Verifying and caching all app pages, scripts & fonts…');
    try {
      const { snapshot: next } = await prepareFullOfflineVault({
        includeArtPack: false,
        onProgress: setProgress,
      });
      setSnapshot(next);
      if (next.ready) {
        setProgress(
          `100% offline ready — ${next.cachedRoutes}/${next.totalRoutes} routes, ${next.cachedAssets} bundles & ${next.catalogCount} exercises verified.`
        );
      } else if (!next.isSecureContext) {
        setProgress('HTTPS is required for offline caching (plain LAN HTTP disables Service Workers).');
      } else {
        setProgress('Some files could not be cached yet. Connect briefly and tap Verify again.');
      }
    } catch (err) {
      setProgress(err instanceof Error ? err.message : 'Failed to verify offline cache.');
    } finally {
      setBusyMode('idle');
    }
  }

  async function handleDownloadPack() {
    setBusyMode('art');
    setProgress('Downloading offline vector art pack…');
    try {
      const { snapshot: next, artPackResult } = await prepareFullOfflineVault({
        includeArtPack: true,
        onProgress: setProgress,
      });
      setSnapshot(next);
      if (artPackResult && !artPackResult.ok) {
        setProgress(
          artPackResult.reason === 'insufficient_quota'
            ? 'Not enough free browser storage quota to cache the full art pack.'
            : 'Offline — connect briefly to download the art pack.',
        );
      } else {
        setProgress('Full app shell, 900+ exercises, and vector art pack cached for zero-signal workouts.');
      }
    } catch (err) {
      setProgress(err instanceof Error ? err.message : 'Failed to download offline art pack.');
    } finally {
      setBusyMode('idle');
    }
  }

  async function handleInstallPwa() {
    const outcome = await promptPwaInstall();
    if (outcome === 'accepted') {
      setProgress('openLyft installed for standalone offline use.');
    }
  }

  const isInsecureHttp = snapshot !== null && !snapshot.isSecureContext;
  const isOfflineReady = Boolean(snapshot?.ready);
  const usageLabel = formatBytesMb(snapshot?.storageUsageBytes ?? null);

  return (
    <section
      data-testid="offline-readiness-panel"
      className="surface-glass-card rounded-xl p-5 h-full flex flex-col justify-between gap-4"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {isInsecureHttp ? (
              <ShieldAlert className="h-4 w-4 text-amber" aria-hidden="true" />
            ) : isOfflineReady ? (
              <ShieldCheck className="h-4 w-4 text-emerald" aria-hidden="true" />
            ) : (
              <HardDrive className="h-4 w-4 text-cobalt" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-foreground">Offline Vault &amp; Exercise Art</h2>
          </div>
          <span
            data-testid="offline-readiness-badge"
            className={`surface-glass-pill rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums inline-flex items-center gap-1 ${
              isInsecureHttp
                ? 'text-amber'
                : isOfflineReady
                  ? 'text-emerald'
                  : 'text-muted-foreground'
            }`}
          >
            {isOfflineReady && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
            {isInsecureHttp
              ? 'HTTPS required'
              : isOfflineReady
                ? '100% Offline Ready'
                : 'Caching…'}
          </span>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Precaches every route, script, font, and the 900+ exercise catalog locally so openLyft keeps
          running in Airplane Mode or zero-signal basement gyms.
        </p>

        {isInsecureHttp && (
          <p className="text-xs text-amber leading-relaxed rounded-lg bg-surface-sub border border-border px-3 py-2">
            Browsers disable offline Service Workers on plain HTTP addresses. Serve openLyft over
            HTTPS (or localhost) to unlock 100% offline launch.
          </p>
        )}

        <dl className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-surface-sub/80 border border-border px-2.5 py-1.5">
            <dt className="text-muted-foreground">App Routes &amp; Bundles</dt>
            <dd className="font-semibold text-foreground tabular-nums mt-0.5">
              {snapshot
                ? `${snapshot.cachedRoutes}/${snapshot.totalRoutes} routes · ${snapshot.cachedAssets}${
                    snapshot.totalAssets > 0 ? `/${snapshot.totalAssets}` : ''
                  } files`
                : 'Checking…'}
            </dd>
          </div>
          <div className="rounded-lg bg-surface-sub/80 border border-border px-2.5 py-1.5">
            <dt className="text-muted-foreground">Catalog &amp; Vector Art</dt>
            <dd className="font-semibold text-foreground tabular-nums mt-0.5">
              {cachedCatalogCount} exercises · {cachedArtCount} art
            </dd>
          </div>
          <div className="rounded-lg bg-surface-sub/80 border border-border px-2.5 py-1.5 col-span-2 flex items-center justify-between gap-2">
            <dt className="text-muted-foreground">Storage Protection</dt>
            <dd className="font-semibold text-foreground tabular-nums">
              {snapshot?.storagePersisted === true
                ? 'Persistent (Protected)'
                : snapshot?.storagePersisted === false
                  ? 'Standard (Install PWA to protect)'
                  : 'Checking…'}
              {usageLabel ? ` · ${usageLabel} used` : ''}
            </dd>
          </div>
        </dl>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyMode !== 'idle'}
            onClick={handleVerifyAppCache}
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-semibold text-foreground disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${busyMode === 'app' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {busyMode === 'app' ? 'Verifying…' : 'Verify & Cache App'}
          </button>

          <button
            type="button"
            disabled={busyMode !== 'idle'}
            onClick={handleDownloadPack}
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-glass h-9 px-3.5 text-xs font-semibold text-foreground disabled:opacity-50"
          >
            <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            {busyMode === 'art' ? 'Downloading…' : 'Download Full Offline Art Pack'}
          </button>

          {canInstallPwa && (
            <button
              type="button"
              disabled={busyMode !== 'idle'}
              onClick={handleInstallPwa}
              className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              Install App
            </button>
          )}
        </div>

        {progress && <p className="text-xs text-muted-foreground">{progress}</p>}
      </div>
    </section>
  );
}
