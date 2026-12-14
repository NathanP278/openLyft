'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Calendar, ChevronDown, ChevronUp, Repeat, SlidersHorizontal, X } from 'lucide-react';
import { POPOVER_VARIANTS, SPRING_PILL, isTestEnvironment, triggerHaptic, usePillLayoutId } from '@/lib/motion';
import { db } from '@/lib/db/openlyft-db';
import { REST_SLOT_ID } from '@/lib/routines/schedule';
import type { Routine } from '@/types/workout';
import type { ScheduleMode, UserSettings, WeekdayKey } from '@/types/settings';

const WEEKDAYS: ReadonlyArray<{ key: WeekdayKey; label: string }> = [
  { key: 'mon', label: 'Mon' },
  { key: 'tue', label: 'Tue' },
  { key: 'wed', label: 'Wed' },
  { key: 'thu', label: 'Thu' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
];

export interface ScheduleSwitcherProps {
  settings: UserSettings;
  routines: Routine[];
}

async function persistScheduleSettings(
  settings: UserSettings,
  patch: Partial<UserSettings>,
): Promise<void> {
  await db.userSettings.put({
    ...settings,
    ...patch,
    updatedAt: Date.now(),
  });
}

export function ScheduleSwitcher({ settings, routines }: ScheduleSwitcherProps) {
  const scheduleModePillId = usePillLayoutId('schedule-mode-pill');
  const [editQueueOpen, setEditQueueOpen] = useState(false);
  const routineById = new Map(routines.map((r) => [r.id, r]));

  const updateSettings = (patch: Partial<UserSettings>) => {
    void persistScheduleSettings(settings, patch);
  };

  const setMode = (mode: ScheduleMode) => {
    void updateSettings({
      scheduleMode: mode,
      rotationIds:
        mode === 'rotation' && settings.rotationIds.length === 0
          ? routines.map((r) => r.id)
          : settings.rotationIds,
    });
  };

  const toggleInRotation = (routineId: string) => {
    const exists = settings.rotationIds.includes(routineId);
    const next = exists
      ? settings.rotationIds.filter((id) => id !== routineId)
      : [...settings.rotationIds, routineId];
    void updateSettings({ rotationIds: next, rotationIndex: 0 });
  };

  const appendRestSlot = () => {
    void updateSettings({ rotationIds: [...settings.rotationIds, REST_SLOT_ID] });
  };

  const removeRotationSlot = (slotIndex: number) => {
    const next = settings.rotationIds.filter((_, idx) => idx !== slotIndex);
    const nextIndex =
      next.length === 0
        ? 0
        : Math.min(settings.rotationIndex, next.length - 1);
    void updateSettings({ rotationIds: next, rotationIndex: nextIndex });
  };

  const setWeekdayRoutine = (day: WeekdayKey, value: string) => {
    void updateSettings({
      weeklyPlan: {
        ...settings.weeklyPlan,
        [day]: value === REST_SLOT_ID ? null : value,
      },
    });
  };

  const showQueueEditor =
    editQueueOpen || (settings.rotationIds.length === 0 && routines.length > 0);

  return (
    <section className="surface-glass-card rounded-xl px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="inline-flex rounded-lg p-0.5 bg-surface-sub border border-border gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setMode('rotation');
              }}
              aria-pressed={settings.scheduleMode === 'rotation'}
              className={`relative touch-target px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                settings.scheduleMode === 'rotation'
                  ? 'text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {settings.scheduleMode === 'rotation' ? (
                <motion.span
                  layoutId={scheduleModePillId}
                  transition={SPRING_PILL}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md segmented-pill-active"
                />
              ) : null}
              <Repeat className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
              <span className="relative z-10">Rotation</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic(6);
                setMode('weekly');
              }}
              aria-pressed={settings.scheduleMode === 'weekly'}
              className={`relative touch-target px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                settings.scheduleMode === 'weekly'
                  ? 'text-foreground font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {settings.scheduleMode === 'weekly' ? (
                <motion.span
                  layoutId={scheduleModePillId}
                  transition={SPRING_PILL}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md segmented-pill-active"
                />
              ) : null}
              <Calendar className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
              <span className="relative z-10">Weekly</span>
            </button>
          </div>
          {settings.scheduleMode === 'weekly' ? (
            <span className="text-xs text-muted-foreground">
              Assign routines to specific days of the week.
            </span>
          ) : null}
        </div>

        {settings.scheduleMode === 'rotation' && routines.length > 0 ? (
          <button
            type="button"
            aria-expanded={showQueueEditor}
            onClick={() => setEditQueueOpen((v) => !v)}
            className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Edit Queue</span>
            {showQueueEditor ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>

      {settings.scheduleMode === 'rotation' ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {settings.rotationIds.length === 0 ? (
            <span className="text-xs text-muted-foreground">
              {routines.length > 0
                ? 'Select routines below to set your rotation order.'
                : 'Create or install routines to build a rotation.'}
            </span>
          ) : (
            settings.rotationIds.map((slotId, idx) => {
              const isActive =
                idx === settings.rotationIndex % Math.max(1, settings.rotationIds.length);
              const label =
                slotId === REST_SLOT_ID
                  ? 'Rest Day'
                  : (routineById.get(slotId)?.name ?? 'Routine');
              return (
                <span
                  key={`${slotId}-${idx}`}
                  className={`inline-flex items-center rounded-md text-xs font-medium tabular-nums ${
                    isActive
                      ? 'bg-cobalt text-primary-foreground font-semibold'
                      : 'bg-surface-sub border border-border text-foreground'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => updateSettings({ rotationIndex: idx })}
                    className="touch-target pl-2.5 pr-1 py-1"
                    title="Click to set as Next Up"
                  >
                    {idx + 1}. {label}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${label} from rotation`}
                    onClick={() => removeRotationSlot(idx)}
                    className="touch-target w-6 h-6 mr-0.5 rounded inline-flex items-center justify-center opacity-75 hover:opacity-100"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              );
            })
          )}
        </div>
      ) : null}

      <AnimatePresence initial={false}>
        {settings.scheduleMode === 'rotation' && showQueueEditor && routines.length > 0 ? (
          <motion.div
            key="queue-editor"
            variants={POPOVER_VARIANTS}
            initial={isTestEnvironment() ? false : 'hidden'}
            animate="visible"
            exit={isTestEnvironment() ? undefined : 'hidden'}
            className="pt-2.5 border-t border-border flex flex-wrap items-center gap-1.5"
          >
            {routines.map((r) => {
              const included = settings.rotationIds.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  aria-pressed={included}
                  onClick={() => toggleInRotation(r.id)}
                  className={`touch-target px-2.5 py-1 rounded-md text-xs transition-colors ${
                    included
                      ? 'bg-cobalt/15 border border-cobalt/40 text-cobalt font-medium'
                      : 'liquid-pill-glass text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {included ? '✓ ' : '+ '}
                  {r.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={appendRestSlot}
              className="touch-target px-2.5 py-1 rounded-md liquid-pill-glass text-xs text-muted-foreground hover:text-foreground"
            >
              + Rest Slot
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {settings.scheduleMode === 'weekly' ? (
        <div className="pt-2 border-t border-border grid grid-cols-2 sm:grid-cols-7 gap-2">
          {WEEKDAYS.map(({ key, label }) => (
            <label key={key} className="space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground block">
                {label}
              </span>
              <select
                aria-label={`${label} routine`}
                value={settings.weeklyPlan?.[key] ?? REST_SLOT_ID}
                onChange={(e) => setWeekdayRoutine(key, e.target.value)}
                className="liquid-input-well w-full px-2 py-1.5 rounded-lg text-xs text-foreground"
              >
                <option value={REST_SLOT_ID}>Rest</option>
                {routines.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      ) : null}
    </section>
  );
}
