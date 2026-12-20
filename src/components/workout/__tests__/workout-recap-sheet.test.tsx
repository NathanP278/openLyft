import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkoutRecapSheet } from '@/components/workout/workout-recap-sheet';
import * as shareCards from '@/lib/analytics/share-cards';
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
  last7Days: {
    trainedDays: 3,
    strip: [
      { weekdayLetter: 'T', dayNumber: 8, dateIso: '2026-12-08', hasWorkout: false, isToday: false },
      { weekdayLetter: 'W', dayNumber: 9, dateIso: '2026-12-09', hasWorkout: true, isToday: false },
      { weekdayLetter: 'T', dayNumber: 10, dateIso: '2026-12-10', hasWorkout: false, isToday: false },
      { weekdayLetter: 'F', dayNumber: 11, dateIso: '2026-12-11', hasWorkout: true, isToday: false },
      { weekdayLetter: 'S', dayNumber: 12, dateIso: '2026-12-12', hasWorkout: false, isToday: false },
      { weekdayLetter: 'S', dayNumber: 13, dateIso: '2026-12-13', hasWorkout: false, isToday: false },
      { weekdayLetter: 'M', dayNumber: 14, dateIso: '2026-12-14', hasWorkout: true, isToday: true },
    ],
    muscleSets: { chest: 8, quadriceps: 6, triceps: 4 },
  },
  exerciseHighlights: [
    {
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      workingSets: 4,
      bestSetLabel: '85 kg × 8',
      hasPr: true,
    },
    {
      exerciseId: 'barbell-full-squat',
      exerciseName: 'Barbell Full Squat',
      workingSets: 4,
      bestSetLabel: '120 kg × 5',
      hasPr: true,
    },
  ],
};

describe('<WorkoutRecapSheet /> (Hevy-style swipeable deck)', () => {
  it('renders centered ordinal celebration header, all 6 swipeable slides when PRs exist, and Done CTA', () => {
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

    expect(screen.getByText('Nice work!')).toBeInTheDocument();
    expect(screen.getByText(/This is your 42nd workout/i)).toBeInTheDocument();

    // All 6 slides present when PRs > 0 & highlights > 0
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(screen.getByTestId('share-slide-session-muscles')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-seven-day-rhythm')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-workout-breakdown')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-exercise-highlights')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-personal-records')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-streak-milestone')).toBeInTheDocument();

    expect(screen.getByTestId('share-slide-seven-day-rhythm')).toHaveTextContent(
      /You trained 3 days in the last 7 days/i,
    );
    expect(screen.getByText('+5 kg e1RM')).toBeInTheDocument();
    expect(screen.getByText(/8 to #50/i)).toBeInTheDocument();

    const dialog = screen.getByRole('dialog');
    const sheet = dialog.querySelector('.modal-viewport-sheet');
    expect(sheet?.className).toContain('overflow-y-auto');
    expect(sheet?.className).toContain('overscroll-contain');

    fireEvent.click(screen.getByRole('button', { name: /^done$/i }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('omits Personal Records slide when 0 PRs and shows quieter header for reopened workouts & milestone header on milestone hit', () => {
    const { rerender } = render(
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
    expect(screen.queryByTestId('share-slide-personal-records')).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(5);

    rerender(
      <WorkoutRecapSheet
        open
        session={sampleSession}
        recap={{
          ...recapWithPrs,
          workoutNumber: 50,
          isMilestoneHit: true,
          prevMilestone: 50,
          nextMilestone: 100,
        }}
        unit="kg"
        bodyMapSex="male"
        onDone={vi.fn()}
      />,
    );
    expect(screen.getByText(/Milestone #50!/i)).toBeInTheDocument();
  });

  it('cycles Dark/Light/Clear themes and exports the currently active slide via renderWorkoutRecapCardPng', async () => {
    const renderSpy = vi
      .spyOn(shareCards, 'renderWorkoutRecapCardPng')
      .mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:mock-png');
    URL.revokeObjectURL = vi.fn();

    try {
      render(
        <WorkoutRecapSheet
          open
          session={sampleSession}
          recap={recapWithPrs}
          unit="kg"
          bodyMapSex="female"
          onDone={vi.fn()}
        />,
      );

      // Cycle Dark -> Light -> Clear
      fireEvent.click(screen.getByRole('button', { name: /theme: dark/i }));
      expect(screen.getByRole('button', { name: /theme: light/i })).toBeInTheDocument();

      // Switch to Slide 3 (Workout Breakdown)
      const dots = screen.getAllByRole('tab');
      fireEvent.click(dots[2]);

      fireEvent.click(screen.getByRole('button', { name: /save png/i }));

      await waitFor(() => {
        expect(renderSpy).toHaveBeenCalledWith(
          'workout-breakdown',
          sampleSession,
          recapWithPrs,
          'kg',
          expect.objectContaining({ background: 'light', bodyMapSex: 'female' }),
        );
      });
    } finally {
      renderSpy.mockRestore();
      clickSpy.mockRestore();
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it('resets activeIndex on Escape/session switch, guards unavailable clipboard, and places +N more exercises outside overflow-hidden list', async () => {
    const onDone = vi.fn();
    const origClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });

    const manyHighlights = Array.from({ length: 7 }, (_, i) => ({
      exerciseId: 'barbell-bench-press', // duplicate exerciseId intentionally tested (I4)
      exerciseName: `Lift ${i + 1}`,
      workingSets: 3,
      bestSetLabel: '80 kg × 8',
      hasPr: false,
    }));

    try {
      const { rerender } = render(
        <WorkoutRecapSheet
          open
          session={sampleSession}
          recap={{ ...recapWithPrs, exerciseHighlights: manyHighlights }}
          unit="kg"
          bodyMapSex="male"
          onDone={onDone}
        />,
      );

      // Move to slide 3 (index 2)
      fireEvent.click(screen.getAllByRole('tab')[2]);
      expect(screen.getAllByRole('tab')[2]).toHaveAttribute('aria-selected', 'true');

      // Copy must NOT flip to Copied when clipboard is unavailable (I7)
      fireEvent.click(screen.getByRole('button', { name: /^copy$/i }));
      expect(screen.queryByRole('button', { name: /^copied$/i })).toBeNull();

      // +1 more exercise sits outside the overflow-hidden list container (I5)
      const extraNote = screen.getByText(/\+1 more exercise/i);
      expect(extraNote.parentElement?.className).not.toContain('overflow-hidden');

      // Backdrop click dismisses WorkoutRecapSheet (Bug #7)
      fireEvent.click(screen.getByRole('dialog'));
      expect(onDone).toHaveBeenCalledTimes(1);

      // +1 more PR sits outside overflow-hidden list container (Bug #5) and singularizes 1 total rep (Bug #9)
      const manyPrs = Array.from({ length: 6 }, (_, i) => ({
        exerciseId: `ex-${i}`,
        exerciseName: `Lift ${i + 1}`,
        kind: 'e1rm' as const,
        valueLabel: '100 kg × 5',
        deltaLabel: '+2.5 kg e1RM',
      }));
      rerender(
        <WorkoutRecapSheet
          open
          session={{ ...sampleSession, id: 'wrk-43' }}
          recap={{
            ...recapWithPrs,
            kpis: { ...recapWithPrs.kpis, totalReps: 1, workingSets: 1 },
            prs: manyPrs,
            exerciseHighlights: manyHighlights,
          }}
          unit="kg"
          bodyMapSex="male"
          onDone={onDone}
        />,
      );
      expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');
      const extraPrNote = screen.getByText(/\+1 more PR$/i);
      expect(extraPrNote.parentElement?.className).not.toContain('overflow-hidden');
      expect(screen.getByText(/1 working set · 1 total rep$/i)).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'clipboard', { value: origClipboard, configurable: true });
    }
  });

  it('supports isHistorical mode (Workout Recap heading, no milestone bar, forwards isReopened to PNG) and replaces bg-current/10 track on streak slide', async () => {
    const renderSpy = vi
      .spyOn(shareCards, 'renderWorkoutRecapCardPng')
      .mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:mock-png');
    URL.revokeObjectURL = vi.fn();

    try {
      const { rerender } = render(
        <WorkoutRecapSheet
          open
          session={sampleSession}
          recap={{ ...recapWithPrs, workoutNumber: 50, isMilestoneHit: true, prevMilestone: 50, nextMilestone: 100 }}
          unit="kg"
          bodyMapSex="male"
          isHistorical
          onDone={vi.fn()}
        />,
      );

      expect(screen.getByRole('dialog', { name: 'Workout Recap' })).toBeInTheDocument();
      expect(screen.getByText('Workout Recap')).toBeInTheDocument();
      expect(screen.queryByText('Nice work!')).toBeNull();
      expect(screen.queryByText(/Milestone #50!/i)).toBeNull();
      expect(screen.getByText('Full Body A · 2026-12-14')).toBeInTheDocument();

      const streakSlideHistorical = screen.getByTestId('share-slide-streak-milestone');
      expect(streakSlideHistorical.textContent).not.toContain('Milestone #50 reached');
      expect(streakSlideHistorical.textContent).not.toContain('to #100');

      fireEvent.click(screen.getByRole('button', { name: /save png/i }));
      await waitFor(() => {
        expect(renderSpy).toHaveBeenCalledWith(
          'session-muscles',
          sampleSession,
          expect.anything(),
          'kg',
          expect.objectContaining({ isReopened: true }),
        );
      });

      // Live (non-historical, non-reopened) renders milestone track with explicit theme classes, never bg-current/10
      rerender(
        <WorkoutRecapSheet
          open
          session={sampleSession}
          recap={recapWithPrs}
          unit="kg"
          bodyMapSex="male"
          onDone={vi.fn()}
        />,
      );

      const streakSlideLive = screen.getByTestId('share-slide-streak-milestone');
      expect(streakSlideLive.innerHTML).not.toContain('bg-current/10');
      expect(streakSlideLive.innerHTML).toContain('bg-white/10');

      fireEvent.click(screen.getByRole('button', { name: /theme: dark/i }));
      expect(screen.getByTestId('share-slide-streak-milestone').innerHTML).toContain('bg-slate-900/10');

      fireEvent.click(screen.getByRole('button', { name: /theme: light/i }));
      expect(screen.getByTestId('share-slide-streak-milestone').innerHTML).toContain('bg-white/15');
    } finally {
      renderSpy.mockRestore();
      clickSpy.mockRestore();
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });
});
