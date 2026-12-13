import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GymCalendarPanel } from '@/components/stats/gym-calendar-panel';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const CATALOG = new Map<string, CatalogExercise>([
  [
    'barbell-bench-press',
    {
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps', 'front-delts'],
      equipment: 'barbell',
    },
  ],
]);

const PRIOR_SESSION: WorkoutSession = {
  id: 'w_prior',
  date: '2026-12-03',
  startedAt: new Date(2026, 11, 3, 9, 0).getTime(),
  finishedAt: new Date(2026, 11, 3, 10, 0).getTime(),
  durationSec: 3600,
  pausedSec: 0,
  name: 'Push Prior',
  exercises: [
    {
      id: 'ex_p',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: [{ id: 'sp1', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true }],
    },
  ],
  createdAt: 1,
  updatedAt: 1,
};

const PR_SESSION: WorkoutSession = {
  id: 'w_pr',
  date: '2026-12-10',
  startedAt: new Date(2026, 11, 10, 9, 0).getTime(),
  finishedAt: new Date(2026, 11, 10, 10, 0).getTime(),
  durationSec: 3600,
  pausedSec: 0,
  name: 'Push PR Day',
  exercises: [
    {
      id: 'ex_1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: [
        { id: 's1', phase: 'work', type: 'normal', weightKg: 90, reps: 5, done: true },
        { id: 's2', phase: 'work', type: 'normal', weightKg: 85, reps: 6, done: true },
      ],
    },
  ],
  createdAt: 2,
  updatedAt: 2,
};

describe('GymCalendarPanel & WorkoutDetailSheet', () => {
  it('switches Month/Year/Multi-Year zooms, displays Active Weekly Streak, selects trained day, and offers backlog/rest actions on empty day', () => {
    const onSelectSession = vi.fn();
    const onStartBacklogWorkout = vi.fn();
    const onToggleRestDay = vi.fn();

    render(
      <GymCalendarPanel
        sessions={[PRIOR_SESSION, PR_SESSION]}
        restDays={[{ date: '2026-12-11', updatedAt: 1 }]}
        referenceDateIso="2026-12-12"
        onSelectSession={onSelectSession}
        onStartBacklogWorkout={onStartBacklogWorkout}
        onToggleRestDay={onToggleRestDay}
      />,
    );

    expect(screen.getByText(/2-week streak/i)).toBeInTheDocument();

    // Tap trained day Dec 10 -> opens day detail with session button -> clicking invokes onSelectSession
    fireEvent.click(screen.getByRole('button', { name: /2026-12-10/i }));
    fireEvent.click(screen.getByRole('button', { name: /Push PR Day/i }));
    expect(onSelectSession).toHaveBeenCalledWith(PR_SESSION);

    // Tap empty day Dec 9 -> offers Log workout for this day and Mark Rest Day
    fireEvent.click(screen.getByRole('button', { name: /2026-12-09/i }));
    fireEvent.click(screen.getByRole('button', { name: /log workout for this day/i }));
    expect(onStartBacklogWorkout).toHaveBeenCalledWith('2026-12-09');
    fireEvent.click(screen.getByRole('button', { name: /mark rest day/i }));
    expect(onToggleRestDay).toHaveBeenCalledWith('2026-12-09');

    // Switch to Year and Multi-Year zooms
    fireEvent.click(screen.getByRole('button', { name: /^Year$/i }));
    expect(screen.getByText('January')).toBeInTheDocument();
    expect(screen.getByText('December')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Multi-Year$/i }));
    expect(screen.getByText('2026')).toBeInTheDocument();
  });

  it('renders WorkoutDetailSheet with Muscle Split %, zebra set rows, inline gold PR medals, and Edit/Repeat/Save as Routine actions', () => {
    const onEdit = vi.fn();
    const onRepeat = vi.fn();
    const onSaveAsRoutine = vi.fn();

    const { container } = render(
      <WorkoutDetailSheet
        session={PR_SESSION}
        allSessions={[PRIOR_SESSION, PR_SESSION]}
        catalogById={CATALOG}
        unit="kg"
        onEdit={onEdit}
        onRepeat={onRepeat}
        onSaveAsRoutine={onSaveAsRoutine}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Push PR Day')).toBeInTheDocument();
    expect(screen.getByText(/Muscle Split/i)).toBeInTheDocument();
    expect(screen.getByText(/Chest/)).toBeInTheDocument();
    expect(container.querySelector('[data-pr-medal]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /edit workout/i }));
    fireEvent.click(screen.getByRole('button', { name: /repeat workout/i }));
    fireEvent.click(screen.getByRole('button', { name: /save as routine/i }));
    expect(onEdit).toHaveBeenCalledWith(PR_SESSION);
    expect(onRepeat).toHaveBeenCalledWith(PR_SESSION);
    expect(onSaveAsRoutine).toHaveBeenCalledWith(PR_SESSION);
  });

  it('surfaces scheduled rest days (e.g., Rest Today dayOverrides) in GymCalendarPanel rest badges and counts', () => {
    render(
      <GymCalendarPanel
        sessions={[PRIOR_SESSION]}
        restDays={[]}
        scheduledRestDates={['2026-12-11']}
        referenceDateIso="2026-12-12"
        onSelectSession={vi.fn()}
        onStartBacklogWorkout={vi.fn()}
        onToggleRestDay={vi.fn()}
      />,
    );

    expect(screen.getByText(/1 rest day/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /2026-12-11/i }));
    expect(screen.getByRole('button', { name: /remove rest day/i })).toBeInTheDocument();
  });
});
