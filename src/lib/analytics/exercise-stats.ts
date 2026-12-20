import { computeEffectiveLoadKg } from '@/lib/training/bodyweight-load';
import { effectiveSetWeightAndReps, estimate1RM } from '@/lib/training/effort';
import { computeWorkingVolumeKg } from '@/lib/workout/training-days';
import type { BodyweightMode, DumbbellLoadMode } from '@/types/exercise';
import type {
  SetPhase,
  SetType,
  SideSetData,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

export const REP_MAX_RUNGS = [1, 2, 3, 5, 8, 10, 12] as const;

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface RepMaxRecord {
  reps: number;
  weightKg: number;
  actualReps: number;
  date: string;
  workoutId: string;
}

export interface ExerciseHistoryPoint {
  date: string;
  workoutId: string;
  workoutName: string;
  finishedAt: number;
  bestE1rmKg: number | null;
  topWeightKg: number;
  sessionVolumeKg: number;
  workingSets: number;
  totalReps: number;
  bestDurationSec: number | null;
  totalDurationSec: number;
  totalDistanceM: number;
}

export interface ExerciseSummary {
  exerciseId: string;
  sessionCount: number;
  totalWorkingSets: number;
  heaviestWeightKg: number | null;
  bestE1rmKg: number | null;
  bestSetVolumeKg: number | null;
  bestSessionVolumeKg: number | null;
  mostReps: number | null;
  historyPoints: ExerciseHistoryPoint[];
}

export interface ExerciseSessionSetEntry {
  id: string;
  phase: SetPhase;
  type: SetType;
  weightKg: number | null;
  effectiveWeightKg?: number;
  bodyweightModeSnapshot?: BodyweightMode;
  bodyweightLoadPctSnapshot?: number | null;
  reps: number | null;
  partialReps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rir: number | null;
  dbLoadSnapshot?: DumbbellLoadMode;
  sides?: { L: SideSetData; R: SideSetData };
  drops?: WorkoutSet['drops'];
  clusters?: WorkoutSet['clusters'];
  tempo?: string | null;
  note?: string | null;
  isPrWeight: boolean;
  isPrVolume: boolean;
  isPrE1rm: boolean;
}

export type ExerciseHistorySet = ExerciseSessionSetEntry;

export interface ExerciseSessionLogEntry {
  workoutId: string;
  date: string;
  finishedAt: number;
  workoutName: string;
  nameSnapshot?: string;
  isDeload: boolean;
  note?: string | null;
  dbLoadSnapshot?: DumbbellLoadMode;
  unitSnapshot?: 'kg' | 'lb';
  bodyWeightKgSnapshot?: number | null;
  bodyweightModeSnapshot?: BodyweightMode;
  bodyweightLoadPctSnapshot?: number | null;
  workingSets: number;
  totalReps: number;
  topWeightKg: number;
  bestE1rmKg: number | null;
  sessionVolumeKg: number;
  bestDurationSec: number | null;
  totalDurationSec: number;
  totalDistanceM: number;
  sets: ExerciseSessionSetEntry[];
}

export interface RecentSessionDeltas {
  topWeightKg: number;
  bestE1rmKg: number | null;
  sessionVolumeKg: number;
  totalReps: number;
  bestDurationSec: number | null;
  totalDurationSec: number;
}

export interface RecentSessionComparison {
  latest: ExerciseSessionLogEntry;
  previous: ExerciseSessionLogEntry | null;
  deltas: RecentSessionDeltas | null;
}

export interface ExerciseHistoryResult {
  entries: ExerciseSessionLogEntry[];
  recentComparison: RecentSessionComparison | null;
}

interface SessionMatchSlice {
  session: WorkoutSession;
  matching: WorkoutExercise[];
}

interface IndexedSessionsByExercise {
  len: number;
  first: WorkoutSession | undefined;
  last: WorkoutSession | undefined;
  byExercise: Map<string, SessionMatchSlice[]>;
}

const sessionsByExerciseCache = new WeakMap<WorkoutSession[], IndexedSessionsByExercise>();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getChronologicalSlicesForExercise(
  sessions: WorkoutSession[],
  exerciseId: string,
): SessionMatchSlice[] {
  const len = sessions.length;
  if (len === 0) return [];
  const first = sessions[0];
  const last = sessions[len - 1];
  let cached = sessionsByExerciseCache.get(sessions);
  if (!cached || cached.len !== len || cached.first !== first || cached.last !== last) {
    const sorted = sessions.slice().sort((a, b) => {
      if (a.finishedAt !== b.finishedAt) return a.finishedAt - b.finishedAt;
      if (a.startedAt !== b.startedAt) return a.startedAt - b.startedAt;
      return a.id.localeCompare(b.id);
    });
    const byExercise = new Map<string, SessionMatchSlice[]>();
    const perSession = new Map<string, WorkoutExercise[]>();

    for (let i = 0; i < sorted.length; i++) {
      const session = sorted[i];
      const exList = session.exercises;
      perSession.clear();
      for (let j = 0; j < exList.length; j++) {
        const ex = exList[j];
        let arr = perSession.get(ex.exerciseId);
        if (!arr) {
          arr = [ex];
          perSession.set(ex.exerciseId, arr);
        } else {
          arr.push(ex);
        }
      }
      for (const [exId, matching] of perSession.entries()) {
        let list = byExercise.get(exId);
        if (!list) {
          list = [];
          byExercise.set(exId, list);
        }
        list.push({ session, matching });
      }
    }

    cached = { len, first, last, byExercise };
    sessionsByExerciseCache.set(sessions, cached);
  }
  return cached.byExercise.get(exerciseId) ?? [];
}

function extractSetDurationSec(s: WorkoutSet): { total: number; best: number | null } {
  if (s.sides) {
    const lDur = s.sides.L.done && (s.sides.L.durationSec ?? 0) > 0 ? (s.sides.L.durationSec ?? 0) : 0;
    const rDur = s.sides.R.done && (s.sides.R.durationSec ?? 0) > 0 ? (s.sides.R.durationSec ?? 0) : 0;
    if (lDur > 0 || rDur > 0) {
      const best = lDur > 0 && rDur > 0 ? Math.min(lDur, rDur) : Math.max(lDur, rDur);
      return { total: lDur + rDur, best };
    }
  }
  const dur = s.durationSec ?? 0;
  if (dur > 0) {
    return { total: dur, best: dur };
  }
  return { total: 0, best: null };
}

function extractSetReps(s: WorkoutSet): number {
  if (s.sides) {
    const lReps = s.sides.L.done ? Math.max(0, s.sides.L.reps ?? 0) : 0;
    const rReps = s.sides.R.done ? Math.max(0, s.sides.R.reps ?? 0) : 0;
    return lReps + rReps;
  }
  let baseReps = 0;
  if (s.reps !== null && s.reps !== undefined) {
    baseReps = s.reps > 0 ? s.reps : 0;
  } else if (s.clusters) {
    for (let i = 0; i < s.clusters.length; i++) {
      const r = s.clusters[i].reps;
      if (r > 0) baseReps += r;
    }
  }
  let dropReps = 0;
  if (s.drops) {
    for (let i = 0; i < s.drops.length; i++) {
      const r = s.drops[i].reps;
      if (r > 0) dropReps += r;
    }
  }
  return baseReps + dropReps;
}

function extractSetRir(s: WorkoutSet): number | null {
  if (s.sides) {
    const lRir = s.sides.L.done ? s.sides.L.rir : null;
    const rRir = s.sides.R.done ? s.sides.R.rir : null;
    if (lRir != null && rRir != null) return Math.min(lRir, rRir);
    return lRir ?? rRir ?? s.rir ?? null;
  }
  return s.rir ?? null;
}

/**
 * Formats a `YYYY-MM-DD` date string relative to `referenceNowMs` using local calendar midnight.
 */
export function formatRelativeDate(dateIso: string, referenceNowMs: number = Date.now()): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateIso;
  }
  const [year, month, day] = parts;
  const targetMidnight = new Date(year, month - 1, day).getTime();
  const refDate = new Date(referenceNowMs);
  const refMidnight = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()).getTime();
  const diffDays = Math.round((refMidnight - targetMidnight) / 86_400_000);

  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays <= 13) return `${diffDays} days ago`;
  if (diffDays <= 29) return `${Math.floor(diffDays / 7)} weeks ago`;
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

/**
 * Computes the Pareto-front Rep-Max Set Records Ladder (`1, 2, 3, 5, 8, 10, 12` reps).
 * - Warm-up sets and 0-rep failed attempts are strictly excluded.
 * - For each target rung `R`, finds the heaviest completed working set with `actualReps >= R`.
 */
export function computeRepMaxLadder(
  exerciseId: string,
  sessions: WorkoutSession[],
): RepMaxRecord[] {
  const slices = getChronologicalSlicesForExercise(sessions, exerciseId);
  if (slices.length === 0) return [];

  const rungCount = REP_MAX_RUNGS.length;
  const bestByRung: Array<{
    weightKg: number;
    actualReps: number;
    date: string;
    workoutId: string;
    finishedAt: number;
  } | null> = new Array(rungCount).fill(null);

  for (let si = 0; si < slices.length; si++) {
    const { session, matching } = slices[si];
    for (let ei = 0; ei < matching.length; ei++) {
      const ex = matching[ei];
      const effOpts = {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      };
      const sets = ex.sets;
      for (let ki = 0; ki < sets.length; ki++) {
        const eff = effectiveSetWeightAndReps(sets[ki], effOpts);
        if (!eff || eff.weightKg <= 0 || eff.reps <= 0) continue;
        const w = round2(eff.weightKg);
        const reps = eff.reps;

        for (let r = 0; r < rungCount; r++) {
          if (reps < REP_MAX_RUNGS[r]) break;
          const cur = bestByRung[r];
          if (
            !cur ||
            w > cur.weightKg ||
            (w === cur.weightKg && reps > cur.actualReps) ||
            (w === cur.weightKg && reps === cur.actualReps && session.finishedAt > cur.finishedAt)
          ) {
            bestByRung[r] = {
              weightKg: w,
              actualReps: reps,
              date: session.date,
              workoutId: session.id,
              finishedAt: session.finishedAt,
            };
          }
        }
      }
    }
  }

  const ladder: RepMaxRecord[] = [];
  for (let r = 0; r < rungCount; r++) {
    const best = bestByRung[r];
    if (best) {
      ladder.push({
        reps: REP_MAX_RUNGS[r],
        weightKg: best.weightKg,
        actualReps: best.actualReps,
        date: best.date,
        workoutId: best.workoutId,
      });
    }
  }

  return ladder;
}

/**
 * Computes all-time per-exercise strength and volume summary records plus chronological history points.
 */
export function computeExerciseSummary(
  exerciseId: string,
  sessions: WorkoutSession[],
): ExerciseSummary {
  const slices = getChronologicalSlicesForExercise(sessions, exerciseId);

  let sessionCount = 0;
  let totalWorkingSets = 0;
  let heaviestWeightKg: number | null = null;
  let bestE1rmKg: number | null = null;
  let bestSetVolumeKg: number | null = null;
  let bestSessionVolumeKg: number | null = null;
  let mostReps: number | null = null;
  const historyPoints: ExerciseHistoryPoint[] = [];

  for (let si = 0; si < slices.length; si++) {
    const { session, matching } = slices[si];

    let sessionBestE1rm: number | null = null;
    let sessionTopWeight = 0;
    let sessionSets = 0;
    let sessionTotalReps = 0;
    let sessionBestDurationSec: number | null = null;
    let sessionTotalDurationSec = 0;
    let sessionTotalDistanceM = 0;

    for (let ei = 0; ei < matching.length; ei++) {
      const ex = matching[ei];
      const isBw = Boolean(
        ex.bodyweightModeSnapshot &&
          ex.bodyweightModeSnapshot !== 'none' &&
          (ex.bodyweightLoadPctSnapshot ?? 0) > 0,
      );
      const bwOpts = isBw
        ? {
            bodyweightKg: session.bodyWeightKgSnapshot,
            loadPct: ex.bodyweightLoadPctSnapshot,
            mode: ex.bodyweightModeSnapshot,
          }
        : null;
      const effOpts = {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      };

      const sets = ex.sets;
      for (let ki = 0; ki < sets.length; ki++) {
        const s = sets[ki];
        if (!s.done || s.phase === 'warmup') continue;
        sessionSets += 1;
        sessionTotalReps += extractSetReps(s);

        const dur = extractSetDurationSec(s);
        if (dur.total > 0) {
          sessionTotalDurationSec += dur.total;
        }
        if (dur.best !== null && (sessionBestDurationSec === null || dur.best > sessionBestDurationSec)) {
          sessionBestDurationSec = dur.best;
        }

        const dist = s.distanceM ?? 0;
        if (dist > 0) {
          sessionTotalDistanceM += dist;
        }

        const eff = effectiveSetWeightAndReps(s, effOpts);
        if (!eff) continue;

        if (eff.weightKg > 0) {
          if (heaviestWeightKg === null || eff.weightKg > heaviestWeightKg) {
            heaviestWeightKg = round2(eff.weightKg);
          }
          if (eff.weightKg > sessionTopWeight) sessionTopWeight = round2(eff.weightKg);

          const setVol = s.sides
            ? round2(
                (s.sides.L.done
                  ? (bwOpts
                      ? computeEffectiveLoadKg(s.sides.L.weightKg, bwOpts)
                      : (s.sides.L.weightKg ?? 0)) * Math.max(0, s.sides.L.reps ?? 0)
                  : 0) +
                  (s.sides.R.done
                    ? (bwOpts
                        ? computeEffectiveLoadKg(s.sides.R.weightKg, bwOpts)
                        : (s.sides.R.weightKg ?? 0)) * Math.max(0, s.sides.R.reps ?? 0)
                    : 0),
              )
            : round2(eff.weightKg * eff.reps);
          if (bestSetVolumeKg === null || setVol > bestSetVolumeKg) {
            bestSetVolumeKg = setVol;
          }

          const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
          if (e1rm !== null) {
            if (bestE1rmKg === null || e1rm > bestE1rmKg) bestE1rmKg = e1rm;
            if (sessionBestE1rm === null || e1rm > sessionBestE1rm) sessionBestE1rm = e1rm;
          }
        }

        if (mostReps === null || eff.reps > mostReps) {
          mostReps = eff.reps;
        }
      }
    }

    if (sessionSets === 0) continue;
    sessionCount += 1;
    totalWorkingSets += sessionSets;

    const sessionVolumeKg = computeWorkingVolumeKg({
      exercises: matching,
      bodyWeightKgSnapshot: session.bodyWeightKgSnapshot,
    });
    if (bestSessionVolumeKg === null || sessionVolumeKg > bestSessionVolumeKg) {
      bestSessionVolumeKg = sessionVolumeKg;
    }

    historyPoints.push({
      date: session.date,
      workoutId: session.id,
      workoutName: session.name,
      finishedAt: session.finishedAt,
      bestE1rmKg: sessionBestE1rm,
      topWeightKg: sessionTopWeight,
      sessionVolumeKg,
      workingSets: sessionSets,
      totalReps: sessionTotalReps,
      bestDurationSec: sessionBestDurationSec,
      totalDurationSec: sessionTotalDurationSec,
      totalDistanceM: round2(sessionTotalDistanceM),
    });
  }

  return {
    exerciseId,
    sessionCount,
    totalWorkingSets,
    heaviestWeightKg,
    bestE1rmKg,
    bestSetVolumeKg,
    bestSessionVolumeKg,
    mostReps,
    historyPoints,
  };
}

/**
 * Computes newest-first session-by-session history for an exercise with deterministic PR tagging
 * and most-recent-vs-previous session comparison deltas.
 */
export function computeExerciseHistory(
  exerciseId: string,
  sessions: WorkoutSession[],
): ExerciseHistoryResult {
  const slices = getChronologicalSlicesForExercise(sessions, exerciseId);
  const chronologicalEntries: ExerciseSessionLogEntry[] = [];

  let priorBestWeight: number | null = null;
  let priorBestVolume: number | null = null;
  let priorBestE1rm: number | null = null;

  for (let si = 0; si < slices.length; si++) {
    const { session, matching } = slices[si];

    let workingSets = 0;
    let totalReps = 0;
    let topWeightKg = 0;
    let bestE1rmKg: number | null = null;
    let bestDurationSec: number | null = null;
    let totalDurationSec = 0;
    let totalDistanceM = 0;
    let dbLoadSnapshot: DumbbellLoadMode | undefined;
    let unitSnapshot: 'kg' | 'lb' | undefined;
    let bodyweightModeSnapshot: BodyweightMode | undefined;
    let bodyweightLoadPctSnapshot: number | null | undefined;
    let nameSnapshot: string | undefined;
    const distinctNotes: string[] = [];
    let seenNotes: Set<string> | null = null;

    const sets: ExerciseSessionSetEntry[] = [];
    let peakWeightCandidate: { setIndex: number; weightKg: number; reps: number } | null = null;
    let peakVolumeCandidate: { setIndex: number; volumeKg: number; reps: number } | null = null;
    let peakE1rmCandidate: { setIndex: number; e1rm: number; reps: number } | null = null;

    for (let ei = 0; ei < matching.length; ei++) {
      const ex = matching[ei];
      if (dbLoadSnapshot === undefined && ex.dbLoadSnapshot !== undefined) {
        dbLoadSnapshot = ex.dbLoadSnapshot;
      }
      if (unitSnapshot === undefined && ex.unitSnapshot !== undefined) {
        unitSnapshot = ex.unitSnapshot;
      }
      if (bodyweightModeSnapshot === undefined && ex.bodyweightModeSnapshot !== undefined) {
        bodyweightModeSnapshot = ex.bodyweightModeSnapshot;
      }
      if (bodyweightLoadPctSnapshot === undefined && ex.bodyweightLoadPctSnapshot !== undefined) {
        bodyweightLoadPctSnapshot = ex.bodyweightLoadPctSnapshot;
      }
      const trimmedName = ex.nameSnapshot?.trim();
      if (trimmedName) {
        nameSnapshot = trimmedName;
      }
      const trimmedNote = ex.note?.trim();
      if (trimmedNote) {
        if (!seenNotes) seenNotes = new Set<string>();
        if (!seenNotes.has(trimmedNote)) {
          seenNotes.add(trimmedNote);
          distinctNotes.push(trimmedNote);
        }
      }

      const isBw = Boolean(
        ex.bodyweightModeSnapshot &&
          ex.bodyweightModeSnapshot !== 'none' &&
          (ex.bodyweightLoadPctSnapshot ?? 0) > 0,
      );
      const bwOpts = isBw
        ? {
            bodyweightKg: session.bodyWeightKgSnapshot,
            loadPct: ex.bodyweightLoadPctSnapshot,
            mode: ex.bodyweightModeSnapshot,
          }
        : null;
      const effOpts = {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      };

      const exSets = ex.sets;
      for (let ki = 0; ki < exSets.length; ki++) {
        const s = exSets[ki];
        if (!s.done) continue;

        const setIndex = sets.length;
        const setEffectiveKg = bwOpts ? computeEffectiveLoadKg(s.weightKg, bwOpts) : undefined;
        sets.push({
          id: s.id,
          phase: s.phase,
          type: s.type,
          weightKg: s.weightKg ?? null,
          ...(setEffectiveKg !== undefined ? { effectiveWeightKg: setEffectiveKg } : {}),
          ...(ex.bodyweightModeSnapshot !== undefined
            ? { bodyweightModeSnapshot: ex.bodyweightModeSnapshot }
            : {}),
          ...(ex.bodyweightLoadPctSnapshot !== undefined
            ? { bodyweightLoadPctSnapshot: ex.bodyweightLoadPctSnapshot }
            : {}),
          reps: s.reps ?? null,
          partialReps: s.partialReps ?? null,
          durationSec: s.durationSec ?? null,
          distanceM: s.distanceM ?? null,
          rir: extractSetRir(s),
          ...(ex.dbLoadSnapshot !== undefined ? { dbLoadSnapshot: ex.dbLoadSnapshot } : {}),
          ...(s.sides ? { sides: s.sides } : {}),
          ...(s.drops && s.drops.length > 0 ? { drops: s.drops } : {}),
          ...(s.clusters && s.clusters.length > 0 ? { clusters: s.clusters } : {}),
          tempo: s.tempo ?? null,
          note: s.note ?? null,
          isPrWeight: false,
          isPrVolume: false,
          isPrE1rm: false,
        });

        if (s.phase === 'warmup') continue;

        workingSets += 1;
        totalReps += extractSetReps(s);

        const dur = extractSetDurationSec(s);
        if (dur.total > 0) {
          totalDurationSec += dur.total;
        }
        if (dur.best !== null && (bestDurationSec === null || dur.best > bestDurationSec)) {
          bestDurationSec = dur.best;
        }

        const dist = s.distanceM ?? 0;
        if (dist > 0) {
          totalDistanceM += dist;
        }

        const eff = effectiveSetWeightAndReps(s, effOpts);
        if (!eff) continue;

        if (eff.weightKg > 0 && eff.reps > 0) {
          const roundedWeight = round2(eff.weightKg);
          if (roundedWeight > topWeightKg) {
            topWeightKg = roundedWeight;
          }

          if (
            !peakWeightCandidate ||
            roundedWeight > peakWeightCandidate.weightKg ||
            (roundedWeight === peakWeightCandidate.weightKg && eff.reps > peakWeightCandidate.reps)
          ) {
            peakWeightCandidate = { setIndex, weightKg: roundedWeight, reps: eff.reps };
          }

          const setVol = s.sides
            ? round2(
                (s.sides.L.done
                  ? (bwOpts
                      ? computeEffectiveLoadKg(s.sides.L.weightKg, bwOpts)
                      : Math.max(0, s.sides.L.weightKg ?? 0)) * Math.max(0, s.sides.L.reps ?? 0)
                  : 0) +
                  (s.sides.R.done
                    ? (bwOpts
                        ? computeEffectiveLoadKg(s.sides.R.weightKg, bwOpts)
                        : Math.max(0, s.sides.R.weightKg ?? 0)) * Math.max(0, s.sides.R.reps ?? 0)
                    : 0),
              )
            : round2(eff.weightKg * eff.reps);

          if (
            setVol > 0 &&
            (!peakVolumeCandidate ||
              setVol > peakVolumeCandidate.volumeKg ||
              (setVol === peakVolumeCandidate.volumeKg && eff.reps > peakVolumeCandidate.reps))
          ) {
            peakVolumeCandidate = { setIndex, volumeKg: setVol, reps: eff.reps };
          }

          const e1rm = estimate1RM(eff.weightKg, eff.reps, eff.rir);
          if (e1rm !== null) {
            if (bestE1rmKg === null || e1rm > bestE1rmKg) {
              bestE1rmKg = e1rm;
            }
            if (
              !peakE1rmCandidate ||
              e1rm > peakE1rmCandidate.e1rm ||
              (e1rm === peakE1rmCandidate.e1rm && eff.reps > peakE1rmCandidate.reps)
            ) {
              peakE1rmCandidate = { setIndex, e1rm, reps: eff.reps };
            }
          }
        }
      }
    }

    if (workingSets === 0) continue;

    const isBaseline = chronologicalEntries.length === 0;
    if (!isBaseline) {
      if (
        peakWeightCandidate &&
        priorBestWeight !== null &&
        peakWeightCandidate.weightKg > priorBestWeight
      ) {
        sets[peakWeightCandidate.setIndex].isPrWeight = true;
      }
      if (
        peakVolumeCandidate &&
        priorBestVolume !== null &&
        peakVolumeCandidate.volumeKg > priorBestVolume
      ) {
        sets[peakVolumeCandidate.setIndex].isPrVolume = true;
      }
      if (
        peakE1rmCandidate &&
        priorBestE1rm !== null &&
        peakE1rmCandidate.e1rm > priorBestE1rm
      ) {
        sets[peakE1rmCandidate.setIndex].isPrE1rm = true;
      }
    }

    if (
      peakWeightCandidate &&
      (priorBestWeight === null || peakWeightCandidate.weightKg > priorBestWeight)
    ) {
      priorBestWeight = peakWeightCandidate.weightKg;
    }
    if (
      peakVolumeCandidate &&
      (priorBestVolume === null || peakVolumeCandidate.volumeKg > priorBestVolume)
    ) {
      priorBestVolume = peakVolumeCandidate.volumeKg;
    }
    if (
      peakE1rmCandidate &&
      (priorBestE1rm === null || peakE1rmCandidate.e1rm > priorBestE1rm)
    ) {
      priorBestE1rm = peakE1rmCandidate.e1rm;
    }

    const sessionVolumeKg = computeWorkingVolumeKg({
      exercises: matching,
      bodyWeightKgSnapshot: session.bodyWeightKgSnapshot,
    });

    chronologicalEntries.push({
      workoutId: session.id,
      date: session.date,
      finishedAt: session.finishedAt,
      workoutName: session.name,
      ...(nameSnapshot ? { nameSnapshot } : {}),
      isDeload: Boolean(session.isDeload),
      note: distinctNotes.length > 0 ? distinctNotes.join('\n') : null,
      ...(dbLoadSnapshot !== undefined ? { dbLoadSnapshot } : {}),
      ...(unitSnapshot !== undefined ? { unitSnapshot } : {}),
      bodyWeightKgSnapshot: session.bodyWeightKgSnapshot ?? null,
      ...(bodyweightModeSnapshot !== undefined ? { bodyweightModeSnapshot } : {}),
      ...(bodyweightLoadPctSnapshot !== undefined ? { bodyweightLoadPctSnapshot } : {}),
      workingSets,
      totalReps,
      topWeightKg,
      bestE1rmKg,
      sessionVolumeKg,
      bestDurationSec,
      totalDurationSec,
      totalDistanceM: round2(totalDistanceM),
      sets,
    });
  }

  const entries = chronologicalEntries.reverse();
  if (entries.length === 0) {
    return { entries, recentComparison: null };
  }

  const latest = entries[0];
  const previous = entries[1] ?? null;
  const deltas: RecentSessionDeltas | null = previous
    ? {
        topWeightKg: round2(latest.topWeightKg - previous.topWeightKg),
        bestE1rmKg:
          latest.bestE1rmKg !== null && previous.bestE1rmKg !== null
            ? round2(latest.bestE1rmKg - previous.bestE1rmKg)
            : null,
        sessionVolumeKg: round2(latest.sessionVolumeKg - previous.sessionVolumeKg),
        totalReps: latest.totalReps - previous.totalReps,
        bestDurationSec:
          latest.bestDurationSec !== null && previous.bestDurationSec !== null
            ? latest.bestDurationSec - previous.bestDurationSec
            : null,
        totalDurationSec: latest.totalDurationSec - previous.totalDurationSec,
      }
    : null;

  return {
    entries,
    recentComparison: {
      latest,
      previous,
      deltas,
    },
  };
}
