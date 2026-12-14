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
  let finishedAt = new Date(d.year, d.month - 1, d.day, e.hour, e.minute, 0, 0).getTime();

  if (endMin < startMin) {
    if (startMin >= 20 * 60 && endMin <= 6 * 60) {
      crossedMidnight = true;
      finishedAt = new Date(d.year, d.month - 1, d.day + 1, e.hour, e.minute, 0, 0).getTime();
    } else {
      return {
        valid: false,
        startedAt,
        finishedAt,
        durationSec: 0,
        crossedMidnight: false,
        error: 'End time must be after start time.',
      };
    }
  }

  const durationSec = Math.round((finishedAt - startedAt) / 1000);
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
