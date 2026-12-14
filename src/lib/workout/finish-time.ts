export interface FinishTimeWindowResult {
  valid: boolean;
  startedAt: number;
  finishedAt: number;
  durationSec: number;
  crossedMidnight: boolean;
  error?: string;
}

export function formatLocalHHMM(timestampMs: number): string {
  const d = new Date(timestampMs);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function addMinutesToHHMM(startHHMM: string, deltaMinutes: number): string {
  const parsed = parseHHMM(startHHMM);
  if (!parsed) return startHHMM;
  const clamped = Math.max(1, Math.min(12 * 60, Math.round(deltaMinutes)));
  const total = (parsed.hour * 60 + parsed.minute + clamped) % (24 * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseDateIso(dateIso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  // Strict calendar round-trip check (rejects 2026-02-31, 2026-04-31, etc.)
  const check = new Date(year, month - 1, day);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function parseHHMM(hhmm: string): { hour: number; minute: number } | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function resolveFinishTimeWindow(
  dateIso: string,
  startHHMM: string,
  endHHMM: string,
): FinishTimeWindowResult {
  const d = parseDateIso(dateIso);
  const s = parseHHMM(startHHMM);
  const e = parseHHMM(endHHMM);

  if (!d || !s || !e) {
    return {
      valid: false,
      startedAt: 0,
      finishedAt: 0,
      durationSec: 0,
      crossedMidnight: false,
      error: 'Enter a valid date, start time, and end time.',
    };
  }

  const startMin = s.hour * 60 + s.minute;
  const endMin = e.hour * 60 + e.minute;
  const startedAt = new Date(d.year, d.month - 1, d.day, s.hour, s.minute, 0, 0).getTime();

  let crossedMidnight = false;
  let durationMin = endMin - startMin;

  if (endMin < startMin) {
    const overnightMin = 24 * 60 - startMin + endMin;
    if (overnightMin <= 12 * 60) {
      crossedMidnight = true;
      durationMin = overnightMin;
    } else {
      const sameDayEnd = new Date(d.year, d.month - 1, d.day, e.hour, e.minute, 0, 0).getTime();
      return {
        valid: false,
        startedAt,
        finishedAt: sameDayEnd,
        durationSec: 0,
        crossedMidnight: false,
        error: 'End time must be after start time.',
      };
    }
  }

  // Derive finishedAt from wall-clock durationMin so DST transitions never distort or reject valid durations
  const durationSec = durationMin * 60;
  const finishedAt = startedAt + durationSec * 1000;

  if (durationSec < 60) {
    return {
      valid: false,
      startedAt,
      finishedAt,
      durationSec,
      crossedMidnight,
      error: 'End time must be at least 1 minute after start time.',
    };
  }
  if (durationSec > 12 * 3600) {
    return {
      valid: false,
      startedAt,
      finishedAt,
      durationSec,
      crossedMidnight,
      error: 'Workout duration cannot exceed 12 hours.',
    };
  }

  return {
    valid: true,
    startedAt,
    finishedAt,
    durationSec,
    crossedMidnight,
  };
}
