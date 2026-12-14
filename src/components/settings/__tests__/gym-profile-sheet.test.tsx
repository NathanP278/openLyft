import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import { GymProfileSheet } from '@/components/settings/gym-profile-sheet';
import ExercisesPage from '@/app/exercises/page';
import { GYM_EQUIPMENT_PRESETS } from '@/lib/equipment/gym-presets';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import type { CatalogExercise, GymProfile } from '@/types/exercise';

const TEST_CATALOG: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    aliases: [],
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
  },
  {
    id: 'dumbbell-curl',
    name: 'Dumbbell Biceps Curl',
    aliases: [],
    instructions: [],
    primaryMuscle: 'biceps',
    secondaryMuscles: [],
    equipment: 'dumbbell',
  },
  {
    id: 'push-up',
    name: 'Push-up',
    aliases: [],
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'bodyweight',
  },
];

vi.mock('@/lib/exercises/catalog-client', () => ({
  loadExerciseCatalog: vi.fn(async () => TEST_CATALOG),
  loadExerciseArt: vi.fn(async () => null),
  peekExerciseArt: vi.fn(() => null),
}));

describe('<GymProfileSheet /> & ExercisesPage transparent gym filter', () => {
  beforeEach(async () => {
    await Promise.all([
      db.gymProfiles.clear(),
      db.userSettings.clear(),
      db.customExercises.clear(),
      db.exerciseConfigs.clear(),
      db.workouts.clear(),
    ]);
  });

  it('creates and edits equipment-first gym profiles, keeps plate math collapsed, and supports All Equipment reset', async () => {
    render(<GymProfileSheet open onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: /gym profiles/i });

    // Plate math is collapsed by default
    expect(within(dialog).queryByLabelText(/barbell weight/i)).not.toBeInTheDocument();

    // Pick Dumbbells & Bench preset
    fireEvent.click(within(dialog).getByRole('button', { name: /dumbbells & bench/i }));
    fireEvent.change(within(dialog).getByLabelText(/gym profile name/i), {
      target: { value: 'Home DB Corner' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /save gym profile/i }));

    await waitFor(async () => {
      const saved = await db.gymProfiles.toArray();
      expect(saved).toHaveLength(1);
      expect(saved[0].name).toBe('Home DB Corner');
      expect(saved[0].availableEquipment?.dumbbell).toBe(true);
      expect(saved[0].availableEquipment?.barbell).toBe(false);
      expect(saved[0].hasPlates).toBe(false);
    });

    // Edit the saved profile
    fireEvent.click(await within(dialog).findByRole('button', { name: /edit home db corner/i }));
    const nameInput = within(dialog).getByLabelText(/gym profile name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Home DB Corner');
    fireEvent.change(nameInput, { target: { value: 'Home Garage Plus' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^barbell$/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /update gym profile/i }));

    await waitFor(async () => {
      const saved = await db.gymProfiles.toArray();
      expect(saved[0].name).toBe('Home Garage Plus');
      expect(saved[0].availableEquipment?.barbell).toBe(true);
    });

    // Clear active gym via All Equipment option
    fireEvent.click(within(dialog).getByRole('button', { name: /all equipment/i }));
    await waitFor(async () => {
      const settings = await db.userSettings.get('active');
      expect(settings?.activeGymId).toBeNull();
    });
  });

  it('filters ExercisesPage by active gym with explicit banner and 1-tap Show all override', async () => {
    const dbGym: GymProfile = {
      id: 'gym-db',
      name: 'Dumbbells Only',
      plateUnit: 'kg',
      platePairs: {},
      barDefaultsKg: { barbell: 20, ezBar: 10, trapBar: 25, smith: 15 },
      availableEquipment: GYM_EQUIPMENT_PRESETS['dumbbells-only'].availableEquipment,
      hasPlates: false,
      createdAt: 1000,
      updatedAt: 1000,
    };
    await db.gymProfiles.put(dbGym);
    await db.userSettings.put({
      ...createDefaultUserSettings(1000),
      activeGymId: dbGym.id,
      onboardingCompleted: true,
    });

    render(<ExercisesPage />);

    expect(await screen.findByText(/filtered by/i)).toBeInTheDocument();
    expect(screen.getByText('Dumbbell Biceps Curl')).toBeInTheDocument();
    expect(screen.queryByText('Barbell Bench Press')).not.toBeInTheDocument();

    // 1-tap Show all reveals Barbell Bench Press
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(await screen.findByText('Barbell Bench Press')).toBeInTheDocument();
  });

  it('resets stale form state when GymProfileSheet closes mid-edit and reopens', async () => {
    const { rerender } = render(<GymProfileSheet open onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: /gym profiles/i });
    fireEvent.change(within(dialog).getByLabelText(/gym profile name/i), {
      target: { value: 'Unsaved Draft Gym' },
    });

    rerender(<GymProfileSheet open={false} onClose={vi.fn()} />);
    rerender(<GymProfileSheet open onClose={vi.fn()} />);

    const reopened = screen.getByRole('dialog', { name: /gym profiles/i });
    const nameInput = within(reopened).getByLabelText(/gym profile name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('');
  });
});
