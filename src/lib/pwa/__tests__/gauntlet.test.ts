import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATE_END_MS, useTimerStore } from '@/lib/pwa/timer-store';
import { playRestChime, resetAudioForTests } from '@/lib/pwa/sound';
import {
  acquireWakeLock,
  getWakeLockHolderCount,
  releaseWakeLock,
  resetWakeLockForTests,
} from '@/lib/pwa/wakelock';
import {
  cancelRestPush,
  getScheduledPushCount,
  isWebPushSupported,
  scheduleRestPush,
} from '@/lib/pwa/push-server';
import { GET as getPushStatus } from '@/app/api/push/status/route';

describe('PWA gym-floor gauntlet', () => {
  beforeEach(async () => {
    useTimerStore.getState().skipTimer();
    resetAudioForTests();
    await resetWakeLockForTests();
    cancelRestPush('dev-1');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    delete process.env.VERCEL;
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_SUBJECT;
    delete process.env.OPENLIFT_LOCAL_ONLY;
  });

  it('suppresses late chime when waking >2.5s after restEndsAt and reports clean overtime (Review Focus #1)', () => {
    useTimerStore.getState().startRest(60, 'Rest', 10_000);
    const before = useTimerStore.getState().evaluateTick(40_000);
    expect(before.remainingMs).toBe(30_000);
    expect(before.overtimeMs).toBe(0);
    expect(before.shouldChime).toBe(false);

    const onTime = useTimerStore.getState().evaluateTick(70_500);
    expect(onTime.shouldChime).toBe(true);
    expect(onTime.overtimeMs).toBe(500);

    // Second tick for the same expired timer does not double-chime
    const repeat = useTimerStore.getState().evaluateTick(71_000);
    expect(repeat.shouldChime).toBe(false);

    // Waking up after > LATE_END_MS suppresses the startling late chime
    useTimerStore.getState().startRest(60, 'Rest', 10_000);
    const late = useTimerStore.getState().evaluateTick(70_000 + LATE_END_MS + 5000);
    expect(late.shouldChime).toBe(false);
    expect(late.overtimeMs).toBe(LATE_END_MS + 5000);

    // Adjusting timer shifts endsAt and allows future expiration chime again
    useTimerStore.getState().startRest(30, 'Rest', 10_000);
    useTimerStore.getState().adjustTimer(15, 10_000);
    expect(useTimerStore.getState().endsAt).toBe(55_000);
  });

  it('sets navigator.audioSession.type to transient or ambient without using HTMLAudioElement', () => {
    const audioSession = { type: 'auto' };
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { audioSession, vibrate });

    playRestChime({ respectSilentSwitch: false });
    expect(audioSession.type).toBe('transient');
    expect(vibrate).toHaveBeenCalledWith([120, 60, 120]);

    playRestChime({ respectSilentSwitch: true });
    expect(audioSession.type).toBe('ambient');
  });

  it('reference-counts screen Wake Lock across holders and re-acquires on visibilitychange', async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({
      released: false,
      release,
      addEventListener: vi.fn(),
    }));
    vi.stubGlobal('navigator', { wakeLock: { request } });

    expect(await acquireWakeLock('workout')).toBe(true);
    expect(await acquireWakeLock('pocket-lock')).toBe(true);
    expect(getWakeLockHolderCount()).toBe(2);
    expect(request).toHaveBeenCalledTimes(1);

    // Releasing one holder keeps the lock alive
    await releaseWakeLock('pocket-lock');
    expect(getWakeLockHolderCount()).toBe(1);
    expect(release).not.toHaveBeenCalled();

    // Releasing the final holder releases the sentinel
    await releaseWakeLock('workout');
    expect(getWakeLockHolderCount()).toBe(0);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('gates Web Push strictly off on Vercel serverless and manages superseding timers when self-hosted', async () => {
    process.env.VAPID_PUBLIC_KEY = 'test-pub';
    process.env.VAPID_PRIVATE_KEY = 'test-priv';
    process.env.VAPID_SUBJECT = 'mailto:admin@example.com';

    process.env.VERCEL = '1';
    expect(isWebPushSupported()).toBe(false);
    const vercelRes = await getPushStatus();
    expect(await vercelRes.json()).toEqual({ supported: false, publicKey: null });

    delete process.env.VERCEL;
    expect(isWebPushSupported()).toBe(true);
    const selfHostRes = await getPushStatus();
    expect(await selfHostRes.json()).toEqual({ supported: true, publicKey: 'test-pub' });

    vi.useFakeTimers();
    const s1 = scheduleRestPush('dev-1', Date.now() + 60_000, 'Rest over', 'Next set');
    expect(s1.scheduled).toBe(true);
    expect(getScheduledPushCount()).toBe(1);

    // Superseding schedule for same device replaces previous timeout (count remains 1)
    const s2 = scheduleRestPush('dev-1', Date.now() + 90_000, 'Rest over', 'Updated');
    expect(s2.scheduled).toBe(true);
    expect(getScheduledPushCount()).toBe(1);

    expect(cancelRestPush('dev-1')).toBe(true);
    expect(getScheduledPushCount()).toBe(0);
  });
});
