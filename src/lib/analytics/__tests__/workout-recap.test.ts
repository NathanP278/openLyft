import { describe, expect, it } from 'vitest';
import { buildWorkoutRecap } from '@/lib/analytics/workout-recap';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const bench: CatalogExercise = {
  id: 'barbell-bench-press',
  name: 'Barbell Bench Press',
  aliases: [],
  instructions: [],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps', 'front-delts'],
  equipment: 'barbell',
};

const pushup: CatalogExercise = {
  id: 'push-up',
  name: 'Push-up',
  aliases: [],
  instructions: [],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps'],
  equipment: 'bodyweight',
};

const catalogMap = new Map<string, CatalogExercise>([
  [bench.id, bench],
  [pushup.id, pushup],
]);

function makeSession(
  id: string,
  date: string,
  finishedAt: number,
  exercises: WorkoutSession['exercises'],
): WorkoutSession {
  return {
    id,
    date,
    startedAt: finishedAt - 3000_000,
    finishedAt,
    durationSec: 3000,
    pausedSec: 0,
    name: `Session ${id}`,
    routineId: null,
    gymId: null,
    exercises,
    createdAt: finishedAt,
    updatedAt: finishedAt,
  };
}

describe('buildWorkoutRecap', () => {
  it('computes milestone ladder accurately (hit vs in-progress)', () => {
    const history: WorkoutSession[] = Array.from({ length: 25 }, (_, i) =>
      makeSession(`wrk-${i}`, '2026-12-01', 1_764_000_000_000 + i * 1000, []),
    );
    const hit25 = buildWorkoutRecap(history[24], history, [], catalogMap, 4, 'kg', '2026-12-14');
    expect(hit25.workoutNumber).toBe(25);
    expect(hit25.isMilestoneHit).toBe(true);
    expect(hit25.nextMilestone).toBe(50);

    const history42: WorkoutSession[] = Array.from({ length: 42 }, (_, i) =>
      makeSession(`wrk-${i}`, '2026-12-01', 1_764_000_000_000 + i * 1000, []),
    );
    const at42 = buildWorkoutRecap(history42[41], history42, [], catalogMap, 4, 'kg', '2026-12-14');
    expect(at42.workoutNumber).toBe(42);
    expect(at42.isMilestoneHit).toBe(false);
    expect(at42.prevMilestone).toBe(25);
    expect(at42.nextMilestone).toBe(50);
  });

  it('produces 0 PRs for first-time exercises, deduplicates multi-PR lifts to highest signal, and supports unweighted rep PRs', () => {
    const first = makeSession('wrk-1', '2026-12-10', 1_765_300_000_000, [
      {
        id: 'w1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
      {
        id: 'w2',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }],
      },
    ]);

    const firstRecap = buildWorkoutRecap(first, [first], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(firstRecap.prs).toHaveLength(0);
    expect(firstRecap.kpis.prCount).toBe(0);

    const second = makeSession('wrk-2', '2026-12-14', 1_765_700_000_000, [
      {
        id: 'w3',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 'sw', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 85, reps: 8, done: true },
        ],
      },
      {
        id: 'w4',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 's4', phase: 'work', type: 'normal', weightKg: null, reps: 14, done: true }],
      },
    ]);

    const secondRecap = buildWorkoutRecap(
      second,
      [first, second],
      [],
      catalogMap,
      4,
      'kg',
      '2026-12-14',
    );
    expect(secondRecap.prs).toHaveLength(2);
    expect(secondRecap.kpis.prCount).toBe(2);
    expect(secondRecap.prs[0]).toMatchObject({
      exerciseId: 'barbell-bench-press',
      kind: 'e1rm',
    });
    expect(secondRecap.prs[1]).toMatchObject({
      exerciseId: 'push-up',
      kind: 'reps',
    });
    // Muscle sets exclude warmup: 2 working sets chest (2.0), triceps secondary (1.0), front-delts (0.5)
    expect(secondRecap.muscleSets.chest).toBe(2);
    expect(secondRecap.muscleSets.triceps).toBe(1);
    expect(secondRecap.muscleSets['front-delts']).toBe(0.5);
  });

  it('keeps the peak PR set when multiple sets in the same exercise break the same PR kind', () => {
    const prior = makeSession('wrk-p', '2026-12-10', 1_765_300_000_000, [
      {
        id: 'w1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ]);
    const pyramid = makeSession('wrk-pyr', '2026-12-14', 1_765_700_000_000, [
      {
        id: 'w2',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 's2', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 90, reps: 8, done: true },
        ],
      },
    ]);

    const recap = buildWorkoutRecap(pyramid, [prior, pyramid], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recap.prs).toHaveLength(1);
    expect(recap.prs[0].valueLabel).toBe('90 kg × 8');
  });

  it('counts distinct training days in the reference ISO week for thisWeekDays', () => {
    const am = makeSession('wrk-am', '2026-12-14', 1_765_680_000_000, []);
    const pm = makeSession('wrk-pm', '2026-12-14', 1_765_710_000_000, []);
    const recap = buildWorkoutRecap(pm, [am, pm], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recap.streak.thisWeekDays).toBe(1);
    expect(recap.streak.weeklyGoalDays).toBe(4);
    expect(recap.streak.goalMetThisWeek).toBe(false);
  });

  it('breaks equal-finishedAt ties deterministically, uses unilateral side RIR for e1RM, and excludes warmup-only exercises from exerciseCount', () => {
    const sameTs = 1_765_700_000_000;
    const sA = makeSession('wrk-a', '2026-12-14', sameTs, [
      {
        id: 'wa1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sa1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ]);
    const sB = makeSession('wrk-b', '2026-12-14', sameTs, [
      {
        id: 'wb1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sb1', phase: 'work', type: 'normal', weightKg: 90, reps: 8, done: true }],
      },
      {
        id: 'wb2',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 'sb2', phase: 'warmup', type: 'normal', weightKg: null, reps: 10, done: true }],
      },
    ]);

    // sA sorts before sB, so sA must NOT treat sB as prior history (0 PRs), and sB sees sA as prior
    const recapA = buildWorkoutRecap(sA, [sA, sB], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recapA.prs).toHaveLength(0);
    const recapB = buildWorkoutRecap(sB, [sA, sB], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recapB.prs).toHaveLength(1);
    // Warmup-only push-up must NOT count in kpis.exerciseCount
    expect(recapB.kpis.exerciseCount).toBe(1);

    // Unilateral RIR check: prior at 40 kg x 8 @ RIR 3 (Tuchscherer 0.707 -> e1RM 56.58)
    // Current at 40 kg x 8 @ RIR 0 (Tuchscherer 0.786 -> e1RM 50.89 — lower e1RM than RIR 3? Wait:
    // At RIR 0, 8 reps = 78.6% 1RM => 40/0.786 = 50.89. At RIR 3, 8 reps = 69.4% 1RM => 40/0.694 = 57.64!
    // So lifting 40x8 at RIR 3 (higher reserve) implies HIGHER e1RM than 40x8 at RIR 0!)
    const uniPrior = makeSession('wrk-u1', '2026-12-10', 1_000, [
      {
        id: 'wu1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          {
            id: 'su1',
            phase: 'work',
            type: 'normal',
            done: true,
            sides: {
              L: { weightKg: 40, reps: 8, rir: 0, done: true },
              R: { weightKg: 40, reps: 8, rir: 0, done: true },
            },
          },
        ],
      },
    ]);
    const uniCurr = makeSession('wrk-u2', '2026-12-14', 2_000, [
      {
        id: 'wu2',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          {
            id: 'su2',
            phase: 'work',
            type: 'normal',
            done: true,
            sides: {
              L: { weightKg: 40, reps: 8, rir: 3, done: true },
              R: { weightKg: 40, reps: 8, rir: 3, done: true },
            },
          },
        ],
      },
    ]);
    const uniRecap = buildWorkoutRecap(uniCurr, [uniPrior, uniCurr], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(uniRecap.prs.some((p) => p.kind === 'e1rm')).toBe(true);
  });

  it('anchors last7Days to session.date on backlogged workouts, counts distinct trainedDays on two-a-days, and aggregates 7-day muscleSets', () => {
    const olderInWindow = makeSession('wrk-old', '2026-11-26', 1_764_100_000_000, [
      {
        id: 'wo1',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [
          { id: 'so1', phase: 'work', type: 'normal', weightKg: null, reps: 15, done: true },
          { id: 'so2', phase: 'work', type: 'normal', weightKg: null, reps: 15, done: true },
        ],
      },
    ]);
    const backloggedAm = makeSession('wrk-b-am', '2026-12-01', 1_764_550_000_000, [
      {
        id: 'wba',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sba', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ]);
    const backloggedPm = makeSession('wrk-b-pm', '2026-12-01', 1_764_580_000_000, [
      {
        id: 'wbp',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sbp', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true }],
      },
    ]);
    const outsideWindow = makeSession('wrk-too-old', '2026-11-20', 1_763_600_000_000, [
      {
        id: 'wto',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sto', phase: 'work', type: 'normal', weightKg: 70, reps: 8, done: true }],
      },
    ]);

    const recap = buildWorkoutRecap(
      backloggedPm,
      [outsideWindow, olderInWindow, backloggedAm, backloggedPm],
      [],
      catalogMap,
      4,
      'kg',
      '2026-12-14', // 13 days later
    );

    // Anchored to session.date ('2026-12-01'): window is 2026-11-25..2026-12-01
    expect(recap.last7Days.strip).toHaveLength(7);
    expect(recap.last7Days.strip[0].dateIso).toBe('2026-11-25');
    expect(recap.last7Days.strip[6].dateIso).toBe('2026-12-01');
    // Distinct trained days (Nov 26 + Dec 1 = 2, even though Dec 1 has two-a-day sessions)
    expect(recap.last7Days.trainedDays).toBe(2);
    // Muscle sets in window: 2 push-up sets + 2 bench sets = 4 chest, 2 triceps
    expect(recap.last7Days.muscleSets.chest).toBe(4);
    expect(recap.last7Days.muscleSets.triceps).toBe(2);
  });

  it('builds exerciseHighlights with best working set labels across weighted, BW, assisted, unweighted, and timed sets (never 0 kg)', () => {
    const prior = makeSession('wrk-h1', '2026-12-10', 1_765_300_000_000, [
      {
        id: 'whp',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'shp', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
      },
    ]);
    const current: WorkoutSession = {
      ...makeSession('wrk-h2', '2026-12-14', 1_765_700_000_000, [
        {
          id: 'wh1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'shw', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
            { id: 'sh1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
            { id: 'sh2', phase: 'work', type: 'normal', weightKg: 85, reps: 8, done: true },
          ],
        },
        {
          id: 'wh2',
          exerciseId: 'weighted-dip',
          nameSnapshot: 'Dip',
          bodyweightModeSnapshot: 'bodyweight',
          bodyweightLoadPctSnapshot: 0.95,
          sets: [{ id: 'sh3', phase: 'work', type: 'normal', weightKg: 10, reps: 10, done: true }],
        },
        {
          id: 'wh3',
          exerciseId: 'assisted-pull-up',
          nameSnapshot: 'Assisted Pull-up',
          bodyweightModeSnapshot: 'assisted',
          bodyweightLoadPctSnapshot: 1.0,
          sets: [{ id: 'sh4', phase: 'work', type: 'normal', weightKg: -15, reps: 8, done: true }],
        },
        {
          id: 'wh4',
          exerciseId: 'push-up',
          nameSnapshot: 'Push-up',
          bodyweightModeSnapshot: 'bodyweight',
          bodyweightLoadPctSnapshot: 0.64,
          sets: [{ id: 'sh5', phase: 'work', type: 'normal', weightKg: 0, reps: 12, done: true }],
        },
        {
          id: 'wh5',
          exerciseId: 'crunch',
          nameSnapshot: 'Crunch',
          sets: [{ id: 'sh6', phase: 'work', type: 'normal', weightKg: null, reps: 15, done: true }],
        },
        {
          id: 'wh6',
          exerciseId: 'plank',
          nameSnapshot: 'Plank',
          sets: [{ id: 'sh7', phase: 'work', type: 'normal', weightKg: null, reps: null, durationSec: 60, done: true }],
        },
        {
          id: 'wh7',
          exerciseId: 'warmup-only',
          nameSnapshot: 'Warmup Only',
          sets: [{ id: 'sh8', phase: 'warmup', type: 'normal', weightKg: 20, reps: 10, done: true }],
        },
      ]),
      bodyWeightKgSnapshot: 80,
    };

    const recap = buildWorkoutRecap(current, [prior, current], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recap.exerciseHighlights).toHaveLength(6); // warmup-only excluded
    expect(recap.exerciseHighlights[0]).toEqual({
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      workingSets: 2,
      bestSetLabel: '85 kg × 8',
      hasPr: true,
    });
    expect(recap.exerciseHighlights[1].bestSetLabel).toBe('BW +10 kg × 10');
    expect(recap.exerciseHighlights[2].bestSetLabel).toBe('BW -15 kg × 8');
    expect(recap.exerciseHighlights[3].bestSetLabel).toBe('BW × 12');
    expect(recap.exerciseHighlights[4].bestSetLabel).toBe('15 reps');
    expect(recap.exerciseHighlights[5].bestSetLabel).toBe('60s');
    for (const h of recap.exerciseHighlights) {
      expect(h.bestSetLabel).not.toMatch(/(^|[^0-9])0 kg/);
    }
  });

  it('handles weighted cluster sets, single-side unilateral sets, drop-set totalReps, and unconfigured-BW assisted ranking', () => {
    const prior = makeSession('wrk-edge-prior', '2026-12-10', 1_765_300_000_000, [
      {
        id: 'wep1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 'sep1', phase: 'work', type: 'normal', weightKg: 90, reps: 5, done: true }],
      },
      {
        id: 'wep2',
        exerciseId: 'push-up',
        nameSnapshot: 'Push-up',
        sets: [{ id: 'sep2', phase: 'work', type: 'normal', weightKg: null, reps: 5, done: true }],
      },
    ]);

    const current = makeSession('wrk-edge-curr', '2026-12-14', 1_765_700_000_000, [
      {
        // Weighted cluster set (reps: null, clusters: 3+3=6 @ 100 kg) must beat 20 kg x 1 and trigger weighted PR
        id: 'we1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 'se0', phase: 'work', type: 'normal', weightKg: 20, reps: 1, done: true },
          {
            id: 'se1',
            phase: 'work',
            type: 'cluster',
            weightKg: 100,
            reps: null,
            clusters: [
              { reps: 3, restSec: 15 },
              { reps: 3, restSec: 15 },
            ],
            done: true,
          },
        ],
      },
      {
        // Single-side unilateral set (L done 25 kg x 8, R not done) must preserve 25 kg and NOT trigger unweighted rep PR
        id: 'we2',
        exerciseId: 'push-up',
        nameSnapshot: 'Single-Arm DB Press',
        sets: [
          {
            id: 'se2',
            phase: 'work',
            type: 'normal',
            done: true,
            sides: {
              L: { weightKg: 25, reps: 8, done: true },
              R: { weightKg: 25, reps: 8, done: false },
            },
          },
        ],
      },
      {
        // Drop set: 8 primary + 10 drop = 18 totalReps
        id: 'we3',
        exerciseId: 'cable-row',
        nameSnapshot: 'Cable Row',
        sets: [
          {
            id: 'se3',
            phase: 'work',
            type: 'drop',
            weightKg: 80,
            reps: 8,
            drops: [{ weightKg: 60, reps: 10 }],
            done: true,
          },
        ],
      },
      {
        // Assisted exercise with NO bodyWeightKgSnapshot: -15 kg (less assist = harder) must beat -25 kg
        id: 'we4',
        exerciseId: 'assisted-dip',
        nameSnapshot: 'Assisted Dip',
        bodyweightModeSnapshot: 'assisted',
        bodyweightLoadPctSnapshot: 1.0,
        sets: [
          { id: 'se4a', phase: 'work', type: 'normal', weightKg: -25, reps: 8, done: true },
          { id: 'se4b', phase: 'work', type: 'normal', weightKg: -15, reps: 8, done: true },
        ],
      },
    ]);

    const recap = buildWorkoutRecap(current, [prior, current], [], catalogMap, 4, 'kg', '2026-12-14');

    // Cluster set formatted as 100 kg × 6 and triggers e1RM PR over prior 90 kg × 5
    expect(recap.exerciseHighlights[0].bestSetLabel).toBe('100 kg × 6');
    expect(recap.prs.some((p) => p.exerciseId === 'barbell-bench-press' && p.kind === 'e1rm')).toBe(true);

    // Single-side unilateral set formatted as 25 kg × 8 and does NOT misclassify as unweighted rep PR
    expect(recap.exerciseHighlights[1].bestSetLabel).toBe('25 kg × 8');
    expect(recap.prs.some((p) => p.exerciseId === 'push-up' && p.kind === 'reps')).toBe(false);

    // Total reps includes drop-set reps: (1 + 6) + 8 + (8 + 10) + (8 + 8) = 49
    expect(recap.kpis.totalReps).toBe(49);

    // Unconfigured-BW assisted set ranks -15 kg (harder) over -25 kg (more assistance)
    expect(recap.exerciseHighlights[3].bestSetLabel).toBe('BW -15 kg × 8');
  });

  it('supports historical mode with chronological workoutNumber and streak anchored to session.date', () => {
    // olderSession on Mon Nov 30 (week 1), sameWeekLater on Thu Dec 3 (week 1), newer1 on Mon Dec 7 (week 2), newer2 on Mon Dec 14 (week 3)
    const olderSession = makeSession('wrk-1', '2026-11-30', 1_764_490_000_000, []);
    const sameWeekLater = makeSession('wrk-2', '2026-12-03', 1_764_750_000_000, []);
    const newer1 = makeSession('wrk-3', '2026-12-07', 1_765_100_000_000, []);
    const newer2 = makeSession('wrk-4', '2026-12-14', 1_765_700_000_000, []);
    const all = [olderSession, sameWeekLater, newer1, newer2];

    const historicalOld = buildWorkoutRecap(olderSession, all, [], catalogMap, 4, 'kg', {
      historical: true,
    });
    expect(historicalOld.workoutNumber).toBe(1);
    expect(historicalOld.prevMilestone).toBe(0);
    expect(historicalOld.nextMilestone).toBe(5);
    expect(historicalOld.streak.activeWeeklyStreak).toBe(1);
    expect(historicalOld.streak.thisWeekDays).toBe(1);

    const historicalMid = buildWorkoutRecap(newer1, all, [], catalogMap, 4, 'kg', {
      historical: true,
    });
    expect(historicalMid.workoutNumber).toBe(3);
    expect(historicalMid.streak.activeWeeklyStreak).toBe(2);
    expect(historicalMid.streak.thisWeekDays).toBe(1);

    // Live (non-historical) call still computes workoutNumber chronologically (so reopening #1 shows #1),
    // while streak remains anchored to the live reference date
    const liveOld = buildWorkoutRecap(olderSession, all, [], catalogMap, 4, 'kg', '2026-12-14');
    expect(liveOld.workoutNumber).toBe(1);
    expect(liveOld.streak.activeWeeklyStreak).toBe(3);
  });

  it('formats dbLoadSnapshot=each with ea suffix, preserves weighted timed hold loads, isolates same-day historical last7Days, and computes unilateral volume as L+R', () => {
    const sameTs = 1_765_700_000_000;
    // Same-day morning session (s1) + later afternoon session (s2)
    const amSession: WorkoutSession = {
      ...makeSession('wrk-am-hist', '2026-12-14', sameTs - 10_000, [
        {
          id: 'ham-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 'sham-1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
        },
      ]),
    };
    const pmSession: WorkoutSession = {
      ...makeSession('wrk-pm-hist', '2026-12-14', sameTs, [
        {
          id: 'hpm-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'shpm-1', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
            { id: 'shpm-2', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
          ],
        },
      ]),
    };

    const histAm = buildWorkoutRecap(amSession, [amSession, pmSession], [], catalogMap, 4, 'kg', {
      historical: true,
    });
    expect(histAm.workoutNumber).toBe(1);
    // Same-day later PM session (2 chest sets) must NOT leak into AM session's historical 7-day map
    expect(histAm.last7Days.muscleSets.chest).toBe(1);

    // Dumbbell 'each' display parity + weighted timed holds + unilateral L+R volume PR
    const prior = makeSession('wrk-par-1', '2026-12-10', sameTs - 500_000, [
      {
        id: 'p-db',
        exerciseId: 'db-incline',
        nameSnapshot: 'Incline DB Press',
        dbLoadSnapshot: 'each',
        sets: [{ id: 'pdb-1', phase: 'work', type: 'normal', weightKg: 17.5, reps: 10, done: true }],
      },
      {
        id: 'p-uni',
        exerciseId: 'uni-row',
        nameSnapshot: 'Single-Arm DB Row',
        sets: [
          {
            id: 'puni-1',
            phase: 'work',
            type: 'normal',
            done: true,
            sides: {
              L: { weightKg: 20, reps: 10, done: true },
              R: { weightKg: 20, reps: 10, done: true },
            },
          },
        ],
      },
    ]);

    const current: WorkoutSession = {
      ...makeSession('wrk-par-2', '2026-12-14', sameTs + 10_000, [
        {
          id: 'c-db',
          exerciseId: 'db-incline',
          nameSnapshot: 'Incline DB Press',
          dbLoadSnapshot: 'each',
          sets: [{ id: 'cdb-1', phase: 'work', type: 'normal', weightKg: 20, reps: 10, done: true }],
        },
        {
          id: 'c-carry',
          exerciseId: 'db-carry',
          nameSnapshot: 'Farmers Carry',
          dbLoadSnapshot: 'each',
          sets: [{ id: 'cc-1', phase: 'work', type: 'normal', weightKg: 25, reps: null, durationSec: 45, done: true }],
        },
        {
          id: 'c-hold',
          exerciseId: 'plate-hold',
          nameSnapshot: 'Plate Hold',
          sets: [{ id: 'ch-1', phase: 'work', type: 'normal', weightKg: 40, reps: null, durationSec: 60, done: true }],
        },
        {
          id: 'c-bwhold',
          exerciseId: 'weighted-plank',
          nameSnapshot: 'Weighted Plank',
          bodyweightModeSnapshot: 'bodyweight',
          bodyweightLoadPctSnapshot: 0.65,
          sets: [{ id: 'cbw-1', phase: 'work', type: 'normal', weightKg: 10, reps: null, durationSec: 60, done: true }],
        },
        {
          id: 'c-uni',
          exerciseId: 'uni-row',
          nameSnapshot: 'Single-Arm DB Row',
          sets: [
            {
              id: 'cuni-1',
              phase: 'work',
              type: 'normal',
              done: true,
              sides: {
                // min(L, R) = 20 kg x 10 (same as prior), but L_vol + R_vol = 200 + 240 = 440 kg > 400 kg!
                L: { weightKg: 20, reps: 10, done: true },
                R: { weightKg: 20, reps: 12, done: true },
              },
            },
          ],
        },
      ]),
      bodyWeightKgSnapshot: 80,
    };

    const recap = buildWorkoutRecap(current, [prior, current], [], catalogMap, 4, 'kg', '2026-12-14');
    expect(recap.exerciseHighlights[0].bestSetLabel).toBe('20 kg ea × 10');
    expect(recap.exerciseHighlights[1].bestSetLabel).toBe('25 kg ea × 45s');
    expect(recap.exerciseHighlights[2].bestSetLabel).toBe('40 kg × 60s');
    expect(recap.exerciseHighlights[3].bestSetLabel).toBe('BW +10 kg × 60s');

    // Unilateral L+R volume PR fires (+40 kg set vol) even when weaker side didn't change
    const uniPr = recap.prs.find((p) => p.exerciseId === 'uni-row');
    expect(uniPr).toMatchObject({
      kind: 'volume',
      deltaLabel: '+40 kg set vol',
    });
  });
});
