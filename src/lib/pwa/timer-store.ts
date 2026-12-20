import { create } from 'zustand';
import type { ActiveWorkoutDraft } from '@/types/workout';

export type TimerMode = 'idle' | 'rest' | 'hold';

export interface TimerTickResult {
  remainingMs: number;
  overtimeMs: number;
  shouldChime: boolean;
  expired: boolean;
}

export interface TimerSnapshot {
  remainingMs: number;
  overtimeMs: number;
  expired: boolean;
}

/**
 * Pure read-only snapshot for display consumers (e.g. PocketLock) that must NOT
 * consume the one-shot chime handled by RestBar's `evaluateTick`.
 */
export function getTimerSnapshot(
  state: Pick<TimerState, 'mode' | 'endsAt'>,
  now: number = Date.now(),
): TimerSnapshot {
  if (state.mode === 'idle' || state.endsAt === null) {
    return { remainingMs: 0, overtimeMs: 0, expired: false };
  }
  const diff = state.endsAt - now;
  if (diff > 0) {
    return { remainingMs: diff, overtimeMs: 0, expired: false };
  }
  return { remainingMs: 0, overtimeMs: 0, expired: true };
}

interface TimerState {
  mode: TimerMode;
  endsAt: number | null;
  durationSec: number;
  label: string;
  isSwitchSides: boolean;
  chimeFiredForEndsAt: number | null;
  startRest: (sec: number, label?: string, now?: number, isSwitchSides?: boolean) => void;
  startHold: (sec: number, label?: string, now?: number) => void;
  setTimerDuration: (sec: number, now?: number) => void;
  adjustTimer: (deltaSec: number, now?: number) => void;
  skipTimer: () => void;
  hydrateFromDraft: (
    draft: Pick<
      ActiveWorkoutDraft,
      'restEndsAt' | 'restTotalSec' | 'restIsSwitchSides' | 'holdEndsAt' | 'holdTotalSec'
    > | null,
    now?: number,
  ) => void;
  evaluateTick: (now?: number) => TimerTickResult;
}

export const useTimerStore = create<TimerState>((set, get) => ({
  mode: 'idle',
  endsAt: null,
  durationSec: 0,
  label: '',
  isSwitchSides: false,
  chimeFiredForEndsAt: null,

  startRest: (sec, label = 'Rest', now = Date.now(), isSwitchSides = false) => {
    const safeSec = Math.max(1, Math.round(sec));
    set({
      mode: 'rest',
      endsAt: now + safeSec * 1000,
      durationSec: safeSec,
      label,
      isSwitchSides,
      chimeFiredForEndsAt: null,
    });
  },

  startHold: (sec, label = 'Hold', now = Date.now()) => {
    const safeSec = Math.max(1, Math.round(sec));
    set({
      mode: 'hold',
      endsAt: now + safeSec * 1000,
      durationSec: safeSec,
      label,
      isSwitchSides: false,
      chimeFiredForEndsAt: null,
    });
  },

  setTimerDuration: (sec, now = Date.now()) => {
    const safeSec = Math.max(1, Math.round(sec));
    const state = get();
    const nextMode: TimerMode = state.mode === 'idle' ? 'rest' : state.mode;
    const nextLabel =
      state.mode === 'idle'
        ? 'Rest'
        : state.label || (nextMode === 'hold' ? 'Hold' : 'Rest');
    set({
      mode: nextMode,
      endsAt: now + safeSec * 1000,
      durationSec: safeSec,
      label: nextLabel,
      isSwitchSides: state.mode === 'idle' ? false : state.isSwitchSides,
      chimeFiredForEndsAt: null,
    });
  },

  adjustTimer: (deltaSec, now = Date.now()) => {
    const state = get();
    if (state.mode === 'idle' || state.endsAt === null) return;
    if (deltaSec < 0 && state.endsAt <= now) return;
    const base = Math.max(state.endsAt, now);
    const nextEndsAt = Math.max(now, base + deltaSec * 1000);
    const nextDuration = Math.max(1, state.durationSec + deltaSec);
    set({
      endsAt: nextEndsAt,
      durationSec: nextDuration,
      chimeFiredForEndsAt: nextEndsAt > now ? null : nextEndsAt,
    });
  },

  skipTimer: () =>
    set({
      mode: 'idle',
      endsAt: null,
      durationSec: 0,
      label: '',
      isSwitchSides: false,
      chimeFiredForEndsAt: null,
    }),

  hydrateFromDraft: (draft, now = Date.now()) => {
    if (!draft) {
      if (get().mode !== 'idle' || get().endsAt !== null) {
        get().skipTimer();
      }
      return;
    }
    if (draft.holdEndsAt && draft.holdEndsAt > now) {
      set({
        mode: 'hold',
        endsAt: draft.holdEndsAt,
        durationSec: draft.holdTotalSec ?? 30,
        label: 'Hold',
        isSwitchSides: false,
        chimeFiredForEndsAt: null,
      });
      return;
    }
    if (draft.restEndsAt && draft.restEndsAt > now) {
      set({
        mode: 'rest',
        endsAt: draft.restEndsAt,
        durationSec: draft.restTotalSec ?? 90,
        label: draft.restIsSwitchSides ? 'Switch Sides' : 'Rest',
        isSwitchSides: Boolean(draft.restIsSwitchSides),
        chimeFiredForEndsAt: null,
      });
      return;
    }
    if (get().mode !== 'idle' || get().endsAt !== null) {
      get().skipTimer();
    }
  },

  evaluateTick: (now = Date.now()) => {
    const state = get();
    if (state.mode === 'idle' || state.endsAt === null) {
      return { remainingMs: 0, overtimeMs: 0, shouldChime: false, expired: false };
    }

    const diff = state.endsAt - now;
    if (diff > 0) {
      return { remainingMs: diff, overtimeMs: 0, shouldChime: false, expired: false };
    }

    const alreadyHandled = state.chimeFiredForEndsAt === state.endsAt;
    const shouldChime = !alreadyHandled;

    if (!alreadyHandled) {
      set({ chimeFiredForEndsAt: state.endsAt });
    }

    return {
      remainingMs: 0,
      overtimeMs: 0,
      shouldChime,
      expired: true,
    };
  },
}));
