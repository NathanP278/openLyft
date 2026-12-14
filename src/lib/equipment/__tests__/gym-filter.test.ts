import { describe, expect, it } from 'vitest';
import { CustomExerciseSchema, GymProfileSchema, RoutineSlotSchema } from '@/lib/db/backup';
import { GYM_EQUIPMENT_PRESETS } from '@/lib/equipment/gym-presets';
import { isExerciseAvailableInGym, summarizeGymEquipment } from '@/lib/equipment/gym-filter';
import type { GymProfile } from '@/types/exercise';

function makeGym(overrides?: Partial<GymProfile>): GymProfile {
  return {
    id: 'gym-1',
    name: 'Test Gym',
    plateUnit: 'kg',
    platePairs: { '20': 4 },
    barDefaultsKg: { barbell: 20, ezBar: 10, trapBar: 25, smith: 15 },
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('gym-presets, gym-filter & Track 3 schemas', () => {
  it('returns true for all exercises when no gym or legacy profile without availableEquipment', () => {
    expect(isExerciseAvailableInGym({ equipment: 'barbell' }, null)).toBe(true);
    expect(isExerciseAvailableInGym({ equipment: 'cable' }, makeGym())).toBe(true);
  });

  it('filters exercises accurately by dumbbells-only preset and keeps barbell visible when hasPlates is false', () => {
    const dbGym = makeGym({
      name: 'DB Only',
      availableEquipment: GYM_EQUIPMENT_PRESETS['dumbbells-only'].availableEquipment,
      hasPlates: false,
    });
    expect(isExerciseAvailableInGym({ equipment: 'dumbbell' }, dbGym)).toBe(true);
    expect(isExerciseAvailableInGym({ equipment: 'bodyweight' }, dbGym)).toBe(true);
    expect(isExerciseAvailableInGym({ equipment: 'band' }, dbGym)).toBe(true);
    expect(isExerciseAvailableInGym({ equipment: 'barbell' }, dbGym)).toBe(false);
    expect(isExerciseAvailableInGym({ equipment: 'cable' }, dbGym)).toBe(false);
    expect(isExerciseAvailableInGym({ equipment: 'machine' }, dbGym)).toBe(false);

    const noPlatesBarbell = makeGym({
      availableEquipment: { barbell: true, bodyweight: true },
      hasPlates: false,
    });
    expect(isExerciseAvailableInGym({ equipment: 'barbell' }, noPlatesBarbell)).toBe(true);
    expect(summarizeGymEquipment(dbGym)).toMatch(/3 equipment/i);

    const noneEnabled = makeGym({
      availableEquipment: { barbell: false, dumbbell: false, bodyweight: false },
    });
    expect(summarizeGymEquipment(noneEnabled)).toMatch(/no equipment/i);
  });

  it('validates CustomExercise photoDataUrl strictly (accepts <=45KB webp/jpeg, rejects >45KB or svg)', () => {
    const base = {
      id: 'custom-1',
      name: 'Landmine Press',
      primaryMuscle: 'chest',
      equipment: 'barbell',
      createdAt: 1000,
      updatedAt: 1000,
    };

    const validWebp = `data:image/webp;base64,${'A'.repeat(1000)}`;
    expect(CustomExerciseSchema.safeParse({ ...base, photoDataUrl: validWebp }).success).toBe(true);

    const oversized = `data:image/jpeg;base64,${'A'.repeat(70_000)}`;
    expect(CustomExerciseSchema.safeParse({ ...base, photoDataUrl: oversized }).success).toBe(false);

    const svgPayload = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=';
    expect(CustomExerciseSchema.safeParse({ ...base, photoDataUrl: svgPayload }).success).toBe(false);
  });

  it('accepts hasPlates, cableAttachments, and RoutineSlot.setTargets in Zod schemas', () => {
    const gymOk = GymProfileSchema.safeParse({
      ...makeGym(),
      hasPlates: true,
      cableAttachments: ['Rope', 'Lat Bar'],
    });
    expect(gymOk.success).toBe(true);

    const slotOk = RoutineSlotSchema.safeParse({
      id: 'slot-1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: 3,
      setTargets: [
        { phase: 'warmup', targetWeightKg: 40, repsMin: 8, repsMax: 8 },
        { phase: 'work', targetWeightKg: 80, repsMin: 6, repsMax: 8 },
      ],
    });
    expect(slotOk.success).toBe(true);
  });
});
