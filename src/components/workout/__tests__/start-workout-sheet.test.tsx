import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { StartWorkoutSheet } from '@/components/workout/start-workout-sheet';
import { WorkoutLauncherProvider, useWorkoutLauncher } from '@/components/workout/workout-launcher-context';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { Routine, WorkoutSession } from '@/types/workout';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/',
}));

function makeEx(
  id: string,
  name: string,
  primaryMuscle: MuscleSlug,
  secondaryMuscles: MuscleSlug[] = [],
): CatalogExercise {
  return {
    id,
    name,
    aliases: [],
    instructions: [],
    primaryMuscle,
    secondaryMuscles,
    equipment: 'barbell',
  };
}

const TEST_CATALOG: CatalogExercise[] = [
  makeEx('barbell-full-squat', 'Barbell Full Squat', 'quadriceps', ['gluteal']),
  makeEx('leg-press', 'Leg Press', 'quadriceps', ['gluteal']),
  {
    ...makeEx('dumbbell-goblet-squat', 'Dumbbell Goblet Squat', 'quadriceps', ['gluteal']),
    equipment: 'dumbbell',
  },
  makeEx('barbell-rdl', 'Barbell Romanian Deadlift', 'hamstring', ['gluteal']),
  makeEx('barbell-bench-press', 'Barbell Bench Press', 'chest', ['triceps']),
  makeEx('barbell-bent-over-row', 'Barbell Bent Over Row', 'lats', ['biceps']),
  makeEx('standing-calf-raise', 'Standing Calf Raise', 'calves', []),
];

vi.mock('@/lib/exercises/catalog-client', () => ({
  loadExerciseCatalog: vi.fn(async () => TEST_CATALOG),
}));

const sampleRoutine: Routine = {
  id: 'rtn-full-a',
  name: 'Full Body A',
  order: 0,
  slots: [
    {
      id: 'slot-1',
      exerciseId: 'barbell-full-squat',
      nameSnapshot: 'Barbell Full Squat',
      sets: 3,
      repsMin: 6,
      repsMax: 8,
    },
  ],
  createdAt: 1_765_000_000_000,
  updatedAt: 1_765_000_000_000,
};

const sampleRecent: WorkoutSession = {
  id: 'wrk-recent-1',
  date: '2026-12-12',
  startedAt: 1_765_500_000_000,
  finishedAt: 1_765_503_600_000,
  durationSec: 3600,
  pausedSec: 0,
  name: 'Push Day',
  routineId: null,
  gymId: null,
  exercises: [
    {
      id: 'wex-r1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: [
        { id: 's-r1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
        { id: 's-r2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
      ],
    },
  ],
  createdAt: 1_765_503_600_000,
  updatedAt: 1_765_503_600_000,
};

function TestHarness({ mode = 'launcher' }: { mode?: 'launcher' | 'muscle-select' }) {
  const { openLauncher, openMusclePicker } = useWorkoutLauncher();
  return (
    <>
      <button type="button" onClick={() => (mode === 'launcher' ? openLauncher() : openMusclePicker())}>
        Trigger
      </button>
      <StartWorkoutSheet />
    </>
  );
}

describe('<StartWorkoutSheet />', () => {
  beforeEach(async () => {
    mockPush.mockReset();
    await db.activeWorkout.clear();
    await db.routines.clear();
    await db.workouts.clear();
    await db.routines.put(sampleRoutine);
    await db.workouts.put(sampleRecent);
  });

  it('lists My Routines before Recent Workouts and copies a recent workout unchecked without mutating history', async () => {
    render(
      <WorkoutLauncherProvider>
        <TestHarness />
      </WorkoutLauncherProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));

    const dialog = await screen.findByRole('dialog', { name: /start workout/i });
    const routinesHeading = await within(dialog).findByText(/my routines/i);
    const recentHeading = await within(dialog).findByText(/recent workouts/i);
    expect(
      routinesHeading.compareDocumentPosition(recentHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: /copy push day/i }));

    await waitFor(async () => {
      const draft = await db.activeWorkout.get('current');
      expect(draft?.name).toBe('Push Day');
      expect(draft?.exercises[0].sets[0].done).toBe(false);
      expect(draft?.exercises[0].sets[0].weightKg).toBe(80);
    });
    expect(mockPush).toHaveBeenCalledWith('/workout');

    const storedOriginal = await db.workouts.get('wrk-recent-1');
    expect(storedOriginal?.exercises[0].sets[0].done).toBe(true);
  });

  it('shows Resume Active Workout banner and triggers conflict dialog when starting while a workout is active', async () => {
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: Date.now() - 60_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Live Session',
      routineId: null,
      gymId: null,
      exercises: [],
      updatedAt: Date.now(),
    });

    render(
      <WorkoutLauncherProvider>
        <TestHarness />
      </WorkoutLauncherProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));

    const dialog = await screen.findByRole('dialog', { name: /start workout/i });
    expect(await within(dialog).findByText(/resume active workout/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /start full body a/i }));

    const conflictDialog = await screen.findByRole('dialog', { name: /workout in progress/i });
    expect(conflictDialog).toBeInTheDocument();
    // Conflict dialog must NOT be nested inside StartWorkoutSheet's transformed panel
    expect(dialog.contains(conflictDialog)).toBe(false);

    // Pressing Escape dismisses ONLY the conflict dialog, keeping StartWorkoutSheet open
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /workout in progress/i })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: /start workout/i })).toBeInTheDocument();

    const stillLive = await db.activeWorkout.get('current');
    expect(stillLive?.name).toBe('Live Session');
  });

  it('allows unlimited muscles, muscle-by-muscle multi-select with dedup & Include secondary, and handles back-and-deselect cleanly', async () => {
    render(
      <WorkoutLauncherProvider>
        <TestHarness mode="muscle-select" />
      </WorkoutLauncherProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
    const dialog = await screen.findByRole('dialog', { name: /tap muscles to train/i });

    // Select 4 muscles (> 3 cap removed!)
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Quads' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hamstrings' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Glutes' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chest' }));

    expect(within(dialog).getByRole('button', { name: /clear all/i }).className).toContain('touch-target');
    expect(within(dialog).getByRole('button', { name: /choose exercises \(4\)/i })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole('button', { name: /choose exercises \(4\)/i }));

    // Step 2: starts on Quads; pick 2 exercises
    expect(await within(dialog).findByText('Barbell Full Squat')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /include secondary/i }).className).toContain('touch-target');
    expect(within(dialog).getByRole('button', { name: /auto-pick/i }).className).toContain('touch-target');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /barbell full squat/i }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /leg press/i }));

    // Move to Glutes tab and enable Include secondary -> Barbell Full Squat is already checked (no dup!)
    fireEvent.click(within(dialog).getByRole('tab', { name: /glutes/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /include secondary/i }));
    expect(within(dialog).getByRole('checkbox', { name: /barbell full squat/i })).toBeChecked();

    // Go back, remove Chest, return to exercises -> tab stays valid, picked exercises preserved
    fireEvent.click(within(dialog).getByRole('button', { name: /back to muscles/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /remove chest/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /choose exercises \(3\)/i }));

    // Move to Hamstrings and pick RDL
    fireEvent.click(within(dialog).getByRole('tab', { name: /hamstrings/i }));
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: /barbell romanian deadlift/i }));

    // Launch workout with 3 unique exercises
    fireEvent.click(within(dialog).getByRole('button', { name: /start workout \(3\)/i }));

    await waitFor(async () => {
      const draft = await db.activeWorkout.get('current');
      expect(draft?.exercises.map((e) => e.exerciseId)).toEqual([
        'barbell-full-squat',
        'leg-press',
        'barbell-rdl',
      ]);
    });
    expect(mockPush).toHaveBeenCalledWith('/workout');
  });

  it('respects active gym equipment filter when using Auto-pick in Tap-a-Muscle', async () => {
    await db.gymProfiles.put({
      id: 'gym-db-only',
      name: 'DB Studio',
      plateUnit: 'kg',
      platePairs: {},
      barDefaultsKg: { barbell: 20, ezBar: 10, trapBar: 25, smith: 15 },
      availableEquipment: { dumbbell: true, bodyweight: true },
      hasPlates: false,
      createdAt: 1,
      updatedAt: 1,
    });
    await db.userSettings.put({
      ...createDefaultUserSettings(1),
      activeGymId: 'gym-db-only',
      onboardingCompleted: true,
    });

    render(
      <WorkoutLauncherProvider>
        <TestHarness mode="muscle-select" />
      </WorkoutLauncherProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
    const dialog = await screen.findByRole('dialog', { name: /tap muscles to train/i });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Quads' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /choose exercises \(1\)/i }));

    await within(dialog).findByText('Dumbbell Goblet Squat');
    fireEvent.click(within(dialog).getByRole('button', { name: /auto-pick/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /start workout \(1\)/i }));

    await waitFor(async () => {
      const draft = await db.activeWorkout.get('current');
      expect(draft?.exercises.map((e) => e.exerciseId)).toEqual(['dumbbell-goblet-squat']);
    });

    await db.gymProfiles.clear();
    await db.userSettings.clear();
  });

  it('prunes orphaned selectedExercises when a muscle is deselected or cleared, applies modal-viewport-sheet, and shows elapsed time on Resume banner', async () => {
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: Date.now() - 125_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Live Bench',
      routineId: null,
      gymId: null,
      exercises: [],
      updatedAt: Date.now(),
    });

    const { unmount } = render(
      <WorkoutLauncherProvider>
        <TestHarness mode="launcher" />
      </WorkoutLauncherProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
    const launcherDialog = await screen.findByRole('dialog', { name: /start workout/i });
    expect(launcherDialog.querySelector('.modal-viewport-sheet')).not.toBeNull();
    expect(await within(launcherDialog).findByText(/Live Bench · 2:\d\d · 0 sets/i)).toBeInTheDocument();
    unmount();

    await db.activeWorkout.clear();

    render(
      <WorkoutLauncherProvider>
        <TestHarness mode="muscle-select" />
      </WorkoutLauncherProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
    const dialog = await screen.findByRole('dialog', { name: /tap muscles to train/i });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Quads' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chest' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /choose exercises \(2\)/i }));

    // Pick Barbell Full Squat (Quads) and Barbell Bench Press (Chest)
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: /barbell full squat/i }));
    fireEvent.click(within(dialog).getByRole('tab', { name: /chest/i }));
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: /barbell bench press/i }));
    expect(within(dialog).getByRole('button', { name: /start workout \(2\)/i })).toBeInTheDocument();

    // Go back and remove Chest -> Barbell Bench Press MUST be pruned!
    fireEvent.click(within(dialog).getByRole('button', { name: /back to muscles/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /remove chest/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /choose exercises \(1\)/i }));
    expect(within(dialog).getByRole('button', { name: /start workout \(1\)/i })).toBeInTheDocument();
  });
});
