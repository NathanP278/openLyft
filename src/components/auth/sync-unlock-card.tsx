'use client';

import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { setSyncAuthLocked } from '@/lib/db/cloud-sync';

export interface SyncUnlockCardProps {
  onUnlocked: () => void | Promise<void>;
  compact?: boolean;
}

export function SyncUnlockCard({
  onUnlocked,
  compact = false,
}: SyncUnlockCardProps): React.ReactElement {
  const [passphrase, setPassphrase] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    if (!passphrase.trim()) {
      setError('Enter your sync access passphrase.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      let res: Response;
      try {
        res = await fetch('/api/auth/sync-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passphrase }),
        });
      } catch {
        setError('Could not reach authentication endpoint.');
        return;
      }

      if (!res.ok) {
        let message =
          res.status === 401
            ? 'Invalid sync passphrase.'
            : 'Could not unlock cloud sync.';
        try {
          const data = (await res.json()) as { error?: string };
          if (typeof data?.error === 'string' && data.error.trim().length > 0) {
            message = data.error;
          }
        } catch {
          // Ignore non-JSON error responses
        }
        setError(message);
        return;
      }

      setPassphrase('');
      setError(null);
      setSyncAuthLocked(false);

      try {
        await onUnlocked();
      } catch {
        // Post-unlock callback errors must not display an auth-endpoint failure
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className={compact ? 'flex flex-col sm:flex-row gap-2' : 'space-y-3'}>
        <div className="relative flex-1 min-w-0">
          <Lock
            className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="password"
            aria-label="Sync access passphrase"
            autoComplete="current-password"
            value={passphrase}
            onChange={(e) => {
              setPassphrase(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter sync access key (SYNC_ACCESS_KEY)"
            disabled={submitting}
            className={
              compact
                ? 'liquid-input-well w-full rounded-xl pl-8 pr-3 py-2 text-xs text-foreground'
                : 'liquid-input-well w-full rounded-2xl pl-9 pr-3.5 py-2.5 text-sm text-foreground'
            }
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className={
            compact
              ? 'touch-target rounded-full liquid-pill-glass px-4 py-2 text-xs font-semibold text-foreground shrink-0 disabled:opacity-50'
              : 'touch-target w-full rounded-full liquid-pill-primary px-4 py-2.5 text-sm font-semibold disabled:opacity-50'
          }
        >
          {submitting ? 'Unlocking…' : 'Unlock'}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
