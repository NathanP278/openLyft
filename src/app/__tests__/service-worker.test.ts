import fs from 'node:fs';
import { describe, it, expect, vi } from 'vitest';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('vanilla Service Worker contract (Review Focus #5)', () => {
  it('keeps /api/* and .json.gz archives network-only and uses network-first for HTML navigations', () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("CACHE_NAME = 'openlyft-v1'");
    expect(sw).toContain("pathname.startsWith('/api/')");
    expect(sw).toContain(".endsWith('.json.gz')");
    expect(sw).toContain("request.mode === 'navigate'");
  });

  it('precaches core shell routes and uses cache-first for /art/*.json', () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    for (const asset of [
      "'/'",
      "'/routines'",
      "'/workout'",
      "'/stats'",
      "'/exercises'",
      "'/settings'",
      "'/manifest.webmanifest'",
      "'/icons/icon-192.png'",
      "'/icons/icon-512.png'",
      "'/data/catalog-manifest.json'",
    ]) {
      expect(sw).toContain(asset);
    }
    expect(sw).toContain("pathname.startsWith('/art/')");
    expect(sw).toContain(".endsWith('.json')");
  });

  it('caches /art/body/*.webp assets for offline body heatmap rendering', () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain('/art/body/');
    expect(sw).toContain('.webp');
  });

  it('guards every cache.put() with .catch() and falls back to Response.error() on offline misses', () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    const putCalls = sw.match(/cache\.put\([^\n]+/g) ?? [];
    expect(putCalls.length).toBeGreaterThanOrEqual(3);
    for (const call of putCalls) {
      expect(call).toContain('.catch(');
    }
    expect(sw).toContain('Response.error()');
  });

  it('ships valid 192x192 and 512x512 PNG app icons', () => {
    for (const [iconPath, expectedDim] of [
      ['public/icons/icon-192.png', 192],
      ['public/icons/icon-512.png', 512],
    ] as const) {
      const buf = fs.readFileSync(iconPath);
      expect(buf.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      expect(width).toBe(expectedDim);
      expect(height).toBe(expectedDim);
    }
  });

  it('bypasses Cache Storage for /api/*, .json.gz, and RSC requests, registers waitUntil synchronously, and resolves offline misses to Response.error()', async () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    const listeners = new Map<string, (event: unknown) => void>();
    const cachePut = vi.fn().mockResolvedValue(undefined);
    const cacheMatch = vi.fn().mockResolvedValue(undefined);
    const cacheObj = { add: vi.fn(), put: cachePut, match: cacheMatch };
    const cachesOpen = vi.fn().mockResolvedValue(cacheObj);
    const mockCaches = { open: cachesOpen, keys: vi.fn().mockResolvedValue([]), delete: vi.fn() };
    const mockFetch = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    const mockSelf = {
      location: { origin: 'https://openlyft.app' },
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
      skipWaiting: vi.fn().mockResolvedValue(undefined),
      clients: { claim: vi.fn().mockResolvedValue(undefined) },
    };

    const runner = new Function('self', 'caches', 'fetch', 'Response', 'URL', sw);
    runner(mockSelf, mockCaches, mockFetch, Response, URL);

    const fetchHandler = listeners.get('fetch');
    expect(fetchHandler).toBeDefined();

    const dispatchFetch = async (
      url: string,
      opts?: { mode?: string; headers?: Record<string, string> }
    ): Promise<Response | undefined> => {
      const state: { responded: Promise<Response> | null } = { responded: null };
      const waitPromises: Promise<unknown>[] = [];
      let dispatched = false;
      const headers = new Headers(opts?.headers);
      const event = {
        request: { method: 'GET', url, mode: opts?.mode ?? 'cors', headers },
        respondWith: (p: Promise<Response>) => {
          state.responded = p;
        },
        waitUntil: (p: Promise<unknown>) => {
          if (dispatched) {
            throw new DOMException('Async waitUntil() is disallowed', 'InvalidStateError');
          }
          waitPromises.push(p);
        },
      };
      fetchHandler!(event);
      dispatched = true;
      const response = state.responded ? await state.responded : undefined;
      await Promise.all(waitPromises);
      return response;
    };

    // 1. /api/*, .json.gz, RSC header, and ?_rsc query must bypass Cache Storage completely
    for (const [url, headers] of [
      ['https://openlyft.app/api/db/sync', undefined],
      ['https://openlyft.app/data/exercises-v1.json.gz', undefined],
      ['https://openlyft.app/routines', { RSC: '1' }],
      ['https://openlyft.app/routines?_rsc=abc123', undefined],
    ] as const) {
      cachesOpen.mockClear();
      mockFetch.mockClear();
      await dispatchFetch(url, { headers });
      expect(cachesOpen).not.toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledTimes(1);
    }

    // 2. Online navigation & static requests register waitUntil synchronously (no InvalidStateError)
    mockFetch.mockImplementation(() => Promise.resolve(new Response('page', { status: 200 })));
    await dispatchFetch('https://openlyft.app/routines', { mode: 'navigate' });
    await dispatchFetch('https://openlyft.app/art/bench-press.json');
    await dispatchFetch('https://openlyft.app/art/body/male-front.webp');
    await dispatchFetch('https://openlyft.app/_next/static/chunk.js');
    expect(cachePut).toHaveBeenCalledTimes(4);

    // 3. Offline cache misses resolve to Response.error()
    mockFetch.mockRejectedValue(new TypeError('Offline'));
    for (const [url, mode] of [
      ['https://openlyft.app/routines', 'navigate'],
      ['https://openlyft.app/art/missing.json', 'cors'],
      ['https://openlyft.app/_next/static/missing.js', 'cors'],
    ] as const) {
      const res = await dispatchFetch(url, { mode });
      expect(res?.type).toBe('error');
    }
  });
});
