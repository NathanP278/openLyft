import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkoutStage } from '@/components/workout/workout-stage';
import { PocketLock } from '@/components/workout/pocket-lock';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { cacheDb, db } from '@/lib/db/openlift-db';
import { TrainingDaySchema, WorkoutSessionSchema } from '@/lib/db/backup';
import type { ActiveWorkoutDraft, WorkoutSession } from '@/types/workout';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/workout',
}));

describe('WorkoutStage & PocketLock integration', () => {
  beforeEach(async () => {
    mockPush.mockReset();
    useTimerStore.getState().skipTimer();
    await db.activeWorkout.clear();
    await db.workouts.clear();
    await db.trainingDays.clear();
    await db.routines.clear();
    await db.userSettings.clear();
    await cacheDb.exercises.clear();

    await cacheDb.exercises.put({
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    });

    const prevWorkout: WorkoutSession = {
      id: 'wrk_prev',
      date: '2026-12-08',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1800,
      pausedSec: 0,
      name: 'Push Day',
      exercises: [
        {
          id: 'wex_prev',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'ps1', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
            { id: 'ps2', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
          ],
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    };
    await db.workouts.put(prevWorkout);

    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: Date.now() - 120_000,
      pausedSec: 0,
      name: 'Push Day',
      exercises: [
        {
          id: 'wex_1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: null, done: false, restSecOverride: 90 },
            { id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: null, done: false, restSecOverride: 90 },
          ],
        },
      ],
      updatedAt: Date.now(),
    };
    await db.activeWorkout.put(draft);
  });

  it('copies PREV values, auto-collapses completed exercise, starts rest timer, and saves session + trainingDays on finish', async () => {
    render(<WorkoutStage />);

    // Wait for draft & previous history to hydrate
    const prevBtn = await screen.findByRole('button', {
      name: /copy previous 82\.5 kg × 8 for set 1/i,
    });
    fireEvent.click(prevBtn);

    // Check set 1 and set 2
    const checkSet1 = await screen.findByRole('button', { name: /complete set 1/i });
    fireEvent.click(checkSet1);

    await waitFor(() => {
      expect(useTimerStore.getState().mode).toBe('rest');
    });

    const checkSet2 = await screen.findByRole('button', { name: /complete set 2/i });
    fireEvent.click(checkSet2);

    // Exercise 1 should auto-collapse into a 1-line summary pill
    await waitFor(() => {
      const card = screen.getByTestId('exercise-card-wex_1');
      expect(card.getAttribute('data-collapsed')).toBe('true');
    });

    // Open Finish sheet and save
    fireEvent.click(screen.getByRole('button', { name: /^finish$/i }));
    const confirmFinish = await screen.findByRole('button', {
      name: /finish & save workout/i,
    });
    fireEvent.click(confirmFinish);

    await waitFor(async () => {
      expect(await db.activeWorkout.get('current')).toBeUndefined();
      const workouts = await db.workouts.where('date').equals('2026-12-11').toArray();
      expect(workouts).toHaveLength(1);
      expect(() => WorkoutSessionSchema.parse(workouts[0])).not.toThrow();

      const day = await db.trainingDays.get('2026-12-11');
      expect(day).toBeDefined();
      expect(() => TrainingDaySchema.parse(day)).not.toThrow();
      expect(day!.workingSets).toBe(2);
      expect(day!.primaryMuscles).toContain('chest');
    });
  });

  it('renders OLED PocketLock with next set summary and press-and-hold unlock control', () => {
    const onUnlock = vi.fn();
    render(
      <PocketLock
        open
        nextSetSummary="Bench Press · Set 3 · 80 kg × 8"
        onUnlock={onUnlock}
      />,
    );

    const overlay = screen.getByTestId('oled-pocket-lock');
    expect(overlay.textContent).toContain('Bench Press · Set 3 · 80 kg × 8');
    expect(screen.getByRole('button', { name: /hold to unlock/i })).toBeTruthy();
  });
});
