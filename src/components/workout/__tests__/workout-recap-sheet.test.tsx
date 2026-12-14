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

  it('renders Share Card PNG safely when ctx.roundRect is unavailable, bounds fillText with maxWidth, and sets aria-expanded', () => {
    const fillText = vi.fn();
    const arcTo = vi.fn();
    const origCreate = document.createElement.bind(document);
    const clickMock = vi.fn();
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 0,
            font: '',
            fillRect: vi.fn(),
            beginPath: vi.fn(),
            moveTo: vi.fn(),
            arcTo,
            closePath: vi.fn(),
            fill: vi.fn(),
            stroke: vi.fn(),
            fillText,
            // roundRect intentionally omitted to verify Safari <15.4 fallback
          }),
          toDataURL: () => 'data:image/png;base64,AAAA',
        } as unknown as HTMLCanvasElement;
      }
      if (tag === 'a') {
        return { href: '', download: '', click: clickMock } as unknown as HTMLAnchorElement;
      }
      return origCreate(tag);
    }) as typeof document.createElement);

    try {
      render(
        <WorkoutRecapSheet
          open
          session={sampleSession}
          recap={recapWithPrs}
          unit="kg"
          bodyMapSex="male"
          onDone={vi.fn()}
        />,
      );

      const shareBtn = screen.getByRole('button', { name: /share card/i });
      expect(shareBtn).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(shareBtn);
      expect(shareBtn).toHaveAttribute('aria-expanded', 'true');

      fireEvent.click(screen.getByRole('button', { name: /download png/i }));
      expect(clickMock).toHaveBeenCalledTimes(1);
      expect(arcTo).toHaveBeenCalled();
      expect(fillText).toHaveBeenCalled();
      // Every fillText call must supply a finite maxWidth (4th arg)
      for (const call of fillText.mock.calls) {
        expect(typeof call[3]).toBe('number');
        expect(call[3]).toBeGreaterThan(0);
      }
    } finally {
      createSpy.mockRestore();
    }
  });

  it('keeps WorkoutRecapSheet scrollable on mobile and scrolls the Share Card into view when toggled open', () => {
    const scrollIntoViewMock = vi.fn();
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoViewMock;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    try {
      render(
        <WorkoutRecapSheet
          open
          session={sampleSession}
          recap={recapWithPrs}
          unit="kg"
          bodyMapSex="male"
          onDone={vi.fn()}
        />,
      );

      const dialog = screen.getByRole('dialog', { name: /workout complete/i });
      const sheet = dialog.querySelector('.modal-viewport-sheet');
      expect(sheet).not.toBeNull();
      expect(sheet?.className).toContain('overflow-y-auto');
      expect(sheet?.className).toContain('overscroll-contain');

      fireEvent.click(screen.getByRole('button', { name: /share card/i }));
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
      rafSpy.mockRestore();
    }
  });
});
