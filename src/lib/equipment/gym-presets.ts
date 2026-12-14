import type { EquipmentKind } from '@/types/exercise';

export type GymPresetId = 'commercial' | 'home-garage' | 'dumbbells-only' | 'bodyweight-only';

export interface GymEquipmentPreset {
  id: GymPresetId;
  label: string;
  description: string;
  availableEquipment: Partial<Record<EquipmentKind, boolean>>;
  hasPlates: boolean;
  cableAttachments: string[];
}

export const ALL_GYM_EQUIPMENT_ITEMS: ReadonlyArray<{
  kind: EquipmentKind;
  label: string;
  group: 'bars' | 'free' | 'machines' | 'other';
}> = [
  { kind: 'barbell', label: 'Barbell', group: 'bars' },
  { kind: 'ez-bar', label: 'EZ-Bar', group: 'bars' },
  { kind: 'trap-bar', label: 'Trap Bar', group: 'bars' },
  { kind: 'smith', label: 'Smith Machine', group: 'bars' },
  { kind: 'dumbbell', label: 'Dumbbells', group: 'free' },
  { kind: 'kettlebell', label: 'Kettlebells', group: 'free' },
  { kind: 'cable', label: 'Cable Machine', group: 'machines' },
  { kind: 'machine', label: 'Machines', group: 'machines' },
  { kind: 'band', label: 'Resistance Bands', group: 'other' },
  { kind: 'bodyweight', label: 'Bodyweight', group: 'other' },
  { kind: 'sled', label: 'Sled / Prowler', group: 'other' },
  { kind: 'cardio', label: 'Cardio', group: 'other' },
  { kind: 'other', label: 'Other', group: 'other' },
];

export const DEFAULT_CABLE_ATTACHMENTS = [
  'Rope',
  'Lat Bar',
  'V-Bar',
  'Single Handle',
  'Straight Bar',
  'Ankle Strap',
] as const;

export const GYM_EQUIPMENT_PRESETS: Record<GymPresetId, GymEquipmentPreset> = {
  commercial: {
    id: 'commercial',
    label: 'Commercial Gym',
    description: 'Full access to bars, plates, dumbbells, cables, machines & cardio.',
    availableEquipment: {
      barbell: true,
      'ez-bar': true,
      'trap-bar': true,
      smith: true,
      dumbbell: true,
      kettlebell: true,
      cable: true,
      machine: true,
      band: true,
      bodyweight: true,
      sled: true,
      cardio: true,
      other: true,
    },
    hasPlates: true,
    cableAttachments: ['Rope', 'Lat Bar', 'V-Bar', 'Single Handle', 'Straight Bar'],
  },
  'home-garage': {
    id: 'home-garage',
    label: 'Home Garage',
    description: 'Barbell, plates, rack, dumbbells, kettlebells, bands & bodyweight.',
    availableEquipment: {
      barbell: true,
      'ez-bar': false,
      'trap-bar': false,
      smith: false,
      dumbbell: true,
      kettlebell: true,
      cable: false,
      machine: false,
      band: true,
      bodyweight: true,
      sled: false,
      cardio: false,
      other: false,
    },
    hasPlates: true,
    cableAttachments: [],
  },
  'dumbbells-only': {
    id: 'dumbbells-only',
    label: 'Dumbbells & Bench',
    description: 'Dumbbells, resistance bands, and bodyweight exercises.',
    availableEquipment: {
      barbell: false,
      'ez-bar': false,
      'trap-bar': false,
      smith: false,
      dumbbell: true,
      kettlebell: false,
      cable: false,
      machine: false,
      band: true,
      bodyweight: true,
      sled: false,
      cardio: false,
      other: false,
    },
    hasPlates: false,
    cableAttachments: [],
  },
  'bodyweight-only': {
    id: 'bodyweight-only',
    label: 'Bodyweight Only',
    description: 'Calisthenics and band-assisted training anywhere.',
    availableEquipment: {
      barbell: false,
      'ez-bar': false,
      'trap-bar': false,
      smith: false,
      dumbbell: false,
      kettlebell: false,
      cable: false,
      machine: false,
      band: true,
      bodyweight: true,
      sled: false,
      cardio: false,
      other: false,
    },
    hasPlates: false,
    cableAttachments: [],
  },
};
