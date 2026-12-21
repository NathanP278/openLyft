import { useSyncExternalStore } from 'react';
import { cacheDb } from '@/lib/db/openlyft-db';
import { downloadFullArtPack, loadExerciseCatalog } from '@/lib/exercises/catalog-client';

export interface SwOfflineStatus {
  ready: boolean;
  buildId: string | null;
  cachedAt: number | null;
  totalRoutes: number;
  cachedRoutes: number;
  missingRoutes: string[];
  totalAssets: number;
  cachedAssets: number;
  missingAssetsCount: number;
  staticAssetsCount: number;
}

export interface OfflineReadinessSnapshot {
  supported: boolean;
  isSecureContext: boolean;
  swActive: boolean;
  swControlled: boolean;
  ready: boolean;
  shellReady: boolean;
  buildId: string | null;
  cachedAt: number | null;
  cachedRoutes: number;
  totalRoutes: number;
  cachedAssets: number;
  totalAssets: number;
  missingAssetsCount: number;
  catalogCount: number;
  artCount: number;
  storagePersisted: boolean | null;
  storageUsageBytes: number | null;
  storageQuotaBytes: number | null;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const SHELL_CACHE_NAME = 'openlyft-shell-v2';
const ART_CACHE_NAME = 'openlyft-art-v2';
const META_KEY_PATH = '/__openlyft_offline_meta';
const DEFAULT_ROUTE_COUNT = 7;

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const installPromptListeners = new Set<() => void>();
let installPromptListenerAttached = false;

let lastSwBroadcastStatus: SwOfflineStatus | null = null;
const swStatusListeners = new Set<() => void>();

function notifyInstallPromptListeners(): void {
  for (const listener of installPromptListeners) listener();
}

function notifySwStatusListeners(): void {
  for (const listener of swStatusListeners) listener();
}

export function initInstallPromptListener(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (installPromptListenerAttached) return () => {};
  installPromptListenerAttached = true;

  const onBeforeInstall = (event: Event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    notifyInstallPromptListeners();
  };

  const onAppInstalled = () => {
    deferredInstallPrompt = null;
    notifyInstallPromptListeners();
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('appinstalled', onAppInstalled);

  return () => {
    window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    window.removeEventListener('appinstalled', onAppInstalled);
    installPromptListenerAttached = false;
  };
}

export function canPromptPwaInstall(): boolean {
  return deferredInstallPrompt !== null;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  installPromptListeners.add(listener);
  return () => {
    installPromptListeners.delete(listener);
  };
}

export function useCanPromptPwaInstall(): boolean {
  return useSyncExternalStore(subscribeInstallPrompt, canPromptPwaInstall, () => false);
}

export async function promptPwaInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredInstallPrompt) return 'unavailable';
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  notifyInstallPromptListeners();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    return choice.outcome;
  } catch {
    return 'dismissed';
  }
}

export function handleSwBroadcastStatus(status: SwOfflineStatus | null): void {
  if (!status) return;
  lastSwBroadcastStatus = status;
  notifySwStatusListeners();
}

export function subscribeSwStatus(listener: () => void): () => void {
  swStatusListeners.add(listener);
  return () => {
    swStatusListeners.delete(listener);
  };
}

export function getLastSwBroadcastStatus(): SwOfflineStatus | null {
  return lastSwBroadcastStatus;
}

export function resetOfflineReadinessForTests(): void {
  deferredInstallPrompt = null;
  installPromptListenerAttached = false;
  lastSwBroadcastStatus = null;
  installPromptListeners.clear();
  swStatusListeners.clear();
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    if (navigator.storage.persisted && (await navigator.storage.persisted())) {
      return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

async function resolveActiveServiceWorker(): Promise<ServiceWorker | null> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker) return null;
  if (navigator.serviceWorker.controller) {
    return navigator.serviceWorker.controller;
  }
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ]);
    return reg?.active ?? reg?.waiting ?? reg?.installing ?? null;
  } catch {
    return null;
  }
}

async function sendSwMessage<T>(
  payload: Record<string, unknown>,
  timeoutMs = 15_000,
): Promise<T | null> {
  const sw = await resolveActiveServiceWorker();
  if (!sw || typeof MessageChannel === 'undefined') return null;

  return new Promise<T | null>((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = (val: T | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    channel.port1.onmessage = (event) => {
      finish((event.data ?? null) as T | null);
    };
    try {
      sw.postMessage(payload, [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

export async function warmOfflineCacheFromClient(force = false): Promise<SwOfflineStatus | null> {
  const res = await sendSwMessage<{ ok?: boolean; status?: SwOfflineStatus }>(
    { type: 'WARM_OFFLINE_CACHE', force },
    30_000,
  );
  if (res?.ok && res.status) {
    handleSwBroadcastStatus(res.status);
    return res.status;
  }
  return null;
}

async function inspectCacheStorageDirectly(): Promise<SwOfflineStatus | null> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return null;
  try {
    const [shellCache, artCache] = await Promise.all([
      caches.open(SHELL_CACHE_NAME),
      caches.open(ART_CACHE_NAME),
    ]);
    const metaRes = await shellCache.match(new URL(META_KEY_PATH, window.location.origin).href);
    if (!metaRes) return null;
    const meta = (await metaRes.json()) as {
      buildId?: string;
      cachedAt?: number;
      routes?: string[];
      coreAssets?: string[];
      staticAssets?: string[];
    };
    const routes = Array.isArray(meta.routes) ? meta.routes : [];
    const coreAssets = Array.isArray(meta.coreAssets) ? meta.coreAssets : [];
    const staticAssets = Array.isArray(meta.staticAssets) ? meta.staticAssets : [];

    let cachedRoutes = 0;
    const missingRoutes: string[] = [];
    for (const route of routes) {
      const hit = await shellCache.match(new URL(route, window.location.origin).href);
      if (hit) cachedRoutes += 1;
      else missingRoutes.push(route);
    }

    let cachedAssets = 0;
    let missingAssetsCount = 0;
    for (const asset of coreAssets) {
      const abs = new URL(asset, window.location.origin).href;
      const isArt =
        (asset.startsWith('/art/') && asset.endsWith('.json')) ||
        (asset.startsWith('/art/body/') && asset.endsWith('.webp'));
      const hit = isArt
        ? (await artCache.match(abs)) ?? (await shellCache.match(abs))
        : await shellCache.match(abs);
      if (hit) cachedAssets += 1;
      else missingAssetsCount += 1;
    }
    for (const asset of staticAssets) {
      const hit = await shellCache.match(new URL(asset, window.location.origin).href);
      if (hit) cachedAssets += 1;
      else missingAssetsCount += 1;
    }

    const totalAssets = coreAssets.length + staticAssets.length;
    return {
      ready: routes.length > 0 && cachedRoutes === routes.length && missingAssetsCount === 0,
      buildId: typeof meta.buildId === 'string' ? meta.buildId : null,
      cachedAt: typeof meta.cachedAt === 'number' ? meta.cachedAt : null,
      totalRoutes: routes.length,
      cachedRoutes,
      missingRoutes,
      totalAssets,
      cachedAssets,
      missingAssetsCount,
      staticAssetsCount: staticAssets.length,
    };
  } catch {
    return null;
  }
}

export async function inspectOfflineReadiness(): Promise<OfflineReadinessSnapshot> {
  const hasWindow = typeof window !== 'undefined';
  const supported =
    hasWindow && typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker) && 'caches' in window;
  const isSecureContext = hasWindow ? Boolean(window.isSecureContext) : true;

  let swActive = false;
  let swControlled = false;
  if (supported) {
    swControlled = Boolean(navigator.serviceWorker.controller);
    try {
      const reg = await navigator.serviceWorker.getRegistration?.('/');
      swActive = Boolean(swControlled || reg?.active);
    } catch {
      swActive = swControlled;
    }
  }

  let swStatus: SwOfflineStatus | null = null;
  if (supported) {
    const swReply = await sendSwMessage<{ ok?: boolean; status?: SwOfflineStatus }>(
      { type: 'GET_OFFLINE_STATUS' },
      3000,
    );
    swStatus = (swReply?.ok && swReply.status) || (await inspectCacheStorageDirectly()) || lastSwBroadcastStatus;
  }

  let catalogCount = 0;
  let artCount = 0;
  try {
    const [cCount, aCount] = await Promise.all([
      cacheDb.exercises.count(),
      cacheDb.exerciseArtCache.count(),
    ]);
    catalogCount = cCount;
    artCount = aCount;
  } catch {
    // IndexedDB unavailable
  }

  let storagePersisted: boolean | null = null;
  let storageUsageBytes: number | null = null;
  let storageQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.persisted) {
        storagePersisted = await navigator.storage.persisted();
      }
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        storageUsageBytes = typeof est.usage === 'number' && Number.isFinite(est.usage) ? est.usage : null;
        storageQuotaBytes = typeof est.quota === 'number' && Number.isFinite(est.quota) ? est.quota : null;
      }
    } catch {
      // Ignore storage estimate restrictions
    }
  }

  const shellReady = Boolean(swActive && swStatus?.ready);
  const ready = shellReady && catalogCount > 0;

  return {
    supported,
    isSecureContext,
    swActive,
    swControlled,
    ready,
    shellReady,
    buildId: swStatus?.buildId ?? null,
    cachedAt: swStatus?.cachedAt ?? null,
    cachedRoutes: swStatus?.cachedRoutes ?? 0,
    totalRoutes: swStatus?.totalRoutes ?? DEFAULT_ROUTE_COUNT,
    cachedAssets: swStatus?.cachedAssets ?? 0,
    totalAssets: swStatus?.totalAssets ?? 0,
    missingAssetsCount: swStatus?.missingAssetsCount ?? 0,
    catalogCount,
    artCount,
    storagePersisted,
    storageUsageBytes,
    storageQuotaBytes,
  };
}

export async function prepareFullOfflineVault(options?: {
  includeArtPack?: boolean;
  onProgress?: (message: string) => void;
}): Promise<{
  snapshot: OfflineReadinessSnapshot;
  artPackResult?: { ok: boolean; reason?: 'insufficient_quota' | 'offline' };
}> {
  const report = options?.onProgress;

  report?.('Requesting persistent browser storage…');
  await requestPersistentStorage();

  if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
    report?.('Caching all app pages, scripts & fonts…');
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      await reg.update().catch(() => undefined);
    } catch {
      // ignore if already registered or restricted
    }
    await warmOfflineCacheFromClient(true);
  }

  report?.('Syncing 900+ exercise catalog to IndexedDB…');
  try {
    await loadExerciseCatalog();
  } catch {
    // Non-fatal if offline and catalog already cached
  }

  let artPackResult: { ok: boolean; reason?: 'insufficient_quota' | 'offline' } | undefined;
  if (options?.includeArtPack) {
    report?.('Downloading offline vector art pack…');
    artPackResult = await downloadFullArtPack((pct) => {
      report?.(`Downloading & caching offline art… ${pct}%`);
    });
  }

  const snapshot = await inspectOfflineReadiness();
  return { snapshot, artPackResult };
}
