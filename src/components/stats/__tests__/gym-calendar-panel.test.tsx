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
  it('switches Month/Quarter/Year zooms with GitHub intensity heatmaps, displays Active Weekly Streak, selects trained day across all views, and prioritizes workout over rest styling', () => {
    const onSelectSession = vi.fn();
    const onStartBacklogWorkout = vi.fn();
    const onToggleRestDay = vi.fn();

    render(
      <GymCalendarPanel
        sessions={[PRIOR_SESSION, PR_SESSION]}
        restDays={[
          { date: '2026-12-10', updatedAt: 1 }, // Same day as PR_SESSION -> workout intensity must win
          { date: '2026-12-11', updatedAt: 2 },
        ]}
        referenceDateIso="2026-12-12"
        onSelectSession={onSelectSession}
        onStartBacklogWorkout={onStartBacklogWorkout}
        onToggleRestDay={onToggleRestDay}
      />,
    );

    expect(screen.getByText(/2-week streak/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Multi-Year/i })).not.toBeInTheDocument();
    expect(screen.getByText('Less')).toBeInTheDocument();
    expect(screen.getByText('More')).toBeInTheDocument();

    // Dec 10 has both workout and rest day -> workout cobalt intensity wins (not amber rest styling)
    const dec10Btn = screen.getByRole('button', { name: /2026-12-10/i });
    expect(dec10Btn.className).toContain('bg-cobalt');
    expect(dec10Btn.className).not.toContain('bg-amber');

    // Tap trained day Dec 10 -> opens day detail with session button -> clicking invokes onSelectSession
    fireEvent.click(dec10Btn);
    fireEvent.click(screen.getByRole('button', { name: /Push PR Day/i }));
    expect(onSelectSession).toHaveBeenCalledWith(PR_SESSION);

    // Tap empty day Dec 9 -> offers Log workout for this day and Mark Rest Day
    fireEvent.click(screen.getByRole('button', { name: /2026-12-09/i }));
    fireEvent.click(screen.getByRole('button', { name: /log workout for this day/i }));
    expect(onStartBacklogWorkout).toHaveBeenCalledWith('2026-12-09');
    fireEvent.click(screen.getByRole('button', { name: /mark rest day/i }));
    expect(onToggleRestDay).toHaveBeenCalledWith('2026-12-09');

    // Switch to Quarter zoom -> renders Q4 2026 GitHub matrix with Mon/Wed/Fri labels & clickable day squares
    fireEvent.click(screen.getByRole('button', { name: /^Quarter$/i }));
    expect(screen.getByText('Q4 2026 (Oct – Dec)')).toBeInTheDocument();
    expect(screen.getByText('Mon')).toBeInTheDocument();
    expect(screen.getByText('Wed')).toBeInTheDocument();
    expect(screen.getByText('Fri')).toBeInTheDocument();
    const qDec10 = screen.getByRole('button', { name: /Dec 10, 2026: 1 workout, 2 working sets/i });
    expect(qDec10.className).toContain('bg-cobalt');
    fireEvent.click(qDec10);
    expect(screen.getByRole('button', { name: /Push PR Day/i })).toBeInTheDocument();

    // Switch to Year zoom -> renders continuous 7x53 GitHub heatmap inside bounded overflow-x-auto container
    fireEvent.click(screen.getByRole('button', { name: /^Year$/i }));
    expect(screen.getByText('2026')).toBeInTheDocument();
    const yearScroll = screen.getByTestId('year-heatmap-scroll');
    expect(yearScroll.className).toContain('overflow-x-auto');
    const yDec03 = screen.getByRole('button', { name: /Dec 3, 2026: 1 workout, 1 working set/i });
    fireEvent.click(yDec03);
    expect(screen.getByRole('button', { name: /Push Prior/i })).toBeInTheDocument();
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
