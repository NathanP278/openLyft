'use client';

import React, { useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import { SyncUnlockCard } from '@/components/auth/sync-unlock-card';
import { GlassSwitch } from '@/components/ui/glass-switch';
import { useLocalOnlyConfig } from '@/lib/config/local-only';
import { disableLocalOnlyWithSessionCheck } from '@/lib/config/local-only-client';
import {
  SyncAuthError,
  setSyncAuthLocked,
  syncWithServer,
  useSyncAuthLocked,
} from '@/lib/db/cloud-sync';

export function SyncPanel() {
  const { isLocalOnly, isLockedByServer, setLocalOnly } = useLocalOnlyConfig();
  const syncAuthLocked = useSyncAuthLocked();
  const [syncing, setSyncing] = useState(false);
  const [checkingSession, setCheckingSession] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleToggleLocalOnly() {
    if (isLockedByServer || checkingSession) return;

    if (!isLocalOnly) {
      setLocalOnly(true);
      setSyncAuthLocked(false);
      setStatusMsg(
        'Local-Only Mode active. Zero network sync requests will be sent.'
      );
      return;
    }

    setCheckingSession(true);
    setStatusMsg('Checking Cloud Sync session…');
    try {
      const result = await disableLocalOnlyWithSessionCheck();
      if (result.status === 'auth-locked') {
        setStatusMsg('Sync passphrase required to unlock cloud database.');
      } else if (result.status === 'offline') {
        setStatusMsg(
          'Cloud Sync enabled. Offline right now — changes remain safely in local IndexedDB.'
        );
      } else {
        setStatusMsg('Cloud Sync enabled.');
      }
    } finally {
      setCheckingSession(false);
    }
  }

  async function handleSyncNow() {
    if (isLocalOnly) return;
    setSyncing(true);
    setStatusMsg(null);
    try {
      const res = await syncWithServer();
      setSyncAuthLocked(false);
      setStatusMsg(
        res.configured
          ? `Synced with ${res.label} (${res.counts.workouts ?? 0} workouts).`
          : `${res.label} — data stays safely in local IndexedDB.`
      );
    } catch (err) {
      if (err instanceof SyncAuthError) {
        setSyncAuthLocked(true);
        setStatusMsg('Sync passphrase required to unlock cloud database.');
      } else {
        setStatusMsg(err instanceof Error ? err.message : 'Sync failed.');
      }
    } finally {
      setSyncing(false);
    }
  }

  return (
    <section className="surface-glass-card rounded-xl p-5 h-full flex flex-col justify-between gap-4">
      <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isLocalOnly ? (
            <CloudOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <Cloud className="h-4 w-4 text-cobalt" aria-hidden="true" />
          )}
          <h2 className="text-sm font-semibold text-foreground">
            Cloud Sync &amp; Local-Only Mode
          </h2>
        </div>
        <span className="surface-glass-pill rounded-md px-2 py-0.5 text-[11px] font-medium text-foreground whitespace-nowrap shrink-0">
          {isLocalOnly ? 'Local-Only' : syncAuthLocked ? 'Locked' : 'Sync Ready'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-foreground">Local-Only Mode</div>
          <div className="text-xs text-muted-foreground">
            {isLockedByServer
              ? 'Enforced by server LOCAL_ONLY environment variable.'
              : 'Keep 100% of data on this device with zero cloud sync calls.'}
          </div>
        </div>
        <GlassSwitch
          ariaLabel="Local-Only Mode"
          disabled={isLockedByServer || checkingSession}
          checked={isLocalOnly}
          onChange={handleToggleLocalOnly}
        />
      </div>
      </div>

      {(!isLocalOnly || statusMsg) && (
      <div className="space-y-3">
      {!isLocalOnly && (
        <div className="space-y-3">
          <button
            type="button"
            disabled={syncing || checkingSession}
            onClick={handleSyncNow}
            className="touch-target inline-flex items-center gap-2 rounded-lg liquid-pill-primary h-9 px-3.5 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncing ? 'Syncing…' : 'Sync Now'}
          </button>

          {syncAuthLocked && (
            <SyncUnlockCard compact onUnlocked={handleSyncNow} />
          )}
        </div>
      )}

      {statusMsg && <p className="text-xs text-muted-foreground">{statusMsg}</p>}
      </div>
      )}
    </section>
  );
}
