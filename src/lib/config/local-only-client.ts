import { setUserLocalOnly } from '@/lib/config/local-only';
import { setSyncAuthLocked, syncWithServer } from '@/lib/db/cloud-sync';

const SESSION_CHECK_TIMEOUT_MS = 3000;

export interface DisableLocalOnlyResult {
  status: 'unlocked' | 'auth-locked' | 'offline';
  synced?: boolean;
}

export async function disableLocalOnlyWithSessionCheck(opts?: {
  awaitSync?: boolean;
}): Promise<DisableLocalOnlyResult> {
  setUserLocalOnly(false);

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setSyncAuthLocked(false);
    return { status: 'offline' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, SESSION_CHECK_TIMEOUT_MS);

  let data: { authRequired?: boolean; authenticated?: boolean } | null = null;
  try {
    const res = await fetch('/api/auth/sync-session', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      setSyncAuthLocked(false);
      return { status: 'offline' };
    }
    data = (await res.json()) as { authRequired?: boolean; authenticated?: boolean } | null;
  } catch {
    setSyncAuthLocked(false);
    return { status: 'offline' };
  } finally {
    clearTimeout(timeoutId);
  }

  if (data?.authRequired === true && data?.authenticated === false) {
    setSyncAuthLocked(true);
    return { status: 'auth-locked' };
  }

  setSyncAuthLocked(false);

  if (opts?.awaitSync) {
    let synced = false;
    try {
      const result = await syncWithServer();
      synced = result?.ok !== false;
    } catch {
      synced = false;
    }
    return { status: 'unlocked', synced };
  }

  void syncWithServer().catch(() => {});
  return { status: 'unlocked' };
}
