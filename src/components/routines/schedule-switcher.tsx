'use client';

import React from 'react';
import { Calendar, Repeat, X } from 'lucide-react';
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

  return (
    <section className="surface-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Training Schedule</h2>
          <p className="text-xs text-muted-foreground">
            {settings.scheduleMode === 'rotation'
              ? 'Guilt-free rotation queue — missed days never shift or break your split.'
              : 'Fixed weekly calendar — assign routines to days of the week.'}
          </p>
        </div>

        <div className="inline-flex rounded-full p-1 surface-glass-pill gap-1">
          <button
            type="button"
            onClick={() => setMode('rotation')}
            aria-pressed={settings.scheduleMode === 'rotation'}
            className={`touch-target px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${
              settings.scheduleMode === 'rotation'
                ? 'liquid-pill-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rotation</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('weekly')}
            aria-pressed={settings.scheduleMode === 'weekly'}
            className={`touch-target px-3 py-1.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 ${
              settings.scheduleMode === 'weekly'
                ? 'liquid-pill-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Weekly</span>
          </button>
        </div>
      </div>

      {settings.scheduleMode === 'rotation' ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            {settings.rotationIds.length > 0 ? (
              <p className="text-[11px] font-medium text-muted-foreground">
                Queue order — highlighted slot is Next Up (tap a slot to make it next)
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {settings.rotationIds.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  Select routines below to build your rotation queue.
                </span>
              ) : (
                settings.rotationIds.map((slotId, idx) => {
                  const isActive = idx === settings.rotationIndex % Math.max(1, settings.rotationIds.length);
                  const label =
                    slotId === REST_SLOT_ID
                      ? 'Rest Day'
                      : (routineById.get(slotId)?.name ?? 'Routine');
                  return (
                    <span
                      key={`${slotId}-${idx}`}
                      className={`inline-flex items-center rounded-full text-xs font-medium tabular-nums ${
                        isActive ? 'liquid-pill-primary' : 'liquid-pill-glass text-foreground'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateSettings({ rotationIndex: idx })}
                        className="touch-target pl-3.5 pr-1.5 py-1.5"
                      >
                        {idx + 1}. {label}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${label} from rotation`}
                        onClick={() => removeRotationSlot(idx)}
                        className="touch-target w-7 h-7 mr-0.5 rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {routines.length > 0 ? (
            <div className="space-y-1.5 pt-2 border-t border-border/40">
              <p className="text-[11px] font-medium text-muted-foreground">
                Toggle routines in queue
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {routines.map((r) => {
                  const included = settings.rotationIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={included}
                      onClick={() => toggleInRotation(r.id)}
                      className={`touch-target px-3 py-1.5 rounded-full text-xs ${
                        included
                          ? 'surface-glass-pill text-foreground font-medium border-cobalt/60'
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
                  className="touch-target px-3 py-1.5 rounded-full liquid-pill-glass text-xs text-muted-foreground hover:text-foreground"
                >
                  + Rest Slot
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
          {WEEKDAYS.map(({ key, label }) => (
            <label key={key} className="space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground block">
                {label}
              </span>
              <select
                aria-label={`${label} routine`}
                value={settings.weeklyPlan?.[key] ?? REST_SLOT_ID}
                onChange={(e) => setWeekdayRoutine(key, e.target.value)}
                className="liquid-input-well w-full px-2 py-2 rounded-xl text-xs text-foreground"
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
      )}
    </section>
  );
}
