import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MonthlyReportView } from '@/components/stats/monthly-report-view';
import { ShareCardCarousel } from '@/components/stats/share-card-carousel';
import { buildMonthlyReport, buildPeriodReport } from '@/lib/analytics/monthly-report';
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

  it('renders MuscleRadarChart (6 axes) and MuscleDistributionBars cleanly even when previous period has 0 sessions', () => {
    const { container } = render(
      <MonthlyReportView
        sessions={SESSIONS}
        catalogById={CATALOG_MAP}
        unit="kg"
        bodyMapSex="male"
        onInspectExercise={vi.fn()}
      />,
    );

    // 2026-12 has 0 sessions in previous month (2026-11)
    const radarSvg = screen.getByRole('img', { name: /muscle distribution radar/i });
    for (const axis of ['Back', 'Chest', 'Core', 'Shoulders', 'Arms', 'Legs']) {
      expect(radarSvg.textContent).toContain(axis);
    }
    expect(screen.getByText('Completed Sets')).toBeInTheDocument();

    const currentPoly = container.querySelector('[data-testid="radar-polygon-current"]');
    expect(currentPoly).not.toBeNull();
    expect(currentPoly?.getAttribute('points')).not.toContain('NaN');
    expect(container.querySelector('[data-testid="radar-polygon-previous"]')).toBeNull();

    // Muscle Focus section must not be crushed inside a 2-col parent grid alongside PRs
    const muscleSection = screen.getByText(/muscle focus/i).closest('section');
    expect(muscleSection?.parentElement?.className ?? '').not.toContain('md:grid-cols-2');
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

    // When gym explicitly disables plates (hasPlates: false), plate math is suppressed
    rerender(
      <ExerciseContextStrip
        exerciseId="barbell-bench-press"
        exerciseName="Barbell Bench Press"
        setCount={2}
        currentWeightKg={87.5}
        unit="kg"
        history={SESSIONS}
        config={cfg}
        gym={{ ...gym, hasPlates: false }}
        showProgression={false}
        showEquipmentMath
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('converts weights to lb for lb GymProfile plate solving and shows plateDelta / Pin # / catalog assisted direction', () => {
    const lbGym: GymProfile = {
      id: 'gym_lb',
      name: 'US Gym',
      plateUnit: 'lb',
      platePairs: { '45': 4, '35': 2, '25': 2, '10': 4, '5': 2, '2.5': 2 },
      barDefaultsKg: { barbell: 20.4117, ezBar: 11.34, trapBar: 20.4117, smith: 15 },
      createdAt: 1,
      updatedAt: 1,
    };

    const { rerender } = render(
      <ExerciseContextStrip
        exerciseId="barbell-bench-press"
        exerciseName="Barbell Bench Press"
        equipment="barbell"
        setCount={2}
        currentWeightKg={102.06} // 225 lb -> 2×45 lb per side on 45 lb bar
        prevWeightKg={61.24} // 135 lb -> 1×45 lb per side
        unit="lb"
        history={SESSIONS}
        config={{ id: 'barbell-bench-press', updatedAt: 1 }}
        gym={lbGym}
        showProgression={false}
        showEquipmentMath
      />,
    );

    const lbStrip = screen.getByTestId('exercise-context-strip');
    expect(lbStrip.textContent).toContain('2×45');
    expect(lbStrip.textContent).toContain('Add 45');

    // Pin # readout on machine pin stack
    rerender(
      <ExerciseContextStrip
        exerciseId="cable-row"
        exerciseName="Cable Row"
        equipment="cable"
        setCount={3}
        currentWeightKg={54}
        unit="kg"
        history={[]}
        config={{ id: 'cable-row', stackWeightsKg: [40, 47, 54, 61], updatedAt: 1 }}
        gym={null}
        showProgression={false}
        showEquipmentMath
      />,
    );
    expect(screen.getByTestId('exercise-context-strip').textContent).toContain('Pin #3');
  });

  it('renders 6-slide Period & Year-in-Review deck with exact month/quarter/year dot calendars, Flame streak, BodyMap, and WCAG-AA light PR accents', () => {
    const febSession: WorkoutSession = {
      ...SESSIONS[0],
      id: 'w_feb',
      date: '2026-02-14',
      startedAt: Date.parse('2026-02-14T10:00:00Z'),
      finishedAt: Date.parse('2026-02-14T11:00:00Z'),
    };
    const febReport = buildMonthlyReport('2026-02', [febSession], CATALOG_MAP, 'kg');
    const { container, rerender } = render(
      <ShareCardCarousel open report={febReport} unit="kg" bodyMapSex="male" onClose={vi.fn()} />,
    );

    // 6 pagination dots for the 6 slides
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(screen.getByTestId('share-slide-period-hero')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-activity-calendar')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-longest-streak')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-muscle-focus')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-top-exercises')).toBeInTheDocument();
    expect(screen.getByTestId('share-slide-period-prs')).toBeInTheDocument();

    // Slide 2 exact month day count (28 for Feb 2026)
    const calSlide = screen.getByTestId('share-slide-activity-calendar');
    expect(screen.getByText(/Workout this month · 1 active day$/i)).toBeInTheDocument();
    expect(calSlide.querySelectorAll('[data-cal-day]')).toHaveLength(28);

    // Cycle Dark -> Light theme: PR slide uses accessible dark-amber (#926706)
    fireEvent.click(screen.getByRole('button', { name: /theme: dark/i }));
    expect(screen.getByRole('button', { name: /theme: light/i })).toBeInTheDocument();
    const prSlide = screen.getByTestId('share-slide-period-prs');
    expect(prSlide.innerHTML).toContain('text-[#926706]');

    // Year report renders normalized "2026 in Review" (no duplicate "in Review") and 12-month dot matrix
    const yearReport = buildPeriodReport('year', '2026', [febSession, SESSIONS[1]], CATALOG_MAP, 'kg');
    rerender(
      <ShareCardCarousel open report={yearReport} unit="kg" bodyMapSex="female" onClose={vi.fn()} />,
    );
    const heroSlide = screen.getByTestId('share-slide-period-hero');
    expect(heroSlide).toHaveTextContent('2026 in Review');
    expect(heroSlide.textContent?.toLowerCase()).not.toContain('in review in review');
    expect(heroSlide.textContent?.toLowerCase()).not.toContain('compact cars');
    expect(heroSlide.textContent?.toLowerCase()).not.toContain('blue whales');
    expect(container.querySelectorAll('[data-cal-month]')).toHaveLength(12);
    expect(screen.getByTestId('share-slide-longest-streak')).toHaveTextContent(/Your Longest Streak/i);

    // Reopening or switching period resets activeIndex back to 0 (C1)
    fireEvent.click(screen.getAllByRole('tab')[3]);
    expect(screen.getAllByRole('tab')[3]).toHaveAttribute('aria-selected', 'true');
    rerender(
      <ShareCardCarousel open={false} report={yearReport} unit="kg" bodyMapSex="female" onClose={vi.fn()} />,
    );
    rerender(
      <ShareCardCarousel open report={febReport} unit="kg" bodyMapSex="female" onClose={vi.fn()} />,
    );
    expect(screen.getAllByRole('tab')[0]).toHaveAttribute('aria-selected', 'true');

    // Singular grammar check on 1-set, 1-week-streak report (Bug #9)
    const singularReport = {
      ...febReport,
      totalWorkingSets: 1,
      longestWeeklyStreak: 1,
      topExercises: [{ exerciseId: 'bench', name: 'Bench', sets: 1, sessions: 1, volumeKg: 80 }],
    };
    rerender(
      <ShareCardCarousel open report={singularReport} unit="kg" bodyMapSex="female" onClose={vi.fn()} />,
    );
    expect(screen.getByTestId('share-slide-period-hero')).toHaveTextContent(/1 set ·/i);
    expect(screen.getByText(/consistent week of training this month$/i)).toBeInTheDocument();
    expect(screen.getByText(/1 active day · 1 working set$/i)).toBeInTheDocument();
    expect(screen.getByText(/1 session · 1 set$/i)).toBeInTheDocument();
  });

  it('suppresses 0 kg prescriptions on weighted barbell lifts in ExerciseContextStrip', () => {
    const unweightedBenchHistory: WorkoutSession[] = [
      {
        ...SESSIONS[0],
        id: 'w_zero_bench',
        exercises: [
          {
            id: 'ex_zero',
            exerciseId: 'barbell-bench-press',
            nameSnapshot: 'Barbell Bench Press',
            sets: [
              { id: 'sz1', phase: 'work', type: 'normal', weightKg: 0, reps: 6, done: true },
              { id: 'sz2', phase: 'work', type: 'normal', weightKg: 0, reps: 6, done: true },
            ],
          },
        ],
      },
    ];

    const { container } = render(
      <ExerciseContextStrip
        exerciseId="barbell-bench-press"
        exerciseName="Barbell Bench Press"
        equipment="barbell"
        setCount={2}
        currentWeightKg={null}
        unit="kg"
        history={unweightedBenchHistory}
        config={{
          id: 'barbell-bench-press',
          progression: { policy: 'double', stepKg: 2.5, repsMin: 6, repsMax: 8 },
          updatedAt: 1,
        }}
        gym={null}
        showProgression
        showEquipmentMath={false}
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByText(/0 kg/i)).toBeNull();
  });

  it('highlights only the selected historical month bar in the 6-Month Volume chart', () => {
    render(
      <MonthlyReportView
        sessions={SESSIONS}
        catalogById={CATALOG_MAP}
        unit="kg"
        bodyMapSex="male"
        onInspectExercise={vi.fn()}
      />,
    );

    const select = screen.getByLabelText(/select report period/i);
    fireEvent.change(select, { target: { value: '2026-10' } });

    const chartSvg = screen.getByRole('img', { name: /6-month training comparison chart/i });
    const selectedBars = chartSvg.querySelectorAll('[data-selected-bar="true"]');
    expect(selectedBars).toHaveLength(1);
    expect(selectedBars[0]?.textContent).toContain('Oct');
  });
});
