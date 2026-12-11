'use client';

import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DownloadCloud, Image as ImageIcon } from 'lucide-react';
import { cacheDb } from '@/lib/db/openlyft-db';
import { downloadFullArtPack } from '@/lib/exercises/catalog-client';

export function OfflineArtPanel() {
  const cachedCount = useLiveQuery(() => cacheDb.exerciseArtCache.count(), [], 0);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  async function handleDownloadPack() {
    setDownloading(true);
    setProgress('Downloading offline vector art pack…');
    try {
      const result = await downloadFullArtPack((pct) => {
        setProgress(`Downloading & caching offline art… ${pct}%`);
      });
      if (!result.ok) {
        setProgress(
          result.reason === 'insufficient_quota'
            ? 'Not enough free browser storage quota to cache the full art pack.'
            : 'Offline — connect briefly to download the art pack.',
        );
      } else {
        setProgress('Offline art pack cached and ready for zero-signal workouts.');
      }
    } catch (err) {
      setProgress(err instanceof Error ? err.message : 'Failed to download offline art pack.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="surface-glass-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">Offline Exercise Art Pack</h2>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          {cachedCount} cached
        </span>
      </div>

      <p className="text-xs text-muted-foreground">
        Cache all 473 CC BY-SA vector exercise animations in IndexedDB for instant offline playback
        in zero-signal basement gyms.
      </p>

      <button
        type="button"
        disabled={downloading}
        onClick={handleDownloadPack}
        className="inline-flex items-center gap-2 rounded-xl bg-muted/70 px-4 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-50"
      >
        <DownloadCloud className="h-3.5 w-3.5" />
        {downloading ? 'Downloading…' : 'Download Full Offline Art Pack'}
      </button>

      {progress && <p className="text-xs text-muted-foreground">{progress}</p>}
    </section>
  );
}
