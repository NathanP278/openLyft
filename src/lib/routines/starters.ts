import { db, generateId } from '@/lib/db/openlift-db';
import { ensureDefaultSettings } from '@/lib/settings/modules';
import type { GoalPresetId, ScheduleMode, WeekdayKey } from '@/types/settings';
import type { Routine, RoutineFolder, RoutineSlot } from '@/types/workout';

export interface StarterSlotTemplate {
  exerciseId: string;
  nameSnapshot: string;
  sets: number;
  warmupSets?: number;
  repsMin?: number;
  repsMax?: number;
  targetDurationSec?: number;
  restSec?: number;
  note?: string;
}

export interface StarterRoutineTemplate {
  name: string;
  note?: string;
  slots: StarterSlotTemplate[];
}

export interface StarterProgram {
  id: string;
  name: string;
  tagline: string;
  description: string;
  goalPreset: GoalPresetId;
  scheduleMode: ScheduleMode;
  daysPerWeek: number;
  routines: StarterRoutineTemplate[];
  weeklySlots?: Partial<Record<WeekdayKey, number>>;
}

export interface CalisthenicsLadderStep {
  step: number;
  exerciseId: string;
  name: string;
  targetReps?: number;
  targetHoldSec?: number;
}

export interface CalisthenicsLadder {
  id: string;
  name: string;
  category: 'push' | 'pull' | 'legs' | 'skill';
  steps: CalisthenicsLadderStep[];
}

const s = (
  exerciseId: string,
  nameSnapshot: string,
  sets: number,
  repsMin?: number,
  repsMax?: number,
  opts?: { warmupSets?: number; restSec?: number; targetDurationSec?: number; note?: string },
): StarterSlotTemplate => ({
  exerciseId,
  nameSnapshot,
  sets,
  repsMin,
  repsMax,
  ...opts,
});

export const STARTER_PROGRAMS: readonly StarterProgram[] = [
  {
    id: 'full-body-3d',
    name: 'Full Body 3-Day',
    tagline: 'Balanced A/B rotation · 3 days/week',
    description: 'Alternating full-body compound sessions built for consistency and steady progression.',
    goalPreset: 'general',
    scheduleMode: 'rotation',
    daysPerWeek: 3,
    routines: [
      {
        name: 'Full Body A',
        slots: [
          s('barbell-full-squat', 'Barbell Full Squat', 3, 6, 8, { warmupSets: 2, restSec: 150 }),
          s('barbell-bench-press', 'Barbell Bench Press', 3, 6, 8, { warmupSets: 2, restSec: 120 }),
          s('barbell-bent-over-row', 'Barbell Bent Over Row', 3, 8, 10, { warmupSets: 1, restSec: 120 }),
          s('dumbbell-lateral-raise', 'Dumbbell Lateral Raise', 3, 12, 15, { restSec: 60 }),
          s('plank', 'Plank', 3, undefined, undefined, { targetDurationSec: 45, restSec: 60 }),
        ],
      },
      {
        name: 'Full Body B',
        slots: [
          s('barbell-romanian-deadlift', 'Barbell Romanian Deadlift', 3, 8, 10, { warmupSets: 2, restSec: 150 }),
          s('barbell-seated-overhead-press', 'Barbell Seated Overhead Press', 3, 6, 8, { warmupSets: 1, restSec: 120 }),
          s('cable-lat-pulldown-full-range-of-motion', 'Cable Lat Pulldown', 3, 8, 12, { restSec: 90 }),
          s('bulgarian-split-squat', 'Bulgarian Split Squat', 3, 8, 10, { restSec: 90 }),
          s('dumbbell-biceps-curl', 'Dumbbell Biceps Curl', 2, 10, 14, { restSec: 60 }),
        ],
      },
    ],
  },
  {
    id: 'upper-lower-4d',
    name: 'Upper / Lower 4-Day',
    tagline: 'Hypertrophy & strength split · 4 days/week',
    description: 'Classic 4-day split hitting every major muscle twice per week with balanced volume.',
    goalPreset: 'hypertrophy',
    scheduleMode: 'rotation',
    daysPerWeek: 4,
    routines: [
      {
        name: 'Upper A',
        slots: [
          s('barbell-bench-press', 'Barbell Bench Press', 3, 6, 8, { warmupSets: 2, restSec: 150 }),
          s('barbell-bent-over-row', 'Barbell Bent Over Row', 3, 6, 8, { warmupSets: 1, restSec: 120 }),
          s('seated-dumbbell-shoulder-press', 'Seated Dumbbell Shoulder Press', 3, 8, 10, { restSec: 90 }),
          s('cable-lat-pulldown-full-range-of-motion', 'Cable Lat Pulldown', 3, 10, 12, { restSec: 90 }),
          s('bayesian-cable-curl', 'Bayesian Cable Curl', 3, 10, 14, { restSec: 60 }),
          s('rope-tricep-pushdown', 'Rope Tricep Pushdown', 3, 10, 14, { restSec: 60 }),
        ],
      },
      {
        name: 'Lower A',
        slots: [
          s('barbell-high-bar-squat', 'Barbell High Bar Squat', 3, 6, 8, { warmupSets: 2, restSec: 180 }),
          s('barbell-romanian-deadlift', 'Barbell Romanian Deadlift', 3, 8, 10, { warmupSets: 1, restSec: 150 }),
          s('leg-press', 'Leg Press', 3, 10, 12, { restSec: 120 }),
          s('seated-leg-curl', 'Seated Leg Curl', 3, 10, 14, { restSec: 75 }),
          s('barbell-standing-calf-raise', 'Barbell Standing Calf Raise', 4, 12, 16, { restSec: 60 }),
        ],
      },
      {
        name: 'Upper B',
        slots: [
          s('dumbbell-incline-bench-press', 'Dumbbell Incline Bench Press', 3, 8, 10, { warmupSets: 1, restSec: 120 }),
          s('pull-up', 'Pull-up', 3, 6, 10, { restSec: 120 }),
          s('cable-low-seated-row', 'Cable Low Seated Row', 3, 10, 12, { restSec: 90 }),
          s('cable-lateral-raise', 'Cable Lateral Raise', 4, 12, 16, { restSec: 60 }),
          s('face-pull', 'Face Pull', 3, 12, 16, { restSec: 60 }),
          s('dumbbell-hammer-curl', 'Dumbbell Hammer Curl', 3, 10, 12, { restSec: 60 }),
        ],
      },
      {
        name: 'Lower B',
        slots: [
          s('barbell-deadlift', 'Barbell Deadlift', 3, 5, 6, { warmupSets: 2, restSec: 180 }),
          s('bulgarian-split-squat', 'Bulgarian Split Squat', 3, 8, 10, { restSec: 90 }),
          s('leg-extension', 'Leg Extension', 3, 12, 15, { restSec: 75 }),
          s('lying-leg-curl', 'Lying Leg Curl', 3, 10, 12, { restSec: 75 }),
          s('hanging-leg-raise', 'Hanging Leg Raise', 3, 10, 15, { restSec: 60 }),
        ],
      },
    ],
  },
  {
    id: 'ppl-6d',
    name: 'Push / Pull / Legs',
    tagline: '3 or 6 days/week rotation',
    description: 'High-focus movement-pattern split that scales seamlessly from 3 to 6 sessions per week.',
    goalPreset: 'hypertrophy',
    scheduleMode: 'rotation',
    daysPerWeek: 6,
    routines: [
      {
        name: 'Push',
        slots: [
          s('barbell-bench-press', 'Barbell Bench Press', 4, 6, 8, { warmupSets: 2, restSec: 150 }),
          s('dumbbell-incline-bench-press', 'Dumbbell Incline Bench Press', 3, 8, 10, { restSec: 120 }),
          s('seated-dumbbell-shoulder-press', 'Seated Dumbbell Shoulder Press', 3, 8, 12, { restSec: 90 }),
          s('dumbbell-lateral-raise', 'Dumbbell Lateral Raise', 4, 12, 16, { restSec: 60 }),
          s('flat-bench-cable-fly', 'Flat Bench Cable Fly', 3, 12, 15, { restSec: 60 }),
          s('rope-tricep-pushdown', 'Rope Tricep Pushdown', 3, 10, 14, { restSec: 60 }),
        ],
      },
      {
        name: 'Pull',
        slots: [
          s('pull-up', 'Pull-up', 3, 6, 10, { warmupSets: 1, restSec: 120 }),
          s('barbell-bent-over-row', 'Barbell Bent Over Row', 4, 6, 8, { warmupSets: 1, restSec: 120 }),
          s('cable-low-seated-row', 'Cable Low Seated Row', 3, 10, 12, { restSec: 90 }),
          s('face-pull', 'Face Pull', 3, 12, 16, { restSec: 60 }),
          s('bayesian-cable-curl', 'Bayesian Cable Curl', 3, 10, 14, { restSec: 60 }),
          s('dumbbell-hammer-curl', 'Dumbbell Hammer Curl', 3, 10, 12, { restSec: 60 }),
        ],
      },
      {
        name: 'Legs',
        slots: [
          s('barbell-high-bar-squat', 'Barbell High Bar Squat', 4, 6, 8, { warmupSets: 2, restSec: 180 }),
          s('barbell-romanian-deadlift', 'Barbell Romanian Deadlift', 3, 8, 10, { warmupSets: 1, restSec: 150 }),
          s('leg-press', 'Leg Press', 3, 10, 12, { restSec: 120 }),
          s('seated-leg-curl', 'Seated Leg Curl', 3, 10, 14, { restSec: 75 }),
          s('leg-extension', 'Leg Extension', 3, 12, 15, { restSec: 75 }),
          s('barbell-standing-calf-raise', 'Barbell Standing Calf Raise', 4, 12, 16, { restSec: 60 }),
        ],
      },
    ],
  },
  {
    id: 'stronglifts-5x5',
    name: 'StrongLifts 5×5',
    tagline: 'Linear barbell strength · 3 days/week',
    description: 'Simple alternating A/B barbell progression built around 5×5 compounds.',
    goalPreset: 'powerlifting',
    scheduleMode: 'rotation',
    daysPerWeek: 3,
    routines: [
      {
        name: '5×5 Workout A',
        slots: [
          s('barbell-low-bar-squat', 'Barbell Low Bar Squat', 5, 5, 5, { warmupSets: 3, restSec: 180 }),
          s('barbell-bench-press', 'Barbell Bench Press', 5, 5, 5, { warmupSets: 2, restSec: 180 }),
          s('barbell-pendlay-row', 'Barbell Pendlay Row', 5, 5, 5, { warmupSets: 2, restSec: 150 }),
        ],
      },
      {
        name: '5×5 Workout B',
        slots: [
          s('barbell-low-bar-squat', 'Barbell Low Bar Squat', 5, 5, 5, { warmupSets: 3, restSec: 180 }),
          s('barbell-standing-wide-military-press', 'Barbell Military Press', 5, 5, 5, { warmupSets: 2, restSec: 180 }),
          s('barbell-deadlift', 'Barbell Deadlift', 1, 5, 5, { warmupSets: 3, restSec: 210 }),
        ],
      },
    ],
  },
  {
    id: '531-wave',
    name: '5/3/1 Wave',
    tagline: '4-day percentage-based strength wave',
    description: 'Main %TM lift + Boring But Big supplemental work + targeted assistance.',
    goalPreset: 'powerlifting',
    scheduleMode: 'rotation',
    daysPerWeek: 4,
    routines: [
      {
        name: '5/3/1 Squat',
        slots: [
          s('barbell-low-bar-squat', 'Barbell Low Bar Squat', 3, 5, 5, { warmupSets: 3, restSec: 210, note: '5/3/1 wave main sets' }),
          s('barbell-front-squat', 'Barbell Front Squat', 3, 8, 10, { restSec: 120 }),
          s('seated-leg-curl', 'Seated Leg Curl', 4, 10, 12, { restSec: 75 }),
          s('hanging-leg-raise', 'Hanging Leg Raise', 4, 10, 15, { restSec: 60 }),
        ],
      },
      {
        name: '5/3/1 Bench',
        slots: [
          s('barbell-bench-press', 'Barbell Bench Press', 3, 5, 5, { warmupSets: 3, restSec: 180, note: '5/3/1 wave main sets' }),
          s('barbell-close-grip-bench-press', 'Barbell Close-Grip Bench Press', 3, 8, 10, { restSec: 120 }),
          s('barbell-bent-over-row', 'Barbell Bent Over Row', 4, 8, 10, { restSec: 120 }),
          s('face-pull', 'Face Pull', 4, 15, 20, { restSec: 60 }),
        ],
      },
      {
        name: '5/3/1 Deadlift',
        slots: [
          s('barbell-deadlift', 'Barbell Deadlift', 3, 5, 5, { warmupSets: 3, restSec: 240, note: '5/3/1 wave main sets' }),
          s('barbell-romanian-deadlift', 'Barbell Romanian Deadlift', 3, 8, 10, { restSec: 120 }),
          s('bulgarian-split-squat', 'Bulgarian Split Squat', 3, 8, 10, { restSec: 90 }),
          s('plank', 'Plank', 3, undefined, undefined, { targetDurationSec: 60, restSec: 60 }),
        ],
      },
      {
        name: '5/3/1 Press',
        slots: [
          s('barbell-standing-wide-military-press', 'Barbell Military Press', 3, 5, 5, { warmupSets: 3, restSec: 180, note: '5/3/1 wave main sets' }),
          s('chest-dip', 'Chest Dip', 4, 8, 12, { restSec: 90 }),
          s('chin-up', 'Chin-up', 4, 6, 10, { restSec: 120 }),
          s('barbell-lying-triceps-extension', 'Barbell Lying Triceps Extension', 3, 10, 12, { restSec: 75 }),
        ],
      },
    ],
  },
  {
    id: 'calisthenics-l1-l5',
    name: 'Calisthenics Levels 1–5',
    tagline: 'Progressive bodyweight mastery · 5 levels',
    description: 'Zero-gym-required skill & strength path climbing from foundations to pistols, muscle-ups, and handstands.',
    goalPreset: 'calisthenics',
    scheduleMode: 'rotation',
    daysPerWeek: 3,
    routines: [
      {
        name: 'Level 1 — Foundations',
        slots: [
          s('incline-push-up', 'Incline Push-up', 3, 8, 12, { restSec: 90 }),
          s('incline-row', 'Incline Row', 3, 8, 12, { restSec: 90 }),
          s('bodyweight-squat', 'Bodyweight Squat', 3, 12, 15, { restSec: 90 }),
          s('bodyweight-romanian-deadlift', 'Bodyweight Romanian Deadlift', 3, 10, 12, { restSec: 75 }),
          s('plank', 'Plank', 3, undefined, undefined, { targetDurationSec: 30, restSec: 60 }),
        ],
      },
      {
        name: 'Level 2 — Core Basics',
        slots: [
          s('push-up', 'Push-up', 3, 8, 12, { restSec: 90 }),
          s('scapular-pull-up', 'Scapular Pull-up', 3, 8, 12, { restSec: 90 }),
          s('negative-dip', 'Negative Dip', 3, 5, 8, { restSec: 120 }),
          s('split-squats', 'Split Squats', 3, 10, 12, { restSec: 90 }),
          s('hollow-body-hold', 'Hollow Body Hold', 3, undefined, undefined, { targetDurationSec: 30, restSec: 60 }),
        ],
      },
      {
        name: 'Level 3 — Intermediate Strength',
        slots: [
          s('pull-up', 'Pull-up', 4, 5, 8, { restSec: 120 }),
          s('chest-dip', 'Chest Dip', 4, 6, 10, { restSec: 120 }),
          s('bulgarian-split-squat', 'Bulgarian Split Squat', 3, 8, 12, { restSec: 90 }),
          s('banded-nordic-curl-negative', 'Banded Nordic Curl Negative', 3, 5, 8, { restSec: 120 }),
          s('wall-handstand-hold', 'Wall Handstand Hold', 3, undefined, undefined, { targetDurationSec: 30, restSec: 90 }),
        ],
      },
      {
        name: 'Level 4 — Unilateral & Skills',
        slots: [
          s('archer-push-up', 'Archer Push Up', 4, 5, 8, { restSec: 120 }),
          s('weighted-pull-up', 'Weighted Pull-up', 4, 5, 8, { restSec: 150 }),
          s('assisted-pistol-squat', 'Assisted Pistol Squat', 3, 5, 8, { restSec: 120 }),
          s('tuck-front-lever', 'Tuck Front Lever', 4, undefined, undefined, { targetDurationSec: 15, restSec: 120 }),
          s('wall-handstand-push-up', 'Wall Handstand Push-up', 3, 4, 8, { restSec: 150 }),
        ],
      },
      {
        name: 'Level 5 — Mastery',
        slots: [
          s('bar-muscle-up', 'Bar Muscle-up', 4, 3, 5, { restSec: 180 }),
          s('handstand-push-up', 'Handstand Push-up', 4, 4, 6, { restSec: 180 }),
          s('pistol-squat', 'Pistol Squat', 4, 5, 8, { restSec: 120 }),
          s('nordic-curl', 'Nordic Curl', 3, 5, 8, { restSec: 150 }),
          s('adv-tuck-planche', 'Adv. Tuck Planche', 4, undefined, undefined, { targetDurationSec: 12, restSec: 150 }),
        ],
      },
    ],
  },
];

export const CALISTHENICS_LADDERS: readonly CalisthenicsLadder[] = [
  {
    id: 'push-up',
    name: 'Push-up Ladder',
    category: 'push',
    steps: [
      { step: 1, exerciseId: 'wall-push-up', name: 'Wall Push-up', targetReps: 15 },
      { step: 2, exerciseId: 'incline-push-up', name: 'Incline Push-up', targetReps: 12 },
      { step: 3, exerciseId: 'knee-push-up', name: 'Knee Push-up', targetReps: 12 },
      { step: 4, exerciseId: 'negative-push-up', name: 'Negative Push-up', targetReps: 8 },
      { step: 5, exerciseId: 'push-up', name: 'Push-up', targetReps: 15 },
      { step: 6, exerciseId: 'wide-push-up', name: 'Wide Push-up', targetReps: 12 },
      { step: 7, exerciseId: 'close-grip-push-up', name: 'Close-grip Push-up', targetReps: 12 },
      { step: 8, exerciseId: 'decline-push-up', name: 'Decline Push-up', targetReps: 12 },
      { step: 9, exerciseId: 'archer-push-up', name: 'Archer Push Up', targetReps: 8 },
      { step: 10, exerciseId: 'pseudo-planche-push-up', name: 'Pseudo Planche Push-up', targetReps: 8 },
      { step: 11, exerciseId: 'one-arm-push-up', name: 'One-Arm Push-up', targetReps: 5 },
    ],
  },
  {
    id: 'pull-up',
    name: 'Pull-up Ladder',
    category: 'pull',
    steps: [
      { step: 1, exerciseId: 'scapular-pull-up', name: 'Scapular Pull-up', targetReps: 12 },
      { step: 2, exerciseId: 'negative-pull-up', name: 'Negative Pull-up', targetReps: 8 },
      { step: 3, exerciseId: 'pull-up', name: 'Pull-up', targetReps: 10 },
      { step: 4, exerciseId: 'weighted-pull-up', name: 'Weighted Pull-up', targetReps: 8 },
    ],
  },
  {
    id: 'dip',
    name: 'Dip Ladder',
    category: 'push',
    steps: [
      { step: 1, exerciseId: 'negative-dip', name: 'Negative Dip', targetReps: 8 },
      { step: 2, exerciseId: 'chest-dip', name: 'Chest Dip', targetReps: 12 },
      { step: 3, exerciseId: 'weighted-tricep-dips', name: 'Weighted Tricep Dips', targetReps: 8 },
    ],
  },
  {
    id: 'inverted-row',
    name: 'Inverted Row Ladder',
    category: 'pull',
    steps: [
      { step: 1, exerciseId: 'vertical-row', name: 'Vertical Row', targetReps: 15 },
      { step: 2, exerciseId: 'incline-row', name: 'Incline Row', targetReps: 12 },
      { step: 3, exerciseId: 'bench-pull-ups', name: 'Bench Pull-ups', targetReps: 12 },
      { step: 4, exerciseId: 'wide-row', name: 'Wide Row', targetReps: 10 },
      { step: 5, exerciseId: 'weighted-inverted-row', name: 'Weighted Inverted Row', targetReps: 8 },
    ],
  },
  {
    id: 'pistol-squat',
    name: 'Pistol Squat Ladder',
    category: 'legs',
    steps: [
      { step: 1, exerciseId: 'narrow-stance-squat', name: 'Narrow Stance Squat', targetReps: 15 },
      { step: 2, exerciseId: 'deep-squat', name: 'Deep Squat', targetReps: 15 },
      { step: 3, exerciseId: 'cossack-squat', name: 'Cossack Squat', targetReps: 10 },
      { step: 4, exerciseId: 'single-leg-box-squat', name: 'Single-Leg Box Squat', targetReps: 10 },
      { step: 5, exerciseId: 'eccentric-pistol-squat', name: 'Eccentric Pistol Squat', targetReps: 8 },
      { step: 6, exerciseId: 'assisted-pistol-squat', name: 'Assisted Pistol Squat', targetReps: 8 },
      { step: 7, exerciseId: 'pistol-squat', name: 'Pistol Squat', targetReps: 8 },
    ],
  },
  {
    id: 'nordic-curl',
    name: 'Nordic Curl Ladder',
    category: 'legs',
    steps: [
      { step: 1, exerciseId: 'bodyweight-romanian-deadlift', name: 'Bodyweight Romanian Deadlift', targetReps: 15 },
      { step: 2, exerciseId: 'bodyweight-single-leg-deadlift', name: 'Bodyweight Single-Leg Deadlift', targetReps: 12 },
      { step: 3, exerciseId: 'banded-nordic-curl-negative', name: 'Banded Nordic Curl Negative', targetReps: 8 },
      { step: 4, exerciseId: 'banded-nordic-curl', name: 'Banded Nordic Curl', targetReps: 8 },
      { step: 5, exerciseId: 'nordic-curl', name: 'Nordic Curl', targetReps: 6 },
    ],
  },
  {
    id: 'handstand',
    name: 'Handstand & HSPU Ladder',
    category: 'skill',
    steps: [
      { step: 1, exerciseId: 'wall-handstand-hold', name: 'Wall Handstand Hold', targetHoldSec: 45 },
      { step: 2, exerciseId: 'freestanding-handstand-hold', name: 'Freestanding Handstand Hold', targetHoldSec: 20 },
      { step: 3, exerciseId: 'wall-handstand-push-up', name: 'Wall Handstand Push-up', targetReps: 8 },
      { step: 4, exerciseId: 'handstand-push-up', name: 'Handstand Push-up', targetReps: 5 },
    ],
  },
  {
    id: 'muscle-up',
    name: 'Muscle-up Ladder',
    category: 'skill',
    steps: [
      { step: 1, exerciseId: 'explosive-high-pull-up', name: 'Explosive High Pull-up', targetReps: 8 },
      { step: 2, exerciseId: 'band-assisted-muscle-up', name: 'Band-Assisted Muscle-up', targetReps: 5 },
      { step: 3, exerciseId: 'bar-muscle-up', name: 'Bar Muscle-up', targetReps: 5 },
      { step: 4, exerciseId: 'ring-muscle-up', name: 'Ring Muscle-Up', targetReps: 5 },
    ],
  },
  {
    id: 'front-lever',
    name: 'Front Lever Ladder',
    category: 'skill',
    steps: [
      { step: 1, exerciseId: 'tuck-front-lever', name: 'Tuck Front Lever', targetHoldSec: 20 },
      { step: 2, exerciseId: 'adv-tuck-front-lever', name: 'Adv. Tuck Front Lever', targetHoldSec: 15 },
      { step: 3, exerciseId: 'one-leg-front-lever', name: 'One-Leg Front Lever', targetHoldSec: 12 },
      { step: 4, exerciseId: 'straddle-front-lever', name: 'Straddle Front Lever', targetHoldSec: 10 },
      { step: 5, exerciseId: 'full-front-lever', name: 'Full Front Lever', targetHoldSec: 8 },
    ],
  },
  {
    id: 'planche',
    name: 'Planche Ladder',
    category: 'skill',
    steps: [
      { step: 1, exerciseId: 'planche-lean', name: 'Planche Lean', targetHoldSec: 30 },
      { step: 2, exerciseId: 'frog-stand', name: 'Frog Stand', targetHoldSec: 30 },
      { step: 3, exerciseId: 'tuck-planche', name: 'Tuck Planche', targetHoldSec: 20 },
      { step: 4, exerciseId: 'adv-tuck-planche', name: 'Adv. Tuck Planche', targetHoldSec: 15 },
      { step: 5, exerciseId: 'straddle-planche', name: 'Straddle Planche', targetHoldSec: 10 },
      { step: 6, exerciseId: 'full-planche', name: 'Full Planche', targetHoldSec: 8 },
    ],
  },
];

export async function installStarterProgram(programId: string): Promise<Routine[]> {
  const program = STARTER_PROGRAMS.find((p) => p.id === programId);
  if (!program) {
    throw new Error(`Unknown starter program: ${programId}`);
  }

  const now = Date.now();
  const folderId = generateId('fld');

  const routines: Routine[] = program.routines.map((tpl, idx) => {
    const slots: RoutineSlot[] = tpl.slots.map((slot) => ({
      id: generateId('slot'),
      exerciseId: slot.exerciseId,
      nameSnapshot: slot.nameSnapshot,
      sets: slot.sets,
      warmupSets: slot.warmupSets,
      repsMin: slot.repsMin ?? null,
      repsMax: slot.repsMax ?? null,
      targetDurationSec: slot.targetDurationSec ?? null,
      restSec: slot.restSec ?? null,
      note: slot.note ?? null,
    }));

    return {
      id: generateId('rtn'),
      name: tpl.name,
      folderId,
      order: idx,
      note: tpl.note ?? null,
      slots,
      createdAt: now,
      updatedAt: now,
    };
  });

  await db.transaction(
    'rw',
    [db.routineFolders, db.routines, db.userSettings],
    async () => {
      const existingFolders = await db.routineFolders.count();
      const folder: RoutineFolder = {
        id: folderId,
        name: program.name,
        order: existingFolders,
        collapsed: false,
        createdAt: now,
        updatedAt: now,
      };
      await db.routineFolders.put(folder);
      await db.routines.bulkPut(routines);

      const currentSettings = await ensureDefaultSettings();
      const nextWeeklyPlan: Partial<Record<WeekdayKey, string | null>> = {
        ...currentSettings.weeklyPlan,
      };
      if (program.weeklySlots) {
        for (const [day, routineIdx] of Object.entries(program.weeklySlots)) {
          if (typeof routineIdx === 'number' && routines[routineIdx]) {
            nextWeeklyPlan[day as WeekdayKey] = routines[routineIdx].id;
          }
        }
      }

      await db.userSettings.put({
        ...currentSettings,
        scheduleMode: program.scheduleMode,
        rotationIds: routines.map((r) => r.id),
        rotationIndex: 0,
        weeklyPlan: nextWeeklyPlan,
        updatedAt: now,
      });
    },
  );

  return routines;
}
