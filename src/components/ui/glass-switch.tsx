'use client';

import React from 'react';
import { triggerHaptic } from '@/lib/motion';

export interface GlassSwitchProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
  disabled?: boolean;
}

export function GlassSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: GlassSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        triggerHaptic(6);
        onChange();
      }}
      className={`group touch-target relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:opacity-45 ${
        checked
          ? 'bg-cobalt border-cobalt/80'
          : 'bg-surface-elevated border-border-focus/60'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 [transition-timing-function:var(--ease-out-expo)] motion-reduce:transition-none group-active:scale-95 ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}
