import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import SessionsPage from '@/app/sessions/page';
import HomePage from '@/app/page';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/sessions',
}));

const MOCK_CATALOG: CatalogExercise[] = [
  {
    id: 'lat-pulldown',
    name: 'Lat Pulldown',
    aliases: [],
    artSlug: 'lat-pulldown',
    instructions: [],
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps', 'upper-back', 'rear-delts'],
    equipment: 'cable',
  },
  {
    id: 'bench-press',
    name: 'Barbell Bench Press',
    aliases: [],
    artSlug: 'bench-press',
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['front-delts', 'triceps'],
    equipment: 'barbell',
  },
  {
    id: 'incline-db-press',
    name: 'Incline Dumbbell Press',
    aliases: [],
    artSlug: 'incline-db-press',
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['front-delts', 'triceps'],
    equipment: 'dumbbell',
  },
  {
    id: 'lateral-raise',
    name: 'Lateral Raise',
    aliases: [],
    artSlug: 'lateral-raise',
    instructions: [],
    primaryMuscle: 'side-delts',
    secondaryMuscles: ['trapezius'],
    equipment: 'dumbbell',
  },
  {
    id: 'tricep-pushdown',
    name: 'Tricep Pushdown',
    aliases: [],
    artSlug: 'tricep-pushdown',
    instructions: [],
    primaryMuscle: 'triceps',
    secondaryMuscles: [],
    equipment: 'cable',
  },
  {
    id: 'cable-fly',
    name: 'Cable Fly',
    aliases: [],
    artSlug: 'cable-fly',
    instructions: [],
    primaryMuscle: 'chest',
    secondaryMuscles: ['front-delts'],
    equipment: 'cable',
  },
  {
    id: 'plank-hold',
    name: 'Plank',
    aliases: [],
    artSlug: 'plank',
    instructions: [],
    primaryMuscle: 'abs',
    secondaryMuscles: ['obliques'],
    equipment: 'bodyweight',
  },
];

vi.mock('@/lib/exercises/catalog-client', () => ({
  loadExerciseCatalog: () => Promise.resolve(MOCK_CATALOG),
  peekExerciseArt: () => null,
  loadExerciseArt: () => Promise.resolve(null),
}));

function makeSession(overrides: Partial<WorkoutSession> & Pick<WorkoutSession, 'id' | 'name' | 'date' | 'startedAt' | 'finishedAt'>): WorkoutSession {
  return {
    durationSec: 3000,
    pausedSec: 0,
    exercises: [],
    createdAt: overrides.startedAt,
    updatedAt: overrides.finishedAt,
    ...overrides,
  };
}

describe('SessionsPage feed & Dashboard cleanup', () => {
  beforeEach(async () => {
    mockPush.mockReset();
    await Promise.all([
      db.workouts.clear(),
      db.routines.clear(),
      db.restDays.clear(),
      db.customExercises.clear(),
      db.exerciseConfigs.clear(),
      db.gymProfiles.clear(),
      db.userSettings.clear(),
      db.activeWorkout.clear(),
      db.trainingDays.clear(),
    ]);
  });

  it('renders reverse-chronological feed cards with KPIs, 21-muscle bars, mini BodyMap, 4+ exercise preview, and volume delta pill (omitted when prior volume is 0)', async () => {
    const priorPush = makeSession({
      id: 'w-push-1',
      name: 'Push Day',
      routineId: 'rtn-push',
      date: '2026-12-10',
      startedAt: Date.UTC(2026, 11, 10, 17, 0),
      finishedAt: Date.UTC(2026, 11, 10, 17, 50),
      durationSec: 3000,
      exercises: [
        {
          id: 'ex-p1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'sp-1', phase: 'work', type: 'normal', weightKg: 80, reps: 10, done: true },
          ],
        },
      ],
    });

    // Latest Push Day: 5 exercises, higher volume (+25% vs priorPush), sets a PR
    const latestPush = makeSession({
      id: 'w-push-2',
      name: 'Push Day',
      routineId: 'rtn-push',
      date: '2026-12-18',
      startedAt: Date.UTC(2026, 11, 18, 18, 15),
      finishedAt: Date.UTC(2026, 11, 18, 19, 10),
      durationSec: 3300,
      note: 'Felt strong on top set.',
      exercises: [
        {
          id: 'ex-1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 's-1', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: true },
          ],
        },
        {
          id: 'ex-2',
          exerciseId: 'incline-db-press',
          nameSnapshot: 'Incline Dumbbell Press',
          sets: [
            { id: 's-2', phase: 'work', type: 'normal', weightKg: 0, reps: 0, done: true },
          ],
        },
        {
          id: 'ex-3',
          exerciseId: 'lateral-raise',
          nameSnapshot: 'Lateral Raise',
          supersetGroupId: 'ss-1',
          supersetMode: 'superset',
          sets: [
            { id: 's-3', phase: 'work', type: 'normal', weightKg: 0, reps: 0, done: true },
          ],
        },
        {
          id: 'ex-4',
          exerciseId: 'tricep-pushdown',
          nameSnapshot: 'Tricep Pushdown',
          supersetGroupId: 'ss-1',
          supersetMode: 'superset',
          sets: [
            { id: 's-4', phase: 'work', type: 'normal', weightKg: 0, reps: 0, done: true },
          ],
        },
        {
          id: 'ex-5',
          exerciseId: 'cable-fly',
          nameSnapshot: 'Cable Fly',
          sets: [
            { id: 's-5', phase: 'work', type: 'normal', weightKg: 0, reps: 0, done: true },
          ],
        },
      ],
    });

    // Zero-volume prior core session + latest core session -> must NOT render volume delta pill
    const priorCore = makeSession({
      id: 'w-core-1',
      name: 'Core Mobility',
      date: '2026-12-11',
      startedAt: Date.UTC(2026, 11, 11, 10, 0),
      finishedAt: Date.UTC(2026, 11, 11, 10, 20),
      durationSec: 1200,
      exercises: [
        {
          id: 'ex-c1',
          exerciseId: 'plank-hold',
          nameSnapshot: 'Plank',
          sets: [{ id: 'sc-1', phase: 'work', type: 'normal', durationSec: 60, done: true }],
        },
      ],
    });
    const latestCore = makeSession({
      id: 'w-core-2',
      name: 'Core Mobility',
      date: '2026-12-15',
      startedAt: Date.UTC(2026, 11, 15, 10, 0),
      finishedAt: Date.UTC(2026, 11, 15, 10, 25),
      durationSec: 1500,
      exercises: [
        {
          id: 'ex-c2',
          exerciseId: 'plank-hold',
          nameSnapshot: 'Plank',
          sets: [{ id: 'sc-2', phase: 'work', type: 'normal', durationSec: 90, done: true }],
        },
      ],
    });

    await db.workouts.bulkPut([priorPush, latestPush, priorCore, latestCore]);

    render(<SessionsPage />);

    const cards = await screen.findAllByTestId('session-feed-card');
    expect(cards).toHaveLength(4);

    // Reverse chronological order: latestPush (Dec 18), latestCore (Dec 15), priorCore (Dec 11), priorPush (Dec 10)
    expect(within(cards[0]).getByText('Push Day')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Core Mobility')).toBeInTheDocument();
    expect(within(cards[0]).getByTestId('volume-delta-pill')).toHaveTextContent('+25% vol');

    // Prior core had 0 kg working volume -> volume delta pill must be omitted
    expect(within(cards[1]).queryByTestId('volume-delta-pill')).not.toBeInTheDocument();

    // 21-muscle split bars + compact BodyMap on card 0
    await waitFor(() => {
      const bars = within(cards[0]).getAllByTestId('feed-muscle-bar');
      expect(bars.length).toBeGreaterThan(0);
      expect(bars.length).toBeLessThanOrEqual(3);
    });
    expect(
      within(cards[0]).queryByTestId('body-map') ?? within(cards[0]).queryByTestId('body-map-loading'),
    ).toBeInTheDocument();

    // First 4 exercises rendered + "See all 5 exercises"
    expect(within(cards[0]).getByText('Barbell Bench Press')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Incline Dumbbell Press')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Lateral Raise')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Tricep Pushdown')).toBeInTheDocument();
    expect(within(cards[0]).queryByText('Cable Fly')).not.toBeInTheDocument();
    expect(within(cards[0]).getByText(/See all 5 exercises/i)).toBeInTheDocument();
  });

  it('filters by search query, PRs Only toggle, and 21-muscle granular filter including secondary muscles', async () => {
    const pullSession = makeSession({
      id: 'w-pull',
      name: 'Back Focus',
      date: '2026-12-16',
      startedAt: Date.UTC(2026, 11, 16, 16, 0),
      finishedAt: Date.UTC(2026, 11, 16, 16, 45),
      durationSec: 2700,
      exercises: [
        {
          id: 'ex-lat',
          exerciseId: 'lat-pulldown', // primary: lats, secondary: biceps, upper-back, rear-delts
          nameSnapshot: 'Lat Pulldown',
          sets: [{ id: 'sl-1', phase: 'work', type: 'normal', weightKg: 65, reps: 10, done: true }],
        },
      ],
    });

    const push1 = makeSession({
      id: 'w-push-a',
      name: 'Chest Press A',
      date: '2026-12-10',
      startedAt: Date.UTC(2026, 11, 10, 12, 0),
      finishedAt: Date.UTC(2026, 11, 10, 12, 40),
      durationSec: 2400,
      exercises: [
        {
          id: 'ex-b1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 'sb-1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
        },
      ],
    });

    const push2Pr = makeSession({
      id: 'w-push-b',
      name: 'Chest Press B',
      date: '2026-12-17',
      startedAt: Date.UTC(2026, 11, 17, 12, 0),
      finishedAt: Date.UTC(2026, 11, 17, 12, 45),
      durationSec: 2700,
      exercises: [
        {
          id: 'ex-b2',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 'sb-2', phase: 'work', type: 'normal', weightKg: 90, reps: 10, done: true }],
        },
      ],
    });

    await db.workouts.bulkPut([pullSession, push1, push2Pr]);
    render(<SessionsPage />);

    await waitFor(() => {
      expect(screen.getAllByTestId('session-feed-card')).toHaveLength(3);
    });

    // 1. Search by exercise name
    const searchInput = screen.getByLabelText('Search sessions');
    fireEvent.change(searchInput, { target: { value: 'Lat Pulldown' } });
    await waitFor(() => {
      const visible = screen.getAllByTestId('session-feed-card');
      expect(visible).toHaveLength(1);
      expect(within(visible[0]).getByText('Back Focus')).toBeInTheDocument();
    });

    // Clear search
    fireEvent.change(searchInput, { target: { value: '' } });
    await waitFor(() => {
      expect(screen.getAllByTestId('session-feed-card')).toHaveLength(3);
    });

    // 2. 21-muscle granular filter: 'biceps' matches pullSession where biceps is a SECONDARY muscle
    const muscleSelect = screen.getByLabelText('Filter by muscle');
    fireEvent.change(muscleSelect, { target: { value: 'biceps' } });
    await waitFor(() => {
      const visible = screen.getAllByTestId('session-feed-card');
      expect(visible).toHaveLength(1);
      expect(within(visible[0]).getByText('Back Focus')).toBeInTheDocument();
    });

    // Reset muscle filter
    fireEvent.change(muscleSelect, { target: { value: 'all' } });
    await waitFor(() => {
      expect(screen.getAllByTestId('session-feed-card')).toHaveLength(3);
    });

    // 3. PRs Only filter
    fireEvent.click(screen.getByRole('button', { name: 'PRs Only' }));
    await waitFor(() => {
      const visible = screen.getAllByTestId('session-feed-card');
      expect(visible).toHaveLength(1);
      expect(within(visible[0]).getByText('Chest Press B')).toBeInTheDocument();
    });
  });

  it('opens WorkoutDetailSheet in place on card tap and WorkoutRecapSheet in historical mode on Share Recap', async () => {
    const session = makeSession({
      id: 'w-detail',
      name: 'Upper Power',
      date: '2026-12-19',
      startedAt: Date.UTC(2026, 11, 19, 9, 0),
      finishedAt: Date.UTC(2026, 11, 19, 9, 50),
      durationSec: 3000,
      exercises: [
        {
          id: 'ex-u1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 'su-1', phase: 'work', type: 'normal', weightKg: 95, reps: 5, done: true }],
        },
      ],
    });
    await db.workouts.put(session);

    render(<SessionsPage />);
    const card = await screen.findByTestId('session-feed-card');

    // Semantic heading remains accessible (stretched-link button lives inside <h2>, not wrapping it)
    const heading = within(card).getByRole('heading', { level: 2 });
    expect(heading).toHaveTextContent('Upper Power');
    const bodyMapEl =
      within(card).queryByTestId('body-map') ?? within(card).queryByTestId('body-map-loading');
    expect(bodyMapEl?.className).toContain('h-24!');

    // Tap card body -> opens WorkoutDetailSheet in place
    fireEvent.click(within(card).getByRole('button', { name: /View Upper Power details/i }));
    const detailDialog = await screen.findByRole('dialog', { name: /Workout details: Upper Power/i });
    expect(detailDialog).toBeInTheDocument();

    // Inspect an exercise inside WorkoutDetailSheet -> pressing Escape closes only ExerciseDetailSheet
    fireEvent.click(within(detailDialog).getByRole('button', { name: /Barbell Bench Press/i }));
    const exerciseDialog = await screen.findByRole('dialog', { name: /Barbell Bench Press/i });
    expect(exerciseDialog).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Barbell Bench Press/i })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: /Workout details: Upper Power/i })).toBeInTheDocument();

    // Close detail sheet
    fireEvent.click(screen.getByRole('button', { name: 'Close workout details' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /Workout details: Upper Power/i })).not.toBeInTheDocument();
    });

    // Tap Share Recap on card footer -> opens WorkoutRecapSheet in historical mode ("Workout Recap")
    fireEvent.click(within(card).getByRole('button', { name: /Share Recap/i }));
    const recapDialog = await screen.findByRole('dialog', { name: 'Workout Recap' });
    expect(recapDialog).toBeInTheDocument();
    expect(within(recapDialog).getByText('Workout Recap')).toBeInTheDocument();
  });

  it('suspends WorkoutDetailSheet focus trap while ExerciseDetailSheet is stacked on top (Tab stays in ExerciseDetailSheet, Escape closes only top dialog)', async () => {
    const session = makeSession({
      id: 'w-stacked-a11y',
      name: 'Stacked Focus Test',
      date: '2026-12-19',
      startedAt: Date.UTC(2026, 11, 19, 10, 0),
      finishedAt: Date.UTC(2026, 11, 19, 10, 45),
      durationSec: 2700,
      exercises: [
        {
          id: 'ex-s1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 'ss-1', phase: 'work', type: 'normal', weightKg: 100, reps: 5, done: true }],
        },
      ],
    });
    await db.workouts.put(session);

    // Simulate visible layout in jsdom so useDialogA11y's offsetParent visibility filter includes dialog controls
    const offsetParentSpy = vi
      .spyOn(HTMLElement.prototype, 'offsetParent', 'get')
      .mockReturnValue(document.body);

    try {
      render(<SessionsPage />);
      const card = await screen.findByTestId('session-feed-card');

      fireEvent.click(within(card).getByRole('button', { name: /View Stacked Focus Test details/i }));
      const detailDialog = await screen.findByRole('dialog', {
        name: /Workout details: Stacked Focus Test/i,
      });

      fireEvent.click(within(detailDialog).getByRole('button', { name: /Barbell Bench Press/i }));
      const exerciseDialog = await screen.findByRole('dialog', { name: /Barbell Bench Press/i });

      const exerciseButtons = within(exerciseDialog).getAllByRole('button');
      expect(exerciseButtons.length).toBeGreaterThanOrEqual(2);

      // Focus the last button inside ExerciseDetailSheet and press Tab -> wraps inside ExerciseDetailSheet,
      // never pulled back into WorkoutDetailSheet.
      const lastExerciseBtn = exerciseButtons[exerciseButtons.length - 1];
      lastExerciseBtn.focus();
      expect(document.activeElement).toBe(lastExerciseBtn);

      fireEvent.keyDown(window, { key: 'Tab' });
      expect(exerciseDialog.contains(document.activeElement)).toBe(true);
      expect(detailDialog.contains(document.activeElement)).toBe(false);

      // Shift+Tab from first focusable inside ExerciseDetailSheet also stays inside ExerciseDetailSheet.
      fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
      expect(exerciseDialog.contains(document.activeElement)).toBe(true);
      expect(detailDialog.contains(document.activeElement)).toBe(false);

      // Escape closes only ExerciseDetailSheet and leaves WorkoutDetailSheet open.
      fireEvent.keyDown(window, { key: 'Escape' });
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: /Barbell Bench Press/i })).not.toBeInTheDocument();
      });
      expect(
        screen.getByRole('dialog', { name: /Workout details: Stacked Focus Test/i }),
      ).toBeInTheDocument();
    } finally {
      offsetParentSpy.mockRestore();
    }
  });

  it('streamlines HomePage by removing Recent Sessions and linking View Sessions to /sessions', async () => {
    const session = makeSession({
      id: 'w-home',
      name: 'Leg Day',
      date: '2026-12-19',
      startedAt: Date.UTC(2026, 11, 19, 9, 0),
      finishedAt: Date.UTC(2026, 11, 19, 9, 45),
      durationSec: 2700,
      exercises: [
        {
          id: 'ex-h1',
          exerciseId: 'bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [{ id: 'sh-1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
        },
      ],
    });
    await db.workouts.put(session);

    render(<HomePage />);

    expect(screen.queryByText('Recent Sessions')).not.toBeInTheDocument();
    const viewSessionsLink = screen.getByRole('link', { name: /View Sessions/i });
    expect(viewSessionsLink).toHaveAttribute('href', '/sessions');
  });
});
