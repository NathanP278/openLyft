import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  CatalogExercise,
  ExerciseConfig,
  GymProfile,
} from '@/types/exercise';
import type {
  RestDayEntry,
  Routine,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types/workout';

export class DeterministicHasher {
  private h = 2166136261;

  updateStr(s: string): void {
    let h = this.h;
    for (let i = 0; i < s.length; i++) {
      h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
    }
    this.h = h;
  }

  updateNum(n: number | null | undefined): void {
    if (n === null || n === undefined || Number.isNaN(n)) {
      this.updateStr('N|');
      return;
    }
    this.updateStr(`${Math.round(n * 1000)}|`);
  }

  hex(): string {
    return this.h.toString(16).padStart(8, '0');
  }
}

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedCatalog: CatalogExercise[] | null = null;

export function loadRealCatalog(): CatalogExercise[] {
  if (cachedCatalog) return cachedCatalog;
  const gzPath = path.resolve(process.cwd(), 'public/data/exercises-v1.json.gz');
  const raw = zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8');
  cachedCatalog = JSON.parse(raw) as CatalogExercise[];
  return cachedCatalog;
}

export function buildCatalogMap(catalog: CatalogExercise[]): Map<string, CatalogExercise> {
  const map = new Map<string, CatalogExercise>();
  for (const ex of catalog) map.set(ex.id, ex);
  return map;
}

const REFERENCE_MS = Date.UTC(2026, 11, 15, 18, 0, 0); // 2026-12-15T18:00:00Z
export const BENCH_NOW_MS = REFERENCE_MS;
export const BENCH_TODAY_ISO = '2026-12-15';

function formatDateUtc(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface BenchHistoryBundle {
  catalog: CatalogExercise[];
  catalogById: Map<string, CatalogExercise>;
  sessions: WorkoutSession[];
  restDays: RestDayEntry[];
  activeExercises: CatalogExercise[];
  gymProfile: GymProfile;
  exerciseConfigs: Map<string, ExerciseConfig>;
  routine: Routine;
}

export function buildRealisticHistory(sessionCount = 420): BenchHistoryBundle {
  const catalog = loadRealCatalog();
  const catalogById = buildCatalogMap(catalog);
  const rand = createRng(0x5eed1337);

  // Pick 90 representative exercises spanning all muscles and equipment types
  const step = Math.max(1, Math.floor(catalog.length / 90));
  const activeExercises: CatalogExercise[] = [];
  for (let i = 0; i < catalog.length && activeExercises.length < 90; i += step) {
    activeExercises.push(catalog[i]);
  }

  const sessions: WorkoutSession[] = [];
  const restDays: RestDayEntry[] = [];
  const DAY_MS = 86_400_000;

  // Generate 420 sessions spread over ~2.3 years (~840 days)
  const totalSpanDays = sessionCount * 2;
  for (let i = 0; i < sessionCount; i++) {
    const daysBack = totalSpanDays - i * 2 - (rand() < 0.3 ? 1 : 0);
    const finishedAt = BENCH_NOW_MS - daysBack * DAY_MS - Math.floor(rand() * 3600_000);
    const durationSec = 2400 + Math.floor(rand() * 2700);
    const startedAt = finishedAt - durationSec * 1000;
    const date = formatDateUtc(startedAt);
    const bodyWeightKg = Math.round((78 + Math.sin(i / 25) * 3.5) * 10) / 10;
    const isDeload = i > 0 && i % 24 === 0;

    // 6 exercises per workout, mixing frequent staples + rotating accessories
    const exCount = 5 + (i % 3);
    const exercises: WorkoutExercise[] = [];
    const splitOffset = (i % 4) * 12;

    for (let eIdx = 0; eIdx < exCount; eIdx++) {
      const poolIdx =
        eIdx < 3
          ? (splitOffset + eIdx * 3 + Math.floor(rand() * 3)) % activeExercises.length
          : Math.floor(rand() * activeExercises.length);
      const catEx = activeExercises[poolIdx];
      const sets: WorkoutSet[] = [];

      // 1 warmup + 3-4 working sets
      const baseWeight = 20 + ((poolIdx * 7) % 100) + Math.floor(i / 20) * 1.25;
      const isUnilateral = Boolean(catEx.eachSideDefault) || eIdx === 4;
      const isBw = catEx.bodyweightMode === 'bodyweight' || catEx.bodyweightMode === 'assisted';
      const dbLoad = catEx.equipment === 'dumbbell' ? ('each' as const) : undefined;

      sets.push({
        id: `s_${i}_${eIdx}_w`,
        phase: 'warmup',
        type: 'normal',
        weightKg: Math.round(baseWeight * 0.5 * 4) / 4,
        reps: 10,
        done: true,
        completedAt: startedAt + eIdx * 400_000,
        rir: 4,
      });

      const workSetCount = 3 + ((i + eIdx) % 2);
      for (let sIdx = 0; sIdx < workSetCount; sIdx++) {
        const w = Math.round((baseWeight + sIdx * 2.5) * 4) / 4;
        const reps = 5 + ((i + eIdx + sIdx) % 8);
        const rir = sIdx === workSetCount - 1 ? 1 : 2;
        const setObj: WorkoutSet = {
          id: `s_${i}_${eIdx}_${sIdx}`,
          phase: 'work',
          type: sIdx === workSetCount - 1 && (i + eIdx) % 7 === 0 ? 'drop' : 'normal',
          weightKg: isUnilateral ? null : isBw ? (catEx.bodyweightMode === 'assisted' ? 15 : 10) : w,
          reps: isUnilateral ? null : reps,
          done: true,
          completedAt: startedAt + eIdx * 400_000 + (sIdx + 1) * 90_000,
          rir,
        };
        if (isUnilateral) {
          setObj.sides = {
            L: { weightKg: Math.round(w * 0.45 * 4) / 4, reps, done: true, rir },
            R: { weightKg: Math.round(w * 0.45 * 4) / 4, reps, done: true, rir },
          };
        } else if (setObj.type === 'drop') {
          setObj.drops = [{ weightKg: Math.round(w * 0.7 * 4) / 4, reps: reps + 2 }];
        }
        sets.push(setObj);
      }

      exercises.push({
        id: `wex_${i}_${eIdx}`,
        exerciseId: catEx.id,
        nameSnapshot: catEx.name,
        dbLoadSnapshot: dbLoad,
        bodyweightModeSnapshot: catEx.bodyweightMode,
        bodyweightLoadPctSnapshot: catEx.bodyweightLoadPct,
        sets,
      });
    }

    sessions.push({
      id: `wk_${String(i).padStart(4, '0')}`,
      date,
      startedAt,
      finishedAt,
      durationSec,
      pausedSec: 0,
      name: `Session ${(i % 4) + 1}`,
      bodyWeightKgSnapshot: bodyWeightKg,
      isDeload,
      exercises,
      createdAt: startedAt,
      updatedAt: finishedAt,
    });

    if (i % 3 === 0) {
      restDays.push({
        date: formatDateUtc(startedAt + DAY_MS),
        updatedAt: finishedAt,
      });
    }
  }

  const gymProfile: GymProfile = {
    id: 'gym_bench',
    name: 'Benchmark Gym',
    plateUnit: 'kg',
    platePairs: { '25': 4, '20': 4, '15': 2, '10': 2, '5': 2, '2.5': 2, '1.25': 2 },
    barDefaultsKg: { barbell: 20, ezBar: 10, trapBar: 25, smith: 15 },
    dumbbellRackKg: [
      2, 4, 6, 8, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40, 45, 50,
    ],
    createdAt: BENCH_NOW_MS - 365 * DAY_MS,
    updatedAt: BENCH_NOW_MS,
  };

  const exerciseConfigs = new Map<string, ExerciseConfig>();
  const policies = ['linear', 'double', 'volume', 'greyskull', 'wave', 'off'] as const;
  for (let i = 0; i < activeExercises.length; i++) {
    const ex = activeExercises[i];
    const policy = policies[i % policies.length];
    exerciseConfigs.set(ex.id, {
      id: ex.id,
      dbLoad: ex.equipment === 'dumbbell' ? 'each' : null,
      favourite: i % 5 === 0,
      progression:
        policy === 'wave'
          ? {
              policy: 'wave',
              wave: {
                trainingMaxKg: 100 + (i % 5) * 20,
                tmBumpKg: 2.5,
                weeks: [
                  {
                    label: '5s',
                    sets: [
                      { pctTm: 0.65, reps: 5 },
                      { pctTm: 0.75, reps: 5 },
                      { pctTm: 0.85, reps: 5, amrap: true },
                    ],
                  },
                  {
                    label: '3s',
                    sets: [
                      { pctTm: 0.7, reps: 3 },
                      { pctTm: 0.8, reps: 3 },
                      { pctTm: 0.9, reps: 3, amrap: true },
                    ],
                  },
                  {
                    label: '5/3/1',
                    sets: [
                      { pctTm: 0.75, reps: 5 },
                      { pctTm: 0.85, reps: 3 },
                      { pctTm: 0.95, reps: 1, amrap: true },
                    ],
                  },
                  {
                    label: 'Deload',
                    isDeload: true,
                    sets: [
                      { pctTm: 0.4, reps: 5 },
                      { pctTm: 0.5, reps: 5 },
                      { pctTm: 0.6, reps: 5 },
                    ],
                  },
                ],
              },
            }
          : {
              policy,
              stepKg: 2.5,
              repsMin: 6,
              repsMax: 10,
              setsMin: 3,
              setsMax: 5,
              stallThreshold: 2,
              deloadPct: 0.1,
            },
      updatedAt: BENCH_NOW_MS,
    });
  }

  const routine: Routine = {
    id: 'rtn_bench_push',
    name: 'Bench Upper A',
    order: 0,
    slots: activeExercises.slice(0, 8).map((ex, idx) => ({
      id: `slot_${idx}`,
      exerciseId: ex.id,
      nameSnapshot: ex.name,
      sets: 4,
      warmupSets: 1,
      repsMin: 6,
      repsMax: 10,
      restSec: 90,
    })),
    createdAt: BENCH_NOW_MS - 30 * DAY_MS,
    updatedAt: BENCH_NOW_MS,
  };

  return {
    catalog,
    catalogById,
    sessions,
    restDays,
    activeExercises,
    gymProfile,
    exerciseConfigs,
    routine,
  };
}
