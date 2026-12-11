'use client';

import React, { useState } from 'react';
import { Cloud, CloudOff, Lock, RefreshCw } from 'lucide-react';
import { GlassSwitch } from '@/components/ui/glass-switch';
import {
  isLocalOnlyMode,
  isServerLocalOnlyEnv,
  setLocalOnlyMode,
  SyncAuthError,
  syncWithServer,
} from '@/lib/db/cloud-sync';

export function SyncPanel() {
  const serverLockedLocal = isServerLocalOnlyEnv();
  const [localOnly, setLocalOnly] = useState<boolean>(() => isLocalOnlyMode());
  const [syncing, setSyncing] = useState(false);
  const [needsPassphrase, setNeedsPassphrase] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function handleToggleLocalOnly() {
    if (serverLockedLocal) return;
    const next = !localOnly;
    setLocalOnlyMode(next);
    setLocalOnly(next);
    setStatusMsg(next ? 'Local-Only Mode active. Zero network sync requests will be sent.' : 'Cloud Sync enabled.');
  }

  async function handleSyncNow() {
    if (localOnly) return;
    setSyncing(true);
    setStatusMsg(null);
    try {
      const res = await syncWithServer();
      setNeedsPassphrase(false);
      setStatusMsg(
        res.configured
          ? `Synced with ${res.label} (${res.counts.workouts ?? 0} workouts).`
          : `${res.label} — data stays safely in local IndexedDB.`,
      );
    } catch (err) {
      if (err instanceof SyncAuthError) {
        setNeedsPassphrase(true);
        setStatusMsg('Sync passphrase required to unlock cloud database.');
      } else {
        setStatusMsg(err instanceof Error ? err.message : 'Sync failed.');
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!passphrase.trim()) return;
    setSyncing(true);
    try {
      const res = await fetch('/api/auth/sync-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passphrase }),
      });
      if (!res.ok) {
        setStatusMsg('Invalid sync passphrase.');
        return;
      }
      setPassphrase('');
      setNeedsPassphrase(false);
      await handleSyncNow();
    } catch {
      setStatusMsg('Could not reach authentication endpoint.');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <section className="surface-glass-card rounded-3xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {localOnly ? <CloudOff className="h-4 w-4 text-muted-foreground" aria-hidden="true" /> : <Cloud className="h-4 w-4 text-cobalt" aria-hidden="true" />}
          <h2 className="text-base font-semibold text-foreground">Cloud Sync &amp; Local-Only Mode</h2>
        </div>
        <span className="surface-glass-pill rounded-full px-2.5 py-0.5 text-[11px] font-medium text-foreground">
          {localOnly ? 'Local-Only' : 'Sync Ready'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-foreground">Local-Only Mode</div>
          <div className="text-xs text-muted-foreground">
            {serverLockedLocal
              ? 'Enforced by server LOCAL_ONLY environment variable.'
              : 'Keep 100% of data on this device with zero cloud sync calls.'}
          </div>
        </div>
        <GlassSwitch
          ariaLabel="Local-Only Mode"
          disabled={serverLockedLocal}
          checked={localOnly}
          onChange={handleToggleLocalOnly}
        />
      </div>

      {!localOnly && (
        <div className="space-y-3">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncNow}
            className="touch-target inline-flex items-center gap-2 rounded-full liquid-pill-primary px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Syncing…' : 'Sync Now'}
          </button>

          {needsPassphrase && (
            <form onSubmit={handleUnlock} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1 min-w-0">
                <Lock className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" aria-hidden="true" />
                <input
                  type="password"
                  aria-label="Sync access passphrase"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter sync access key (SYNC_ACCESS_KEY)"
                  className="liquid-input-well w-full rounded-xl pl-8 pr-3 py-2 text-xs text-foreground"
                />
              </div>
              <button
                type="submit"
                disabled={syncing}
                className="touch-target rounded-full liquid-pill-glass px-4 py-2 text-xs font-semibold text-foreground shrink-0"
              >
                Unlock
              </button>
            </form>
          )}
        </div>
      )}

      {statusMsg && <p className="text-xs text-muted-foreground">{statusMsg}</p>}
    </section>
  );
}
