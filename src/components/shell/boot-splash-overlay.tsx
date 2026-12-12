'use client';

import React from 'react';
import { Check, CloudOff, Lock } from 'lucide-react';
import { SyncUnlockCard } from '@/components/auth/sync-unlock-card';

export interface BootSplashOverlayProps {
  mode: 'checking' | 'locked' | 'confirmed' | 'exiting';
  statusLabel: string;
  onUnlocked?: () => void;
  onContinueLocalOnly?: () => void;
}

const ARC_CIRCUMFERENCE = 213.63; // 2 * Math.PI * 34
const ARC_240 = 142.42; // 240/360 * ARC_CIRCUMFERENCE

export function BootSplashOverlay({
  mode,
  statusLabel,
  onUnlocked,
  onContinueLocalOnly,
}: BootSplashOverlayProps): React.ReactElement {
  const isChecking = mode === 'checking';
  const isLocked = mode === 'locked';
  const isConfirmed = mode === 'confirmed' || mode === 'exiting';
  const isExiting = mode === 'exiting';

  const accentColor = isLocked
    ? 'var(--accent-amber)'
    : isConfirmed
      ? 'var(--accent-emerald)'
      : 'var(--accent-cobalt)';

  return (
    <div
      data-testid="boot-splash-overlay"
      data-mode={mode}
      aria-busy={isChecking}
      className={`fixed inset-0 z-[90] bg-background text-foreground flex flex-col items-center justify-center px-6 py-8 overflow-y-auto ${
        isExiting ? 'boot-splash-exit pointer-events-none' : 'boot-splash-enter'
      }`}
    >
      {/* Ambient background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{ backgroundImage: 'var(--canvas-ambient)' }}
      />

      <div className="relative z-10 flex flex-col items-center w-full max-w-sm gap-6">
        {/* Smoked-glass emblem with calibrating 240deg arc */}
        <div
          className="w-24 h-24 rounded-[28px] surface-elevated-sheet relative overflow-hidden flex items-center justify-center boot-emblem-enter"
        >
          <span aria-hidden="true" className="boot-glass-sheen pointer-events-none" />

          <svg
            viewBox="0 0 96 96"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            <circle
              cx="48"
              cy="48"
              r="34"
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.12"
              strokeWidth="3"
            />
            <circle
              cx="48"
              cy="48"
              r="34"
              fill="none"
              stroke={accentColor}
              strokeWidth="3.25"
              strokeLinecap="round"
              strokeDasharray={
                isConfirmed
                  ? `${ARC_CIRCUMFERENCE} ${ARC_CIRCUMFERENCE}`
                  : `${ARC_240} ${ARC_CIRCUMFERENCE}`
              }
              transform="rotate(-90 48 48)"
              className={isChecking ? 'boot-arc-sweep' : undefined}
              style={{
                transition: 'stroke 240ms ease, stroke-dasharray 260ms ease',
              }}
            />
          </svg>

          <div className="relative z-10 flex items-center justify-center">
            {isChecking && (
              <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                <span className="boot-dot" />
                <span className="boot-dot" />
                <span className="boot-dot" />
              </span>
            )}
            {isConfirmed && (
              <Check
                className="h-7 w-7 animate-check-pop"
                style={{ color: 'var(--accent-emerald)' }}
                aria-hidden="true"
              />
            )}
            {isLocked && (
              <Lock
                className="h-6 w-6 animate-check-pop"
                style={{ color: 'var(--accent-amber)' }}
                aria-hidden="true"
              />
            )}
          </div>
        </div>

        {/* Wordmark & glass status pill */}
        <div className="flex flex-col items-center gap-2.5 text-center boot-copy-enter">
          <span className="text-xl font-bold tracking-tight text-foreground">
            openLyft
          </span>
          <div
            role="status"
            aria-live="polite"
            className="surface-glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium text-foreground"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full shrink-0 ${
                isChecking ? 'boot-pulse-dot' : ''
              }`}
              style={{ backgroundColor: accentColor }}
            />
            <span>{statusLabel}</span>
          </div>
        </div>

        {/* Locked passphrase gate card */}
        {isLocked && (
          <div className="boot-sync-gate-card surface-elevated-sheet rounded-3xl w-full p-5 space-y-4 boot-copy-enter">
            <div className="space-y-1 text-center">
              <h1 className="text-sm font-semibold text-foreground">
                Unlock Cloud Sync
              </h1>
              <p className="text-xs text-muted-foreground">
                This server requires a sync passphrase before loading your cloud database.
              </p>
            </div>

            <SyncUnlockCard onUnlocked={() => onUnlocked?.()} />

            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
              <span className="h-px flex-1 bg-border" aria-hidden="true" />
              <span>or</span>
              <span className="h-px flex-1 bg-border" aria-hidden="true" />
            </div>

            <div className="space-y-2 text-center">
              <button
                type="button"
                onClick={() => onContinueLocalOnly?.()}
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-full liquid-pill-glass px-4 py-2.5 text-xs font-semibold text-foreground"
              >
                <CloudOff className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                Continue in Local-Only Mode
              </button>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Keep 100% of your data on this device with zero cloud sync calls. You can unlock Cloud Sync anytime in Settings.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
