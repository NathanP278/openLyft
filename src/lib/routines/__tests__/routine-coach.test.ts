import { describe, expect, it } from 'vitest';
import { computeRoutineSlotCues } from '@/lib/routines/routine-coach';
import type { CatalogExercise, ExerciseConfig } from '@/types/exercise';
import type { Routine, WorkoutSession } from '@/types/workout';

const CATALOG = new Map<string, CatalogExercise>([
  [
    'barbell-bench-press',
    {
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    },
  ],
  [
    'barbell-row',
    {
      id: 'barbell-row',
      name: 'Barbell Row',
      aliases: [],
      instructions: [],
      primaryMuscle: 'upper-back',
      secondaryMuscles: ['lats'],
      equipment: 'barbell',
    },
  ],
  [
    'overhead-press',
    {
      id: 'overhead-press',
      name: 'Overhead Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'front-delts',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    },
  ],
]);

const CUSTOM_ROUTINE: Routine = {
  id: 'rtn_custom_1',
  name: 'Custom Upper',
  folderId: null,
  order: 0,
  slots: [
    {
      id: 'slot_bench',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: 3,
      repsMin: 6,
      repsMax: 8,
      restSec: 120,
    },
    {
      id: 'slot_row',
      exerciseId: 'barbell-row',
      nameSnapshot: 'Barbell Row',
      sets: 3,
      repsMin: 8,
      repsMax: 12,
      restSec: 90,
    },
    {
      id: 'slot_ohp',
      exerciseId: 'overhead-press',
      nameSnapshot: 'Overhead Press',
      sets: 3,
      repsMin: 6,
      repsMax: 8,
      restSec: 120,
    },
  ],
  createdAt: 100,
  updatedAt: 100,
};

const SESSIONS: WorkoutSession[] = [
  {
    id: 'w1',
    date: '2026-12-10',
    startedAt: 1000,
    finishedAt: 2000,
    durationSec: 3600,
    pausedSec: 0,
    name: 'Custom Upper',
    exercises: [
      {
        id: 'e1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        // Hit top of 6-8 rep range on all 3 sets -> double progression increases weight!
        sets: [
          { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
        ],
      },
      {
        id: 'e2',
        exerciseId: 'barbell-row',
        nameSnapshot: 'Barbell Row',
        // Mid-range 9 reps (target 8-12) -> adjusts reps at same weight!
        sets: [
          { id: 'r1', phase: 'work', type: 'normal', weightKg: 70, reps: 9, done: true },
          { id: 'r2', phase: 'work', type: 'normal', weightKg: 70, reps: 9, done: true },
          { id: 'r3', phase: 'work', type: 'normal', weightKg: 70, reps: 9, done: true },
        ],
      },
      {
        id: 'e3',
        exerciseId: 'overhead-press',
        nameSnapshot: 'Overhead Press',
        // Explicitly policy: 'off' in configsById -> Hold
        sets: [
          { id: 'o1', phase: 'work', type: 'normal', weightKg: 50, reps: 6, done: true },
          { id: 'o2', phase: 'work', type: 'normal', weightKg: 50, reps: 6, done: true },
          { id: 'o3', phase: 'work', type: 'normal', weightKg: 50, reps: 6, done: true },
        ],
      },
    ],
    createdAt: 1000,
    updatedAt: 2000,
  },
];

describe('computeRoutineSlotCues (Smart Routine Coach)', () => {
  it('emits up_weight, adjust_reps, and hold cues on any custom routine even without saved ExerciseConfig rows', () => {
    const configs = new Map<string, ExerciseConfig>([
      [
        'overhead-press',
        {
          id: 'overhead-press',
          progression: { policy: 'off' },
          updatedAt: 1,
        },
      ],
    ]);

    const cues = computeRoutineSlotCues(CUSTOM_ROUTINE, SESSIONS, configs, CATALOG, 'kg');
    const bySlot = new Map(cues.map((c) => [c.slotId, c]));

    expect(bySlot.get('slot_bench')?.kind).toBe('up_weight');
    expect(bySlot.get('slot_bench')?.label).toContain('↗ Weight');
    expect(bySlot.get('slot_bench')?.targetWeightKg).toBeGreaterThan(80);

    expect(bySlot.get('slot_row')?.kind).toBe('adjust_reps');
    expect(bySlot.get('slot_row')?.targetWeightKg).toBe(70);
    expect(bySlot.get('slot_row')?.targetReps).toBe(10);

    expect(bySlot.get('slot_ohp')?.kind).toBe('hold');
    expect(bySlot.get('slot_ohp')?.label).toBe('Hold');
  });

  it('does not falsely emit deload for each-hand dumbbell exercises and labels genuine deloads with kind deload', () => {
    const dbRoutine: Routine = {
      id: 'rtn_db',
      name: 'DB Push',
      folderId: null,
      order: 0,
      slots: [
        {
          id: 'slot_db_press',
          exerciseId: 'dumbbell-bench-press',
          nameSnapshot: 'Dumbbell Bench Press',
          sets: 3,
          repsMin: 8,
          repsMax: 10,
          restSec: 90,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    const dbCatalog = new Map<string, CatalogExercise>([
      [
        'dumbbell-bench-press',
        {
          id: 'dumbbell-bench-press',
          name: 'Dumbbell Bench Press',
          aliases: [],
          instructions: [],
          primaryMuscle: 'chest',
          secondaryMuscles: ['triceps'],
          equipment: 'dumbbell',
          dbLoadDefault: 'each',
        },
      ],
    ]);
    const dbSessions: WorkoutSession[] = [
      {
        id: 'w_db',
        date: '2026-12-10',
        startedAt: 1000,
        finishedAt: 2000,
        durationSec: 1800,
        pausedSec: 0,
        name: 'DB Push',
        exercises: [
          {
            id: 'ex_db',
            exerciseId: 'dumbbell-bench-press',
            nameSnapshot: 'Dumbbell Bench Press',
            dbLoadSnapshot: 'each',
            sets: [
              { id: 'd1', phase: 'work', type: 'normal', weightKg: 25, reps: 10, done: true },
              { id: 'd2', phase: 'work', type: 'normal', weightKg: 25, reps: 10, done: true },
              { id: 'd3', phase: 'work', type: 'normal', weightKg: 25, reps: 10, done: true },
            ],
          },
        ],
        createdAt: 1000,
        updatedAt: 2000,
      },
    ];

    const cues = computeRoutineSlotCues(dbRoutine, dbSessions, new Map(), dbCatalog, 'kg');
    expect(cues[0].kind).toBe('up_weight');
    expect(cues[0].label).toContain('↗ Weight');
    expect(cues[0].label).not.toContain('Deload');

    // Genuine deload on 2 consecutive failed sessions emits kind: 'deload'
    const failSession = (id: string, ts: number): WorkoutSession => ({
      id,
      date: '2026-12-09',
      startedAt: ts,
      finishedAt: ts + 1000,
      durationSec: 1000,
      pausedSec: 0,
      name: 'DB Push',
      exercises: [
        {
          id: `ex_${id}`,
          exerciseId: 'dumbbell-bench-press',
          nameSnapshot: 'Dumbbell Bench Press',
          dbLoadSnapshot: 'each',
          sets: [
            { id: `${id}_1`, phase: 'work', type: 'normal', weightKg: 30, reps: 5, done: true },
            { id: `${id}_2`, phase: 'work', type: 'normal', weightKg: 30, reps: 5, done: true },
            { id: `${id}_3`, phase: 'work', type: 'normal', weightKg: 30, reps: 5, done: true },
          ],
        },
      ],
      createdAt: ts,
      updatedAt: ts,
    });
    const deloadConfig = new Map<string, ExerciseConfig>([
      [
        'dumbbell-bench-press',
        {
          id: 'dumbbell-bench-press',
          progression: {
            policy: 'double',
            stepKg: 2.5,
            repsMin: 8,
            repsMax: 10,
            stallThreshold: 2,
            deloadPct: 0.1,
          },
          updatedAt: 1,
        },
      ],
    ]);
    const deloadCues = computeRoutineSlotCues(
      dbRoutine,
      [failSession('f1', 1000), failSession('f2', 5000)],
      deloadConfig,
      dbCatalog,
      'kg',
    );
    expect(deloadCues[0].kind).toBe('deload');
    expect(deloadCues[0].label).toContain('↘ Deload');
  });

  it('classifies reduced assistance on assisted lifts as progression (not deload) in computeRoutineSlotCues', () => {
    const assistCatalog = new Map<string, CatalogExercise>([
      [
        'assisted-pull-up',
        {
          id: 'assisted-pull-up',
          name: 'Assisted Pull-up',
          aliases: [],
          instructions: [],
          primaryMuscle: 'lats',
          secondaryMuscles: ['biceps'],
          equipment: 'machine',
          assisted: true,
          bodyweightLoadPct: 0.95,
          bodyweightMode: 'assisted',
        },
      ],
    ]);
    const assistRoutine: Routine = {
      id: 'rtn_assist',
      name: 'Pull',
      folderId: null,
      order: 0,
      slots: [
        {
          id: 'slot_apu',
          exerciseId: 'assisted-pull-up',
          nameSnapshot: 'Assisted Pull-up',
          sets: 3,
          repsMin: 6,
          repsMax: 8,
          restSec: 120,
        },
      ],
      createdAt: 1,
      updatedAt: 1,
    };
    const assistHistory: WorkoutSession[] = [
      {
        id: 'w_apu_1',
        date: '2026-12-10',
        startedAt: 1000,
        finishedAt: 2000,
        durationSec: 1000,
        pausedSec: 0,
        name: 'Pull',
        exercises: [
          {
            id: 'e_apu',
            exerciseId: 'assisted-pull-up',
            nameSnapshot: 'Assisted Pull-up',
            bodyweightLoadPctSnapshot: 0.95,
            bodyweightModeSnapshot: 'assisted',
            sets: [
              { id: 'sa1', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true },
              { id: 'sa2', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true },
              { id: 'sa3', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true },
            ],
          },
        ],
        createdAt: 2000,
        updatedAt: 2000,
      },
    ];
    const cues = computeRoutineSlotCues(assistRoutine, assistHistory, new Map(), assistCatalog, 'kg');
    expect(cues[0].kind).toBe('up_weight');
    expect(cues[0].label).not.toContain('Deload');
    expect(cues[0].label).toContain('-17.5 kg');
  });
});
