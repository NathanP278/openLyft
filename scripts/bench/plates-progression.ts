import {
  DEFAULT_KG_PLATE_PAIRS,
  DEFAULT_LB_PLATE_PAIRS,
  plateDelta,
  snapToEquipment,
  solvePlates,
} from '@/lib/training/plates';
import { nextPrescription } from '@/lib/training/progression';
import { generateWarmupRamp } from '@/lib/training/warmups';
import { startWorkoutFromRoutine } from '@/lib/workout/session-starters';
import {
  BENCH_NOW_MS,
  buildRealisticHistory,
  DeterministicHasher,
} from './fixture';

export function runPlatesProgressionBench(): string {
  const { sessions, activeExercises, gymProfile, exerciseConfigs, routine } =
    buildRealisticHistory(420);
  const hasher = new DeterministicHasher();

  // Compact witness calls so Fast Anything retains small replay witnesses
  const sampleHistory = sessions.slice(-10);
  const sampleSlot = {
    id: 'slot_w',
    exerciseId: activeExercises[0].id,
    nameSnapshot: activeExercises[0].name,
    sets: 4,
    repsMin: 6,
    repsMax: 10,
  };
  const sampleRx = nextPrescription(sampleHistory, exerciseConfigs.get(activeExercises[0].id)!, sampleSlot, gymProfile, {
    equipment: activeExercises[0].equipment,
    unit: 'kg',
  });
  hasher.updateNum(sampleRx.weightKg);

  // 1. Plate solver across realistic + heavy barbell/single targets
  const customInventory = { '25': 4, '20': 4, '15': 2, '10': 2, '5': 2, '2.5': 2, '1.25': 2, '0.5': 2 };
  let prevPlates: number[] = [];
  for (let round = 0; round < 18; round++) {
    for (let target = 25; target <= 260; target += 2.5) {
      const res = solvePlates(target, 20, customInventory, 'pairs');
      hasher.updateNum(res.achievedKg);
      hasher.updateNum(res.perSide.length);
      const delta = plateDelta(prevPlates, res.perSide);
      hasher.updateNum(delta.add.length);
      hasher.updateNum(delta.strip.length);
      prevPlates = res.perSide;
    }
    for (let target = 45; target <= 405; target += 10) {
      const res = solvePlates(target, 45, DEFAULT_LB_PLATE_PAIRS, 'pairs');
      hasher.updateNum(res.achievedKg);
    }
    for (let target = 15; target <= 140; target += 5) {
      const res = solvePlates(target, 0, DEFAULT_KG_PLATE_PAIRS, 'single');
      hasher.updateNum(res.achievedKg);
    }
  }

  // 2. Equipment snapping & warmup ramps
  const stackWeights = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 67.5, 75, 82.5, 90, 100];
  for (let i = 0; i < 3000; i++) {
    const w = 12 + (i % 95) * 1.1;
    hasher.updateNum(snapToEquipment(w, { stackWeights, direction: 'nearest' }));
    hasher.updateNum(snapToEquipment(w, { dumbbellRack: gymProfile.dumbbellRackKg, direction: 'up' }));
    const ramp = generateWarmupRamp(60 + (i % 140), 20, { dumbbellRack: i % 3 === 0 ? gymProfile.dumbbellRackKg : null });
    hasher.updateNum(ramp.length);
  }

  // 3. Progression engine across all policies over 420-session history
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < 40; i++) {
      const ex = activeExercises[i];
      const cfg = exerciseConfigs.get(ex.id)!;
      const slot = {
        id: `slot_${i}`,
        exerciseId: ex.id,
        nameSnapshot: ex.name,
        sets: 4,
        repsMin: 6,
        repsMax: 10,
      };
      const rx = nextPrescription(sessions, cfg, slot, gymProfile, {
        equipment: ex.equipment,
        unit: 'kg',
      });
      hasher.updateNum(rx.weightKg);
      hasher.updateNum(rx.reps);
      hasher.updateNum(rx.sets);
    }
  }

  // 4. Starting workouts from routine (previously re-sorted 420 sessions per slot!)
  for (let i = 0; i < 20; i++) {
    const draft = startWorkoutFromRoutine(routine, {
      gymId: gymProfile.id,
      prevHistory: sessions,
      exerciseConfigs,
      now: BENCH_NOW_MS,
    });
    hasher.updateNum(draft.exercises.length);
    for (const ex of draft.exercises) {
      hasher.updateStr(ex.exerciseId);
      hasher.updateNum(ex.sets.length);
      hasher.updateNum(ex.sets[ex.sets.length - 1]?.weightKg);
    }
  }

  return `plates-progression:hash=${hasher.hex()}`;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('plates-progression.ts');
if (isMain) {
  console.log(runPlatesProgressionBench());
}
