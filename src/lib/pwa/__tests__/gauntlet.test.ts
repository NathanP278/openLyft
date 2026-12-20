import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTimerSnapshot, useTimerStore } from '@/lib/pwa/timer-store';
import { playCountdownTick, playRestChime, resetAudioForTests, unlockAudio } from '@/lib/pwa/sound';
import {
  acquireWakeLock,
  getWakeLockHolderCount,
  releaseWakeLock,
  resetWakeLockForTests,
} from '@/lib/pwa/wakelock';
import {
  buildVapidAuthHeader,
  cancelRestPush,
  getScheduledPushCount,
  isAllowedPushEndpoint,
  isWebPushSupported,
  scheduleRestPush,
} from '@/lib/pwa/push-server';
import { GET as getPushStatus } from '@/app/api/push/status/route';

function generateBase64UrlVapidKeys(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privJwk = privateKey.export({ format: 'jwk' });
  const x = Buffer.from(pubJwk.x!, 'base64url');
  const y = Buffer.from(pubJwk.y!, 'base64url');
  const uncompressedPub = Buffer.concat([Buffer.from([0x04]), x, y]).toString('base64url');
  return { publicKey: uncompressedPub, privateKey: privJwk.d! };
}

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
    delete process.env.OPENLYFT_LOCAL_ONLY;
    delete process.env.PUSH_ALLOWED_HOSTS;
  });

  it('fires one-shot chime even after throttled tab wake, reports zero overtime, ignores expired draft timers, and supports setTimerDuration (Review Focus #2)', () => {
    useTimerStore.getState().startRest(60, 'Rest', 10_000);
    const before = useTimerStore.getState().evaluateTick(40_000);
    expect(before).toEqual({
      remainingMs: 30_000,
      overtimeMs: 0,
      shouldChime: false,
      expired: false,
    });

    // Display-only snapshot at expiry must NOT steal the one-shot chime and must report 0 overtime
    const snap = getTimerSnapshot(useTimerStore.getState(), 70_200);
    expect(snap).toEqual({ remainingMs: 0, overtimeMs: 0, expired: true });

    const onTime = useTimerStore.getState().evaluateTick(70_500);
    expect(onTime).toEqual({
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime: true,
      expired: true,
    });

    const repeat = useTimerStore.getState().evaluateTick(71_000);
    expect(repeat).toEqual({
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime: false,
      expired: true,
    });

    // Throttled tab wakes 8000ms past endsAt: must STILL chime once with overtimeMs: 0
    useTimerStore.getState().startRest(60, 'Rest', 10_000);
    const throttled = useTimerStore.getState().evaluateTick(78_000);
    expect(throttled).toEqual({
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime: true,
      expired: true,
    });
    const afterThrottled = useTimerStore.getState().evaluateTick(79_000);
    expect(afterThrottled).toEqual({
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime: false,
      expired: true,
    });

    // setTimerDuration updates endsAt/durationSec and resets chimeFiredForEndsAt
    useTimerStore.getState().setTimerDuration(120, 80_000);
    expect(useTimerStore.getState().endsAt).toBe(200_000);
    expect(useTimerStore.getState().durationSec).toBe(120);
    expect(useTimerStore.getState().chimeFiredForEndsAt).toBeNull();
    expect(useTimerStore.getState().mode).toBe('rest');

    // hydrateFromDraft ignores already-expired draft timestamps
    useTimerStore.getState().skipTimer();
    const now = 500_000;
    useTimerStore.getState().hydrateFromDraft(
      {
        restEndsAt: now - 60_000,
        restTotalSec: 90,
        restIsSwitchSides: false,
        holdEndsAt: null,
        holdTotalSec: null,
      },
      now,
    );
    expect(useTimerStore.getState().mode).toBe('idle');
    expect(useTimerStore.getState().endsAt).toBeNull();

    // hydrateFromDraft still restores unexpired draft timers
    useTimerStore.getState().hydrateFromDraft(
      {
        restEndsAt: now + 45_000,
        restTotalSec: 90,
        restIsSwitchSides: false,
        holdEndsAt: now - 10_000,
        holdTotalSec: 30,
      },
      now,
    );
    expect(useTimerStore.getState().mode).toBe('rest');
    expect(useTimerStore.getState().endsAt).toBe(now + 45_000);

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

  it('prevents duplicate chimes on -15s adjust and avoids redundant store writes in hydrateFromDraft when already idle', () => {
    const base = 100_000;
    useTimerStore.getState().startRest(30, 'Rest', base);
    // Expire timer and consume its one-shot chime
    expect(useTimerStore.getState().evaluateTick(base + 31_000)).toEqual({
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime: true,
      expired: true,
    });
    const expiredEndsAt = useTimerStore.getState().endsAt;

    // -15s on already-expired timer is a no-op and must not re-arm chime
    useTimerStore.getState().adjustTimer(-15, base + 32_000);
    expect(useTimerStore.getState().endsAt).toBe(expiredEndsAt);
    expect(useTimerStore.getState().evaluateTick(base + 32_000).shouldChime).toBe(false);

    // -15s on an active timer with 10s remaining clamps to now and suppresses unexpected chime
    useTimerStore.getState().startRest(10, 'Rest', base);
    useTimerStore.getState().adjustTimer(-15, base + 2_000);
    expect(useTimerStore.getState().endsAt).toBe(base + 2_000);
    expect(useTimerStore.getState().chimeFiredForEndsAt).toBe(base + 2_000);
    expect(useTimerStore.getState().evaluateTick(base + 2_000)).toEqual({
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime: false,
      expired: true,
    });

    // hydrateFromDraft on expired timestamps does not notify subscribers if already idle
    useTimerStore.getState().skipTimer();
    const listener = vi.fn();
    const unsub = useTimerStore.subscribe(listener);
    useTimerStore.getState().hydrateFromDraft(
      {
        restEndsAt: base - 10_000,
        restTotalSec: 60,
        restIsSwitchSides: false,
        holdEndsAt: null,
        holdTotalSec: null,
      },
      base,
    );
    useTimerStore.getState().hydrateFromDraft(null, base);
    unsub();
    expect(listener).not.toHaveBeenCalled();
  });

  it('recovers Safari interrupted AudioContext in unlockAudio/playRestChime/playCountdownTick and primes silent buffer once per context', async () => {
    vi.useFakeTimers();
    const audioSession = { type: 'ambient' };
    vi.stubGlobal('navigator', { audioSession });

    const startSpy = vi.fn();
    const connectSpy = vi.fn();
    const createBufferSpy = vi.fn(() => ({ duration: 0.0001 }));
    const createBufferSourceSpy = vi.fn(() => ({
      buffer: null,
      connect: connectSpy,
      start: startSpy,
    }));
    const oscStartSpy = vi.fn();
    const oscStopSpy = vi.fn();
    const mockCtx = {
      state: 'interrupted' as string,
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => {
        mockCtx.state = 'running';
      }),
      suspend: vi.fn(async () => {
        mockCtx.state = 'suspended';
      }),
      close: vi.fn(async () => {
        mockCtx.state = 'closed';
      }),
      createBuffer: createBufferSpy,
      createBufferSource: createBufferSourceSpy,
      createOscillator: vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: oscStartSpy,
        stop: oscStopSpy,
      })),
      createGain: vi.fn(() => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      })),
    };
    const MockAudioContext = vi.fn(function () {
      return mockCtx;
    });
    vi.stubGlobal('AudioContext', MockAudioContext);

    // unlockAudio resumes interrupted context, sets audioSession='transient', and primes silent buffer once
    unlockAudio();
    expect(audioSession.type).toBe('transient');
    expect(mockCtx.resume).toHaveBeenCalledTimes(1);
    expect(createBufferSpy).toHaveBeenCalledWith(1, 1, 22050);
    expect(startSpy).toHaveBeenCalledWith(0);

    // Second unlockAudio on same context does NOT replay silent buffer
    unlockAudio();
    expect(createBufferSourceSpy).toHaveBeenCalledTimes(1);

    // playRestChime recovers from interrupted state and schedules auto-suspend; unlockAudio cancels pending suspend
    mockCtx.state = 'interrupted';
    playRestChime({ respectSilentSwitch: false });
    await Promise.resolve();
    expect(mockCtx.resume).toHaveBeenCalledTimes(2);
    expect(oscStartSpy).toHaveBeenCalledTimes(2);
    unlockAudio();
    vi.advanceTimersByTime(1500);
    expect(mockCtx.suspend).not.toHaveBeenCalled();

    // playCountdownTick also recovers from interrupted state
    mockCtx.state = 'interrupted';
    playCountdownTick({ respectSilentSwitch: false });
    await Promise.resolve();
    expect(mockCtx.resume).toHaveBeenCalledTimes(3);
    expect(oscStartSpy).toHaveBeenCalledTimes(3);
  });

  it('reference-counts screen Wake Lock across holders', async () => {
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

    await releaseWakeLock('pocket-lock');
    expect(getWakeLockHolderCount()).toBe(1);
    expect(release).not.toHaveBeenCalled();

    await releaseWakeLock('workout');
    expect(getWakeLockHolderCount()).toBe(0);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('validates push endpoints against SSRF, signs standard base64url VAPID keys, and gates Vercel off', async () => {
    expect(isAllowedPushEndpoint('https://127.0.0.1/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isAllowedPushEndpoint('https://localhost:8080/hook')).toBe(false);
    expect(isAllowedPushEndpoint('https://evil.example.com/steal')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc123')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/xyz')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/Q12345')).toBe(true);

    const keys = generateBase64UrlVapidKeys();
    process.env.VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:admin@example.com';

    process.env.VERCEL = '1';
    expect(isWebPushSupported()).toBe(false);
    const vercelRes = await getPushStatus();
    expect(await vercelRes.json()).toEqual({ supported: false, publicKey: null });

    delete process.env.VERCEL;
    expect(isWebPushSupported()).toBe(true);
    const selfHostRes = await getPushStatus();
    expect(await selfHostRes.json()).toEqual({ supported: true, publicKey: keys.publicKey });

    const authHeader = buildVapidAuthHeader('https://fcm.googleapis.com/fcm/send/abc123');
    expect(authHeader).toMatch(/^vapid t=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+, k=/);

    vi.useFakeTimers();
    const s1 = scheduleRestPush('dev-1', Date.now() + 60_000, 'Rest over', 'Next set');
    expect(s1.scheduled).toBe(true);
    expect(getScheduledPushCount()).toBe(1);

    const s2 = scheduleRestPush('dev-1', Date.now() + 90_000, 'Rest over', 'Updated');
    expect(s2.scheduled).toBe(true);
    expect(getScheduledPushCount()).toBe(1);

    expect(cancelRestPush('dev-1')).toBe(true);
    expect(getScheduledPushCount()).toBe(0);
  });
});
