import { describe, expect, it } from 'vitest';
import {
  computeExerciseHistory,
  computeExerciseSummary,
  computeRepMaxLadder,
  formatRelativeDate,
} from '@/lib/analytics/exercise-stats';
import type { WorkoutSession } from '@/types/workout';

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'w1',
    date: '2026-12-01',
    name: 'Push A',
    startedAt: 1_700_000_000_000,
    finishedAt: 1_700_000_003_600,
    durationSec: 3600,
    pausedSec: 0,
    exercises: [],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_003_600,
    ...overrides,
  };
}

describe('computeExerciseHistory', () => {
  it('excludes warmup-only and incomplete sessions, keeps completed warmups on valid sessions', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'warmup-only',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 's1', phase: 'warmup', type: 'normal', weightKg: 40, reps: 10, done: true },
              { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: false },
            ],
          },
        ],
      }),
      makeSession({
        id: 'valid-1',
        date: '2026-12-03',
        finishedAt: 200,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 's3', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
              { id: 's4', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('bench', sessions);
    const summary = computeExerciseSummary('bench', sessions);
    expect(res.entries).toHaveLength(1);
    expect(summary.sessionCount).toBe(1);
    expect(res.entries[0].workoutId).toBe('valid-1');
    expect(res.entries[0].sets.map((s) => s.id)).toEqual(['s3', 's4']);
  });

  it('uses session 1 as baseline with no PRs, and tags only the single peak working set per subsequent session', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 's1',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [{ id: 'a', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
          },
        ],
      }),
      makeSession({
        id: 's2',
        date: '2026-12-05',
        finishedAt: 200,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 'b1', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
              { id: 'b2', phase: 'work', type: 'normal', weightKg: 85, reps: 8, done: true },
              { id: 'b3', phase: 'work', type: 'failure', weightKg: 90, reps: 0, done: true },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('bench', sessions);
    expect(res.entries[1].sets[0].isPrWeight).toBe(false);
    expect(res.entries[1].sets[0].isPrE1rm).toBe(false);
    const latestSets = res.entries[0].sets;
    expect(latestSets.find((s) => s.id === 'b1')?.isPrWeight).toBe(false);
    expect(latestSets.find((s) => s.id === 'b2')?.isPrWeight).toBe(true);
    expect(latestSets.find((s) => s.id === 'b2')?.isPrE1rm).toBe(true);
    expect(latestSets.find((s) => s.id === 'b3')?.isPrWeight).toBe(false);
    expect(res.recentComparison?.deltas?.topWeightKg).toBe(5);
  });

  it('breaks tied peak weight PRs by highest reps then earliest index', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 's1',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [{ id: 'base', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true }],
          },
        ],
      }),
      makeSession({
        id: 's2',
        date: '2026-12-03',
        finishedAt: 200,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 'tie-low-reps', phase: 'work', type: 'normal', weightKg: 85, reps: 5, done: true },
              { id: 'tie-high-reps', phase: 'work', type: 'normal', weightKg: 85, reps: 8, done: true },
            ],
          },
        ],
      }),
      makeSession({
        id: 's3',
        date: '2026-12-06',
        finishedAt: 300,
        exercises: [
          {
            id: 'e3',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 'tie-first', phase: 'work', type: 'normal', weightKg: 90, reps: 5, done: true },
              { id: 'tie-second', phase: 'work', type: 'normal', weightKg: 90, reps: 5, done: true },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('bench', sessions);
    const s2Sets = res.entries.find((e) => e.workoutId === 's2')!.sets;
    expect(s2Sets.find((s) => s.id === 'tie-low-reps')?.isPrWeight).toBe(false);
    expect(s2Sets.find((s) => s.id === 'tie-high-reps')?.isPrWeight).toBe(true);

    const s3Sets = res.entries.find((e) => e.workoutId === 's3')!.sets;
    expect(s3Sets.find((s) => s.id === 'tie-first')?.isPrWeight).toBe(true);
    expect(s3Sets.find((s) => s.id === 'tie-second')?.isPrWeight).toBe(false);
  });

  it('sorts same-date sessions by finishedAt and flags deload comparisons', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'pm',
        date: '2026-12-05',
        finishedAt: 500,
        isDeload: true,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'squat',
            nameSnapshot: 'Squat',
            sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true }],
          },
        ],
      }),
      makeSession({
        id: 'am',
        date: '2026-12-05',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'squat',
            nameSnapshot: 'Squat',
            sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true }],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('squat', sessions);
    expect(res.entries.map((e) => e.workoutId)).toEqual(['pm', 'am']);
    expect(res.recentComparison?.latest.isDeload).toBe(true);
    expect(res.recentComparison?.deltas?.topWeightKg).toBe(-20);
  });

  it('doubles effective load for dbLoadSnapshot=each while keeping raw per-hand weight on set entry and excluding partialReps from totalReps', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'db1',
        date: '2026-12-05',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'db-row',
            nameSnapshot: 'DB Row',
            dbLoadSnapshot: 'each',
            sets: [
              {
                id: 's1',
                phase: 'work',
                type: 'normal',
                weightKg: 20,
                reps: 10,
                partialReps: 3,
                done: true,
              },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('db-row', sessions);
    expect(res.entries[0].topWeightKg).toBe(40);
    expect(res.entries[0].totalReps).toBe(10);
    expect(res.entries[0].sets[0].weightKg).toBe(20);
    expect(res.entries[0].sets[0].partialReps).toBe(3);
    expect(res.entries[0].sets[0].dbLoadSnapshot).toBe('each');
  });

  it('merges duplicate non-contiguous blocks of the same exercise in one workout and joins distinct notes', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'dup1',
        date: '2026-12-05',
        finishedAt: 100,
        exercises: [
          {
            id: 'b1',
            exerciseId: 'db-curl',
            nameSnapshot: 'DB Curl',
            dbLoadSnapshot: 'each',
            note: 'Slow eccentric',
            sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 12, reps: 10, done: true }],
          },
          {
            id: 'other',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [{ id: 'o1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
          },
          {
            id: 'b2',
            exerciseId: 'db-curl',
            nameSnapshot: 'DB Curl',
            dbLoadSnapshot: 'total',
            note: 'Slow eccentric',
            sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 20, reps: 12, done: true }],
          },
          {
            id: 'b3',
            exerciseId: 'db-curl',
            nameSnapshot: 'DB Curl',
            dbLoadSnapshot: 'each',
            note: 'Finisher pump',
            sets: [{ id: 's3', phase: 'work', type: 'normal', weightKg: 10, reps: 15, done: true }],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('db-curl', sessions);
    expect(res.entries).toHaveLength(1);
    const entry = res.entries[0];
    expect(entry.sets.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(entry.sets.map((s) => s.dbLoadSnapshot)).toEqual(['each', 'total', 'each']);
    expect(entry.note).toBe('Slow eccentric\nFinisher pump');
    expect(entry.workingSets).toBe(3);
    expect(entry.totalReps).toBe(37);
    expect(entry.topWeightKg).toBe(24);
  });

  it('computes duration, distance, and unilateral set totals accurately', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 't1',
        date: '2026-12-05',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'plank',
            nameSnapshot: 'Plank',
            sets: [
              { id: 's1', phase: 'work', type: 'normal', durationSec: 60, done: true },
              { id: 's2', phase: 'work', type: 'normal', durationSec: 75, distanceM: 100, done: true },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('plank', sessions);
    expect(res.entries[0].bestDurationSec).toBe(75);
    expect(res.entries[0].totalDurationSec).toBe(135);
    expect(res.entries[0].totalDistanceM).toBe(100);

    const unilateralSessions: WorkoutSession[] = [
      makeSession({
        id: 'u1',
        date: '2026-12-06',
        finishedAt: 200,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'bulgarian',
            nameSnapshot: 'Bulgarian Split Squat',
            sets: [
              {
                id: 'us1',
                phase: 'work',
                type: 'normal',
                done: true,
                sides: {
                  L: { weightKg: 20, reps: 8, durationSec: 30, done: true },
                  R: { weightKg: 20, reps: 10, durationSec: 35, done: true },
                },
              },
            ],
          },
        ],
      }),
    ];
    const uRes = computeExerciseHistory('bulgarian', unilateralSessions);
    expect(uRes.entries[0].totalReps).toBe(18);
    expect(uRes.entries[0].topWeightKg).toBe(20);
    expect(uRes.entries[0].bestDurationSec).toBe(30);
    expect(uRes.entries[0].totalDurationSec).toBe(65);
    expect(uRes.entries[0].nameSnapshot).toBe('Bulgarian Split Squat');
  });

  it('propagates conservative unilateral RIR from sides when top-level rir is omitted', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'urir-1',
        date: '2026-12-08',
        finishedAt: 400,
        exercises: [
          {
            id: 'eu1',
            exerciseId: 'single-arm-row',
            nameSnapshot: 'Single-Arm Row',
            sets: [
              {
                id: 'us-rir',
                phase: 'work',
                type: 'normal',
                done: true,
                sides: {
                  L: { weightKg: 24, reps: 10, rir: 3, done: true },
                  R: { weightKg: 24, reps: 10, rir: 1, done: true },
                },
              },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('single-arm-row', sessions);
    expect(res.entries[0].sets[0].rir).toBe(1);
    expect(res.entries[0].nameSnapshot).toBe('Single-Arm Row');
  });

  it('includes cluster and drop-set reps in totalReps alongside computeWorkingVolumeKg', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'cd1',
        date: '2026-12-07',
        finishedAt: 300,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'lat-raise',
            nameSnapshot: 'Lateral Raise',
            sets: [
              {
                id: 'c1',
                phase: 'work',
                type: 'cluster',
                weightKg: 12,
                reps: null,
                clusters: [
                  { reps: 4, restSec: 15 },
                  { reps: 4, restSec: 15 },
                  { reps: 3, restSec: 15 },
                ],
                done: true,
              },
              {
                id: 'd1',
                phase: 'work',
                type: 'drop',
                weightKg: 12,
                reps: 10,
                drops: [{ weightKg: 8, reps: 8 }],
                done: true,
              },
            ],
          },
        ],
      }),
    ];
    const res = computeExerciseHistory('lat-raise', sessions);
    expect(res.entries[0].totalReps).toBe(29);
    const summary = computeExerciseSummary('lat-raise', sessions);
    expect(summary.historyPoints[0].totalReps).toBe(29);
  });

  it('stamps isPrVolume on the set beating all prior sessions single-set working volume (including unilateral combined volume)', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'v1',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 'v1-s1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true }, // vol 500
            ],
          },
        ],
      }),
      makeSession({
        id: 'v2',
        date: '2026-12-04',
        finishedAt: 200,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              // Lighter weight & lower e1RM than 100x5 (e1RM ~116.67 vs 80x10 ~106.67), but higher single-set volume (800 > 500)
              { id: 'v2-s1', phase: 'work', type: 'normal', weightKg: 70, reps: 10, done: true }, // vol 700
              { id: 'v2-s2', phase: 'work', type: 'normal', weightKg: 80, reps: 10, done: true }, // vol 800 -> volume PR
            ],
          },
        ],
      }),
      makeSession({
        id: 'v3',
        date: '2026-12-08',
        finishedAt: 300,
        exercises: [
          {
            id: 'e3',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              // Equal to prior peak volume (800) -> NOT a new volume PR
              { id: 'v3-s1', phase: 'work', type: 'normal', weightKg: 80, reps: 10, done: true },
            ],
          },
        ],
      }),
    ];

    const res = computeExerciseHistory('bench', sessions);
    const s1 = res.entries.find((e) => e.workoutId === 'v1')!.sets;
    expect(s1[0].isPrVolume).toBe(false);

    const s2 = res.entries.find((e) => e.workoutId === 'v2')!.sets;
    expect(s2.find((s) => s.id === 'v2-s1')?.isPrVolume).toBe(false);
    expect(s2.find((s) => s.id === 'v2-s2')?.isPrVolume).toBe(true);
    expect(s2.find((s) => s.id === 'v2-s2')?.isPrWeight).toBe(false);
    expect(s2.find((s) => s.id === 'v2-s2')?.isPrE1rm).toBe(false);

    const s3 = res.entries.find((e) => e.workoutId === 'v3')!.sets;
    expect(s3[0].isPrVolume).toBe(false);

    // Unilateral combined working volume (L + R)
    const uniSessions: WorkoutSession[] = [
      makeSession({
        id: 'uv1',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [
          {
            id: 'eu1',
            exerciseId: 'split-squat',
            nameSnapshot: 'Split Squat',
            sets: [
              {
                id: 'u1',
                phase: 'work',
                type: 'normal',
                done: true,
                sides: {
                  L: { weightKg: 20, reps: 8, done: true },
                  R: { weightKg: 20, reps: 8, done: true },
                }, // combined vol = 320
              },
            ],
          },
        ],
      }),
      makeSession({
        id: 'uv2',
        date: '2026-12-05',
        finishedAt: 200,
        exercises: [
          {
            id: 'eu2',
            exerciseId: 'split-squat',
            nameSnapshot: 'Split Squat',
            sets: [
              {
                id: 'u2',
                phase: 'work',
                type: 'normal',
                done: true,
                sides: {
                  L: { weightKg: 20, reps: 8, done: true },
                  R: { weightKg: 20, reps: 12, done: true },
                }, // combined vol = 400 > 320
              },
            ],
          },
        ],
      }),
    ];
    const uRes = computeExerciseHistory('split-squat', uniSessions);
    expect(uRes.entries.find((e) => e.workoutId === 'uv1')!.sets[0].isPrVolume).toBe(false);
    expect(uRes.entries.find((e) => e.workoutId === 'uv2')!.sets[0].isPrVolume).toBe(true);
  });
});

describe('computeRepMaxLadder', () => {
  it('computes Pareto-front rep-max records excluding warmups and 0-rep attempts', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 'r1',
        date: '2026-12-01',
        finishedAt: 100,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench',
            nameSnapshot: 'Bench',
            sets: [
              { id: 'w', phase: 'warmup', type: 'normal', weightKg: 120, reps: 5, done: true },
              { id: 'f', phase: 'work', type: 'failure', weightKg: 130, reps: 0, done: true },
              { id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true },
              { id: 's2', phase: 'work', type: 'normal', weightKg: 85, reps: 10, done: true },
            ],
          },
        ],
      }),
    ];
    const ladder = computeRepMaxLadder('bench', sessions);
    expect(ladder.find((r) => r.reps === 1)?.weightKg).toBe(100);
    expect(ladder.find((r) => r.reps === 5)?.weightKg).toBe(100);
    expect(ladder.find((r) => r.reps === 8)?.weightKg).toBe(85);
    expect(ladder.find((r) => r.reps === 10)?.weightKg).toBe(85);
    expect(ladder.find((r) => r.reps === 12)).toBeUndefined();
  });
});

describe('formatRelativeDate', () => {
  it('formats Today, Yesterday, N days ago, N weeks ago, and MMM D, YYYY using local calendar midnight', () => {
    const ref = new Date(2026, 11, 12, 12, 0, 0).getTime();
    expect(formatRelativeDate('2026-12-12', ref)).toBe('Today');
    expect(formatRelativeDate('2026-12-15', ref)).toBe('Today');
    expect(formatRelativeDate('2026-12-11', ref)).toBe('Yesterday');
    expect(formatRelativeDate('2026-12-08', ref)).toBe('4 days ago');
    expect(formatRelativeDate('2026-11-28', ref)).toBe('2 weeks ago');
    expect(formatRelativeDate('2026-09-01', ref)).toBe('Sep 1, 2026');
  });
});
