'use client';

import React, { useState } from 'react';
import { HardDrive, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import {
  clearWebdavConfigLocal,
  listWebdavBackups,
  loadWebdavConfigLocal,
  restoreWebdavBackup,
  runWebdavBackup,
  saveWebdavConfigLocal,
  testWebdavConnection,
  type WebdavConfig,
  type WebdavIndexEntry,
} from '@/lib/backup/webdav';

export function WebdavPanel() {
  const [initial] = useState<WebdavConfig | null>(() => loadWebdavConfigLocal());
  const [url, setUrl] = useState(initial?.url ?? '');
  const [username, setUsername] = useState(initial?.username ?? '');
  const [password, setPassword] = useState(initial?.password ?? '');
  const [daily, setDaily] = useState(initial?.daily ?? true);
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<WebdavIndexEntry[]>([]);

  function buildConfig(): WebdavConfig {
    return { url, username, password, enabled, daily };
  }

  function handleSave() {
    try {
      const saved = saveWebdavConfigLocal({ ...buildConfig(), enabled: true });
      setUrl(saved.url);
      setEnabled(true);
      setMessage('Saved WebDAV configuration strictly on this device.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Invalid WebDAV URL.');
    }
  }

  async function handleTest() {
    setBusy(true);
    setMessage(null);
    try {
      const cfg = buildConfig();
      const res = await testWebdavConnection(cfg);
      if (res.ok) {
        setMessage(`Connected! Found ${res.backupCount} backup snapshot(s).`);
        setSnapshots(await listWebdavBackups(cfg));
      } else {
        setMessage(res.error);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Connection failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBackupNow() {
    setBusy(true);
    setMessage(null);
    try {
      const cfg = saveWebdavConfigLocal({ ...buildConfig(), enabled: true });
      setEnabled(true);
      const res = await runWebdavBackup(cfg);
      setMessage(`Uploaded ${res.name} (${Math.round(res.size / 1024)} KB).`);
      setSnapshots(await listWebdavBackups(cfg));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(fileName: string) {
    setBusy(true);
    setMessage(null);
    try {
      const cfg = buildConfig();
      const res = await restoreWebdavBackup(cfg, fileName, 'merge');
      setMessage(`Restored ${fileName} (merged ${res.counts.workouts ?? 0} workouts).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    clearWebdavConfigLocal();
    setUrl('');
    setUsername('');
    setPassword('');
    setEnabled(false);
    setSnapshots([]);
    setMessage('Removed WebDAV settings from this device.');
  }

  return (
    <section className="surface-glass-card rounded-2xl p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">WebDAV Daily Backup</h2>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          Device-only secret
        </span>
      </div>

      <p className="text-xs text-muted-foreground">
        Backs up directly from your browser to Nextcloud, ownCloud, Koofr, or a NAS (retains 14 daily
        snapshots). Credentials stay in device localStorage and are never synced or exported.
      </p>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://dav.example.com/openlift/"
          className="sm:col-span-2 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs"
        />
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="WebDAV username"
          className="rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs"
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="App password (stored on this device only)"
          className="rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-xs"
        />
      </div>

      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input
          type="checkbox"
          checked={daily}
          onChange={() => {
            const next = !daily;
            setDaily(next);
            if (enabled && url.trim()) {
              try {
                saveWebdavConfigLocal({ ...buildConfig(), daily: next });
              } catch {
                // Ignore invalid URL until saved
              }
            }
          }}
          className="h-4 w-4 accent-primary rounded"
        />
        Automatic daily backup on app open
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !url.trim()}
          onClick={handleSave}
          className="rounded-xl bg-muted/70 px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          Save
        </button>
        <button
          type="button"
          disabled={busy || !url.trim()}
          onClick={handleTest}
          className="rounded-xl bg-muted/70 px-3 py-2 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          Test Connection
        </button>
        <button
          type="button"
          disabled={busy || !url.trim()}
          onClick={handleBackupNow}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          Back Up Now
        </button>
        {enabled && (
          <button
            type="button"
            disabled={busy}
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs text-destructive hover:bg-destructive/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Disconnect
          </button>
        )}
      </div>

      {snapshots.length > 0 && (
        <div className="space-y-1.5 border-t border-border/50 pt-3">
          <div className="text-xs font-medium text-muted-foreground">Remote Snapshots</div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {snapshots.map((snap) => (
              <div
                key={snap.name}
                className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs"
              >
                <span className="font-mono truncate">{snap.name}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRestore(snap.name)}
                  className="text-primary font-semibold hover:underline shrink-0"
                >
                  Restore (Merge)
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </section>
  );
}
