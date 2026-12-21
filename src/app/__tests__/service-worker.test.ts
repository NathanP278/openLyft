import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildPrecacheManifest, SW_APP_ROUTES, SW_CORE_ASSETS } from '@/lib/pwa/precache-manifest';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface MockCacheStore {
  map: Map<string, Response>;
  put: ReturnType<typeof vi.fn>;
  match: ReturnType<typeof vi.fn>;
  keys: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
}

function createInMemoryCaches() {
  const stores = new Map<string, MockCacheStore>();

  const getStore = (name: string): MockCacheStore => {
    let store = stores.get(name);
    if (!store) {
      const map = new Map<string, Response>();
      store = {
        map,
        put: vi.fn(async (req: RequestInfo | URL, res: Response) => {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          map.set(key, res.clone());
        }),
        match: vi.fn(async (req: RequestInfo | URL) => {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          const hit = map.get(key);
          return hit ? hit.clone() : undefined;
        }),
        keys: vi.fn(async () => Array.from(map.keys()).map((url) => ({ url }))),
        delete: vi.fn(async (req: RequestInfo | URL | { url: string }) => {
          const key = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          return map.delete(key);
        }),
      };
      stores.set(name, store);
    }
    return store;
  };

  const mockCaches = {
    open: vi.fn(async (name: string) => getStore(name)),
    keys: vi.fn(async () => Array.from(stores.keys())),
    delete: vi.fn(async (name: string) => stores.delete(name)),
  };

  return { stores, getStore, mockCaches };
}

function bootServiceWorker(opts?: {
  onLine?: boolean;
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}) {
  const sw = fs.readFileSync('public/sw.js', 'utf8');
  const listeners = new Map<string, (event: unknown) => void>();
  const { stores, getStore, mockCaches } = createInMemoryCaches();
  const mockFetch = vi.fn(
    opts?.fetchImpl ?? (async () => new Response('ok', { status: 200 }))
  );
  const postedMessages: unknown[] = [];
  const mockNavigator = { onLine: opts?.onLine ?? true };
  const mockSelf = {
    location: { origin: 'https://openlyft.app' },
    navigator: mockNavigator,
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: {
      claim: vi.fn().mockResolvedValue(undefined),
      matchAll: vi.fn().mockResolvedValue([
        { postMessage: (msg: unknown) => postedMessages.push(msg) },
      ]),
    },
  };

  const runner = new Function(
    'self',
    'caches',
    'fetch',
    'Response',
    'URL',
    'URLSearchParams',
    'AbortController',
    sw
  );
  runner(mockSelf, mockCaches, mockFetch, Response, URL, URLSearchParams, AbortController);

  const dispatchLifecycle = async (type: 'install' | 'activate') => {
    const handler = listeners.get(type);
    expect(handler).toBeDefined();
    const waitPromises: Promise<unknown>[] = [];
    handler!({ waitUntil: (p: Promise<unknown>) => waitPromises.push(p) });
    await Promise.all(waitPromises);
  };

  const dispatchMessage = async (data: unknown): Promise<unknown> => {
    const handler = listeners.get('message');
    expect(handler).toBeDefined();
    const waitPromises: Promise<unknown>[] = [];
    let reply: unknown = null;
    const port = { postMessage: (msg: unknown) => { reply = msg; } };
    handler!({
      data,
      ports: [port],
      waitUntil: (p: Promise<unknown>) => waitPromises.push(p),
    });
    await Promise.all(waitPromises);
    return reply;
  };

  const dispatchFetch = async (
    url: string,
    fetchOpts?: { mode?: string; headers?: Record<string, string> }
  ): Promise<Response | undefined> => {
    const handler = listeners.get('fetch');
    expect(handler).toBeDefined();
    const state: { responded: Promise<Response> | null } = { responded: null };
    const waitPromises: Promise<unknown>[] = [];
    let dispatched = false;
    const headers = new Headers(fetchOpts?.headers);
    const event = {
      request: { method: 'GET', url, mode: fetchOpts?.mode ?? 'cors', headers },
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
    handler!(event);
    dispatched = true;
    const response = state.responded ? await state.responded : undefined;
    await Promise.all(waitPromises);
    return response;
  };

  return {
    stores,
    getStore,
    mockCaches,
    mockFetch,
    mockSelf,
    mockNavigator,
    postedMessages,
    dispatchLifecycle,
    dispatchMessage,
    dispatchFetch,
  };
}

describe('resilient offline-first Service Worker v2 contract', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('precaches all 7 app routes (including /sessions), core assets, static chunks, and CSS-referenced fonts on install', async () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("SHELL_CACHE = 'openlyft-shell-v2'");
    expect(sw).toContain("RSC_CACHE = 'openlyft-rsc-v2'");
    expect(sw).toContain("ART_CACHE = 'openlyft-art-v2'");
    expect(sw).toContain("'/sessions'");
    expect(sw).toContain("pathname.startsWith('/api/')");
    expect(sw).toContain(".endsWith('.json.gz')");

    // Guard every cache.put() with .catch()
    const putCalls = sw.match(/cache\.put\([^\n]+/g) ?? [];
    expect(putCalls.length).toBeGreaterThanOrEqual(4);
    for (const call of putCalls) {
      expect(call).toContain('.catch(');
    }

    const env = bootServiceWorker({
      fetchImpl: async (input) => {
        const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (u.endsWith('/sw-manifest.json')) {
          return new Response(
            JSON.stringify({
              version: 2,
              buildId: 'build-v1',
              routes: [...SW_APP_ROUTES],
              coreAssets: [...SW_CORE_ASSETS],
              staticAssets: ['/_next/static/chunks/app-main.js', '/_next/static/css/app.css'],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (u.endsWith('/_next/static/css/app.css')) {
          return new Response(
            '@font-face{src:url(/_next/static/media/geist-sans.woff2) format("woff2")}',
            { status: 200, headers: { 'Content-Type': 'text/css' } }
          );
        }
        if (u.endsWith('/_next/static/media/geist-sans.woff2') || u.endsWith('/_next/static/chunks/app-main.js') || u.endsWith('/_next/static/chunks/discovered.js')) {
          return new Response('asset-bytes', { status: 200 });
        }
        if (SW_APP_ROUTES.some((r) => u === `https://openlyft.app${r}`)) {
          return new Response(
            `<!doctype html><html><script src="/_next/static/chunks/discovered.js"></script><body>${u}</body></html>`,
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
        return new Response('ok', { status: 200 });
      },
    });

    await env.dispatchLifecycle('install');
    expect(env.mockSelf.skipWaiting).toHaveBeenCalledTimes(1);

    const shell = env.getStore('openlyft-shell-v2');
    const art = env.getStore('openlyft-art-v2');

    for (const route of SW_APP_ROUTES) {
      expect(shell.map.has(`https://openlyft.app${route}`)).toBe(true);
    }
    expect(shell.map.has('https://openlyft.app/_next/static/chunks/app-main.js')).toBe(true);
    expect(shell.map.has('https://openlyft.app/_next/static/chunks/discovered.js')).toBe(true);
    expect(shell.map.has('https://openlyft.app/_next/static/css/app.css')).toBe(true);
    expect(shell.map.has('https://openlyft.app/_next/static/media/geist-sans.woff2')).toBe(true);
    expect(art.map.has('https://openlyft.app/art/body/male-front.webp')).toBe(true);

    // Activate removes obsolete v1 cache without touching v2 caches
    env.getStore('openlyft-v1');
    await env.dispatchLifecycle('activate');
    expect(env.stores.has('openlyft-v1')).toBe(false);
    expect(env.stores.has('openlyft-shell-v2')).toBe(true);
    expect(env.mockSelf.clients.claim).toHaveBeenCalledTimes(1);
  });

  it('serves all cached routes offline (including query-param URLs like /stats?tab=muscles) and isolates RSC from HTML', async () => {
    const env = bootServiceWorker({
      fetchImpl: async (input) => {
        const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (u.includes('/sessions')) {
          return new Response('0:["$","div",null,{"children":"Sessions RSC"}]', {
            status: 200,
            headers: { 'Content-Type': 'text/x-component' },
          });
        }
        if (u.endsWith('/stats')) {
          return new Response('<html><body>Stats Shell</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        return new Response('<html><body>Home Shell</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      },
    });

    // Warm / and /stats HTML online, plus an RSC response for /sessions
    await env.dispatchFetch('https://openlyft.app/', { mode: 'navigate' });
    await env.dispatchFetch('https://openlyft.app/stats', { mode: 'navigate' });
    await env.dispatchFetch('https://openlyft.app/sessions?_rsc=abc', {
      headers: { RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' },
    });

    // Ensure RSC payload went ONLY to RSC_CACHE and did not poison SHELL_CACHE
    expect(env.getStore('openlyft-shell-v2').map.has('https://openlyft.app/sessions')).toBe(false);
    expect(env.getStore('openlyft-rsc-v2').map.size).toBe(1);

    // Go completely offline (Airplane Mode)
    env.mockNavigator.onLine = false;
    env.mockFetch.mockRejectedValue(new TypeError('Offline'));

    // /stats?tab=muscles MUST resolve to cached /stats HTML, not /
    const statsRes = await env.dispatchFetch('https://openlyft.app/stats?tab=muscles', {
      mode: 'navigate',
    });
    expect(await statsRes?.text()).toContain('Stats Shell');

    // Unknown deep route falls back cleanly to cached /
    const fallbackRes = await env.dispatchFetch('https://openlyft.app/unknown-route', {
      mode: 'navigate',
    });
    expect(await fallbackRes?.text()).toContain('Home Shell');

    // Cached RSC request succeeds offline with matching state tree
    const rscHit = await env.dispatchFetch('https://openlyft.app/sessions?_rsc=different-hash', {
      headers: { RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' },
    });
    expect(await rscHit?.text()).toContain('Sessions RSC');

    // Uncached RSC request returns Response.error() so Next.js cleanly falls back to HTML navigation
    const rscMiss = await env.dispatchFetch('https://openlyft.app/routines?_rsc=xyz', {
      headers: { RSC: '1', 'Next-Router-State-Tree': '%5B%22%22%5D' },
    });
    expect(rscMiss?.type).toBe('error');
  });

  it('protects cached HTML against Lie-Fi hangs and Wi-Fi captive portal non-HTML responses', async () => {
    const env = bootServiceWorker({
      fetchImpl: async () =>
        new Response('<html><body>Real Workout App</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
    });

    await env.dispatchFetch('https://openlyft.app/workout', { mode: 'navigate' });

    // 1. Captive portal returning non-HTML / error should serve cached shell instead of poisoning it
    env.mockFetch.mockResolvedValueOnce(
      new Response('{"portal":"login"}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    const captiveRes = await env.dispatchFetch('https://openlyft.app/workout', { mode: 'navigate' });
    expect(await captiveRes?.text()).toContain('Real Workout App');

    // 2. Hanging Lie-Fi fetch times out at 1000ms and serves cached shell
    vi.useFakeTimers();
    env.mockFetch.mockImplementationOnce(() => new Promise<Response>(() => {}));
    const navPromise = env.dispatchFetch('https://openlyft.app/workout', { mode: 'navigate' });
    await vi.advanceTimersByTimeAsync(1100);
    const lieFiRes = await navPromise;
    expect(await lieFiRes?.text()).toContain('Real Workout App');

    // 3. Captive portal returning text/html for a .js chunk must NEVER poison Cache Storage
    vi.useRealTimers();
    env.mockFetch.mockResolvedValueOnce(
      new Response('<html>Wi-Fi Login</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })
    );
    await env.dispatchFetch('https://openlyft.app/_next/static/chunks/portal.js');
    expect(env.getStore('openlyft-shell-v2').map.has('https://openlyft.app/_next/static/chunks/portal.js')).toBe(false);
  });

  it('preserves working v1 HTML & chunks atomically if Wi-Fi drops halfway through a v2 build upgrade', async () => {
    let buildVersion = 'v1';
    const env = bootServiceWorker({
      fetchImpl: async (input) => {
        const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (u.endsWith('/sw-manifest.json')) {
          return new Response(
            JSON.stringify({
              version: 2,
              buildId: `build-${buildVersion}`,
              routes: ['/'],
              coreAssets: ['/manifest.webmanifest'],
              staticAssets: [`/_next/static/chunks/app-${buildVersion}.js`],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (u === 'https://openlyft.app/') {
          return new Response(`<html><body>Build ${buildVersion}</body></html>`, {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        if (u.endsWith('app-v2.js')) {
          throw new TypeError('Mid-deploy Wi-Fi drop');
        }
        return new Response(`ok-${buildVersion}`, { status: 200 });
      },
    });

    await env.dispatchLifecycle('install');
    buildVersion = 'v2';
    await env.dispatchMessage({ type: 'WARM_OFFLINE_CACHE', force: false });

    const shell = env.getStore('openlyft-shell-v2');
    // Old HTML and old chunk MUST remain intact because app-v2.js failed to cache
    expect(await shell.map.get('https://openlyft.app/')?.clone().text()).toContain('Build v1');
    expect(shell.map.has('https://openlyft.app/_next/static/chunks/app-v1.js')).toBe(true);
  });

  it('keeps /api/* and .json.gz strictly network-only and prunes stale static chunks on build upgrade', async () => {
    let buildVersion = 'v1';
    const env = bootServiceWorker({
      fetchImpl: async (input) => {
        const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (u.endsWith('/sw-manifest.json')) {
          return new Response(
            JSON.stringify({
              version: 2,
              buildId: `build-${buildVersion}`,
              routes: ['/'],
              coreAssets: ['/manifest.webmanifest'],
              staticAssets: [`/_next/static/chunks/app-${buildVersion}.js`],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (u === 'https://openlyft.app/') {
          return new Response(`<html><body>Build ${buildVersion}</body></html>`, {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          });
        }
        return new Response(`ok-${buildVersion}`, { status: 200 });
      },
    });

    await env.dispatchLifecycle('install');
    expect(env.getStore('openlyft-shell-v2').map.has('https://openlyft.app/_next/static/chunks/app-v1.js')).toBe(true);

    // /api/* and .json.gz must bypass Cache Storage completely
    for (const url of [
      'https://openlyft.app/api/db/sync',
      'https://openlyft.app/data/exercises-v1.json.gz',
    ]) {
      env.mockCaches.open.mockClear();
      env.mockFetch.mockClear();
      await env.dispatchFetch(url);
      expect(env.mockCaches.open).not.toHaveBeenCalled();
      expect(env.mockFetch).toHaveBeenCalledTimes(1);
    }

    // Seed RSC cache then upgrade build -> v2
    env.getStore('openlyft-rsc-v2').map.set('https://openlyft.app/__openlyft_rsc?p=%2F', new Response('old'));
    buildVersion = 'v2';
    const reply = (await env.dispatchMessage({ type: 'WARM_OFFLINE_CACHE', force: false })) as {
      ok: boolean;
      status: { ready: boolean; buildId: string };
    };
    expect(reply.ok).toBe(true);
    expect(reply.status.ready).toBe(true);
    expect(reply.status.buildId).toBe('build-v2');
    expect(env.getStore('openlyft-shell-v2').map.has('https://openlyft.app/_next/static/chunks/app-v2.js')).toBe(true);
    expect(env.getStore('openlyft-shell-v2').map.has('https://openlyft.app/_next/static/chunks/app-v1.js')).toBe(false);
    expect(env.stores.has('openlyft-rsc-v2')).toBe(false);
  });

  it('ships valid 192x192 and 512x512 PNG app icons and builds deterministic precache manifests', () => {
    for (const [iconPath, expectedDim] of [
      ['public/icons/icon-192.png', 192],
      ['public/icons/icon-512.png', 512],
    ] as const) {
      const buf = fs.readFileSync(iconPath);
      expect(buf.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
      expect(buf.readUInt32BE(16)).toBe(expectedDim);
      expect(buf.readUInt32BE(20)).toBe(expectedDim);
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'openlyft-sw-manifest-'));
    try {
      fs.mkdirSync(path.join(tmpRoot, '.next', 'static', 'chunks'), { recursive: true });
      fs.mkdirSync(path.join(tmpRoot, '.next', 'static', 'media'), { recursive: true });
      fs.writeFileSync(path.join(tmpRoot, '.next', 'BUILD_ID'), 'abc123build');
      fs.writeFileSync(path.join(tmpRoot, '.next', 'static', 'chunks', 'main.js'), 'console.log(1)');
      fs.writeFileSync(path.join(tmpRoot, '.next', 'static', 'chunks', 'main.js.map'), '{}');
      fs.writeFileSync(path.join(tmpRoot, '.next', 'static', 'media', 'geist.woff2'), 'font');

      const syncManifest = buildPrecacheManifest(tmpRoot, { localOnly: false });
      const localManifest = buildPrecacheManifest(tmpRoot, { localOnly: true });

      expect(syncManifest.routes).toEqual([...SW_APP_ROUTES]);
      expect(syncManifest.staticAssets).toEqual([
        '/_next/static/chunks/main.js',
        '/_next/static/media/geist.woff2',
      ]);
      expect(syncManifest.buildId).not.toBe(localManifest.buildId);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
