interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

const holders = new Set<string>();
let sentinel: WakeLockSentinelLike | null = null;
let visibilityBound = false;

async function requestSentinel(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithWakeLock;
  if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return false;
  if (sentinel && !sentinel.released) return true;

  try {
    sentinel = await nav.wakeLock.request('screen');
    sentinel.addEventListener?.('release', () => {
      sentinel = null;
    });
    return true;
  } catch {
    sentinel = null;
    return false;
  }
}

function handleVisibilityChange(): void {
  if (typeof document === 'undefined') return;
  if (document.visibilityState === 'visible' && holders.size > 0) {
    void requestSentinel();
  }
}

function bindVisibility(): void {
  if (visibilityBound || typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', handleVisibilityChange);
  visibilityBound = true;
}

function unbindVisibility(): void {
  if (!visibilityBound || typeof document === 'undefined') return;
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  visibilityBound = false;
}

export async function acquireWakeLock(holderId: string): Promise<boolean> {
  holders.add(holderId);
  bindVisibility();
  return requestSentinel();
}

export async function releaseWakeLock(holderId: string): Promise<void> {
  holders.delete(holderId);
  if (holders.size > 0) return;

  unbindVisibility();
  const current = sentinel;
  sentinel = null;
  if (current) {
    try {
      await current.release();
    } catch {
      // Ignore release errors when browser already released the lock
    }
  }
}

export function getWakeLockHolderCount(): number {
  return holders.size;
}

export async function resetWakeLockForTests(): Promise<void> {
  holders.clear();
  unbindVisibility();
  const current = sentinel;
  sentinel = null;
  if (current) {
    try {
      await current.release();
    } catch {
      // ignore
    }
  }
}
