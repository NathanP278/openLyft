/**
 * Music-safe Web Audio synthesizer for gym-floor rest & hold cues.
 * Strictly avoids <audio>/HTMLMediaElement so Spotify/Apple Music never pauses.
 */

interface AudioSessionLike {
  type: string;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: AudioSessionLike;
}

let audioCtx: AudioContext | null = null;
let unlockedCtx: AudioContext | null = null;
let suspendTimer: ReturnType<typeof setTimeout> | null = null;

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateContext(): AudioContext | null {
  if (audioCtx && audioCtx.state !== 'closed') return audioCtx;
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
    return audioCtx;
  } catch {
    return null;
  }
}

function applyAudioSession(respectSilentSwitch: boolean): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as NavigatorWithAudioSession;
  if ('audioSession' in nav && nav.audioSession) {
    try {
      nav.audioSession.type = respectSilentSwitch ? 'ambient' : 'transient';
    } catch {
      // Ignore unsupported audioSession transitions
    }
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scheduleAutoSuspend(ctx: AudioContext): void {
  if (suspendTimer) clearTimeout(suspendTimer);
  suspendTimer = setTimeout(() => {
    suspendTimer = null;
    if (ctx.state === 'running') {
      ctx.suspend().catch(() => {});
    }
  }, 1000);
}

export function unlockAudio(): void {
  applyAudioSession(false);
  if (suspendTimer) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
  const ctx = getOrCreateContext();
  if (!ctx) return;

  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
  }

  if (unlockedCtx !== ctx) {
    unlockedCtx = ctx;
    if (
      typeof ctx.createBuffer === 'function' &&
      typeof ctx.createBufferSource === 'function'
    ) {
      try {
        const buffer = ctx.createBuffer(1, 1, 22050);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(0);
      } catch {
        // Ignore environments with partial AudioContext mocks
      }
    }
  }
}

export function playRestChime(opts?: { respectSilentSwitch?: boolean }): void {
  applyAudioSession(Boolean(opts?.respectSilentSwitch));

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function' &&
    !prefersReducedMotion()
  ) {
    try {
      navigator.vibrate([120, 60, 120]);
    } catch {
      // Ignore vibration permission errors
    }
  }

  const ctx = getOrCreateContext();
  if (!ctx) return;

  const fireTones = () => {
    const now = ctx.currentTime;
    const freqs = [1046.5, 1567.98]; // C6 + G6 dual-harmonic chime
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], now + i * 0.08);

      gain.gain.setValueAtTime(0.0001, now + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.08 + 0.42);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.08);
      osc.stop(now + i * 0.08 + 0.45);
    }
    scheduleAutoSuspend(ctx);
  };

  if (ctx.state !== 'running') {
    ctx.resume().then(fireTones).catch(() => {});
  } else {
    fireTones();
  }
}

export function playCountdownTick(opts?: { respectSilentSwitch?: boolean }): void {
  applyAudioSession(Boolean(opts?.respectSilentSwitch));
  const ctx = getOrCreateContext();
  if (!ctx) return;

  const fireTick = () => {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.1, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
    scheduleAutoSuspend(ctx);
  };

  if (ctx.state !== 'running') {
    ctx.resume().then(fireTick).catch(() => {});
  } else {
    fireTick();
  }
}

export function resetAudioForTests(): void {
  if (suspendTimer) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
  if (audioCtx && audioCtx.state !== 'closed') {
    audioCtx.close().catch(() => {});
  }
  audioCtx = null;
  unlockedCtx = null;
}
