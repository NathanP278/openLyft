import { cacheDb } from '@/lib/db/openlyft-db';
import {
  filterAndRankExercises,
  type ExerciseSearchFilters,
} from '@/lib/exercises/catalog-search';
import { readResponseAsJsonOrGzip } from '@/lib/exercises/gzip-reader';
import type { CatalogExercise } from '@/types/exercise';

export type { ExerciseSearchFilters };

export interface CatalogManifest {
  version: number;
  exerciseCount: number;
  catalogGzipBytes: number;
  catalogRawBytes: number;
  catalogSha256: string;
  artCount: number;
  artPackGzipBytes: number;
  artPackRawBytes: number;
  artPackSha256: string;
}

const MANIFEST_URL = '/data/catalog-manifest.json';
const CATALOG_URL = '/data/exercises-v1.json.gz';
const ART_PACK_URL = '/data/exercise-art-pack.json.gz';
const CATALOG_SHA_KEY = 'catalogSha256';
const ART_PACK_SHA_KEY = 'artPackSha256';

// Floor matching public/data/catalog-manifest.json artPackRawBytes so pre-flight
// quota refusal works immediately before any network round-trip.
const MIN_ART_PACK_RAW_BYTES = 22_535_973;
const MAX_ART_MEMORY_ENTRIES = 120;
const CACHED_MANIFEST_TIMEOUT_MS = 3000;
const CACHED_CATALOG_TIMEOUT_MS = 5000;
const PREFETCH_CONCURRENCY = 4;
const BULK_PUT_CHUNK_SIZE = 100;

let catalogMemoryCache: CatalogExercise[] | null = null;
let catalogLoadPromise: Promise<CatalogExercise[]> | null = null;
const artMemoryCache = new Map<string, string[]>();
const artInFlight = new Map<string, Promise<string[] | null>>();

function getArtFromMemory(slug: string): string[] | null {
  const existing = artMemoryCache.get(slug);
  if (!existing) return null;
  artMemoryCache.delete(slug);
  artMemoryCache.set(slug, existing);
  return existing;
}

function setArtInMemory(slug: string, frames: string[]): void {
  if (artMemoryCache.has(slug)) {
    artMemoryCache.delete(slug);
  } else if (artMemoryCache.size >= MAX_ART_MEMORY_ENTRIES) {
    const oldest = artMemoryCache.keys().next().value;
    if (oldest !== undefined) artMemoryCache.delete(oldest);
  }
  artMemoryCache.set(slug, frames);
}

function isValidFrames(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((frame) => typeof frame === 'string' && frame.length > 0)
  );
}

async function fetchWithOptionalTimeout(url: string, timeoutMs?: number): Promise<Response | null> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let signal: AbortSignal | undefined;

  if (typeof timeoutMs === 'number' && timeoutMs > 0) {
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      signal = controller.signal;
    } else if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      signal = AbortSignal.timeout(timeoutMs);
    }
  }

  const run = async (): Promise<Response | null> => {
    try {
      return signal ? await fetch(url, { signal }) : await fetch(url);
    } catch {
      return null;
    }
  };

  try {
    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      return await Promise.race([
        run(),
        new Promise<null>((resolve) => {
          timerId = setTimeout(() => {
            controller?.abort();
            resolve(null);
          }, timeoutMs);
        }),
      ]);
    }
    return await run();
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

async function fetchManifest(timeoutMs?: number): Promise<CatalogManifest | null> {
  try {
    const res = await fetchWithOptionalTimeout(MANIFEST_URL, timeoutMs);
    if (!res || !res.ok) return null;
    const data = (await res.json()) as Partial<CatalogManifest>;
    if (
      typeof data?.catalogSha256 === 'string' &&
      typeof data?.artPackRawBytes === 'number' &&
      typeof data?.artPackSha256 === 'string'
    ) {
      return data as CatalogManifest;
    }
    return null;
  } catch {
    return null;
  }
}

async function getAvailableStorageBytes(): Promise<number | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const { quota, usage } = await navigator.storage.estimate();
    if (typeof quota === 'number' && Number.isFinite(quota)) {
      const used = typeof usage === 'number' && Number.isFinite(usage) ? usage : 0;
      return Math.max(0, quota - used);
    }
  } catch {
    // Ignore restricted-context storage estimate errors
  }
  return null;
}

function isQuotaExceededError(err: unknown): boolean {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export function resetCatalogClientForTests(): void {
  catalogMemoryCache = null;
  catalogLoadPromise = null;
  artMemoryCache.clear();
  artInFlight.clear();
}

export function peekExerciseArt(slug: string): string[] | null {
  const clean = slug.trim();
  return clean ? (artMemoryCache.get(clean) ?? null) : null;
}

export async function loadExerciseCatalog(): Promise<CatalogExercise[]> {
  if (catalogMemoryCache && catalogMemoryCache.length > 0) return catalogMemoryCache;
  if (catalogLoadPromise) return catalogLoadPromise;

  catalogLoadPromise = (async () => {
    let cached: CatalogExercise[] = [];
    let cachedSha: string | null = null;
    try {
      const [exercises, meta] = await Promise.all([
        cacheDb.exercises.toArray(),
        cacheDb.catalogMeta.get(CATALOG_SHA_KEY),
      ]);
      cached = exercises;
      cachedSha = typeof meta?.value === 'string' ? meta.value : null;
    } catch {
      // Proceed to network tier if IndexedDB read fails
    }

    if (
      cached.length > 0 &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      catalogMemoryCache = cached;
      return cached;
    }

    const manifest = await fetchManifest(
      cached.length > 0 ? CACHED_MANIFEST_TIMEOUT_MS : undefined
    );
    if (cached.length > 0 && (!manifest || (cachedSha !== null && cachedSha === manifest.catalogSha256))) {
      catalogMemoryCache = cached;
      return cached;
    }

    try {
      const res = await fetchWithOptionalTimeout(
        CATALOG_URL,
        cached.length > 0 ? CACHED_CATALOG_TIMEOUT_MS : undefined
      );
      if (!res || !res.ok) {
        if (cached.length > 0) catalogMemoryCache = cached;
        return cached;
      }
      const parsed = await readResponseAsJsonOrGzip<CatalogExercise[]>(res, {
        totalBytesHint: manifest?.catalogGzipBytes,
      });
      if (!Array.isArray(parsed) || parsed.length === 0) {
        if (cached.length > 0) catalogMemoryCache = cached;
        return cached;
      }

      try {
        await cacheDb.transaction('rw', cacheDb.exercises, cacheDb.catalogMeta, async () => {
          await cacheDb.exercises.clear();
          await cacheDb.exercises.bulkPut(parsed);
          if (manifest?.catalogSha256) {
            await cacheDb.catalogMeta.put({
              key: CATALOG_SHA_KEY,
              value: manifest.catalogSha256,
              updatedAt: Date.now(),
            });
          }
        });
      } catch {
        // Non-fatal: still return parsed in-memory catalog
      }

      catalogMemoryCache = parsed;
      return parsed;
    } catch {
      if (cached.length > 0) catalogMemoryCache = cached;
      return cached;
    }
  })().finally(() => {
    catalogLoadPromise = null;
  });

  return catalogLoadPromise;
}

export async function searchExercises(
  query: string,
  filters?: ExerciseSearchFilters
): Promise<CatalogExercise[]> {
  const catalog = await loadExerciseCatalog();
  return filterAndRankExercises(catalog, query, filters);
}

export async function loadExerciseArt(slug: string): Promise<string[] | null> {
  const clean = slug.trim();
  if (!clean) return null;

  const mem = getArtFromMemory(clean);
  if (mem) return mem;

  const pending = artInFlight.get(clean);
  if (pending) return pending;

  const promise = (async (): Promise<string[] | null> => {
    try {
      const cached = await cacheDb.exerciseArtCache.get(clean);
      if (cached && isValidFrames(cached.frames)) {
        setArtInMemory(clean, cached.frames);
        return cached.frames;
      }
    } catch {
      // Fall through to network tier on IndexedDB errors
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (typeof caches !== 'undefined' && typeof window !== 'undefined') {
        try {
          const hit = await caches.match(
            new URL(`/art/${encodeURIComponent(clean)}.json`, window.location.origin).href
          );
          if (hit && hit.ok) {
            const payload = (await hit.json()) as { frames?: unknown };
            if (isValidFrames(payload?.frames)) {
              setArtInMemory(clean, payload.frames);
              return payload.frames;
            }
          }
        } catch {
          // Ignore cache inspection failures
        }
      }
      return null;
    }

    try {
      const res = await fetch(`/art/${encodeURIComponent(clean)}.json`);
      if (!res || !res.ok) return null;
      const payload = (await res.json()) as { frames?: unknown };
      if (!isValidFrames(payload?.frames)) return null;

      setArtInMemory(clean, payload.frames);
      try {
        await cacheDb.exerciseArtCache.put({
          slug: clean,
          frames: payload.frames,
          updatedAt: Date.now(),
        });
      } catch {
        // Non-fatal: still return loaded frames
      }
      return payload.frames;
    } catch {
      return null;
    }
  })().finally(() => {
    artInFlight.delete(clean);
  });

  artInFlight.set(clean, promise);
  return promise;
}

export async function prefetchRoutineArt(
  slugs: string[]
): Promise<{ cached: number; failed: number }> {
  const unique = Array.from(new Set(slugs.map((s) => s.trim()).filter(Boolean)));
  if (unique.length === 0) return { cached: 0, failed: 0 };

  let cached = 0;
  let failed = 0;
  const needDb: string[] = [];
  const missing: string[] = [];

  for (const slug of unique) {
    if (getArtFromMemory(slug)) cached += 1;
    else needDb.push(slug);
  }

  if (needDb.length > 0) {
    let records: Array<{ slug: string; frames: string[] } | undefined> = [];
    try {
      records = await cacheDb.exerciseArtCache.bulkGet(needDb);
    } catch {
      records = [];
    }
    for (let i = 0; i < needDb.length; i++) {
      const record = records[i];
      if (record && isValidFrames(record.frames)) {
        setArtInMemory(needDb[i], record.frames);
        cached += 1;
      } else {
        missing.push(needDb[i]);
      }
    }
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(PREFETCH_CONCURRENCY, missing.length) }, async () => {
    while (cursor < missing.length) {
      const slug = missing[cursor++];
      if (await loadExerciseArt(slug)) cached += 1;
      else failed += 1;
    }
  });
  await Promise.all(workers);
  return { cached, failed };
}

export async function downloadFullArtPack(
  onProgress?: (pct: number) => void
): Promise<{ ok: boolean; reason?: 'insufficient_quota' | 'offline' }> {
  let lastPct = -1;
  const report = (pct: number) => {
    if (!onProgress) return;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (clamped > lastPct) {
      lastPct = clamped;
      onProgress(clamped);
    }
  };

  const available = await getAvailableStorageBytes();
  let cachedPackSha: string | null = null;
  let cachedArtCount = 0;
  try {
    const [meta, count] = await Promise.all([
      cacheDb.catalogMeta.get(ART_PACK_SHA_KEY),
      cacheDb.exerciseArtCache.count(),
    ]);
    cachedPackSha = typeof meta?.value === 'string' ? meta.value : null;
    cachedArtCount = count;
  } catch {
    // Proceed to fresh download check
  }

  if (!cachedPackSha && available !== null && available < MIN_ART_PACK_RAW_BYTES * 2) {
    return { ok: false, reason: 'insufficient_quota' };
  }

  const manifest = await fetchManifest();
  if (
    manifest?.artPackSha256 &&
    cachedPackSha === manifest.artPackSha256 &&
    cachedArtCount >= manifest.artCount
  ) {
    report(100);
    return { ok: true };
  }

  const required = (manifest?.artPackRawBytes ?? MIN_ART_PACK_RAW_BYTES) * 2;
  if (available !== null && available < required) {
    return { ok: false, reason: 'insufficient_quota' };
  }

  try {
    await navigator.storage?.persist?.();
  } catch {
    // Best-effort persistent storage request
  }

  report(0);
  let response: Response;
  try {
    response = await fetch(ART_PACK_URL);
  } catch {
    return { ok: false, reason: 'offline' };
  }
  if (!response || !response.ok) return { ok: false, reason: 'offline' };

  let pack: Record<string, unknown>;
  try {
    const parsed = await readResponseAsJsonOrGzip<unknown>(response, {
      onProgress: report,
      totalBytesHint: manifest?.artPackGzipBytes,
      maxProgressPct: 75,
    });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, reason: 'offline' };
    }
    pack = parsed as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'offline' };
  }

  report(80);
  const now = Date.now();
  const records = Object.entries(pack)
    .filter(([slug, frames]) => Boolean(slug) && isValidFrames(frames))
    .map(([slug, frames]) => ({ slug, frames: frames as string[], updatedAt: now }));
  if (records.length === 0) return { ok: false, reason: 'offline' };

  try {
    const totalChunks = Math.max(1, Math.ceil(records.length / BULK_PUT_CHUNK_SIZE));
    for (let i = 0; i < records.length; i += BULK_PUT_CHUNK_SIZE) {
      await cacheDb.exerciseArtCache.bulkPut(records.slice(i, i + BULK_PUT_CHUNK_SIZE));
      report(80 + Math.round(((Math.floor(i / BULK_PUT_CHUNK_SIZE) + 1) / totalChunks) * 19));
    }
    await cacheDb.catalogMeta.put({
      key: ART_PACK_SHA_KEY,
      value: manifest?.artPackSha256 ?? 'downloaded',
      updatedAt: now,
    });
  } catch (err) {
    return { ok: false, reason: isQuotaExceededError(err) ? 'insufficient_quota' : 'offline' };
  }

  report(100);
  return { ok: true };
}
