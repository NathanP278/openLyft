import * as React from 'react';

export const LOCAL_ONLY_STORAGE_KEY = 'openlyft_local_only_v1';

export interface LocalOnlyConfig {
  isLocalOnly: boolean;
  isLockedByServer: boolean;
  setLocalOnly: (enabled: boolean) => void;
}

let serverLocalOnlyFlag = false;
let pendingServerFlagNotification = false;
let fallbackUserLocalOnly = false;
const listeners = new Set<() => void>();

function parseBoolEnv(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function isServerLocalOnlyEnv(): boolean {
  return parseBoolEnv(process.env.LOCAL_ONLY) || parseBoolEnv(process.env.NEXT_PUBLIC_LOCAL_ONLY);
}

export function seedServerLocalOnlyFlag(enabled: boolean): void {
  const next = Boolean(enabled);
  if (serverLocalOnlyFlag === next) return;
  serverLocalOnlyFlag = next;
  pendingServerFlagNotification = true;
}

export function setServerLocalOnlyFlag(enabled: boolean): void {
  const next = Boolean(enabled);
  const changed = serverLocalOnlyFlag !== next;
  if (!changed && !pendingServerFlagNotification) return;
  serverLocalOnlyFlag = next;
  pendingServerFlagNotification = false;
  emitChange();
}

export function isServerLocalOnlyLocked(): boolean {
  return serverLocalOnlyFlag || isServerLocalOnlyEnv();
}

export function getUserLocalOnlyPreference(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem(LOCAL_ONLY_STORAGE_KEY) === '1';
  } catch {
    return fallbackUserLocalOnly;
  }
}

export function setUserLocalOnly(enabled: boolean): void {
  if (!enabled && isServerLocalOnlyLocked()) return;
  const next = Boolean(enabled);
  if (typeof window !== 'undefined') {
    try {
      if (next) {
        window.localStorage?.setItem(LOCAL_ONLY_STORAGE_KEY, '1');
      } else {
        window.localStorage?.removeItem(LOCAL_ONLY_STORAGE_KEY);
      }
      fallbackUserLocalOnly = false;
    } catch {
      fallbackUserLocalOnly = next;
    }
  }
  emitChange();
}

export function isLocalOnlyMode(): boolean {
  return isServerLocalOnlyLocked() || getUserLocalOnlyPreference();
}

export function subscribeLocalOnly(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(listener);
    };
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === LOCAL_ONLY_STORAGE_KEY || event.key === null) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function setLocalOnly(enabled: boolean): void {
  if (!enabled && isServerLocalOnlyLocked()) return;
  setUserLocalOnly(enabled);
}

const SNAPSHOT_CACHE: Record<string, LocalOnlyConfig> = {
  '0:0': Object.freeze({ isLocalOnly: false, isLockedByServer: false, setLocalOnly }),
  '1:0': Object.freeze({ isLocalOnly: true, isLockedByServer: false, setLocalOnly }),
  '0:1': Object.freeze({ isLocalOnly: false, isLockedByServer: true, setLocalOnly }),
  '1:1': Object.freeze({ isLocalOnly: true, isLockedByServer: true, setLocalOnly }),
};

function getCachedSnapshot(isLocalOnly: boolean, isLockedByServer: boolean): LocalOnlyConfig {
  return SNAPSHOT_CACHE[`${isLocalOnly ? 1 : 0}:${isLockedByServer ? 1 : 0}`];
}

function getClientSnapshot(): LocalOnlyConfig {
  const isLockedByServer = isServerLocalOnlyLocked();
  const isLocalOnly = isLockedByServer || getUserLocalOnlyPreference();
  return getCachedSnapshot(isLocalOnly, isLockedByServer);
}

function getServerSnapshot(): LocalOnlyConfig {
  const isLockedByServer = isServerLocalOnlyLocked();
  return getCachedSnapshot(isLockedByServer, isLockedByServer);
}

export function useLocalOnlyConfig(): LocalOnlyConfig {
  return React.useSyncExternalStore(
    subscribeLocalOnly,
    getClientSnapshot,
    getServerSnapshot
  );
}

export function resetLocalOnlyStateForTests(): void {
  serverLocalOnlyFlag = false;
  pendingServerFlagNotification = false;
  fallbackUserLocalOnly = false;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.removeItem(LOCAL_ONLY_STORAGE_KEY);
    } catch {
      // ignore storage errors in tests
    }
  }
}
