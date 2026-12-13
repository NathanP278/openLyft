import type { EquipmentKind } from '@/types/exercise';

export const EQUIPMENT_LABELS: Record<EquipmentKind, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  cable: 'Cable',
  machine: 'Machine',
  bodyweight: 'Bodyweight',
  smith: 'Smith Machine',
  kettlebell: 'Kettlebell',
  'ez-bar': 'EZ Bar',
  'trap-bar': 'Trap Bar',
  band: 'Resistance Band',
  sled: 'Sled',
  cardio: 'Cardio',
  other: 'Other',
};

export function formatEquipment(eq: EquipmentKind): string {
  return EQUIPMENT_LABELS[eq] ?? eq.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Returns true when an exercise normally expects an external load (barbell, dumbbell,
 * cable, machine, etc.), so null/zero weights should never be labeled as "BW" / "Bodyweight"
 * or receive nonsensical `0 kg` progression prescriptions.
 */
export function isWeightedEquipment(equipment?: EquipmentKind | null): boolean {
  if (!equipment) return false;
  return (
    equipment !== 'bodyweight' &&
    equipment !== 'band' &&
    equipment !== 'cardio' &&
    equipment !== 'other'
  );
}
