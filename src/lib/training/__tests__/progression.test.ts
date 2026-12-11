import { describe, expect, it } from 'vitest';
import {
  evaluateWaveBlock,
  nextPrescription,
} from '@/lib/training/progression';
import type { ExerciseConfig, WaveBlockConfig } from '@/types/exercise';
import type { RoutineSlot, WorkoutSession } from '@/types/workout';

function makeSession(
  id: string,
  finishedAt: number,
  exerciseId: string,
  sets: Array<{ weightKg: number; reps: number; rir?: number | null; phase?: 'warmup' | 'work' }>,
): WorkoutSession {
  return {
    id,
    date: '2026-12-11',
    startedAt: finishedAt - 3600_000,
    finishedAt,
    durationSec: 3600,
    pausedSec: 0,
    name: 'Session',
    exercises: [
      {
        id: `wex_${id}`,
        exerciseId,
        nameSnapshot: exerciseId,
        sets: sets.map((s, i) => ({
          id: `s_${id}_${i}`,
          phase: s.phase ?? 'work',
          type: 'normal',
          weightKg: s.weightKg,
          reps: s.reps,
          rir: s.rir ?? null,
          done: true,
        })),
      },
    ],
    createdAt: finishedAt,
    updatedAt: finishedAt,
  };
}

describe('stateless progression & %TM wave engine', () => {
  it('advances double progression when all working sets hit repsMax and holds when RPE cap is exceeded', () => {
    const slot: RoutineSlot = {
      id: 'slot_1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Bench Press',
      sets: 3,
      repsMin: 8,
      repsMax: 10,
    };
    const cfg: ExerciseConfig = {
      id: 'barbell-bench-press',
      progression: { policy: 'double', stepKg: 2.5, maxRpe: 9 },
      updatedAt: 1,
    };

    const hitHist = [
      makeSession('w1', 1000, 'barbell-bench-press', [
        { phase: 'warmup', weightKg: 40, reps: 10 },
        { weightKg: 80, reps: 10, rir: 2 },
        { weightKg: 80, reps: 10, rir: 2 },
        { weightKg: 80, reps: 10, rir: 2 },
      ]),
    ];

    const bump = nextPrescription(hitHist, cfg, slot);
    expect(bump.weightKg).toBe(82.5);
    expect(bump.reps).toBe(8);
    expect(bump.isDeload).toBe(false);
    expect(bump.why).toContain('+2.5');

    // RPE 9.5 (RIR 0.5) exceeds maxRpe 9 -> holds weight
    const cappedHist = [
      makeSession('w2', 2000, 'barbell-bench-press', [
        { weightKg: 80, reps: 10, rir: 2 },
        { weightKg: 80, reps: 10, rir: 2 },
        { weightKg: 80, reps: 10, rir: 0.5 },
      ]),
    ];
    const hold = nextPrescription(cappedHist, cfg, slot);
    expect(hold.weightKg).toBe(80);
    expect(hold.why.toLowerCase()).toContain('rpe');
  });

  it('reduces assistance weight on assisted exercises and increases assistance on deload, snapped to stack (Review Focus #1)', () => {
    const slot: RoutineSlot = {
      id: 'slot_pull',
      exerciseId: 'assisted-pull-up',
      nameSnapshot: 'Assisted Pull-up',
      sets: 2,
      repsMin: 10,
      repsMax: 10,
    };
    const cfg: ExerciseConfig = {
      id: 'assisted-pull-up',
      assisted: true,
      stackWeightsKg: [10, 15, 20, 25, 30, 35],
      progression: { policy: 'linear', stepKg: 5, stallThreshold: 2, deloadPct: 0.2 },
      updatedAt: 1,
    };

    const hit = [
      makeSession('w1', 1000, 'assisted-pull-up', [
        { weightKg: 25, reps: 10 },
        { weightKg: 25, reps: 10 },
      ]),
    ];
    const progressed = nextPrescription(hit, cfg, slot);
    expect(progressed.weightKg).toBe(20);
    expect(progressed.isDeload).toBe(false);

    // 2 consecutive stalls -> deload by increasing assistance (25 -> 30)
    const stalled = [
      makeSession('w1', 1000, 'assisted-pull-up', [
        { weightKg: 25, reps: 7 },
        { weightKg: 25, reps: 6 },
      ]),
      makeSession('w2', 2000, 'assisted-pull-up', [
        { weightKg: 25, reps: 7 },
        { weightKg: 25, reps: 6 },
      ]),
    ];
    const deload = nextPrescription(stalled, cfg, slot);
    expect(deload.isDeload).toBe(true);
    expect(deload.weightKg).toBe(30);
  });

  it('supports Greyskull AMRAP 2x jump + 1-fail deload, Volume progression, and 5/3/1 %TM wave cycling', () => {
    const gsSlot: RoutineSlot = {
      id: 's_gs',
      exerciseId: 'barbell-low-bar-squat',
      nameSnapshot: 'Squat',
      sets: 3,
      repsMin: 5,
      repsMax: 5,
    };
    const gsCfg: ExerciseConfig = {
      id: 'barbell-low-bar-squat',
      progression: { policy: 'greyskull', stepKg: 2.5, deloadPct: 0.1 },
      updatedAt: 1,
    };

    const amrapDouble = [
      makeSession('w1', 1000, 'barbell-low-bar-squat', [
        { weightKg: 100, reps: 5 },
        { weightKg: 100, reps: 5 },
        { weightKg: 100, reps: 10 }, // >= 2x target
      ]),
    ];
    expect(nextPrescription(amrapDouble, gsCfg, gsSlot).weightKg).toBe(105);

    const gsFail = [
      makeSession('w2', 2000, 'barbell-low-bar-squat', [
        { weightKg: 100, reps: 5 },
        { weightKg: 100, reps: 4 },
        { weightKg: 100, reps: 3 },
      ]),
    ];
    const gsDeload = nextPrescription(gsFail, gsCfg, gsSlot);
    expect(gsDeload.isDeload).toBe(true);
    expect(gsDeload.weightKg).toBe(90);

    // Volume progression: climbs sets before bumping weight
    const volCfg: ExerciseConfig = {
      id: 'bayesian-cable-curl',
      progression: { policy: 'volume', stepKg: 2.5, repsMin: 10, repsMax: 12, setsMin: 3, setsMax: 4 },
      updatedAt: 1,
    };
    const volSlot: RoutineSlot = {
      id: 's_vol',
      exerciseId: 'bayesian-cable-curl',
      nameSnapshot: 'Curl',
      sets: 3,
      repsMin: 10,
      repsMax: 12,
    };
    const volHist = [
      makeSession('w1', 1000, 'bayesian-cable-curl', [
        { weightKg: 15, reps: 12 },
        { weightKg: 15, reps: 12 },
        { weightKg: 15, reps: 12 },
      ]),
    ];
    const addSet = nextPrescription(volHist, volCfg, volSlot);
    expect(addSet.sets).toBe(4);
    expect(addSet.weightKg).toBe(15);

    // 5/3/1 Wave block cycles weeks and bumps TM on cycle rollover
    const wave: WaveBlockConfig = {
      name: '5/3/1',
      trainingMaxKg: 100,
      tmBumpKg: 5,
      weeks: [
        { label: '5s', sets: [{ pctTm: 0.65, reps: 5 }, { pctTm: 0.75, reps: 5 }, { pctTm: 0.85, reps: 5, amrap: true }] },
        { label: '3s', sets: [{ pctTm: 0.7, reps: 3 }, { pctTm: 0.8, reps: 3 }, { pctTm: 0.9, reps: 3, amrap: true }] },
        { label: '5/3/1', sets: [{ pctTm: 0.75, reps: 5 }, { pctTm: 0.85, reps: 3 }, { pctTm: 0.95, reps: 1, amrap: true }] },
        { label: 'Deload', isDeload: true, sets: [{ pctTm: 0.4, reps: 5 }, { pctTm: 0.5, reps: 5 }, { pctTm: 0.6, reps: 5 }] },
      ],
    };

    const wk1 = evaluateWaveBlock(wave, 0);
    expect(wk1.waveWeek).toBe(1);
    expect(wk1.weightKg).toBe(85);
    expect(wk1.isDeload).toBe(false);

    const wk4 = evaluateWaveBlock(wave, 3);
    expect(wk4.waveWeek).toBe(4);
    expect(wk4.isDeload).toBe(true);
    expect(wk4.weightKg).toBe(60);

    // Cycle 2 week 1: TM bumped 100 -> 105; 85% of 105 = 89.25 -> snapped to 90 kg
    const cycle2Wk1 = evaluateWaveBlock(wave, 4);
    expect(cycle2Wk1.waveWeek).toBe(1);
    expect(cycle2Wk1.weightKg).toBe(90);
  });
});
