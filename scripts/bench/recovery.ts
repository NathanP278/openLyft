import {
  computeLast7DaysStrip,
  computeMuscleSetDistribution,
} from '@/lib/muscles/distribution';
import { computeRoutineMuscleLoad } from '@/lib/routines/routine-muscle-map';
import { computeMuscleRecovery } from '@/lib/training/recovery';
import {
  BENCH_NOW_MS,
  BENCH_TODAY_ISO,
  buildRealisticHistory,
  DeterministicHasher,
} from './fixture';

export function runRecoveryBench(): string {
  const { catalogById, sessions, routine } = buildRealisticHistory(420);
  const hasher = new DeterministicHasher();
  const DAY_MS = 86_400_000;

  // Compact witness calls so Fast Anything retains small replay witnesses
  const sampleSessions = sessions.slice(-10);
  const sampleRec = computeMuscleRecovery(sampleSessions, catalogById, {}, BENCH_NOW_MS);
  hasher.updateNum(sampleRec.chest.readinessPct);
  const sampleDist = computeMuscleSetDistribution(sampleSessions, catalogById, { includeZero: true });
  hasher.updateNum(sampleDist.totalWeightedSets);

  for (let i = 0; i < 200; i++) {
    const nowMs = BENCH_NOW_MS - (i % 40) * 3 * DAY_MS;
    const rec = computeMuscleRecovery(sessions, catalogById, {}, nowMs);
    for (const state of Object.values(rec)) {
      hasher.updateNum(state.fatigue);
      hasher.updateNum(state.readinessPct);
      hasher.updateNum(state.hoursToReady);
      hasher.updateNum(state.weeklyHardSets);
    }
  }

  for (let i = 0; i < 240; i++) {
    const off = i % 40;
    const slice = sessions.slice(Math.max(0, sessions.length - 30 - off), sessions.length - off);
    const dist = computeMuscleSetDistribution(slice, catalogById, { includeZero: true });
    hasher.updateNum(dist.totalWeightedSets);
    hasher.updateNum(dist.rows.length);
    for (const row of dist.rows) {
      hasher.updateNum(row.sets);
    }
  }

  for (let i = 0; i < 800; i++) {
    const strip = computeLast7DaysStrip(sessions, BENCH_TODAY_ISO, BENCH_TODAY_ISO);
    hasher.updateNum(strip.filter((d) => d.hasWorkout).length);
    const rLoad = computeRoutineMuscleLoad(routine, catalogById);
    for (const v of Object.values(rLoad)) hasher.updateNum(v);
  }

  return `recovery:hash=${hasher.hex()}`;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('recovery.ts');
if (isMain) {
  console.log(runRecoveryBench());
}
