import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MuscleRecoveryPanel } from '@/components/stats/muscle-recovery-panel';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const CATALOG = new Map<string, CatalogExercise>([
  [
    'bench',
    {
      id: 'bench',
      name: 'Barbell Bench Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps', 'front-delts'],
      equipment: 'barbell',
    },
  ],
  [
    'squat',
    {
      id: 'squat',
      name: 'Barbell Back Squat',
      aliases: [],
      instructions: [],
      primaryMuscle: 'quadriceps',
      secondaryMuscles: ['gluteal'],
      equipment: 'barbell',
    },
  ],
]);

// Reference date: 2026-12-12 (local noon)
const REF_NOW_MS = new Date(2026, 11, 12, 12, 0, 0).getTime();

const SESSIONS: WorkoutSession[] = [
  // Current 7-day window (2026-12-06 .. 2026-12-12)
  {
    id: 'w_cur',
    date: '2026-12-10',
    startedAt: new Date(2026, 11, 10, 10, 0, 0).getTime(),
    finishedAt: new Date(2026, 11, 10, 11, 0, 0).getTime(),
    durationSec: 3600,
    pausedSec: 0,
    name: 'Push Day',
    exercises: [
      {
        id: 'e1',
        exerciseId: 'bench',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's3', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
          { id: 's4', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true },
        ],
      },
    ],
    createdAt: 1,
    updatedAt: 1,
  },
  // Previous 7-day window (2026-11-29 .. 2026-12-05)
  {
    id: 'w_prev',
    date: '2026-12-02',
    startedAt: new Date(2026, 11, 2, 10, 0, 0).getTime(),
    finishedAt: new Date(2026, 11, 2, 11, 0, 0).getTime(),
    durationSec: 3600,
    pausedSec: 0,
    name: 'Leg Day',
    exercises: [
      {
        id: 'e2',
        exerciseId: 'squat',
        nameSnapshot: 'Barbell Back Squat',
        sets: [
          { id: 'q1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true },
          { id: 'q2', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true },
          { id: 'q3', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true },
        ],
      },
    ],
    createdAt: 2,
    updatedAt: 2,
  },
];

describe('MuscleRecoveryPanel', () => {
  it('renders < Week > navigation clamped at current week, SevenDayStrip, and MuscleDistributionBars with weeklyGoals in Volume mode', () => {
    const { container } = render(
      <MuscleRecoveryPanel
        sessions={SESSIONS}
        catalogById={CATALOG}
        weeklyGoals={{ chest: 12, triceps: 10, quadriceps: 12 }}
        bodyMapSex="male"
        referenceNowMs={REF_NOW_MS}
      />,
    );

    // Switch to Volume (Weekly Sets) mode
    fireEvent.click(screen.getByRole('button', { name: /weekly sets/i }));

    const prevBtn = screen.getByRole('button', { name: /previous week/i });
    const nextBtn = screen.getByRole('button', { name: /next week/i });
    expect(nextBtn).toBeDisabled();

    // SevenDayStrip aligned to 2026-12-06 .. 2026-12-12
    const dayItems = container.querySelectorAll('[data-testid="seven-day-item"]');
    expect(dayItems).toHaveLength(7);
    expect(dayItems[0]).toHaveAttribute('data-date', '2026-12-06');
    expect(dayItems[6]).toHaveAttribute('data-date', '2026-12-12');
    expect(dayItems[6]).toHaveAttribute('data-today', 'true');

    // MuscleDistributionBars shows inline weeklyGoals for current week
    expect(screen.getByText('4 / 12 sets')).toBeInTheDocument();
    expect(screen.getByText('2 / 10 sets')).toBeInTheDocument();

    // Step backward 1 week -> shifts strip to 2026-11-29 .. 2026-12-05 and shows Legs session
    fireEvent.click(prevBtn);
    expect(nextBtn).not.toBeDisabled();

    const prevDayItems = container.querySelectorAll('[data-testid="seven-day-item"]');
    expect(prevDayItems[0]).toHaveAttribute('data-date', '2026-11-29');
    expect(prevDayItems[6]).toHaveAttribute('data-date', '2026-12-05');
    expect(Array.from(prevDayItems).every((el) => el.getAttribute('data-today') === 'false')).toBe(
      true,
    );
    expect(screen.getByText('3 / 12 sets')).toBeInTheDocument();

    // Step forward returns to current week and clamps next button again
    fireEvent.click(nextBtn);
    expect(nextBtn).toBeDisabled();
    expect(screen.getByText('4 / 12 sets')).toBeInTheDocument();
  });

  it('shows years on cross-year date ranges, 0 / N labels for unworked muscles in Volume mode, and Trained today with overdue bar scaling in Untrained mode', async () => {
    const crossYearNowMs = new Date(2027, 0, 10, 12, 0, 0).getTime(); // 2027-01-10 -> prev week is 2026-12-28 .. 2027-01-03
    const todaySession: WorkoutSession = {
      ...SESSIONS[0],
      id: 'w_today',
      date: '2027-01-10',
      startedAt: new Date(2027, 0, 10, 9, 0, 0).getTime(),
      finishedAt: new Date(2027, 0, 10, 10, 0, 0).getTime(),
    };

    render(
      <MuscleRecoveryPanel
        sessions={[todaySession]}
        catalogById={CATALOG}
        weeklyGoals={{ chest: 12, biceps: 8 }}
        bodyMapSex="male"
        referenceNowMs={crossYearNowMs}
      />,
    );

    // Volume mode: cross-year label + unworked muscle valueLabel
    fireEvent.click(screen.getByRole('button', { name: /weekly sets/i }));
    fireEvent.click(screen.getByRole('button', { name: /previous week/i }));
    expect(screen.getByText('Dec 28, 2026 – Jan 3, 2027')).toBeInTheDocument();

    const bicepsBtn = await screen.findByRole('button', { name: /^Biceps$/i });
    fireEvent.focus(bicepsBtn);
    expect(screen.getByTestId('body-map-callout')).toHaveTextContent('Biceps · 0 / 8 sets');

    // Untrained mode: trained-today copy (never "0d ago") + overdue progress bar styling
    fireEvent.click(screen.getByRole('button', { name: /^untrained$/i }));
    fireEvent.click(screen.getByRole('button', { name: /show all 22 muscles/i }));
    expect(screen.queryByText('0d ago')).not.toBeInTheDocument();
    expect(screen.getAllByText('Trained today').length).toBeGreaterThanOrEqual(1);
    const notLoggedCard = screen
      .getAllByRole('button')
      .find((btn) => btn.textContent?.includes('Not logged'));
    expect(notLoggedCard).toBeDefined();
    expect(notLoggedCard?.querySelector('.bg-violet')).not.toBeNull();
  });

  it('reveals a minor muscle card when Neck is tapped on the BodyMap even while Show all is collapsed', async () => {
    render(
      <MuscleRecoveryPanel
        sessions={SESSIONS}
        catalogById={CATALOG}
        weeklyGoals={{}}
        bodyMapSex="male"
        referenceNowMs={REF_NOW_MS}
      />,
    );

    // By default (showAll=false) minor muscle Neck with 0 sets is not shown in the card grid
    expect(
      screen.queryByRole('button', { name: /Neck.*0 \/ 6 hard sets \(7d\)/i }),
    ).not.toBeInTheDocument();

    // Tapping Neck on BodyMap selects it and reveals its highlighted card in the grid
    const neckBtn = await screen.findByRole('button', { name: /^Neck$/i });
    fireEvent.click(neckBtn);

    expect(screen.getByTestId('body-map-callout')).toHaveTextContent(/Neck · 100% ready/i);
    const neckCard = screen.getByRole('button', { name: /Neck.*0 \/ 6 hard sets \(7d\)/i });
    expect(neckCard).toHaveAttribute('aria-pressed', 'true');
  });
});
