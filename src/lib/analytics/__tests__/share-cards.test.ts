import { describe, expect, it, vi } from 'vitest';
import {
  formatCompactVolume,
  formatDurationHuman,
  formatOrdinal,
  formatPeriodReviewHeading,
  renderShareCardPng,
  renderWorkoutRecapCardPng,
  type ShareCardBackground,
  type ShareSlideKind,
  type WorkoutRecapSlideId,
} from '@/lib/analytics/share-cards';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';
import type { WorkoutRecapData } from '@/lib/analytics/workout-recap';
import type { WorkoutSession } from '@/types/workout';

const SAMPLE_SESSION: WorkoutSession = {
  id: 'wrk-42',
  date: '2026-12-14',
  startedAt: 1_765_700_000_000,
  finishedAt: 1_765_704_740_000,
  durationSec: 4740,
  pausedSec: 0,
  name: 'Upper Body Strength',
  routineId: null,
  gymId: null,
  exercises: [],
  createdAt: 1_765_704_740_000,
  updatedAt: 1_765_704_740_000,
};

const SAMPLE_RECAP: WorkoutRecapData = {
  workoutNumber: 472,
  prevMilestone: 250,
  nextMilestone: 500,
  isMilestoneHit: false,
  streak: {
    activeWeeklyStreak: 12,
    thisWeekDays: 3,
    weeklyGoalDays: 4,
    goalMetThisWeek: false,
  },
  kpis: {
    durationSec: 4740,
    workingSets: 27,
    totalReps: 215,
    volumeKg: 12610,
    exerciseCount: 7,
    prCount: 2,
  },
  prs: [
    {
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      kind: 'e1rm',
      valueLabel: '100 kg × 5',
      deltaLabel: '+5 kg e1RM',
    },
    {
      exerciseId: 'weighted-pull-up',
      exerciseName: 'Weighted Pull-up',
      kind: 'weight',
      valueLabel: 'BW +20 kg × 6',
      deltaLabel: '+2.5 kg weight',
    },
  ],
  muscleSets: { chest: 6, lats: 5, triceps: 3, biceps: 2.5 },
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
    muscleSets: { chest: 10, lats: 8, quadriceps: 8 },
  },
  exerciseHighlights: [
    {
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      workingSets: 4,
      bestSetLabel: '100 kg × 5',
      hasPr: true,
    },
    {
      exerciseId: 'weighted-pull-up',
      exerciseName: 'Weighted Pull-up',
      workingSets: 4,
      bestSetLabel: 'BW +20 kg × 6',
      hasPr: true,
    },
  ],
};

const SAMPLE_REPORT: MonthlyReport = {
  periodKey: '2026',
  periodLabel: 'Year in Review · 2026',
  workoutCount: 157,
  totalDurationSec: 313_200,
  totalVolumeKg: 805_000,
  totalWorkingSets: 2_640,
  volumeComparison: '≈ 17.9 blue whales',
  workoutsDeltaPct: 14,
  durationDeltaPct: 12,
  volumeDeltaPct: 18,
  setsDeltaPct: 11,
  activeDates: ['2026-01-05', '2026-02-14', '2026-06-21', '2026-12-14'],
  longestWeeklyStreak: 30,
  sixMonthBars: [],
  prs: [
    {
      exerciseId: 'barbell-bench-press',
      exerciseName: 'Barbell Bench Press',
      kind: '1rm',
      value: 115,
      detail: '115 kg e1RM',
      date: '2026-12-14',
      workoutId: 'wrk-42',
    },
  ],
  muscleLoad: { chest: 180, lats: 165, quadriceps: 150, triceps: 90 },
  prevMuscleLoad: {},
  topMuscles: [
    { slug: 'chest', sets: 180 },
    { slug: 'lats', sets: 165 },
    { slug: 'quadriceps', sets: 150 },
    { slug: 'triceps', sets: 90 },
  ],
  topExercises: [
    { exerciseId: 'barbell-bench-press', name: 'Barbell Bench Press', sets: 160, sessions: 42, volumeKg: 142_000 },
    { exerciseId: 'barbell-full-squat', name: 'Barbell Full Squat', sets: 140, sessions: 38, volumeKg: 180_000 },
  ],
};

function createCanvasMock() {
  const fillTextCalls: Array<unknown[]> = [];
  const fillRectCalls: Array<unknown[]> = [];
  const shadowBlursDuringArc: number[] = [];
  const quadraticCurveTo = vi.fn();
  const mockCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    filter: 'none',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetY: 0,
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo,
    arc: vi.fn(() => {
      shadowBlursDuringArc.push(mockCtx.shadowBlur);
    }),
    arcTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn((...args: unknown[]) => {
      fillRectCalls.push(args);
    }),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn((...args: unknown[]) => {
      fillTextCalls.push(args);
    }),
    strokeText: vi.fn(),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    createRadialGradient: () => ({ addColorStop: vi.fn() }),
    // roundRect intentionally omitted to prove Safari <15.4 fallback
  };

  const origCreate = document.createElement.bind(document);
  const spy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag === 'canvas') {
      return {
        width: 0,
        height: 0,
        getContext: () => mockCtx,
        toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
      } as unknown as HTMLCanvasElement;
    }
    return origCreate(tag);
  }) as typeof document.createElement);

  return { spy, mockCtx, fillTextCalls, fillRectCalls, shadowBlursDuringArc, quadraticCurveTo };
}

describe('share-cards formatters & unified 1080x1350 Canvas renderer', () => {
  it('formats ordinals, compact volumes, human durations, and non-duplicated review headings accurately', () => {
    expect(formatOrdinal(1)).toBe('1st');
    expect(formatOrdinal(2)).toBe('2nd');
    expect(formatOrdinal(3)).toBe('3rd');
    expect(formatOrdinal(11)).toBe('11th');
    expect(formatOrdinal(12)).toBe('12th');
    expect(formatOrdinal(13)).toBe('13th');
    expect(formatOrdinal(42)).toBe('42nd');
    expect(formatOrdinal(472)).toBe('472nd');

    expect(formatCompactVolume(12_610, 'kg')).toBe('12,610 kg');
    expect(formatCompactVolume(805_000, 'kg')).toBe('805k kg');
    expect(formatCompactVolume(0, 'kg')).toBe('0 kg');

    expect(formatDurationHuman(4740, true)).toBe('1h 19m');
    expect(formatDurationHuman(30, true)).toBe('1m');
    expect(formatDurationHuman(0, false)).toBe('0m');
    expect(formatDurationHuman(313_200, false)).toBe('87h');

    expect(formatPeriodReviewHeading('2026', 'Year in Review · 2026')).toBe('2026 in Review');
    expect(formatPeriodReviewHeading('2026-Q4', 'Q4 2026')).toBe('Q4 2026 in Review');
    expect(formatPeriodReviewHeading('2026-12', 'December 2026')).toBe('December 2026');
  });

  it('renders all 6 WorkoutRecap slides across Dark, Light, and Transparent themes with bounded fillText and zero gimmicks', async () => {
    const { spy, fillTextCalls, fillRectCalls } = createCanvasMock();
    try {
      const slides: WorkoutRecapSlideId[] = [
        'session-muscles',
        'seven-day-rhythm',
        'workout-breakdown',
        'exercise-highlights',
        'personal-records',
        'streak-milestone',
      ];
      const themes: ShareCardBackground[] = ['dark', 'light', 'transparent'];

      for (const slide of slides) {
        for (const theme of themes) {
          fillRectCalls.length = 0;
          const startIdx = fillTextCalls.length;
          const blob = await renderWorkoutRecapCardPng(slide, SAMPLE_SESSION, SAMPLE_RECAP, 'kg', {
            background: theme,
            bodyMapSex: 'male',
          });
          expect(blob.type).toBe('image/png');
          expect(blob.size).toBeGreaterThan(0);

          if (theme === 'transparent') {
            // Transparent stickers must never paint an opaque 1080x1350 full-canvas background
            const hasFullBgRect = fillRectCalls.some(
              (args) => args[0] === 0 && args[1] === 0 && args[2] === 1080 && args[3] === 1350,
            );
            expect(hasFullBgRect).toBe(false);
          }

          const newCalls = fillTextCalls.slice(startIdx);
          expect(newCalls.length).toBeGreaterThan(0);
          for (const call of newCalls) {
            expect(typeof call[3]).toBe('number');
            expect(call[3] as number).toBeGreaterThan(0);
          }
        }
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('renders all 6 Period Review slides (plus legacy aliases) with bounded fillText and zero gimmicky metaphors', async () => {
    const { spy, fillTextCalls } = createCanvasMock();
    try {
      const slides: ShareSlideKind[] = [
        'period-hero',
        'activity-calendar',
        'longest-streak',
        'muscle-focus',
        'top-exercises',
        'period-prs',
        'overview',
        'muscles',
        'prs',
        'calendar',
      ];
      for (const slide of slides) {
        const startIdx = fillTextCalls.length;
        const blob = await renderShareCardPng(slide, SAMPLE_REPORT, 'kg', {
          background: 'dark',
          bodyMapSex: 'female',
        });
        expect(blob.type).toBe('image/png');
        const texts = fillTextCalls.slice(startIdx).map((c) => String(c[0]));
        for (const call of fillTextCalls.slice(startIdx)) {
          expect(typeof call[3]).toBe('number');
          expect(call[3] as number).toBeGreaterThan(0);
        }
        const joined = texts.join(' ').toLowerCase();
        expect(joined).not.toContain('blue whales');
        expect(joined).not.toContain('compact cars');
        expect(joined).not.toContain('grand pianos');
      }
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps Transparent Canvas shadows zeroed during shape/dot draws (C3)', async () => {
    const { spy, shadowBlursDuringArc } = createCanvasMock();
    try {
      await renderShareCardPng('activity-calendar', SAMPLE_REPORT, 'kg', {
        background: 'transparent',
      });
      expect(shadowBlursDuringArc.length).toBeGreaterThan(0);
      expect(shadowBlursDuringArc.every((blur) => blur === 0)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('prevents text column overlap on exercise-highlights/personal-records, singularizes 1-item labels, and draws Quarter active-day badges', async () => {
    const { spy, fillTextCalls } = createCanvasMock();
    try {
      const singularRecap: WorkoutRecapData = {
        ...SAMPLE_RECAP,
        kpis: { ...SAMPLE_RECAP.kpis, workingSets: 1, totalReps: 1 },
        exerciseHighlights: Array.from({ length: 7 }, (_, i) => ({
          exerciseId: `ex-${i}`,
          exerciseName: `Very Long Exercise Name Number ${i + 1}`,
          workingSets: 1,
          bestSetLabel: 'BW +100 kg × 12',
          hasPr: i === 0,
        })),
        prs: Array.from({ length: 6 }, (_, i) => ({
          exerciseId: `pr-${i}`,
          exerciseName: `Very Long PR Lift Name ${i + 1}`,
          kind: 'e1rm',
          valueLabel: '225.5 lb × 12',
          deltaLabel: '+5 lb e1RM',
        })),
      };

      const startIdx = fillTextCalls.length;
      await renderWorkoutRecapCardPng('workout-breakdown', SAMPLE_SESSION, singularRecap, 'kg');
      await renderWorkoutRecapCardPng('exercise-highlights', SAMPLE_SESSION, singularRecap, 'kg');
      await renderWorkoutRecapCardPng('personal-records', SAMPLE_SESSION, singularRecap, 'kg');

      const recapCalls = fillTextCalls.slice(startIdx);
      const joinedRecap = recapCalls.map((c) => String(c[0])).join(' | ');
      expect(joinedRecap).toContain('1 total rep');
      expect(joinedRecap).not.toContain('1 total reps');
      expect(joinedRecap).toContain('+1 more exercise');
      expect(joinedRecap).not.toContain('+1 more exercises');
      expect(joinedRecap).toContain('+1 more PR');
      expect(joinedRecap).not.toContain('+1 more PRs');

      // Check non-overlapping maxWidth bounds: left(x + maxWidth) < right(x - maxWidth)
      const exRowName = recapCalls.find((c) => String(c[0]).startsWith('Very Long Exercise Name'));
      const exRowVal = recapCalls.find((c) => String(c[0]).includes('BW +100 kg × 12'));
      expect((exRowName?.[1] as number) + (exRowName?.[3] as number)).toBeLessThan(
        (exRowVal?.[1] as number) - (exRowVal?.[3] as number),
      );

      const prRowName = recapCalls.find((c) => String(c[0]).startsWith('Very Long PR Lift Name'));
      const prRowVal = recapCalls.find((c) => String(c[0]) === '225.5 lb × 12');
      expect((prRowName?.[1] as number) + (prRowName?.[3] as number)).toBeLessThan(
        (prRowVal?.[1] as number) - (prRowVal?.[3] as number),
      );

      const quarterReport: MonthlyReport = {
        ...SAMPLE_REPORT,
        periodKey: '2026-Q4',
        periodLabel: 'Q4 2026',
        totalWorkingSets: 1,
        longestWeeklyStreak: 1,
        activeDates: ['2026-10-05'],
        topMuscles: [{ slug: 'chest', sets: 1 }],
        topExercises: [{ exerciseId: 'bench', name: 'Bench', sets: 1, sessions: 1, volumeKg: 80 }],
      };
      const qStart = fillTextCalls.length;
      await renderShareCardPng('activity-calendar', quarterReport, 'kg');
      await renderShareCardPng('longest-streak', quarterReport, 'kg');
      await renderShareCardPng('muscle-focus', quarterReport, 'kg');
      await renderShareCardPng('top-exercises', quarterReport, 'kg');

      const qTexts = fillTextCalls.slice(qStart).map((c) => String(c[0])).join(' | ');
      expect(qTexts).toContain('1d');
      expect(qTexts).toContain('consistent week of training this quarter');
      expect(qTexts).not.toContain('1 sets');
      expect(qTexts).not.toContain('1 working sets');
    } finally {
      spy.mockRestore();
    }
  });
});
