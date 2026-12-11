'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Sparkles, X } from 'lucide-react';
import { db } from '@/lib/db/openlyft-db';
import {
  GOAL_PRESETS,
  GOAL_PRESET_ORDER,
  applyGoalPreset,
  ensureDefaultSettings,
} from '@/lib/settings/modules';
import {
  EASE_EXPRESSIVE,
  SPRING_SHEET,
  isTestEnvironment,
  triggerHaptic,
} from '@/lib/motion';
import type { GoalPresetId } from '@/types/settings';

export interface OnboardingGateProps {
  /** Testing hook to force opening inside jsdom unit tests. */
  forceOpen?: boolean;
}

export function OnboardingGate({ forceOpen = false }: OnboardingGateProps) {
  const [selectedPreset, setSelectedPreset] = useState<GoalPresetId>('general');
  const [isSaving, setIsSaving] = useState(false);

  const settings = useLiveQuery(() => db.userSettings.get('active'), []);

  useEffect(() => {
    void ensureDefaultSettings().catch(() => {
      // Non-fatal if IndexedDB is temporarily unavailable
    });
  }, []);

  const isOpen =
    Boolean(settings && !settings.onboardingCompleted) &&
    (forceOpen || !isTestEnvironment());

  const handleConfirm = useCallback(async (preset: GoalPresetId) => {
    if (isSaving) return;
    setIsSaving(true);
    triggerHaptic(10);
    try {
      await applyGoalPreset(preset);
    } finally {
      setIsSaving(false);
    }
  }, [isSaving]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        void handleConfirm('general');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleConfirm]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Choose your openLyft training focus"
          data-testid="onboarding-gate"
          initial={isTestEnvironment() ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={isTestEnvironment() ? undefined : { opacity: 0 }}
          transition={{ duration: 0.24, ease: EASE_EXPRESSIVE }}
          className="modal-viewport-overlay z-50 flex items-end sm:items-center justify-center p-3 sm:p-6 bg-black/72"
        >
          <motion.div
            initial={isTestEnvironment() ? false : { opacity: 0, y: 36, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={isTestEnvironment() ? undefined : { opacity: 0, y: 24, scale: 0.96 }}
            transition={SPRING_SHEET}
            className="modal-viewport-sheet surface-elevated-sheet w-full max-w-lg rounded-3xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full surface-glass-pill flex items-center justify-center text-cobalt shrink-0">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                    How do you like to train?
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Starts calm. Every module can be toggled anytime in Settings.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleConfirm('general')}
                aria-label="Skip onboarding and use General Fitness"
                className="touch-target tactile-press px-3 py-1.5 rounded-full liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground shrink-0 inline-flex items-center gap-1"
              >
                <span>Skip</span>
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2 overflow-y-auto pr-0.5 max-h-[55dvh]">
              {GOAL_PRESET_ORDER.map((presetId) => {
                const preset = GOAL_PRESETS[presetId];
                const isSelected = selectedPreset === presetId;
                const enabledCount = Object.values(preset.modules).filter(Boolean).length;
                return (
                  <button
                    key={presetId}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setSelectedPreset(presetId);
                    }}
                    aria-pressed={isSelected}
                    className={`w-full text-left rounded-2xl p-3.5 transition-all surface-glass-card flex items-start justify-between gap-3 ${
                      isSelected
                        ? 'ring-2 ring-cobalt/80 border-border-focus'
                        : 'hover:border-border-focus/60'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-foreground">
                          {preset.label}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full surface-glass-pill text-muted-foreground">
                          {enabledCount} {enabledCount === 1 ? 'module' : 'modules'}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {preset.description}
                      </p>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-cobalt text-primary-foreground'
                          : 'border border-border-focus/50 bg-surface-sub'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleConfirm(selectedPreset)}
                className="touch-target flex-1 py-2.5 px-5 rounded-full liquid-pill-primary text-sm font-semibold"
              >
                {isSaving ? 'Saving…' : 'Start Lifting'}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleConfirm('general')}
                className="touch-target py-2.5 px-4 rounded-full liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                Keep it simple
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
