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

  it('maintains WCAG contrast on level-3/rest Month cells, aligned non-clipping Quarter geometry, and preserves Year scroll across rest-day mutations', () => {
    const highVolSession: WorkoutSession = {
      ...PR_SESSION,
      id: 'w_lvl3',
      date: '2026-12-08',
      exercises: [
        {
          id: 'ex_lvl3',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: Array.from({ length: 16 }, (_, idx) => ({
            id: `s_l3_${idx}`,
            phase: 'work' as const,
            type: 'normal' as const,
            weightKg: 80,
            reps: 8,
            done: true,
          })),
        },
      ],
    };

    const { rerender } = render(
      <GymCalendarPanel
        sessions={[highVolSession]}
        restDays={[{ date: '2026-12-09', updatedAt: 1 }]}
        referenceDateIso="2026-12-12"
        onSelectSession={vi.fn()}
        onStartBacklogWorkout={vi.fn()}
        onToggleRestDay={vi.fn()}
      />,
    );

    // Level 3 Month tile uses text-foreground (not text-primary-foreground) for Light/Dark AA contrast
    const lvl3Btn = screen.getByRole('button', { name: /2026-12-08/i });
    expect(lvl3Btn.className).toContain('bg-cobalt/75');
    expect(lvl3Btn.className).toContain('text-foreground');
    expect(lvl3Btn.className).not.toContain('text-primary-foreground');

    // Rest day Month tile uses text-foreground on the day number for AA contrast
    const restBtn = screen.getByRole('button', { name: /2026-12-09/i });
    expect(restBtn.className).toContain('text-foreground');

    // Selecting Today swaps ring-emerald for ring-foreground so CSS specificity never hides selection
    const todayBtn = screen.getByRole('button', { name: /2026-12-12/i });
    expect(todayBtn.className).toContain('ring-emerald');
    fireEvent.click(todayBtn);
    expect(todayBtn.className).toContain('ring-foreground');
    expect(todayBtn.className).not.toContain('ring-emerald');

    // Quarter grid stretches weekday column, avoids month-label truncation, uses desktop-friendly tile cap, and pairs with a summary side rail
    fireEvent.click(screen.getByRole('button', { name: /^Quarter$/i }));
    const qGrid = screen.getByTestId('quarter-heatmap-grid');
    expect(qGrid.className).not.toContain('items-start');
    const octLabel = screen.getByText('Oct');
    expect(octLabel.className).toContain('overflow-visible');
    expect(octLabel.className).not.toContain('truncate');
    expect(octLabel.parentElement?.style.gridTemplateColumns).toMatch(/minmax\(0(px)?,\s*36px\)/);
    expect(screen.getByTestId('calendar-side-panel')).toBeInTheDocument();

    // Year view uses fluid CSS grid columns to fill large desktop screens edge-to-edge while preserving scroll on narrow viewports
    fireEvent.click(screen.getByRole('button', { name: /^Year$/i }));
    const yearGrid = screen.getByTestId('year-heatmap-grid');
    expect(yearGrid.style.gridTemplateColumns).toMatch(/minmax\(12px,\s*1fr\)/);
    const yearScroll = screen.getByTestId('year-heatmap-scroll');
    yearScroll.scrollLeft = 42;
    rerender(
      <GymCalendarPanel
        sessions={[highVolSession]}
        restDays={[
          { date: '2026-12-09', updatedAt: 1 },
          { date: '2026-02-10', updatedAt: 2 },
        ]}
        referenceDateIso="2026-12-12"
        onSelectSession={vi.fn()}
        onStartBacklogWorkout={vi.fn()}
        onToggleRestDay={vi.fn()}
      />,
    );
    expect(screen.getByTestId('year-heatmap-scroll').scrollLeft).toBe(42);

    // Year heatmap supports ArrowDown (+1d), ArrowUp (-1d), ArrowLeft (-7d), ArrowRight (+7d)
    const dec08Year = screen.getByRole('button', { name: /Dec 8, 2026:/i });
    const dec09Year = screen.getByRole('button', { name: /Dec 9, 2026:/i });
    const dec01Year = screen.getByRole('button', { name: /Dec 1, 2026:/i });
    dec08Year.focus();
    fireEvent.keyDown(dec08Year, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(dec09Year);
    fireEvent.keyDown(dec09Year, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(dec08Year);
    fireEvent.keyDown(dec08Year, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(dec01Year);
    fireEvent.keyDown(dec01Year, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(dec08Year);
  });
});
