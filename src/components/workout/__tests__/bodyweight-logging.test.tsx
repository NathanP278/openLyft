import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ExerciseCard } from '@/components/workout/exercise-card';
import { ExerciseContextStrip } from '@/components/workout/exercise-context-strip';
import { WorkoutStage } from '@/components/workout/workout-stage';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import { ExerciseDetailSheet } from '@/components/stats/exercise-detail-sheet';
import { db } from '@/lib/db/openlyft-db';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import * as catalogClient from '@/lib/exercises/catalog-client';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutExercise, WorkoutSession } from '@/types/workout';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/workout',
}));

const PUSH_UP_CATALOG: CatalogExercise = {
  id: 'push-up',
  name: 'Push-up',
  aliases: [],
  instructions: ['Lower chest to floor', 'Press back up'],
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps', 'front-delts'],
  equipment: 'bodyweight',
  bodyweightLoadPct: 0.64,
  bodyweightMode: 'bodyweight',
  biomechanicsNote: '~64% BW — standard horizontal push-up hand reaction force (Suprak et al., 2011).',
};

const ASSISTED_PULL_UP_CATALOG: CatalogExercise = {
  id: 'assisted-pull-up',
  name: 'Assisted Pull-up',
  aliases: [],
  instructions: ['Pull chin over bar'],
  primaryMuscle: 'lats',
  secondaryMuscles: ['biceps'],
  equipment: 'machine',
  assisted: true,
  bodyweightLoadPct: 0.95,
  bodyweightMode: 'assisted',
  biomechanicsNote: '~95% BW minus assistance — counterweight offsets suspended mass (de Leva, 1996).',
};

const PULL_UP_CATALOG: CatalogExercise = {
  id: 'pull-up',
  name: 'Pull-up',
  aliases: [],
  instructions: ['Pull chin over bar'],
  primaryMuscle: 'lats',
  secondaryMuscles: ['biceps'],
  equipment: 'bodyweight',
  bodyweightLoadPct: 0.95,
  bodyweightMode: 'bodyweight',
  biomechanicsNote: '~95% BW — suspended vertical pull (de Leva, 1996).',
};

const TEST_CATALOG: CatalogExercise[] = [
  PUSH_UP_CATALOG,
  ASSISTED_PULL_UP_CATALOG,
  PULL_UP_CATALOG,
];

describe('bodyweight logging UI, Adjust %, inline BW log & Detail views (Track 4 Task 4)', () => {
  beforeEach(async () => {
    mockPush.mockReset();
    await db.activeWorkout.clear();
    await db.workouts.clear();
    await db.exerciseConfigs.clear();
    await db.weightLogs.clear();
    await db.userSettings.put({
      ...createDefaultUserSettings(Date.now()),
      onboardingCompleted: true,
    });
    vi.restoreAllMocks();
    vi.spyOn(catalogClient, 'loadExerciseCatalog').mockResolvedValue(TEST_CATALOG);
  });

  it('renders +KG header, BW placeholder, and live effective load for bodyweight exercises and -KG for assisted exercises', () => {
    const pushUpEx: WorkoutExercise = {
      id: 'wex-pu',
      exerciseId: 'push-up',
      nameSnapshot: 'Push-up',
      bodyweightLoadPctSnapshot: 0.64,
      bodyweightModeSnapshot: 'bodyweight',
      sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: 12, done: false }],
    };

    const { rerender } = render(
      <ExerciseCard
        exercise={pushUpEx}
        equipment="bodyweight"
        catalogExercise={PUSH_UP_CATALOG}
        bodyweightKgSnapshot={80}
        unit="kg"
        prevHints={[{ weightKg: null, reps: 12 }]}
        showEffort={false}
        effortScale="rir"
        showIntensifiers={false}
        onCopyPrev={vi.fn()}
        onEditField={vi.fn()}
        onToggleDone={vi.fn()}
        onChangeSetKind={vi.fn()}
        onDuplicateSet={vi.fn()}
        onMoveSet={vi.fn()}
        onDeleteSet={vi.fn()}
        onAddSet={vi.fn()}
        onSwapExercise={vi.fn()}
        onRemoveExercise={vi.fn()}
      />,
    );

    expect(screen.getByText('+KG')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /set 1 weight/i })).toHaveTextContent('BW');
    expect(screen.getByTestId('bw-effective-load').textContent).toMatch(
      /Effective load: ~51\.2 kg \(64% of 80 kg BW\)/i,
    );

    const assistedEx: WorkoutExercise = {
      id: 'wex-apu',
      exerciseId: 'assisted-pull-up',
      nameSnapshot: 'Assisted Pull-up',
      bodyweightLoadPctSnapshot: 0.95,
      bodyweightModeSnapshot: 'assisted',
      sets: [{ id: 's2', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: false }],
    };

    rerender(
      <ExerciseCard
        exercise={assistedEx}
        equipment="machine"
        catalogExercise={ASSISTED_PULL_UP_CATALOG}
        bodyweightKgSnapshot={80}
        unit="kg"
        prevHints={[{ weightKg: 20, reps: 8 }]}
        showEffort={false}
        effortScale="rir"
        showIntensifiers={false}
        onCopyPrev={vi.fn()}
        onEditField={vi.fn()}
        onToggleDone={vi.fn()}
        onChangeSetKind={vi.fn()}
        onDuplicateSet={vi.fn()}
        onMoveSet={vi.fn()}
        onDeleteSet={vi.fn()}
        onAddSet={vi.fn()}
        onSwapExercise={vi.fn()}
        onRemoveExercise={vi.fn()}
      />,
    );

    expect(screen.getByText('-KG')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /set 1 weight/i })).toHaveTextContent('-20');
    expect(screen.getByTestId('bw-effective-load').textContent).toMatch(
      /Effective load: ~56 kg \(95% of 80 kg − 20 kg assist\)/i,
    );
  });

  it('supports Adjust % override (45% and 0% opt-out + re-enable) and inline 1-tap bodyweight logging in WorkoutStage', async () => {
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: Date.now() - 30_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Calisthenics',
      routineId: null,
      gymId: null,
      bodyWeightKgSnapshot: null,
      exercises: [
        {
          id: 'wex-1',
          exerciseId: 'push-up',
          nameSnapshot: 'Push-up',
          bodyweightLoadPctSnapshot: 0.64,
          bodyweightModeSnapshot: 'bodyweight',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: false }],
        },
      ],
      updatedAt: Date.now(),
    });

    render(<WorkoutStage />);

    // 1. Missing bodyweight prompt -> inline log 80 kg -> updates db.weightLogs & live draft
    const logBwBtn = await screen.findByRole('button', { name: /log bodyweight to calculate bw load/i });
    fireEvent.click(logBwBtn);
    const bwInput = screen.getByLabelText(/current bodyweight/i);
    fireEvent.change(bwInput, { target: { value: '80' } });
    fireEvent.click(screen.getByRole('button', { name: /save bodyweight/i }));

    await waitFor(async () => {
      expect(screen.getByTestId('bw-effective-load').textContent).toMatch(
        /Effective load: ~51\.2 kg \(64% of 80 kg BW\)/i,
      );
      const logs = await db.weightLogs.toArray();
      expect(logs.some((w) => Math.abs(w.weightKg - 80) < 0.01)).toBe(true);
      const draft = await db.activeWorkout.get('current');
      expect(draft?.bodyWeightKgSnapshot).toBe(80);
    });

    // 2. Click Adjust % -> change to 45% -> persists override & updates card to ~36 kg
    fireEvent.click(screen.getByRole('button', { name: /adjust %/i }));
    const pctInput = screen.getByLabelText(/^bodyweight load percentage$/i);
    fireEvent.change(pctInput, { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: /apply %/i }));

    await waitFor(async () => {
      expect(screen.getByTestId('bw-effective-load').textContent).toMatch(
        /Effective load: ~36 kg \(45% of 80 kg BW\)/i,
      );
      const cfg = await db.exerciseConfigs.get('push-up');
      expect(cfg?.bodyweightLoadPctOverride).toBe(0.45);
    });

    // 3. Set Adjust % to 0% -> opts out (mode: 'none') while keeping Adjust % accessible to re-enable
    fireEvent.click(screen.getByRole('button', { name: /adjust %/i }));
    fireEvent.change(screen.getByLabelText(/^bodyweight load percentage$/i), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /apply %/i }));

    await waitFor(async () => {
      const cfg = await db.exerciseConfigs.get('push-up');
      expect(cfg?.bodyweightLoadPctOverride).toBe(0);
      const draft = await db.activeWorkout.get('current');
      expect(draft?.exercises[0].bodyweightModeSnapshot).toBe('none');
      expect(screen.getByRole('button', { name: /adjust %/i })).toBeInTheDocument();
    });
  });

  it('displays signed + effective load labels in WorkoutDetailSheet and ExerciseDetailSheet History plus biomechanicsNote in About', async () => {
    const session: WorkoutSession = {
      id: 'wrk-detail-bw',
      date: '2026-12-14',
      startedAt: 1_765_500_000_000,
      finishedAt: 1_765_503_600_000,
      durationSec: 3600,
      pausedSec: 0,
      name: 'Upper BW',
      routineId: null,
      gymId: null,
      bodyWeightKgSnapshot: 80,
      exercises: [
        {
          id: 'wex-pu',
          exerciseId: 'push-up',
          nameSnapshot: 'Push-up',
          bodyweightLoadPctSnapshot: 0.64,
          bodyweightModeSnapshot: 'bodyweight',
          sets: [{ id: 's-pu', phase: 'work', type: 'normal', weightKg: null, reps: 12, done: true }],
        },
        {
          id: 'wex-pull',
          exerciseId: 'pull-up',
          nameSnapshot: 'Pull-up',
          bodyweightLoadPctSnapshot: 0.95,
          bodyweightModeSnapshot: 'bodyweight',
          sets: [{ id: 's-pull', phase: 'work', type: 'normal', weightKg: 10, reps: 8, done: true }],
        },
        {
          id: 'wex-assist',
          exerciseId: 'assisted-pull-up',
          nameSnapshot: 'Assisted Pull-up',
          bodyweightLoadPctSnapshot: 0.95,
          bodyweightModeSnapshot: 'assisted',
          sets: [{ id: 's-assist', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true }],
        },
      ],
      createdAt: 1_765_503_600_000,
      updatedAt: 1_765_503_600_000,
    };

    const catalogById = new Map(TEST_CATALOG.map((e) => [e.id, e]));

    const { unmount } = render(
      <WorkoutDetailSheet
        session={session}
        allSessions={[session]}
        catalogById={catalogById}
        unit="kg"
        onEdit={vi.fn()}
        onRepeat={vi.fn()}
        onSaveAsRoutine={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText(/BW \(~51\.2 kg\) × 12 reps/)).toBeInTheDocument();
    expect(screen.getByText(/\+10 kg \(~86 kg\) × 8 reps/)).toBeInTheDocument();
    expect(screen.getByText(/-20 kg \(~56 kg\) × 8 reps/)).toBeInTheDocument();
    unmount();

    await db.workouts.put(session);

    render(
      <ExerciseDetailSheet
        exerciseId="push-up"
        catalogById={catalogById}
        unit="kg"
        onClose={vi.fn()}
      />,
    );

    // History tab shows BW (~51.2 kg) × 12
    const tablist = await screen.findByRole('tablist', { name: /exercise detail sections/i });
    fireEvent.click(within(tablist).getByRole('tab', { name: /history/i }));
    expect(await screen.findByText(/BW \(~51\.2 kg\) × 12/)).toBeInTheDocument();

    // About tab shows Bodyweight Load Factor + biomechanicsNote
    fireEvent.click(within(tablist).getByRole('tab', { name: /about/i }));
    expect(await screen.findByText(/64% BW · Bodyweight/i)).toBeInTheDocument();
    expect(screen.getByText(/Suprak et al\., 2011/i)).toBeInTheDocument();
  });

  it('hides Adjust % banner on excluded 0% exercises, formats collapsed summary with signed+effective load, suppresses 0 kg progression strip, and blocks backwards assisted warmups', async () => {
    const stretchCatalog: CatalogExercise = {
      id: 'butterfly-stretch',
      name: 'Butterfly Stretch',
      aliases: [],
      instructions: [],
      primaryMuscle: 'gluteal',
      secondaryMuscles: [],
      equipment: 'bodyweight',
      bodyweightLoadPct: 0,
      bodyweightMode: 'none',
    };
    const stretchEx: WorkoutExercise = {
      id: 'wex-stretch',
      exerciseId: 'butterfly-stretch',
      nameSnapshot: 'Butterfly Stretch',
      bodyweightLoadPctSnapshot: 0,
      bodyweightModeSnapshot: 'none',
      sets: [{ id: 's-st', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: false }],
    };

    const { rerender } = render(
      <ExerciseCard
        exercise={stretchEx}
        equipment="bodyweight"
        catalogExercise={stretchCatalog}
        bodyweightKgSnapshot={80}
        unit="kg"
        prevHints={[]}
        showEffort={false}
        effortScale="rir"
        showIntensifiers={false}
        onChangeLoadPct={vi.fn()}
        onCopyPrev={vi.fn()}
        onEditField={vi.fn()}
        onToggleDone={vi.fn()}
        onChangeSetKind={vi.fn()}
        onDuplicateSet={vi.fn()}
        onMoveSet={vi.fn()}
        onDeleteSet={vi.fn()}
        onAddSet={vi.fn()}
        onSwapExercise={vi.fn()}
        onRemoveExercise={vi.fn()}
      />,
    );
    expect(screen.queryByText(/BW load off/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /adjust %/i })).not.toBeInTheDocument();

    // Collapsed assisted card must show signed+effective load (-20 kg (~56 kg)), NOT "@ 20 kg"
    const completedAssisted: WorkoutExercise = {
      id: 'wex-apu-done',
      exerciseId: 'assisted-pull-up',
      nameSnapshot: 'Assisted Pull-up',
      bodyweightLoadPctSnapshot: 0.95,
      bodyweightModeSnapshot: 'assisted',
      sets: [
        { id: 's1', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true },
        { id: 's2', phase: 'work', type: 'normal', weightKg: 30, reps: 8, done: true },
      ],
    };
    rerender(
      <ExerciseCard
        exercise={completedAssisted}
        equipment="machine"
        catalogExercise={ASSISTED_PULL_UP_CATALOG}
        bodyweightKgSnapshot={80}
        unit="kg"
        prevHints={[]}
        showEffort={false}
        effortScale="rir"
        showIntensifiers={false}
        onCopyPrev={vi.fn()}
        onEditField={vi.fn()}
        onToggleDone={vi.fn()}
        onChangeSetKind={vi.fn()}
        onDuplicateSet={vi.fn()}
        onMoveSet={vi.fn()}
        onDeleteSet={vi.fn()}
        onAddSet={vi.fn()}
        onSwapExercise={vi.fn()}
        onRemoveExercise={vi.fn()}
      />,
    );
    const collapsed = screen.getByTestId('exercise-card-wex-apu-done');
    expect(collapsed.getAttribute('data-collapsed')).toBe('true');
    expect(collapsed.textContent).toContain('-20 kg (~56 kg)');
    expect(collapsed.textContent).not.toContain('@ 30 kg');

    // ExerciseContextStrip must NOT prescribe "0 kg × N" on unweighted bodyweight lifts
    const bwHistory: WorkoutSession[] = [
      {
        id: 'wrk-pu-prev',
        date: '2026-12-10',
        startedAt: 1000,
        finishedAt: 2000,
        durationSec: 1000,
        pausedSec: 0,
        name: 'BW',
        routineId: null,
        gymId: null,
        bodyWeightKgSnapshot: 80,
        exercises: [
          {
            id: 'w1',
            exerciseId: 'push-up',
            nameSnapshot: 'Push-up',
            bodyweightLoadPctSnapshot: 0.64,
            bodyweightModeSnapshot: 'bodyweight',
            sets: [{ id: 'p1', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: true }],
          },
        ],
        createdAt: 2000,
        updatedAt: 2000,
      },
    ];
    const stripRender = render(
      <ExerciseContextStrip
        exerciseId="push-up"
        exerciseName="Push-up"
        equipment="bodyweight"
        setCount={3}
        currentWeightKg={null}
        unit="kg"
        history={bwHistory}
        config={{ id: 'push-up', progression: { policy: 'double', stepKg: 2.5, repsMin: 8, repsMax: 12 }, updatedAt: 1 }}
        gym={null}
        showProgression
        showEquipmentMath={false}
      />,
    );
    expect(stripRender.container.firstChild).toBeNull();
    stripRender.unmount();

    // Assisted lift Add Warm-Up Sets must NOT generate backwards ascending assistance sets
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: Date.now() - 10_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Assisted Check',
      routineId: null,
      gymId: null,
      bodyWeightKgSnapshot: 80,
      exercises: [
        {
          id: 'wex-assist-warm',
          exerciseId: 'assisted-pull-up',
          nameSnapshot: 'Assisted Pull-up',
          bodyweightLoadPctSnapshot: 0.95,
          bodyweightModeSnapshot: 'assisted',
          sets: [{ id: 's-aw', phase: 'work', type: 'normal', weightKg: 40, reps: 8, done: false }],
        },
      ],
      updatedAt: Date.now(),
    });
    render(<WorkoutStage />);
    const warmupBtn = await screen.findByRole('button', { name: /add warm-up sets/i });
    fireEvent.click(warmupBtn);
    expect(await screen.findByText(/assisted lifts/i)).toBeInTheDocument();
    const afterDraft = await db.activeWorkout.get('current');
    expect(afterDraft?.exercises[0].sets).toHaveLength(1);
  });

  it('shows contextual KeypadSheet labels (+KG/-KG), ignores empty Adjust %, supports >400 lb inline BW input, and formats assisted/BW Summary & drop sets accurately', async () => {
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: Date.now() - 10_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Keypad Check',
      routineId: null,
      gymId: null,
      bodyWeightKgSnapshot: null,
      exercises: [
        {
          id: 'wex-pu-kp',
          exerciseId: 'push-up',
          nameSnapshot: 'Push-up',
          bodyweightLoadPctSnapshot: 0.64,
          bodyweightModeSnapshot: 'bodyweight',
          sets: [{ id: 's-kp1', phase: 'work', type: 'normal', weightKg: null, reps: 10, done: false }],
        },
        {
          id: 'wex-apu-kp',
          exerciseId: 'assisted-pull-up',
          nameSnapshot: 'Assisted Pull-up',
          bodyweightLoadPctSnapshot: 0.95,
          bodyweightModeSnapshot: 'assisted',
          sets: [{ id: 's-kp2', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: false }],
        },
      ],
      updatedAt: Date.now(),
    });
    await db.userSettings.put({
      ...createDefaultUserSettings(Date.now()),
      weightUnit: 'lb',
      unitSystem: 'imperial',
      onboardingCompleted: true,
    });

    const { unmount } = render(<WorkoutStage />);
    // Open KeypadSheet on Push-up -> shows Added Weight (+lb)
    const puCard = await screen.findByTestId('exercise-card-wex-pu-kp');
    fireEvent.click(within(puCard).getByRole('button', { name: /set 1 weight/i }));
    expect(await screen.findByText(/added weight \(\+lb\)/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Open KeypadSheet on Assisted Pull-up -> shows Assistance (-lb)
    const apuCard = screen.getByTestId('exercise-card-wex-apu-kp');
    fireEvent.click(within(apuCard).getByRole('button', { name: /set 1 weight/i }));
    expect(await screen.findByText(/assistance \(-lb\)/i)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Empty Adjust % submit must NOT silently disable BW load to 0%
    fireEvent.click(within(puCard).getByRole('button', { name: /adjust %/i }));
    const pctNum = within(puCard).getByLabelText(/^bodyweight load percentage$/i);
    fireEvent.change(pctNum, { target: { value: '' } });
    fireEvent.click(within(puCard).getByRole('button', { name: /apply %/i }));
    expect((await db.activeWorkout.get('current'))?.exercises[0].bodyweightLoadPctSnapshot).toBe(0.64);

    // Inline BW input in lb supports >400 lb and includes unit in aria-label
    fireEvent.click(within(puCard).getByRole('button', { name: /log bodyweight to calculate bw load/i }));
    const bwInput = within(puCard).getByLabelText(/current bodyweight \(lb\)/i) as HTMLInputElement;
    expect(Number(bwInput.max)).toBeGreaterThanOrEqual(800);
    unmount();

    // Unsnapshotted assisted machine lift shows Load: Assisted (not Unweighted) in ExerciseDetailSheet
    const unsnapAssisted: WorkoutSession = {
      id: 'wrk-unsnap-assist',
      date: '2026-12-14',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1000,
      pausedSec: 0,
      name: 'Pull',
      bodyWeightKgSnapshot: null,
      exercises: [
        {
          id: 'wex-ua',
          exerciseId: 'assisted-pull-up',
          nameSnapshot: 'Assisted Pull-up',
          bodyweightLoadPctSnapshot: 0.95,
          bodyweightModeSnapshot: 'assisted',
          sets: [{ id: 'sua1', phase: 'work', type: 'normal', weightKg: 20, reps: 8, done: true }],
        },
      ],
      createdAt: 2000,
      updatedAt: 2000,
    };
    await db.workouts.put(unsnapAssisted);
    const catalogById = new Map(TEST_CATALOG.map((e) => [e.id, e]));
    render(
      <ExerciseDetailSheet
        exerciseId="assisted-pull-up"
        catalogById={catalogById}
        unit="kg"
        onClose={vi.fn()}
      />,
    );
    expect(await screen.findByText('Assisted')).toBeInTheDocument();
  });
});
