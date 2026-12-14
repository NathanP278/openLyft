import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WorkoutRecapSheet } from '@/components/workout/workout-recap-sheet';
import type { WorkoutRecapData } from '@/lib/analytics/workout-recap';
import type { WorkoutSession } from '@/types/workout';

const sampleSession: WorkoutSession = {
  id: 'wrk-42',
  date: '2026-12-14',
  startedAt: 1_765_700_000_000,
  finishedAt: 1_765_703_120_000,
  durationSec: 3120,
  pausedSec: 0,
  name: 'Full Body A',
  routineId: null,
  gymId: null,
  exercises: [],
  createdAt: 1_765_703_120_000,
  updatedAt: 1_765_703_120_000,
};

const recapWithPrs: WorkoutRecapData = {
  workoutNumber: 42,
  prevMilestone: 25,
  nextMilestone: 50,
  isMilestoneHit: false,
  streak: {
    activeWeeklyStreak: 4,
    thisWeekDays: 3,
    weeklyGoalDays: 4,
    goalMetThisWeek: false,
  },
  kpis: {
    durationSec: 3120,
    workingSets: 14,
    totalReps: 112,
    volumeKg: 8420,
    exerciseCount: 5,
    prCount: 2,
  },
  prs: [
    {
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      kind: 'e1rm',
      valueLabel: '85 kg × 8',
      deltaLabel: '+5 kg e1RM',
    },
    {
      exerciseId: 'barbell-full-squat',
      exerciseName: 'Barbell Full Squat',
      kind: 'weight',
      valueLabel: '120 kg × 5',
      deltaLabel: '+2.5 kg weight',
    },
  ],
  muscleSets: { chest: 4, quadriceps: 4, triceps: 2 },
};

describe('<WorkoutRecapSheet />', () => {
  it('renders milestone progress, streak, KPIs, PR highlights, BodyMap, and Share Card toggle', async () => {
    const onDone = vi.fn();
    render(
      <WorkoutRecapSheet
        open
        session={sampleSession}
        recap={recapWithPrs}
        unit="kg"
        bodyMapSex="male"
        onDone={onDone}
      />,
    );

    expect(screen.getByText(/Workout #42/i)).toBeInTheDocument();
    expect(screen.getByText(/8 to #50/i)).toBeInTheDocument();
    expect(screen.getByText(/4-week streak/i)).toBeInTheDocument();
    expect(screen.getByText(/3\/4 this week/i)).toBeInTheDocument();
    expect(screen.getByText('Barbell Bench Press')).toBeInTheDocument();
    expect(screen.getByText('+5 kg e1RM')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /share card/i }));
    expect(screen.getByRole('button', { name: /download png/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy summary/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('omits PR Highlights cleanly when 0 PRs and shows quieter header for reopened workouts', () => {
    render(
      <WorkoutRecapSheet
        open
        session={sampleSession}
        recap={{ ...recapWithPrs, prs: [], kpis: { ...recapWithPrs.kpis, prCount: 0 } }}
        unit="kg"
        bodyMapSex="male"
        isReopened
        onDone={vi.fn()}
      />,
    );

    expect(screen.getByText(/workout updated/i)).toBeInTheDocument();
    expect(screen.queryByText(/new pr/i)).not.toBeInTheDocument();
  });
});
