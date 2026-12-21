import { computeExerciseHistory } from '@/lib/analytics/exercise-stats';
import { generateId } from '@/lib/db/openlyft-db';
import { isBodyweightEquipment } from '@/lib/exercises/format';
import { computeEffectiveLoadKg, formatBodyweightSetLabel } from '@/lib/training/bodyweight-load';
import { effectiveSetWeightAndReps } from '@/lib/training/effort';
import { formatWeight, type WeightUnit } from '@/lib/units';
import { computeWorkingVolumeKg } from '@/lib/workout/training-days';
import type { CatalogExercise, EquipmentKind } from '@/types/exercise';
import type {
  Routine,
  RoutineSetTarget,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

export interface SetPrFlags {
  weight: boolean;
  volume: boolean;
  e1rm: boolean;
}

export interface SessionPrSummary {
  bySetId: Map<string, SetPrFlags>;
  count: number;
  exerciseIdsWithPr: Set<string>;
}

export interface ExercisePreviewRow {
  exerciseId: string;
  name: string;
  artSlug?: string;
  workingSets: number;
  bestSetLabel: string;
  supersetGroupId?: string | null;
  supersetMode?: 'superset' | 'jump' | null;
  hasPr: boolean;
}

function getOrCreateSummary(
  map: Map<string, SessionPrSummary>,
  workoutId: string,
): SessionPrSummary {
  let summary = map.get(workoutId);
  if (!summary) {
    summary = {
      bySetId: new Map<string, SetPrFlags>(),
      count: 0,
      exerciseIdsWithPr: new Set<string>(),
    };
    map.set(workoutId, summary);
  }
  return summary;
}

/**
 * Computes `computeExerciseHistory` once per unique `exerciseId` across `allSessions`
 * and aggregates per-set Weight, Volume, and 1RM PR flags for every workout session.
 */
export function buildSessionPrMaps(
  allSessions: WorkoutSession[],
): Map<string, SessionPrSummary> {
  const result = new Map<string, SessionPrSummary>();
  if (allSessions.length === 0) return result;

  const uniqueExerciseIds = new Set<string>();
  for (let i = 0; i < allSessions.length; i++) {
    const s = allSessions[i];
    getOrCreateSummary(result, s.id);
    for (let j = 0; j < s.exercises.length; j++) {
      uniqueExerciseIds.add(s.exercises[j].exerciseId);
    }
  }

  for (const exerciseId of uniqueExerciseIds) {
    const history = computeExerciseHistory(exerciseId, allSessions);
    for (let i = 0; i < history.entries.length; i++) {
      const entry = history.entries[i];
      const summary = getOrCreateSummary(result, entry.workoutId);
      for (let k = 0; k < entry.sets.length; k++) {
        const s = entry.sets[k];
        if (!s.isPrWeight && !s.isPrVolume && !s.isPrE1rm) continue;
        const existing = summary.bySetId.get(s.id);
        if (existing) {
          existing.weight = existing.weight || s.isPrWeight;
          existing.volume = existing.volume || s.isPrVolume;
          existing.e1rm = existing.e1rm || s.isPrE1rm;
        } else {
          summary.bySetId.set(s.id, {
            weight: s.isPrWeight,
            volume: s.isPrVolume,
            e1rm: s.isPrE1rm,
          });
        }
        summary.exerciseIdsWithPr.add(exerciseId);
      }
      summary.count = summary.bySetId.size;
    }
  }

  return result;
}

/**
 * Compares `session`'s working volume against the most recent earlier session matching
 * the same `routineId` (or matching normalized `name` when `routineId` is absent).
 * Returns `null` when no comparable prior session exists or prior working volume is `<= 0`.
 */
export function computeSessionVolumeDelta(
  session: WorkoutSession,
  allSessions: WorkoutSession[],
): { pct: number; previousDate: string } | null {
  const routineKey = session.routineId?.trim() || null;
  const normalizedName = session.name.trim().toLowerCase();
  if (!routineKey && !normalizedName) return null;

  let prev: WorkoutSession | null = null;
  for (let i = 0; i < allSessions.length; i++) {
    const candidate = allSessions[i];
    if (candidate.id === session.id) continue;
    if (candidate.finishedAt >= session.finishedAt) continue;

    const matches = routineKey
      ? candidate.routineId?.trim() === routineKey
      : candidate.name.trim().toLowerCase() === normalizedName;
    if (!matches) continue;

    if (
      !prev ||
      candidate.finishedAt > prev.finishedAt ||
      (candidate.finishedAt === prev.finishedAt && candidate.id.localeCompare(prev.id) > 0)
    ) {
      prev = candidate;
    }
  }

  if (!prev) return null;

  const curVol = computeWorkingVolumeKg(session);
  const prevVol = computeWorkingVolumeKg(prev);
  if (
    prevVol <= 0 ||
    !Number.isFinite(curVol) ||
    !Number.isFinite(prevVol)
  ) {
    return null;
  }

  const pct = Math.round(((curVol - prevVol) / prevVol) * 100);
  if (!Number.isFinite(pct)) return null;
  return { pct, previousDate: prev.date };
}

function getSetDurationSec(set: WorkoutSet): number {
  if (set.sides) {
    const lDur = set.sides.L.done ? Math.max(0, set.sides.L.durationSec ?? 0) : 0;
    const rDur = set.sides.R.done ? Math.max(0, set.sides.R.durationSec ?? 0) : 0;
    return Math.max(lDur, rDur);
  }
  return Math.max(0, set.durationSec ?? 0);
}

function getSetReps(set: WorkoutSet): number {
  if (set.sides) {
    const lReps = set.sides.L.done ? Math.max(0, set.sides.L.reps ?? 0) : 0;
    const rReps = set.sides.R.done ? Math.max(0, set.sides.R.reps ?? 0) : 0;
    return Math.max(lReps, rReps);
  }
  if (set.reps != null) return Math.max(0, set.reps);
  if (set.clusters && set.clusters.length > 0) {
    return set.clusters.reduce((sum, c) => sum + Math.max(0, c.reps), 0);
  }
  return 0;
}

function getRawLoggedWeightKg(set: WorkoutSet): number | null {
  if (set.sides) {
    const l = set.sides.L.done ? set.sides.L.weightKg : null;
    const r = set.sides.R.done ? set.sides.R.weightKg : null;
    if (l != null && r != null) return Math.max(l, r);
    return l ?? r ?? null;
  }
  return set.weightKg ?? null;
}

function formatBestSetLabel(
  set: WorkoutSet,
  ex: WorkoutExercise,
  sessionBodyweightKg: number | null | undefined,
  unit: WeightUnit,
  equipment?: EquipmentKind,
): string {
  const bwMode = ex.bodyweightModeSnapshot;
  const bwPct = ex.bodyweightLoadPctSnapshot ?? 0;
  const isBw = Boolean(bwMode && bwMode !== 'none' && bwPct > 0);
  const bwOpts = isBw
    ? {
        bodyweightKg: sessionBodyweightKg,
        loadPct: bwPct,
        mode: bwMode,
      }
    : undefined;

  if (set.sides) {
    const fmtSide = (side: NonNullable<WorkoutSet['sides']>['L']): string => {
      if (!side.done) return '—';
      const r = Math.max(0, side.reps ?? 0);
      const d = Math.max(0, side.durationSec ?? 0);
      if (isBw && bwMode) {
        const label = formatBodyweightSetLabel({
          externalWeightKg: side.weightKg ?? null,
          effectiveWeightKg: computeEffectiveLoadKg(side.weightKg, bwOpts),
          mode: bwMode,
          hasBodyweightSnapshot: Boolean(sessionBodyweightKg && sessionBodyweightKg > 0),
          unit,
        });
        if (r > 0) return `${label} × ${r}`;
        if (d > 0) return `${label} × ${Math.round(d)}s`;
        return label;
      }
      const w = side.weightKg ?? 0;
      if (d > 0 && r <= 0) {
        return w > 0 ? `${formatWeight(w, unit)} × ${Math.round(d)}s` : `${Math.round(d)}s`;
      }
      if (w > 0 && r > 0) return `${formatWeight(w, unit)} × ${r}`;
      if (r > 0) {
        return isBodyweightEquipment(equipment) ? `BW × ${r}` : `${r} ${r === 1 ? 'rep' : 'reps'}`;
      }
      if (w > 0) return formatWeight(w, unit);
      return '—';
    };
    const lStr = fmtSide(set.sides.L);
    const rStr = fmtSide(set.sides.R);
    if (lStr === '—' && rStr === '—') return '—';
    return lStr === rStr ? `${lStr} / side` : `L ${lStr} · R ${rStr}`;
  }

  const dur = getSetDurationSec(set);
  const reps = getSetReps(set);

  if (isBw && bwMode) {
    const label = formatBodyweightSetLabel({
      externalWeightKg: set.weightKg ?? null,
      effectiveWeightKg: computeEffectiveLoadKg(set.weightKg, bwOpts),
      mode: bwMode,
      hasBodyweightSnapshot: Boolean(sessionBodyweightKg && sessionBodyweightKg > 0),
      unit,
    });
    if (reps > 0) return `${label} × ${reps}`;
    if (dur > 0) return `${label} × ${Math.round(dur)}s`;
    return label;
  }

  const rawW = set.weightKg ?? 0;
  const isEach = ex.dbLoadSnapshot === 'each';
  const loadLabel = rawW > 0 ? `${formatWeight(rawW, unit)}${isEach ? ' ea' : ''}` : null;
  if (loadLabel && reps > 0) {
    return `${loadLabel} × ${reps}`;
  }
  if (loadLabel && dur > 0) {
    return `${loadLabel} × ${Math.round(dur)}s`;
  }
  if (reps > 0) {
    return isBodyweightEquipment(equipment)
      ? `BW × ${reps}`
      : `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
  }
  if (dur > 0) {
    return `${Math.round(dur)}s`;
  }
  if (loadLabel) {
    return loadLabel;
  }
  return 'Done';
}

/**
 * Produces compact per-exercise preview rows for session feed cards.
 */
export function buildExercisePreviewRows(
  session: WorkoutSession,
  catalogById: Map<string, CatalogExercise>,
  unit: WeightUnit,
  prSummary?: SessionPrSummary,
): ExercisePreviewRow[] {
  const rows: ExercisePreviewRow[] = [];

  for (let i = 0; i < session.exercises.length; i++) {
    const ex = session.exercises[i];
    const meta = catalogById.get(ex.exerciseId);
    const doneWork = ex.sets.filter((s) => s.done && s.phase !== 'warmup');
    const candidateSets = doneWork.length > 0 ? doneWork : ex.sets.filter((s) => s.done);

    let bestSet: WorkoutSet | null = candidateSets[0] ?? null;
    let bestWeightScore = -Infinity;
    let bestRepsScore = -1;
    let bestDurScore = -1;

    for (let k = 0; k < candidateSets.length; k++) {
      const s = candidateSets[k];
      const eff = effectiveSetWeightAndReps(s, {
        dbLoad: ex.dbLoadSnapshot,
        bodyweightKg: session.bodyWeightKgSnapshot,
        loadPct: ex.bodyweightLoadPctSnapshot,
        mode: ex.bodyweightModeSnapshot,
      });
      const rankW = eff?.weightKg ?? (getRawLoggedWeightKg(s) ?? 0);
      const rankReps = eff?.reps ?? getSetReps(s);
      const rankDur = getSetDurationSec(s);
      const rawW = getRawLoggedWeightKg(s) ?? 0;
      const normalizedW =
        rankW > 0
          ? rankW
          : ex.bodyweightModeSnapshot === 'assisted'
            ? -Math.abs(rawW) - 0.001
            : -1e9;
      if (
        normalizedW > bestWeightScore ||
        (normalizedW === bestWeightScore && rankReps > bestRepsScore) ||
        (normalizedW === bestWeightScore && rankReps === bestRepsScore && rankDur > bestDurScore)
      ) {
        bestSet = s;
        bestWeightScore = normalizedW;
        bestRepsScore = rankReps;
        bestDurScore = rankDur;
      }
    }

    const bestSetLabel = bestSet
      ? formatBestSetLabel(bestSet, ex, session.bodyWeightKgSnapshot, unit, meta?.equipment)
      : '—';

    const hasPr = Boolean(
      prSummary &&
        (prSummary.exerciseIdsWithPr.has(ex.exerciseId) ||
          ex.sets.some((s) => prSummary.bySetId.has(s.id))),
    );

    rows.push({
      exerciseId: ex.exerciseId,
      name: ex.nameSnapshot || meta?.name || ex.exerciseId,
      ...(meta?.artSlug ? { artSlug: meta.artSlug } : {}),
      workingSets: doneWork.length,
      bestSetLabel,
      supersetGroupId: ex.supersetGroupId ?? null,
      supersetMode: ex.supersetMode ?? null,
      hasPr,
    });
  }

  return rows;
}

function toRoutineSetTarget(s: WorkoutSet): RoutineSetTarget {
  const weightKg = s.sides
    ? (s.sides.L.weightKg ?? s.sides.R.weightKg ?? null)
    : (s.weightKg ?? null);
  const dur = s.sides
    ? (s.sides.L.durationSec ?? s.sides.R.durationSec ?? null)
    : (s.durationSec ?? null);
  const reps = s.sides
    ? (s.sides.L.reps ?? s.sides.R.reps ?? null)
    : (s.reps ?? null);
  const isHold = dur != null && dur > 0 && reps == null;

  return {
    phase: s.phase,
    type: s.phase === 'warmup' ? 'normal' : s.type,
    targetWeightKg: weightKg,
    repsMin: isHold ? null : reps,
    repsMax: isHold ? null : reps,
    targetDurationSec: isHold ? dur : null,
  };
}

function stripSetWeight(s: WorkoutSet): WorkoutSet {
  return {
    ...s,
    weightKg: null,
    ...(s.sides
      ? {
          sides: {
            L: { ...s.sides.L, weightKg: null },
            R: { ...s.sides.R, weightKg: null },
          },
        }
      : {}),
  };
}

/**
 * Builds a reusable `Routine` from a completed `WorkoutSession`, coalescing mid-workout
 * swap splits and preserving every set's `phase` and `type` in `slot.setTargets`.
 */
export function buildRoutineFromSession(
  session: WorkoutSession,
  opts?: { order?: number; defaultRestSec?: number; now?: number },
): Routine {
  const now = opts?.now ?? Date.now();
  const order = opts?.order ?? 0;
  const defaultRestSec = opts?.defaultRestSec ?? 90;

  const coalesced: Array<{
    ex: WorkoutExercise;
    combinedSets: WorkoutSet[];
  }> = [];

  for (let i = 0; i < session.exercises.length; i++) {
    let activeEx = session.exercises[i];
    const combinedSets: WorkoutSet[] = [];
    while (
      i + 1 < session.exercises.length &&
      session.exercises[i + 1].swappedFrom === activeEx.exerciseId
    ) {
      combinedSets.push(...activeEx.sets.map(stripSetWeight));
      i += 1;
      activeEx = session.exercises[i];
    }
    combinedSets.push(...activeEx.sets);
    coalesced.push({
      ex: activeEx,
      combinedSets,
    });
  }

  return {
    id: generateId('rtn'),
    name: session.name?.trim() || 'Saved Routine',
    folderId: null,
    order,
    note: session.note ?? null,
    slots: coalesced.map(({ ex, combinedSets }) => {
      const rawTargets = combinedSets.map(toRoutineSetTarget);
      const warmupTargets = rawTargets.filter((t) => t.phase === 'warmup');
      const rawWorkTargets = rawTargets.filter((t) => t.phase !== 'warmup');
      const defaultWorkTarget: RoutineSetTarget = {
        phase: 'work',
        type: 'normal',
        targetWeightKg: null,
        repsMin: 8,
        repsMax: 12,
        targetDurationSec: null,
      };
      const workTargets = rawWorkTargets.length > 0 ? rawWorkTargets : [defaultWorkTarget];
      const setTargets = rawWorkTargets.length > 0 ? rawTargets : [...rawTargets, defaultWorkTarget];
      const firstWork = workTargets[0];
      const firstWeightedWork = workTargets.find((t) => t.targetWeightKg != null);
      const workList = combinedSets.filter((s) => s.phase !== 'warmup');
      const firstRest = workList.find((s) => s.restSecOverride != null)?.restSecOverride;
      const isHold = Boolean(
        firstWork?.targetDurationSec &&
          firstWork.targetDurationSec > 0 &&
          firstWork.repsMin == null,
      );
      const workReps = rawWorkTargets
        .map((t) => t.repsMin)
        .filter((v): v is number => typeof v === 'number' && v > 0);

      return {
        id: generateId('slot'),
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
        sets: Math.max(1, workTargets.length),
        warmupSets: warmupTargets.length,
        repsMin: isHold ? null : (workReps.length > 0 ? Math.min(...workReps) : 8),
        repsMax: isHold ? null : (workReps.length > 0 ? Math.max(...workReps) : 12),
        targetWeightKg: firstWeightedWork?.targetWeightKg ?? null,
        targetDurationSec: isHold ? (firstWork?.targetDurationSec ?? null) : null,
        restSec: firstRest ?? defaultRestSec,
        supersetGroupId: ex.supersetGroupId ?? null,
        supersetMode: ex.supersetMode ?? null,
        ...(ex.note?.trim() ? { note: ex.note.trim() } : {}),
        ...(setTargets.length > 0 ? { setTargets } : {}),
      };
    }),
    createdAt: now,
    updatedAt: now,
  };
}
