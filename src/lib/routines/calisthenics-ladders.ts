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
