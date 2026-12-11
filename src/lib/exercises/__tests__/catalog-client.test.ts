import { createElement } from 'react';
import { gzipSync } from 'node:zlib';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { cacheDb } from '@/lib/db/openlift-db';
import type { CatalogExercise } from '@/types/exercise';
import {
  loadExerciseCatalog,
  searchExercises,
  loadExerciseArt,
  peekExerciseArt,
  prefetchRoutineArt,
  downloadFullArtPack,
  resetCatalogClientForTests,
} from '@/lib/exercises/catalog-client';
import { ExerciseArt } from '@/components/exercises/exercise-art';

const SAMPLE_EXERCISES: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    aliases: ['Flat Bench', 'BB Bench'],
    artSlug: 'bench-press',
    instructions: ['Lower bar to mid-chest and press up.'],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'front-delts'],
    equipment: 'barbell',
  },
  {
    id: 'incline-dumbbell-press',
    name: 'Incline Dumbbell Press',
    aliases: ['Incline DB Bench'],
    artSlug: 'incline-dumbbell-press',
    instructions: ['Press dumbbells on a 30-degree incline bench.'],
    primaryMuscle: 'chest',
    secondaryMuscles: ['front-delts', 'triceps'],
    equipment: 'dumbbell',
    dbLoadDefault: 'each',
  },
  {
    id: 'bench-dip',
    name: 'Bench Dip',
    aliases: ['Triceps Bench Dip'],
    artSlug: 'bench-dip',
    instructions: ['Lower hips in front of bench and extend elbows.'],
    primaryMuscle: 'triceps',
    secondaryMuscles: ['chest', 'front-delts'],
    equipment: 'bodyweight',
  },
  {
    id: 'ab-wheel',
    name: 'Ab Wheel Rollout',
    aliases: ['Ab Roller'],
    artSlug: 'ab-wheel',
    instructions: ['Roll wheel forward while bracing core.'],
    primaryMuscle: 'abs',
    secondaryMuscles: ['lats'],
    equipment: 'other',
  },
];

const SAMPLE_MANIFEST = {
  version: 1,
  exerciseCount: SAMPLE_EXERCISES.length,
  catalogGzipBytes: 512,
  catalogRawBytes: 1024,
  catalogSha256: 'sha-catalog-v1',
  artCount: 2,
  artPackGzipBytes: 256,
  artPackRawBytes: 22_535_973,
  artPackSha256: 'sha-art-pack-v1',
};

function makeGzipResponse(payload: unknown): Response {
  const gz = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
  return new Response(new Uint8Array(gz), {
    status: 200,
    headers: {
      'Content-Type': 'application/gzip',
      'Content-Length': String(gz.byteLength),
    },
  });
}

function makeJsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('catalog-client 3-tier art cache', () => {
  beforeEach(async () => {
    resetCatalogClientForTests();
    await cacheDb.delete();
    await cacheDb.open();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns null cleanly when offline and art is uncached (Review Focus #4)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const frames = await loadExerciseArt('ab-wheel');
    expect(frames).toBeNull();
  });

  it('refuses full offline art pack download when storage quota is insufficient (Review Focus #4)', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        estimate: async () => ({ quota: 10_000_000, usage: 9_000_000 }),
        persist: async () => false,
      },
    });
    const res = await downloadFullArtPack();
    expect(res).toEqual({ ok: false, reason: 'insufficient_quota' });
  });

  it('loads art from network, persists to cacheDb, and serves offline from IndexedDB/memory', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      makeJsonResponse({
        slug: 'ab-wheel',
        viewBox: '0 0 512 512',
        frames: ['M10 10L50 50', 'M20 20L60 60'],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await loadExerciseArt('ab-wheel');
    expect(first).toEqual(['M10 10L50 50', 'M20 20L60 60']);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Confirm IndexedDB persistence
    const stored = await cacheDb.exerciseArtCache.get('ab-wheel');
    expect(stored?.frames).toEqual(['M10 10L50 50', 'M20 20L60 60']);

    // Clear in-memory LRU and go offline -> should hydrate from cacheDb
    resetCatalogClientForTests();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')));

    const second = await loadExerciseArt('ab-wheel');
    expect(second).toEqual(['M10 10L50 50', 'M20 20L60 60']);
  });

  it('returns null cleanly on 404 or malformed art payloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('Not found', { status: 404 }))
        .mockResolvedValueOnce(makeJsonResponse({ slug: 'bad', frames: [] }))
    );

    expect(await loadExerciseArt('missing-exercise')).toBeNull();
    expect(await loadExerciseArt('bad')).toBeNull();
  });

  it('loads gzipped catalog into cacheDb, skips re-download on SHA match, and falls back offline', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('catalog-manifest.json')) {
        return makeJsonResponse(SAMPLE_MANIFEST);
      }
      if (url.includes('exercises-v1.json.gz')) {
        return makeGzipResponse(SAMPLE_EXERCISES);
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const loaded = await loadExerciseCatalog();
    expect(loaded).toHaveLength(SAMPLE_EXERCISES.length);
    expect(await cacheDb.exercises.count()).toBe(SAMPLE_EXERCISES.length);
    expect((await cacheDb.catalogMeta.get('catalogSha256'))?.value).toBe('sha-catalog-v1');

    // Clear memory cache: manifest SHA matches -> should NOT re-fetch exercises-v1.json.gz
    resetCatalogClientForTests();
    fetchMock.mockClear();

    const fromCacheOnline = await loadExerciseCatalog();
    expect(fromCacheOnline).toHaveLength(SAMPLE_EXERCISES.length);
    expect(
      fetchMock.mock.calls.some(([u]) => String(u).includes('exercises-v1.json.gz'))
    ).toBe(false);

    // Clear memory cache and go offline -> returns cached exercises from IndexedDB
    resetCatalogClientForTests();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')));

    const fromCacheOffline = await loadExerciseCatalog();
    expect(fromCacheOffline).toHaveLength(SAMPLE_EXERCISES.length);

    // Clear memory cache and update manifest SHA -> re-downloads catalog
    resetCatalogClientForTests();
    const updatedList = [...SAMPLE_EXERCISES.slice(0, 2)];
    const updateFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('catalog-manifest.json')) {
        return makeJsonResponse({ ...SAMPLE_MANIFEST, catalogSha256: 'sha-catalog-v2' });
      }
      if (url.includes('exercises-v1.json.gz')) {
        return makeGzipResponse(updatedList);
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', updateFetch);

    const refreshed = await loadExerciseCatalog();
    expect(refreshed).toHaveLength(2);
    expect((await cacheDb.catalogMeta.get('catalogSha256'))?.value).toBe('sha-catalog-v2');
  });

  it('searches exercises offline across names, aliases, muscles, equipment with filters and ranking', async () => {
    await cacheDb.exercises.bulkPut(SAMPLE_EXERCISES);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')));

    // Prefix/exact match ranks ahead of substring matches
    const benchResults = await searchExercises('bench');
    expect(benchResults.map((e) => e.id)).toEqual([
      'bench-dip',
      'barbell-bench-press',
      'incline-dumbbell-press',
    ]);

    // Exact alias match ranks first
    const aliasResults = await searchExercises('ab roller');
    expect(aliasResults[0]?.id).toBe('ab-wheel');

    // Composable filters: muscle + equipment
    const chestDb = await searchExercises('', {
      muscle: 'chest',
      equipment: 'dumbbell',
    });
    expect(chestDb.map((e) => e.id)).toEqual(['incline-dumbbell-press']);

    // Favourites filter + used boost
    const favs = await searchExercises('', {
      favouritesOnly: true,
      favIds: new Set(['barbell-bench-press', 'ab-wheel']),
      usedIds: new Set(['ab-wheel']),
    });
    expect(favs.map((e) => e.id)).toEqual(['ab-wheel', 'barbell-bench-press']);
  });

  it('prefetchRoutineArt deduplicates, skips already-cached slugs, and counts cached vs failed', async () => {
    await cacheDb.exerciseArtCache.put({
      slug: 'ab-wheel',
      frames: ['M1 1L2 2'],
      updatedAt: Date.now(),
    });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/art/bench-press.json')) {
        return makeJsonResponse({
          slug: 'bench-press',
          viewBox: '0 0 512 512',
          frames: ['M0 0L10 10'],
        });
      }
      return new Response('Missing', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const summary = await prefetchRoutineArt([
      'ab-wheel',
      'ab-wheel',
      'bench-press',
      'missing-slug',
      'bench-press',
    ]);

    expect(summary).toEqual({ cached: 2, failed: 1 });
    // ab-wheel was already in cacheDb, so fetch only ran for bench-press and missing-slug
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('downloads full gzipped art pack when quota is sufficient, requests persist(), and reports progress', async () => {
    const persistMock = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('navigator', {
      storage: {
        estimate: async () => ({ quota: 200_000_000, usage: 10_000_000 }),
        persist: persistMock,
      },
    });

    const artPack = {
      'ab-wheel': ['M10 10L20 20', 'M30 30L40 40'],
      'bench-press': ['M5 5L15 15'],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('catalog-manifest.json')) {
        return makeJsonResponse(SAMPLE_MANIFEST);
      }
      if (url.includes('exercise-art-pack.json.gz')) {
        return makeGzipResponse(artPack);
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const progressValues: number[] = [];
    const res = await downloadFullArtPack((pct) => progressValues.push(pct));

    expect(res).toEqual({ ok: true });
    expect(persistMock).toHaveBeenCalledTimes(1);
    expect(progressValues.length).toBeGreaterThan(0);
    expect(progressValues[progressValues.length - 1]).toBe(100);
    expect(await cacheDb.exerciseArtCache.count()).toBe(2);
    expect((await cacheDb.catalogMeta.get('artPackSha256'))?.value).toBe('sha-art-pack-v1');
  });

  it('returns offline reason when quota is sufficient but network fails during full art pack download', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        estimate: async () => ({ quota: 200_000_000, usage: 10_000_000 }),
        persist: async () => true,
      },
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const res = await downloadFullArtPack();
    expect(res).toEqual({ ok: false, reason: 'offline' });
  });

  it('refuses download if manifest artPackRawBytes * 2 exceeds available quota after pre-flight', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        estimate: async () => ({ quota: 50_000_000, usage: 0 }),
        persist: async () => true,
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        makeJsonResponse({ ...SAMPLE_MANIFEST, artPackRawBytes: 30_000_000 })
      )
    );

    const res = await downloadFullArtPack();
    expect(res).toEqual({ ok: false, reason: 'insufficient_quota' });
  });

  it('peekExerciseArt is strictly read-only and does not mutate LRU eviction order', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const slug = String(input).split('/').pop()?.replace('.json', '') ?? 'unknown';
        return makeJsonResponse({ slug, viewBox: '0 0 512 512', frames: [`M0 0L1 ${slug.length}`] });
      })
    );

    for (let i = 0; i < 120; i++) {
      await loadExerciseArt(`slug-${i}`);
    }

    // Read-only peek on the oldest entry must NOT refresh its LRU position
    expect(peekExerciseArt('slug-0')).toEqual(['M0 0L1 6']);

    // Inserting entry #121 should evict slug-0 (oldest), keeping slug-1
    await loadExerciseArt('slug-120');
    expect(peekExerciseArt('slug-0')).toBeNull();
    expect(peekExerciseArt('slug-1')).not.toBeNull();
  });

  it('bounds manifest wait with timeout when IndexedDB catalog is already cached (lie-fi fallback)', async () => {
    await cacheDb.exercises.bulkPut(SAMPLE_EXERCISES);
    let capturedSignal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => {
          // Simulates hanging captive-portal / lie-fi request
        });
      })
    );

    vi.useFakeTimers();
    const loadPromise = loadExerciseCatalog();

    await vi.advanceTimersByTimeAsync(3000);
    const result = await loadPromise;

    expect(result).toHaveLength(SAMPLE_EXERCISES.length);
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('preserves cached catalog on empty network array and succeeds downloadFullArtPack when already installed under tight quota', async () => {
    await cacheDb.exercises.bulkPut(SAMPLE_EXERCISES);
    await cacheDb.catalogMeta.put({ key: 'catalogSha256', value: 'old-sha', updatedAt: Date.now() });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('catalog-manifest.json')) return makeJsonResponse(SAMPLE_MANIFEST);
        if (url.includes('exercises-v1.json.gz')) return makeGzipResponse([]);
        return new Response('Not found', { status: 404 });
      })
    );

    const catalog = await loadExerciseCatalog();
    expect(catalog).toHaveLength(SAMPLE_EXERCISES.length);
    expect(await cacheDb.exercises.count()).toBe(SAMPLE_EXERCISES.length);

    // Already-installed art pack returns ok: true even when remaining storage quota is tight
    await cacheDb.exerciseArtCache.bulkPut([
      { slug: 'ab-wheel', frames: ['M1 1L2 2'], updatedAt: Date.now() },
      { slug: 'bench-press', frames: ['M3 3L4 4'], updatedAt: Date.now() },
    ]);
    await cacheDb.catalogMeta.put({
      key: 'artPackSha256',
      value: SAMPLE_MANIFEST.artPackSha256,
      updatedAt: Date.now(),
    });
    vi.stubGlobal('navigator', {
      storage: {
        estimate: async () => ({ quota: 30_000_000, usage: 29_000_000 }),
        persist: async () => true,
      },
    });
    const alreadyInstalled = await downloadFullArtPack();
    expect(alreadyInstalled).toEqual({ ok: true });

    // Empty art pack payload returns offline and does not mark installed
    await cacheDb.exerciseArtCache.clear();
    await cacheDb.catalogMeta.delete('artPackSha256');
    vi.stubGlobal('navigator', {
      storage: {
        estimate: async () => ({ quota: 200_000_000, usage: 0 }),
        persist: async () => true,
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('catalog-manifest.json')) return makeJsonResponse(SAMPLE_MANIFEST);
        if (url.includes('exercise-art-pack.json.gz')) return makeGzipResponse({});
        return new Response('Not found', { status: 404 });
      })
    );
    const emptyPackRes = await downloadFullArtPack();
    expect(emptyPackRes).toEqual({ ok: false, reason: 'offline' });
    expect(await cacheDb.catalogMeta.get('artPackSha256')).toBeUndefined();
  });
});

describe('<ExerciseArt /> renderer', () => {
  beforeEach(async () => {
    resetCatalogClientForTests();
    await cacheDb.delete();
    await cacheDb.open();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders Dumbbell fallback when slug is missing or offline art is uncached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Offline')));

    const { rerender } = render(createElement(ExerciseArt, { size: 64 }));
    expect(screen.getByTestId('exercise-art-fallback')).toBeInTheDocument();

    rerender(createElement(ExerciseArt, { slug: 'ab-wheel', size: 64 }));
    await waitFor(() => {
      expect(screen.getByTestId('exercise-art-fallback')).toBeInTheDocument();
    });
  });

  it('renders theme-tinted SVG paths with evenodd fillRule and crossfades frames every 1500ms', async () => {
    await cacheDb.exerciseArtCache.put({
      slug: 'ab-wheel',
      frames: ['M10 10L50 50', 'M20 20L60 60'],
      updatedAt: Date.now(),
    });

    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation(() => ({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );

    vi.useFakeTimers();
    render(createElement(ExerciseArt, { slug: 'ab-wheel', size: 72, animate: true }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const svg = screen.getByTestId('exercise-art-svg');
    expect(svg).toHaveAttribute('viewBox', '0 0 512 512');
    expect(svg).toHaveAttribute('fill', 'currentColor');

    const paths = svg.querySelectorAll('path');
    expect(paths).toHaveLength(2);
    expect(paths[0]).toHaveAttribute('fill-rule', 'evenodd');
    expect(paths[0]).toHaveAttribute('data-active', 'true');
    expect(paths[1]).toHaveAttribute('data-active', 'false');

    act(() => {
      vi.advanceTimersByTime(1500);
    });

    expect(paths[0]).toHaveAttribute('data-active', 'false');
    expect(paths[1]).toHaveAttribute('data-active', 'true');
  });

  it('pauses frame crossfade when prefers-reduced-motion: reduce is active', async () => {
    await cacheDb.exerciseArtCache.put({
      slug: 'ab-wheel',
      frames: ['M10 10L50 50', 'M20 20L60 60'],
      updatedAt: Date.now(),
    });

    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation(() => ({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );

    vi.useFakeTimers();
    render(createElement(ExerciseArt, { slug: 'ab-wheel', size: 72, animate: true }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const svg = screen.getByTestId('exercise-art-svg');
    const paths = svg.querySelectorAll('path');
    expect(paths[0]).toHaveAttribute('data-active', 'true');

    act(() => {
      vi.advanceTimersByTime(4500);
    });

    expect(paths[0]).toHaveAttribute('data-active', 'true');
    expect(paths[1]).toHaveAttribute('data-active', 'false');
  });

  it('pauses frame crossfade when animate={false}', async () => {
    await cacheDb.exerciseArtCache.put({
      slug: 'ab-wheel',
      frames: ['M10 10L50 50', 'M20 20L60 60'],
      updatedAt: Date.now(),
    });

    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation(() => ({
        matches: false,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }))
    );

    vi.useFakeTimers();
    render(createElement(ExerciseArt, { slug: 'ab-wheel', size: 72, animate: false }));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const paths = screen.getByTestId('exercise-art-svg').querySelectorAll('path');
    expect(paths[0]).toHaveAttribute('data-active', 'true');

    act(() => {
      vi.advanceTimersByTime(4500);
    });

    expect(paths[0]).toHaveAttribute('data-active', 'true');
    expect(paths[1]).toHaveAttribute('data-active', 'false');
  });

  it('commits loaded state on slug change to cached entry so mounted art survives LRU eviction', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const slug = String(input).split('/').pop()?.replace('.json', '') ?? 'unknown';
        return makeJsonResponse({
          slug,
          viewBox: '0 0 512 512',
          frames: [`M1 1L10 10`, `M2 2L20 20`],
        });
      })
    );

    await loadExerciseArt('slug-a');
    await loadExerciseArt('slug-b');

    const { rerender } = render(createElement(ExerciseArt, { slug: 'slug-a', size: 64, animate: false }));
    expect(screen.getByTestId('exercise-art-svg')).toHaveAttribute('data-exercise-art-slug', 'slug-a');

    // Switch to already-cached slug-b and flush async effect
    rerender(createElement(ExerciseArt, { slug: 'slug-b', size: 64, animate: false }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Evict slug-b from the 120-entry LRU while mounted
    for (let i = 0; i < 120; i++) {
      await loadExerciseArt(`evict-${i}`);
    }
    expect(peekExerciseArt('slug-b')).toBeNull();

    // Force re-render with same slug: loaded state remains authoritative (no fallback collapse)
    rerender(createElement(ExerciseArt, { slug: 'slug-b', size: 72, animate: false }));
    const svg = screen.getByTestId('exercise-art-svg');
    expect(svg).toHaveAttribute('data-exercise-art-slug', 'slug-b');
    expect(svg.querySelectorAll('path')).toHaveLength(2);
  });
});
