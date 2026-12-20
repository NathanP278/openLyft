import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import StatsPage from '@/app/stats/page';
import type { WorkoutSession } from '@/types/workout';

let mockSearchParams = new URLSearchParams('tab=muscles');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/lib/exercises/catalog-client', () => ({
  loadExerciseCatalog: () => Promise.resolve([]),
}));

describe('StatsPage ?tab query param deep-link', () => {
  beforeEach(async () => {
    mockSearchParams = new URLSearchParams('tab=muscles');
    await Promise.all([
      db.workouts.clear(),
      db.restDays.clear(),
      db.customExercises.clear(),
      db.userSettings.clear(),
    ]);
  });

  it('opens Weekly Sets on ?tab=muscles, resets to Recovery after manual tab switch, and re-syncs when param changes', async () => {
    const { rerender } = render(<StatsPage />);

    // Deep-linked via /stats?tab=muscles -> opens Muscles tab in Weekly Sets (volume) mode
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Muscles' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: 'Weekly Sets' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Manually switch to Overview, then back to Muscles -> should open Recovery mode (not stuck in Weekly Sets)
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Muscles' }));
    expect(screen.getByRole('button', { name: 'Recovery' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Calendar tab switches cleanly
    fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }));
    expect(screen.getByRole('tab', { name: 'Calendar' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    // Navigating to a different ?tab param overrides previous manual selection
    mockSearchParams = new URLSearchParams('tab=body');
    rerender(<StatsPage />);
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true');
  });

  it('stacks ExerciseDetailSheet above WorkoutDetailSheet on /stats Calendar and resolves live session updates by ID', async () => {
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const session: WorkoutSession = {
      id: 'w-stats-stack',
      name: 'Calendar Upper',
      date: todayIso,
      startedAt: today.getTime() - 3600_000,
      finishedAt: today.getTime(),
      durationSec: 3600,
      pausedSec: 0,
      exercises: [
        {
          id: 'ex-st-1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 's-st-1', phase: 'work', type: 'normal', weightKg: 90, reps: 5, done: true }],
        },
      ],
      createdAt: today.getTime(),
      updatedAt: today.getTime(),
    };
    await db.workouts.put(session);

    mockSearchParams = new URLSearchParams('tab=calendar');
    render(<StatsPage />);

    const sessionBtn = await screen.findByRole('button', { name: /Calendar Upper/i });
    fireEvent.click(sessionBtn);

    const detailDialog = await screen.findByRole('dialog', {
      name: /Workout details: Calendar Upper/i,
    });
    expect(detailDialog).toBeInTheDocument();

    // Tapping an exercise stacks ExerciseDetailSheet (z-[60]) on top while keeping WorkoutDetailSheet open
    fireEvent.click(within(detailDialog).getByRole('button', { name: /Barbell Bench Press/i }));
    const exerciseDialog = await screen.findByRole('dialog', { name: /Barbell Bench Press/i });
    expect(exerciseDialog).toBeInTheDocument();
    expect(exerciseDialog.className).toContain('z-[60]');
    expect(
      screen.getByRole('dialog', { name: /Workout details: Calendar Upper/i }),
    ).toBeInTheDocument();

    // Pressing Escape closes ONLY ExerciseDetailSheet, keeping WorkoutDetailSheet open
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Barbell Bench Press/i })).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole('dialog', { name: /Workout details: Calendar Upper/i }),
    ).toBeInTheDocument();

    // Updating the workout in IndexedDB reflects live inside the open WorkoutDetailSheet
    await db.workouts.update('w-stats-stack', { name: 'Calendar Upper Renamed' });
    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: /Workout details: Calendar Upper Renamed/i }),
      ).toBeInTheDocument();
    });
  });
});
