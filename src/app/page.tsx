'use client';

import React from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { Dumbbell, Plus, Sliders, TrendingUp } from 'lucide-react';
import { db } from '@/lib/db/openlift-db';
import { DEFAULT_MODULES, GOAL_PRESETS } from '@/lib/settings/modules';
import { BodyMap } from '@/components/muscles/body-map';

export default function HomePage() {
  const settings = useLiveQuery(() => db.userSettings.get('active'), []);
  const activePresetId = settings?.goalPreset ?? 'general';
  const preset = GOAL_PRESETS[activePresetId] ?? GOAL_PRESETS.general;
  const activeModules = settings?.modules ?? DEFAULT_MODULES;
  const enabledModules = Object.entries(activeModules)
    .filter(([, enabled]) => enabled)
    .map(([key]) => key);

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-5 sm:py-7 space-y-6">
      <section className="surface-glass-card rounded-3xl p-5 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-3 max-w-xl">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full surface-glass-pill text-[11px] font-medium text-cobalt">
            <span>{preset.label}</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Ready to lift.
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Offline-first IndexedDB storage is live with 900 exercises, 21-muscle anatomy maps,
            and progressive-disclosure training modules.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              href="/workout"
              className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-full liquid-pill-primary text-sm font-semibold"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
              <span>Start Workout</span>
            </Link>
            <Link
              href="/exercises"
              className="touch-target inline-flex items-center gap-2 px-4 py-2.5 rounded-full liquid-pill-glass text-sm font-medium text-foreground"
            >
              <Dumbbell className="w-4 h-4" aria-hidden="true" />
              <span>Exercises</span>
            </Link>
          </div>
        </div>

        <div className="w-full md:w-52 shrink-0 flex items-center justify-center">
          <BodyMap
            mode="volume"
            sex={settings?.bodyMapSex ?? 'male'}
            values={{
              chest: 0.9,
              'front-delts': 0.55,
              triceps: 0.65,
              quadriceps: 0.8,
              gluteal: 0.6,
            }}
            className="w-full max-w-[200px]"
          />
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="surface-glass-card rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Active Modules</h2>
            <Sliders className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="text-xs text-muted-foreground">
            {enabledModules.length} of 7 progressive modules enabled.
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {enabledModules.map((mod) => (
              <span
                key={mod}
                className="px-2.5 py-0.5 rounded-full surface-glass-pill text-[11px] font-mono text-foreground"
              >
                {mod}
              </span>
            ))}
          </div>
        </div>

        <div className="surface-glass-card rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Training Cockpit</h2>
            <TrendingUp className="w-4 h-4 text-cobalt" aria-hidden="true" />
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Zero-boot-gate local logging. Background cloud sync and idle catalog warming run
            automatically without blocking your gym floor.
          </p>
        </div>
      </section>
    </div>
  );
}
