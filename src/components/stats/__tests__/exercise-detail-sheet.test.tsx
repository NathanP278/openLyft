import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const benchCatalog: CatalogExercise = {
  id: 'bench',
  name: 'Barbell Bench Press',
  aliases: ['Flat Bench'],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps', 'front-delts'],
  equipment: 'barbell',
  instructions: ['Retract scapulae', 'Lower to mid-chest'],
};

const plankCatalog: CatalogExercise = {
  id: 'plank',
  name: 'Forearm Plank',
  aliases: [],
  primaryMuscle: 'abs',
  secondaryMuscles: ['obliques'],
  equipment: 'bodyweight',
  hold: true,
  instructions: ['Brace core'],
};

const pushupCatalog: CatalogExercise = {
  id: 'pushup',
  name: 'Push-Up',
  aliases: [],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps'],
  equipment: 'bodyweight',
  instructions: ['Keep body straight'],
};

const catalogById = new Map<string, CatalogExercise>([
  ['bench', benchCatalog],
  ['plank', plankCatalog],
  ['pushup', pushupCatalog],
]);

function makeBenchSessions(count: number): WorkoutSession[] {
  return Array.from({ length: count }, (_, i) => {
    const day = (i % 28) + 1;
    const month = i >= 28 ? 12 : 11;
    const ts = new Date(2026, month - 1, day, 10, 0, 0).getTime();
    return {
      id: `w-${i}`,
      date: `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      name: `Push ${i + 1}`,
      startedAt: ts,
      finishedAt: ts + 600_000,
      durationSec: 600,
      pausedSec: 0,
      createdAt: ts,
      updatedAt: ts + 600_000,
      exercises: [
        {
          id: `e-${i}`,
          exerciseId: 'bench',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: `wu-${i}`, phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: true },
            {
              id: `s1-${i}`,
              phase: 'work',
              type: 'normal',
              weightKg: 80 + i * 2.5,
              reps: 8,
              partialReps: 2,
              rir: 2,
              done: true,
            },
          ],
        },
      ],
    };
  });
}

describe('ExerciseDetailSheet', () => {
  it('defaults to About when 0 sessions exist and switches to Summary when exerciseId changes to one with sessions', () => {
    const sessions = makeBenchSessions(2);
    const { rerender } = render(
      <ExerciseDetailSheet
        exerciseId="plank"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Brace core')).toBeInTheDocument();

    rerender(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /History \(2\)/ })).toBeInTheDocument();
  });

  it('switches Summary trend chart metric pills, timeframe filter (3M | 1Y | All), and supports keyboard arrow point selection', () => {
    const oldTs = new Date(2025, 0, 10, 10, 0, 0).getTime();
    const recentTs1 = new Date(2026, 10, 1, 10, 0, 0).getTime();
    const recentTs2 = new Date(2026, 11, 10, 10, 0, 0).getTime();

    const sessions: WorkoutSession[] = [
      {
        id: 'w-old',
        date: '2025-01-10',
        name: 'Old Push',
        startedAt: oldTs,
        finishedAt: oldTs + 600_000,
        durationSec: 600,
        pausedSec: 0,
        createdAt: oldTs,
        updatedAt: oldTs + 600_000,
        exercises: [
          {
            id: 'e-old',
            exerciseId: 'bench',
            nameSnapshot: 'Barbell Bench Press',
            sets: [{ id: 's-old', phase: 'work', type: 'normal', weightKg: 60, reps: 8, done: true }],
          },
        ],
      },
      {
        id: 'w-mid',
        date: '2026-11-01',
        name: 'Mid Push',
        startedAt: recentTs1,
        finishedAt: recentTs1 + 600_000,
        durationSec: 600,
        pausedSec: 0,
        createdAt: recentTs1,
        updatedAt: recentTs1 + 600_000,
        exercises: [
          {
            id: 'e-mid',
            exerciseId: 'bench',
            nameSnapshot: 'Barbell Bench Press',
            sets: [{ id: 's-mid', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
          },
        ],
      },
      {
        id: 'w-latest',
        date: '2026-12-10',
        name: 'Latest Push',
        startedAt: recentTs2,
        finishedAt: recentTs2 + 600_000,
        durationSec: 600,
        pausedSec: 0,
        createdAt: recentTs2,
        updatedAt: recentTs2 + 600_000,
        exercises: [
          {
            id: 'e-latest',
            exerciseId: 'bench',
            nameSnapshot: 'Barbell Bench Press',
            sets: [{ id: 's-latest', phase: 'work', type: 'normal', weightKg: 90, reps: 8, done: true }],
          },
        ],
      },
    ];

    render(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText(/Max\s+90 kg/)).toBeInTheDocument();
    expect(screen.getByText(/Min\s+60 kg/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Volume' }));
    expect(screen.getByRole('button', { name: 'Volume' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Max\s+720 kg/)).toBeInTheDocument();
    expect(screen.getByText(/Min\s+480 kg/)).toBeInTheDocument();

    // Timeframe filtering: default All shows 3 points, 3M narrows to 2 recent points
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('trend-chart-point')).toHaveLength(3);

    // Stat grids use gap-px hairline dividers (never broken divide-y on 2x2 grids)
    expect(screen.getByTestId('recent-session-grid').className).not.toContain('divide-y');
    expect(screen.getByTestId('recent-session-grid').className).toContain('gap-px');
    expect(screen.getByTestId('all-time-prs-grid').className).not.toContain('divide-y');
    expect(screen.getByTestId('all-time-prs-grid').className).toContain('gap-px');

    fireEvent.click(screen.getByRole('button', { name: '3M' }));
    expect(screen.getByRole('button', { name: '3M' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('trend-chart-point')).toHaveLength(2);

    // Keyboard arrow navigation selects previous point and updates readout
    const points = screen.getAllByTestId('trend-chart-point');
    const readout = screen.getByTestId('trend-chart-readout');
    expect(readout).toHaveTextContent('Latest Push');

    fireEvent.keyDown(points[1], { key: 'ArrowLeft' });
    expect(readout).toHaveTextContent('Mid Push');

    fireEvent.keyDown(points[0], { key: 'ArrowRight' });
    expect(readout).toHaveTextContent('Latest Push');
  });

  it('adapts Summary tiles for timed exercises and unweighted bodyweight exercises', () => {
    const timedSessions: WorkoutSession[] = [
      {
        id: 't1',
        date: '2026-12-10',
        name: 'Core',
        startedAt: 100,
        finishedAt: 200,
        durationSec: 100,
        pausedSec: 0,
        createdAt: 100,
        updatedAt: 200,
        exercises: [
          {
            id: 'e1',
            exerciseId: 'plank',
            nameSnapshot: 'Forearm Plank',
            sets: [{ id: 's1', phase: 'work', type: 'normal', durationSec: 65, done: true }],
          },
        ],
      },
    ];
    const { rerender } = render(
      <ExerciseDetailSheet
        exerciseId="plank"
        catalogById={catalogById}
        sessions={timedSessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Best Duration')).toBeInTheDocument();
    expect(screen.getByText('Total Duration')).toBeInTheDocument();
    const timedPrGrid = screen.getByTestId('all-time-prs-grid');
    expect(timedPrGrid).toHaveTextContent('Best Hold');
    expect(timedPrGrid).toHaveTextContent('1m 05s');
    expect(timedPrGrid).not.toHaveTextContent('Best e1RM');

    const bwSessions: WorkoutSession[] = [
      {
        id: 'bw1',
        date: '2026-12-10',
        name: 'Calisthenics',
        startedAt: 100,
        finishedAt: 200,
        durationSec: 100,
        pausedSec: 0,
        createdAt: 100,
        updatedAt: 200,
        exercises: [
          {
            id: 'e2',
            exerciseId: 'pushup',
            nameSnapshot: 'Push-Up',
            sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 0, reps: 20, done: true }],
          },
        ],
      },
    ];
    rerender(
      <ExerciseDetailSheet
        exerciseId="pushup"
        catalogById={catalogById}
        sessions={bwSessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Best Set Reps')).toBeInTheDocument();
    expect(screen.getByText('Total Reps')).toBeInTheDocument();
    const bwPrGrid = screen.getByTestId('all-time-prs-grid');
    expect(bwPrGrid).toHaveTextContent('Most Reps');
    expect(bwPrGrid).toHaveTextContent('20');
    expect(bwPrGrid).not.toHaveTextContent('Best e1RM');
    expect(bwPrGrid).not.toHaveTextContent('Heaviest');
  });

  it('does not duplicate the formatted date for sessions >= 30 days old in Summary or History', () => {
    const oldTs = new Date(2025, 0, 10, 10, 0, 0).getTime();
    const sessions: WorkoutSession[] = [
      {
        id: 'w-old-only',
        date: '2025-01-10',
        name: 'Winter Push',
        startedAt: oldTs,
        finishedAt: oldTs + 600_000,
        durationSec: 600,
        pausedSec: 0,
        createdAt: oldTs,
        updatedAt: oldTs + 600_000,
        exercises: [
          {
            id: 'e-old-only',
            exerciseId: 'bench',
            nameSnapshot: 'Barbell Bench Press',
            sets: [{ id: 's-old-only', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true }],
          },
        ],
      },
    ];
    render(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );

    expect(screen.getAllByText(/Jan 10, 2025 · Winter Push/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Jan 10, 2025 · Jan 10, 2025/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /History \(1\)/ }));
    expect(screen.getByText('Jan 10, 2025')).toBeInTheDocument();
    expect(screen.queryByText(/Jan 10, 2025 · Jan 10, 2025/)).not.toBeInTheDocument();
  });

  it('toggles Working sets only, formats per-set ea and partials, paginates >20 sessions, and resets pagination on exerciseId change', () => {
    const sessions = makeBenchSessions(22);
    sessions[21].exercises[0].dbLoadSnapshot = 'each';
    const onToggleFavorite = vi.fn();

    const { rerender } = render(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        effortScale="rpe"
        isFavorite={false}
        onToggleFavorite={onToggleFavorite}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Favorite Barbell Bench Press/i }));
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: /History \(22\)/ }));
    expect(screen.getByText('Show older sessions')).toBeInTheDocument();
    expect(screen.getAllByText('W').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/8 \+ 2/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('RPE 8').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ea/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByLabelText('Working sets only'));
    expect(screen.queryByText('W')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Show older sessions'));
    expect(screen.queryByText('Show older sessions')).not.toBeInTheDocument();

    // Switch exerciseId away and back -> tab resets to Summary and History pagination resets to 20
    rerender(
      <ExerciseDetailSheet
        exerciseId="plank"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        effortScale="rpe"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');

    rerender(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        effortScale="rpe"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: /History \(22\)/ }));
    expect(screen.getByText('Show older sessions')).toBeInTheDocument();
  });

  it('handles undone unilateral sides, each-mode drop sets, nameSnapshot fallback, distance header, and aria-controls cleanly', () => {
    const ts = new Date(2026, 11, 10, 10, 0, 0).getTime();
    const sessions: WorkoutSession[] = [
      {
        id: 'w-edge',
        date: '2026-12-10',
        name: 'Edge Case Session',
        startedAt: ts,
        finishedAt: ts + 600_000,
        durationSec: 600,
        pausedSec: 0,
        createdAt: ts,
        updatedAt: ts + 600_000,
        exercises: [
          {
            id: 'ex-edge',
            exerciseId: 'custom-deleted-curl',
            nameSnapshot: 'Deleted Custom Curl',
            dbLoadSnapshot: 'each',
            sets: [
              {
                id: 'drop-each',
                phase: 'work',
                type: 'drop',
                weightKg: 20,
                reps: 10,
                drops: [{ weightKg: 15, reps: 8 }],
                done: true,
              },
              {
                id: 'uni-half',
                phase: 'work',
                type: 'normal',
                done: true,
                sides: {
                  L: { weightKg: 16, reps: 10, rir: 1, done: true },
                  R: { weightKg: 16, reps: 10, done: false },
                },
              },
            ],
          },
          {
            id: 'ex-dist',
            exerciseId: 'sled-push',
            nameSnapshot: 'Sled Push',
            sets: [
              {
                id: 'dist-1',
                phase: 'work',
                type: 'normal',
                distanceM: 400,
                done: true,
              },
            ],
          },
        ],
      },
    ];

    const { rerender } = render(
      <ExerciseDetailSheet
        exerciseId="custom-deleted-curl"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );

    // Fallback title uses nameSnapshot instead of raw slug
    expect(screen.getByRole('heading', { name: 'Deleted Custom Curl' })).toBeInTheDocument();

    // WAI-ARIA aria-controls links tab to tabpanel id
    const summaryTab = screen.getByRole('tab', { name: 'Summary' });
    const panelId = summaryTab.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', panelId);

    fireEvent.click(screen.getByRole('tab', { name: /History \(1\)/ }));
    expect(screen.getByText('20 kg ea × 10 → 15 kg ea × 8')).toBeInTheDocument();
    expect(screen.getByText('L: 16 kg × 10 / R: —')).toBeInTheDocument();
    expect(screen.getByText('RIR 1')).toBeInTheDocument();

    // Distance-only session shows distance summary in History header
    rerender(
      <ExerciseDetailSheet
        exerciseId="sled-push"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /History \(1\)/ }));
    expect(screen.getAllByText('400 m').length).toBeGreaterThanOrEqual(2);
  });

  it('labels zero-weight sets on weighted barbell lifts as Unweighted / reps instead of Bodyweight / BW', () => {
    const ts = new Date(2026, 11, 12, 10, 0, 0).getTime();
    const zeroBenchSessions: WorkoutSession[] = [
      {
        id: 'w-zero-bench',
        date: '2026-12-12',
        name: 'Full Body A',
        startedAt: ts,
        finishedAt: ts + 600_000,
        durationSec: 600,
        pausedSec: 0,
        createdAt: ts,
        updatedAt: ts + 600_000,
        exercises: [
          {
            id: 'e-zb',
            exerciseId: 'bench',
            nameSnapshot: 'Barbell Bench Press',
            sets: [
              { id: 'sz1', phase: 'work', type: 'normal', weightKg: 0, reps: 6, done: true },
              { id: 'sz2', phase: 'work', type: 'normal', weightKg: 0, reps: 6, done: true },
            ],
          },
        ],
      },
    ];

    render(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={zeroBenchSessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Unweighted')).toBeInTheDocument();
    expect(screen.queryByText('Bodyweight')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /History \(1\)/ }));
    expect(screen.getAllByText('6 reps').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/BW ×/i)).not.toBeInTheDocument();
  });

  it('omits zero-delta badges in Most Recent Session so no stray 0 renders beside working set count', () => {
    const sessions = makeBenchSessions(2);
    // Both sessions have 1 working set of 8 reps -> totalReps delta is 0
    render(
      <ExerciseDetailSheet
        exerciseId="bench"
        catalogById={catalogById}
        sessions={sessions}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    const grid = screen.getByTestId('recent-session-grid');
    expect(grid.textContent).not.toMatch(/(?:^|\s)0(?:\s|$)/);
  });
});
