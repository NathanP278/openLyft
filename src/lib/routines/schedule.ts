import type { Routine } from '@/types/workout';
import type { UserSettings, WeekdayKey } from '@/types/settings';

export const REST_SLOT_ID = 'rest';

const WEEKDAY_BY_UTC_INDEX: readonly WeekdayKey[] = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
];

/**
 * UTC-safe weekday resolution from YYYY-MM-DD (avoids local timezone rollovers).
 */
export function getWeekdayKey(dateIso: string): WeekdayKey {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso);
  if (!match) {
    return WEEKDAY_BY_UTC_INDEX[new Date().getDay()];
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const utcDay = new Date(Date.UTC(year, month, day)).getUTCDay();
  return WEEKDAY_BY_UTC_INDEX[utcDay];
}

export function normalizeRotationIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  const mod = index % length;
  return mod < 0 ? mod + length : mod;
}

/**
 * Resolves today's (or any YYYY-MM-DD date's) scheduled routine.
 * - `dayOverrides[dateIso]` takes precedence over both rotation & weekly schedules.
 * - `'rest'` or explicit `null` represents a guilt-free rest day (`null`).
 * - Rotation mode ignores missed calendar days; it simply serves the current pointer.
 */
export function getNextScheduledRoutine(
  settings: UserSettings,
  routines: Routine[],
  dateIso: string,
): Routine | null {
  const byId = new Map(routines.map((r) => [r.id, r]));

  if (
    settings.dayOverrides &&
    Object.prototype.hasOwnProperty.call(settings.dayOverrides, dateIso)
  ) {
    const override = settings.dayOverrides[dateIso];
    if (!override || override === REST_SLOT_ID) return null;
    return byId.get(override) ?? null;
  }

  if (settings.scheduleMode === 'weekly') {
    const weekday = getWeekdayKey(dateIso);
    const planned = settings.weeklyPlan?.[weekday];
    if (!planned || planned === REST_SLOT_ID) return null;
    return byId.get(planned) ?? null;
  }

  const queue = settings.rotationIds ?? [];
  if (queue.length === 0) return null;

  const startIdx = normalizeRotationIndex(settings.rotationIndex ?? 0, queue.length);
  for (let offset = 0; offset < queue.length; offset++) {
    const slotId = queue[(startIdx + offset) % queue.length];
    if (slotId === REST_SLOT_ID) return null;
    const found = byId.get(slotId);
    if (found) return found;
  }

  return null;
}

/**
 * Advances the guilt-free rotation pointer modulo `rotationIds.length`.
 * - If `completedRoutineId` matches the current slot (or `'rest'`), advances by 1.
 * - If `completedRoutineId` is another slot in the rotation (done out of order),
 *   advances to the slot immediately following that completed slot.
 * - If `completedRoutineId` is not in the rotation (e.g. freestyle session), leaves
 *   the rotation pointer untouched so the user never loses their place.
 */
export function advanceRotation(
  settings: UserSettings,
  completedRoutineId: string,
  now: number = Date.now(),
): UserSettings {
  if (settings.scheduleMode !== 'rotation') return settings;
  const queue = settings.rotationIds ?? [];
  if (queue.length === 0) return settings;

  const currentIdx = normalizeRotationIndex(settings.rotationIndex ?? 0, queue.length);
  const currentSlot = queue[currentIdx];

  let nextIdx: number | null = null;
  if (currentSlot === completedRoutineId) {
    nextIdx = (currentIdx + 1) % queue.length;
  } else if (completedRoutineId !== REST_SLOT_ID) {
    const matchIdx = queue.indexOf(completedRoutineId);
    if (matchIdx !== -1) {
      nextIdx = (matchIdx + 1) % queue.length;
    }
  }

  if (nextIdx === null) return settings;

  return {
    ...settings,
    rotationIndex: nextIdx,
    updatedAt: now,
  };
}

/**
 * Sets a single-date override (`routineId` or `'rest'`).
 * Pass `null` to clear a date override back to the base schedule.
 */
export function rescheduleDay(
  settings: UserSettings,
  dateIso: string,
  routineId: string | 'rest' | null,
  now: number = Date.now(),
): UserSettings {
  const nextOverrides: Record<string, string | null> = {
    ...(settings.dayOverrides ?? {}),
  };

  if (routineId === null) {
    delete nextOverrides[dateIso];
  } else {
    nextOverrides[dateIso] = routineId;
  }

  return {
    ...settings,
    dayOverrides: nextOverrides,
    updatedAt: now,
  };
}
