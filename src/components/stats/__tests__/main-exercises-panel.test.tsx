import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MainExercisesPanel } from '@/components/stats/main-exercises-panel';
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
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    },
  ],
  [
    'barbell-squat',
    {
      id: 'barbell-squat',
      name: 'Barbell Squat',
      aliases: [],
      instructions: [],
      primaryMuscle: 'quadriceps',
      secondaryMuscles: ['gluteal'],
      equipment: 'barbell',
    },
  ],
]);

const REF_NOW = new Date(2026, 11, 12, 12, 0, 0).getTime();

const SESSIONS: WorkoutSession[] = [
  {
    id: 'w1',
    date: '2026-11-20',
    startedAt: REF_NOW - 22 * 86_400_000,
    finishedAt: REF_NOW - 22 * 86_400_000 + 3600_000,
    durationSec: 3600,
    pausedSec: 0,
    name: 'Push 1',
    exercises: [
      {
        id: 'e1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 5, done: true }],
      },
    ],
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'w2',
    date: '2026-12-10',
    startedAt: REF_NOW - 2 * 86_400_000,
    finishedAt: REF_NOW - 2 * 86_400_000 + 3600_000,
    durationSec: 3600,
    pausedSec: 0,
    name: 'Push 2',
    exercises: [
      {
        id: 'e2',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 90, reps: 5, done: true }],
      },
    ],
    createdAt: 2,
    updatedAt: 2,
  },
  {
    id: 'w3',
    date: '2026-12-08',
    startedAt: REF_NOW - 4 * 86_400_000,
    finishedAt: REF_NOW - 4 * 86_400_000 + 3600_000,
    durationSec: 3600,
    pausedSec: 0,
    name: 'Legs',
    exercises: [
      {
        id: 'e3',
        exerciseId: 'barbell-squat',
        nameSnapshot: 'Barbell Squat',
        sets: [{ id: 's3', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true }],
      },
    ],
    createdAt: 3,
    updatedAt: 3,
  },
];

describe('MainExercisesPanel', () => {
  it('renders timeframe switcher, Progressing/Maintaining badges, sparklines, and calls onInspectExercise on tap', () => {
    const onInspect = vi.fn();
    const { container } = render(
      <MainExercisesPanel
        sessions={SESSIONS}
        catalogById={CATALOG}
        onInspectExercise={onInspect}
        referenceNowMs={REF_NOW}
      />,
    );

    for (const label of ['30d', '3m', 'Year', 'All']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    expect(screen.getByText('Progressing')).toBeInTheDocument();
    expect(screen.getByText('Maintaining')).toBeInTheDocument();
    expect(container.querySelectorAll('svg[data-sparkline="true"]').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: /Barbell Bench Press/i }));
    expect(onInspect).toHaveBeenCalledWith('barbell-bench-press');

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('Barbell Squat')).toBeInTheDocument();
  });
});
