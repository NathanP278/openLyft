import type { CatalogExercise, EquipmentKind, GymProfile } from '@/types/exercise';

export function hasConfiguredGymEquipment(gym: GymProfile | null | undefined): boolean {
  if (!gym?.availableEquipment) return false;
  return Object.keys(gym.availableEquipment).length > 0;
}

export function isExerciseAvailableInGym(
  exercise: Pick<CatalogExercise, 'equipment'>,
  gym: GymProfile | null | undefined,
): boolean {
  if (!hasConfiguredGymEquipment(gym)) return true;
  const map = gym!.availableEquipment!;
  const explicit = map[exercise.equipment];
  if (explicit === undefined) {
    return exercise.equipment === 'bodyweight';
  }
  return explicit;
}

export function countEnabledGymEquipment(gym: GymProfile): number {
  if (!gym.availableEquipment) return 0;
  return (Object.entries(gym.availableEquipment) as Array<[EquipmentKind, boolean | undefined]>).filter(
    ([, enabled]) => enabled === true,
  ).length;
}

export function summarizeGymEquipment(gym: GymProfile): string {
  const unitLabel = gym.plateUnit.toUpperCase();
  if (!hasConfiguredGymEquipment(gym)) {
    return `All equipment · ${unitLabel}`;
  }
  const count = countEnabledGymEquipment(gym);
  if (count === 0) {
    return `No equipment · ${unitLabel}`;
  }
  return `${count} equipment ${count === 1 ? 'type' : 'types'} · ${unitLabel}`;
}
