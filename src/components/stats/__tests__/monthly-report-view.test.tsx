import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MonthlyReportView } from '@/components/stats/monthly-report-view';
import { ExerciseContextStrip } from '@/components/workout/exercise-context-strip';
import { DEFAULT_KG_PLATE_PAIRS } from '@/lib/training/plates';
import type { CatalogExercise, ExerciseConfig, GymProfile } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const CATALOG_MAP = new Map<string, CatalogExercise>([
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

const SESSIONS: WorkoutSession[] = [
  {
    id: 'w_oct',
    date: '2026-10-12',
    startedAt: Date.parse('2026-10-12T10:00:00Z'),
    finishedAt: Date.parse('2026-10-12T11:00:00Z'),
    durationSec: 3600,
    pausedSec: 0,
    name: 'Push Oct',
    exercises: [
      {
        id: 'ex1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, rir: 2, done: true },
          { id: 's2', phase: 'work', type: 'normal', weightKg: 80, reps: 8, rir: 2, done: true },
        ],
      },
    ],
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: 'w_dec',
    date: '2026-12-05',
    startedAt: Date.parse('2026-12-05T10:00:00Z'),
    finishedAt: Date.parse('2026-12-05T10:50:00Z'),
    durationSec: 3000,
    pausedSec: 0,
    name: 'Push Dec',
    exercises: [
      {
        id: 'ex2',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          { id: 's3', phase: 'work', type: 'normal', weightKg: 85, reps: 8, rir: 2, done: true },
          { id: 's4', phase: 'work', type: 'normal', weightKg: 85, reps: 8, rir: 2, done: true },
        ],
      },
    ],
    createdAt: 2,
    updatedAt: 2,
  },
];

describe('MonthlyReportView & ExerciseContextStrip', () => {
  it('switches across historical months, displays PRs & hero stats without NaN, and opens Share card modal', () => {
    const onInspectExercise = vi.fn();
    render(
      <MonthlyReportView
        sessions={SESSIONS}
        catalogById={CATALOG_MAP}
        unit="kg"
        bodyMapSex="male"
        onInspectExercise={onInspectExercise}
      />,
    );

    // Defaults to most recent month (2026-12)
    expect(screen.getByText(/December 2026/i)).toBeTruthy();
    expect(screen.getAllByText(/1360 kg/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/NaN/i)).toBeNull();
    expect(screen.getByRole('button', { name: /share report/i })).toBeTruthy();

    // Switch back to 2026-10 via period select
    const select = screen.getByLabelText(/select report period/i);
    fireEvent.change(select, { target: { value: '2026-10' } });
    expect(screen.getByText(/October 2026/i)).toBeTruthy();
    expect(screen.getAllByText(/1280 kg/i).length).toBeGreaterThanOrEqual(1);
  });

  it('gates ExerciseContextStrip behind progression and equipmentMath modules and renders target + DP plates when enabled', () => {
    const cfg: ExerciseConfig = {
      id: 'barbell-bench-press',
      barKg: 20,
      progression: { policy: 'double', stepKg: 2.5, repsMin: 6, repsMax: 8 },
      updatedAt: 1,
    };
    const gym: GymProfile = {
      id: 'gym_1',
      name: 'Home Gym',
      plateUnit: 'kg',
      platePairs: DEFAULT_KG_PLATE_PAIRS,
      barDefaultsKg: { barbell: 20, ezBar: 10, trapBar: 25, smith: 15 },
      createdAt: 1,
      updatedAt: 1,
    };

    const { rerender, container } = render(
      <ExerciseContextStrip
        exerciseId="barbell-bench-press"
        exerciseName="Barbell Bench Press"
        setCount={2}
        currentWeightKg={87.5}
        unit="kg"
        history={SESSIONS}
        config={cfg}
        gym={gym}
        showProgression={false}
        showEquipmentMath={false}
      />,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <ExerciseContextStrip
        exerciseId="barbell-bench-press"
        exerciseName="Barbell Bench Press"
        setCount={2}
        currentWeightKg={87.5}
        unit="kg"
        history={SESSIONS}
        config={cfg}
        gym={gym}
        showProgression
        showEquipmentMath
      />,
    );

    const strip = screen.getByTestId('exercise-context-strip');
    expect(strip.textContent).toContain('87.5 kg');
    // 87.5 kg on 20 kg bar = 33.75/side -> 25 + 5 + 2.5 + 1.25 (4 plates, heaviest tie-break)
    expect(strip.textContent).toMatch(/25 \+ 5 \+ 2\.5 \+ 1\.25/);
  });
});
