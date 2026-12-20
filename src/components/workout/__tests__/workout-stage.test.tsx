import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WorkoutStage } from '@/components/workout/workout-stage';
import { appendSetToExercise } from '@/components/workout/workout-stage-helpers';
import { MuscleDistributionSheet } from '@/components/workout/muscle-distribution-sheet';
import { PocketLock } from '@/components/workout/pocket-lock';
import { RestBar } from '@/components/workout/rest-bar';
import { useTimerStore } from '@/lib/pwa/timer-store';
import { useUiStore } from '@/stores/ui-store';
import * as soundLib from '@/lib/pwa/sound';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { cacheDb, db } from '@/lib/db/openlyft-db';
import { TrainingDaySchema, WorkoutSessionSchema } from '@/lib/db/backup';
import type { ActiveWorkoutDraft, WorkoutSession } from '@/types/workout';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/workout',
}));

describe('WorkoutStage & PocketLock integration', () => {
  beforeEach(async () => {
    mockPush.mockReset();
    useTimerStore.getState().skipTimer();
    useUiStore.getState().dismissUndoToast();
    await db.activeWorkout.clear();
    await db.workouts.clear();
    await db.trainingDays.clear();
    await db.routines.clear();
    await db.userSettings.clear();
    await db.exerciseConfigs.clear();
    await cacheDb.exercises.clear();

    await cacheDb.exercises.put({
      id: 'barbell-bench-press',
      name: 'Barbell Bench Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
    });

    const prevWorkout: WorkoutSession = {
      id: 'wrk_prev',
      date: '2026-12-08',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1800,
      pausedSec: 0,
      name: 'Push Day',
      exercises: [
        {
          id: 'wex_prev',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'ps1', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
            { id: 'ps2', phase: 'work', type: 'normal', weightKg: 82.5, reps: 8, done: true },
          ],
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    };
    await db.workouts.put(prevWorkout);

    const draft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: Date.now() - 120_000,
      pausedSec: 0,
      name: 'Push Day',
      exercises: [
        {
          id: 'wex_1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: null, reps: null, done: false, restSecOverride: 90 },
            { id: 's2', phase: 'work', type: 'normal', weightKg: null, reps: null, done: false, restSecOverride: 90 },
          ],
        },
      ],
      updatedAt: Date.now(),
    };
    await db.activeWorkout.put(draft);
  });

  it('copies PREV values, auto-collapses completed exercise, starts rest timer, and saves session + trainingDays on finish', async () => {
    render(<WorkoutStage />);

    // Wait for draft & previous history to hydrate
    const prevBtn = await screen.findByRole('button', {
      name: /copy previous 82\.5 kg × 8 for set 1/i,
    });
    fireEvent.click(prevBtn);

    // Check set 1 and set 2
    const checkSet1 = await screen.findByRole('button', { name: /complete set 1/i });
    fireEvent.click(checkSet1);

    await waitFor(() => {
      expect(useTimerStore.getState().mode).toBe('rest');
    });

    const checkSet2 = await screen.findByRole('button', { name: /complete set 2/i });
    fireEvent.click(checkSet2);

    // Exercise 1 should auto-collapse into a 1-line summary pill
    await waitFor(() => {
      const card = screen.getByTestId('exercise-card-wex_1');
      expect(card.getAttribute('data-collapsed')).toBe('true');
    });

    // Open Finish sheet and save
    fireEvent.click(screen.getByRole('button', { name: /^finish$/i }));
    const confirmFinish = await screen.findByRole('button', {
      name: /finish & save workout/i,
    });
    fireEvent.click(confirmFinish);

    await waitFor(async () => {
      expect(await db.activeWorkout.get('current')).toBeUndefined();
      const workouts = await db.workouts.where('date').equals('2026-12-11').toArray();
      expect(workouts).toHaveLength(1);
      expect(() => WorkoutSessionSchema.parse(workouts[0])).not.toThrow();

      const day = await db.trainingDays.get('2026-12-11');
      expect(day).toBeDefined();
      expect(() => TrainingDaySchema.parse(day)).not.toThrow();
      expect(day!.workingSets).toBe(2);
      expect(day!.primaryMuscles).toContain('chest');
    });
  });

  it('renders OLED PocketLock with next set summary and press-and-hold unlock control', () => {
    const onUnlock = vi.fn();
    render(
      <PocketLock
        open
        nextSetSummary="Bench Press · Set 3 · 80 kg × 8"
        onUnlock={onUnlock}
      />,
    );

    const overlay = screen.getByTestId('oled-pocket-lock');
    expect(overlay.textContent).toContain('Bench Press · Set 3 · 80 kg × 8');
    expect(screen.getByRole('button', { name: /hold to unlock/i })).toBeTruthy();
  });

  it('does not let PocketLock steal the one-shot rest chime from RestBar', () => {
    const chimeSpy = vi.spyOn(soundLib, 'playRestChime').mockImplementation(() => {});
    const now = Date.now();
    // Already 200ms past expiry
    useTimerStore.getState().startRest(1, 'Rest', now - 1200);

    // Mount PocketLock FIRST so its effect runs before RestBar
    render(
      <>
        <PocketLock open nextSetSummary="Next set" onUnlock={() => {}} />
        <RestBar />
      </>,
    );

    expect(chimeSpy).toHaveBeenCalledTimes(1);
    chimeSpy.mockRestore();
  });

  it('round-trips RPE 8 (rir=2) through KeypadSheet without corrupting stored effort', async () => {
    await db.userSettings.put({
      ...createDefaultUserSettings(100),
      effortScale: 'rpe',
      modules: { ...createDefaultUserSettings(100).modules, effort: true },
    });
    const cur = (await db.activeWorkout.get('current'))!;
    cur.exercises[0].sets[0].rir = 2; // RPE 8
    await db.activeWorkout.put(cur);

    render(<WorkoutStage />);

    const rpeBtn = await screen.findByRole('button', { name: /set 1 rpe/i });
    expect(rpeBtn.textContent).toBe('8');
    fireEvent.click(rpeBtn);

    const doneBtn = await screen.findByRole('button', { name: /^done$/i });
    fireEvent.click(doneBtn);

    await waitFor(async () => {
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets[0].rir).toBe(2);
    });
  });

  it('opens ExerciseDetailSheet when clicking the active exercise title and leaves draft sets and rest timer untouched on close', async () => {
    const cur = (await db.activeWorkout.get('current'))!;
    cur.exercises[0].sets[0].weightKg = 85;
    cur.exercises[0].sets[0].reps = 6;
    await db.activeWorkout.put(cur);

    useTimerStore.getState().startRest(90, 'Rest', Date.now());
    const restEndsBefore = useTimerStore.getState().endsAt;

    render(<WorkoutStage />);

    const titleBtn = await screen.findByRole('button', {
      name: /inspect barbell bench press/i,
    });
    fireEvent.click(titleBtn);

    const tablist = await screen.findByRole('tablist', { name: /exercise detail sections/i });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /History \(1\)/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /close exercise details/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole('tablist', { name: /exercise detail sections/i }),
      ).not.toBeInTheDocument();
    });

    const draftAfter = await db.activeWorkout.get('current');
    expect(draftAfter?.exercises[0].sets[0].weightKg).toBe(85);
    expect(draftAfter?.exercises[0].sets[0].reps).toBe(6);
    expect(useTimerStore.getState().mode).toBe('rest');
    expect(useTimerStore.getState().endsAt).toBe(restEndsBefore);
  });

  it('opens live MuscleDistributionSheet from header Muscles button and updates after completing a working set', async () => {
    render(<WorkoutStage />);

    const muscleBtn = await screen.findByRole('button', { name: /muscle distribution/i });
    fireEvent.click(muscleBtn);

    expect(
      await screen.findByText('Complete your first working set to see live muscle distribution.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /close muscle distribution/i }));
    await waitFor(() => {
      expect(
        screen.queryByText('Complete your first working set to see live muscle distribution.'),
      ).not.toBeInTheDocument();
    });

    // Complete Set 1 of Barbell Bench Press (primary: chest 1.0, secondary: triceps 0.5)
    const checkSet1 = await screen.findByRole('button', { name: /complete set 1/i });
    fireEvent.click(checkSet1);

    await waitFor(async () => {
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets[0].done).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: /muscle distribution/i }));
    const dialog = await screen.findByRole('dialog', { name: /muscle distribution/i });
    expect(dialog).toHaveTextContent('Chest');
    expect(dialog).toHaveTextContent('1');
    expect(dialog).toHaveTextContent('Triceps');
    expect(dialog).toHaveTextContent('0.5');
  });

  it('uses singular weighted set copy and resets selected muscle when MuscleDistributionSheet closes and reopens', async () => {
    const onClose = vi.fn();
    const singleDist = {
      rows: [{ slug: 'chest' as const, label: 'Chest', sets: 1, normalized: 1 }],
      mapValues: { chest: 1 },
      totalWeightedSets: 1,
      radarGroups: { back: 0, chest: 1, core: 0, shoulders: 0, arms: 0, legs: 0 },
    };

    const { rerender } = render(
      <MuscleDistributionSheet open distribution={singleDist} sex="male" onClose={onClose} />,
    );

    expect(screen.getByText(/1 weighted set completed/i)).toBeInTheDocument();

    const chestRow = screen.getByRole('button', { name: /chest.*1/i });
    fireEvent.click(chestRow);
    expect(chestRow).toHaveAttribute('aria-pressed', 'true');

    rerender(
      <MuscleDistributionSheet open={false} distribution={singleDist} sex="male" onClose={onClose} />,
    );
    rerender(
      <MuscleDistributionSheet open distribution={singleDist} sex="male" onClose={onClose} />,
    );

    const chestRowReopened = screen.getByRole('button', { name: /chest.*1/i });
    expect(chestRowReopened).toHaveAttribute('aria-pressed', 'false');
  });

  it('marks completed rows with data-completed="true", fires live PR banner, respects Smart Superset Scrolling & keypad suppression, and prompts Update Routine vs Keep Original on divergence', async () => {
    await db.routines.put({
      id: 'rtn_push',
      name: 'Push Day',
      folderId: null,
      order: 0,
      slots: [
        {
          id: 'slot_1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: 2,
          repsMin: 8,
          repsMax: 10,
          restSec: 90,
          supersetGroupId: 'ss_1',
        },
        {
          id: 'slot_2',
          exerciseId: 'barbell-row',
          nameSnapshot: 'Barbell Row',
          sets: 2,
          repsMin: 8,
          repsMax: 10,
          restSec: 90,
          supersetGroupId: 'ss_1',
        },
      ],
      createdAt: 100,
      updatedAt: 100,
    });

    await cacheDb.exercises.put({
      id: 'barbell-row',
      name: 'Barbell Row',
      aliases: [],
      instructions: [],
      primaryMuscle: 'upper-back',
      secondaryMuscles: ['lats'],
      equipment: 'barbell',
    });

    const supersetDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-12',
      startedAt: Date.now() - 60_000,
      pausedSec: 0,
      name: 'Push Day',
      routineId: 'rtn_push',
      exercises: [
        {
          id: 'wex_1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          supersetGroupId: 'ss_1',
          supersetMode: 'superset',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: false },
            { id: 's2', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: false },
            { id: 's3', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: false },
          ],
        },
        {
          id: 'wex_2',
          exerciseId: 'barbell-row',
          nameSnapshot: 'Barbell Row',
          supersetGroupId: 'ss_1',
          supersetMode: 'superset',
          sets: [
            { id: 'r1', phase: 'work', type: 'normal', weightKg: 70, reps: 10, done: false },
            { id: 'r2', phase: 'work', type: 'normal', weightKg: 70, reps: 10, done: false },
          ],
        },
      ],
      updatedAt: Date.now(),
    };
    await db.activeWorkout.put(supersetDraft);

    const scrollMock = vi.fn();
    Element.prototype.scrollIntoView = scrollMock;

    const { container } = render(<WorkoutStage />);

    // Complete Set 1 of Bench Press (100x10 beats prior 82.5x8 -> fires PR banner AND scrolls to superset partner wex_2)
    const benchCard = await screen.findByTestId('exercise-card-wex_1');
    const checkBtn1 = benchCard.querySelector('button[aria-label="Complete set 1"]')!;
    fireEvent.click(checkBtn1);

    await waitFor(() => {
      expect(container.querySelector('[data-completed="true"]')).not.toBeNull();
      expect(screen.getByTestId('live-pr-banner')).toBeInTheDocument();
      expect(scrollMock).toHaveBeenCalledTimes(1);
    });

    // Disable smartSupersetScroll -> completing next set must NOT call scrollIntoView
    await db.userSettings.put({
      ...createDefaultUserSettings(200),
      smartSupersetScroll: false,
    });
    await waitFor(async () => {
      const s = await db.userSettings.get('active');
      expect(s?.smartSupersetScroll).toBe(false);
    });
    const checkBtn2 = benchCard.querySelector('button[aria-label="Complete set 2"]')!;
    fireEvent.click(checkBtn2);
    await waitFor(async () => {
      const d = await db.activeWorkout.get('current');
      expect(d?.exercises[0].sets[1].done).toBe(true);
    });
    expect(scrollMock).toHaveBeenCalledTimes(1);

    // Open FinishSheet -> shows Well Done! celebration + Update Routine vs Keep Original (since Bench has 3 sets vs routine's 2)
    fireEvent.click(screen.getByRole('button', { name: /^finish$/i }));
    expect(await screen.findByText(/well done/i)).toBeInTheDocument();
    const keepBtn = screen.getByRole('button', { name: /keep original/i });
    fireEvent.click(keepBtn);
    fireEvent.click(screen.getByRole('button', { name: /finish & save workout/i }));

    await waitFor(async () => {
      expect(await db.activeWorkout.get('current')).toBeUndefined();
    });
    // Keep Original leaves db.routines unchanged (still 2 sets on slot_1)
    const storedRoutine = await db.routines.get('rtn_push');
    expect(storedRoutine?.slots[0].sets).toBe(2);
  });

  it('excludes reopened workout from prior PR baseline and suppresses Smart Superset Scrolling while KeypadSheet is open', async () => {
    await cacheDb.exercises.bulkPut([
      {
        id: 'barbell-bench-press',
        name: 'Barbell Bench Press',
        aliases: [],
        instructions: [],
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        equipment: 'barbell',
      },
      {
        id: 'barbell-row',
        name: 'Barbell Row',
        aliases: [],
        instructions: [],
        primaryMuscle: 'upper-back',
        secondaryMuscles: ['lats'],
        equipment: 'barbell',
      },
    ]);

    // Only 1 session exists in db.workouts, and it is the session currently being reopened!
    await db.workouts.clear();
    await db.workouts.put({
      id: 'w_only_session',
      date: '2026-12-12',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1000,
      pausedSec: 0,
      name: 'First Push',
      exercises: [
        {
          id: 'wex_1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          supersetGroupId: 'ss_1',
          supersetMode: 'superset',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 80, reps: 8, done: true }],
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    });

    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-12',
      startedAt: 1000,
      pausedSec: 0,
      name: 'First Push',
      reopenedFromWorkoutId: 'w_only_session',
      exercises: [
        {
          id: 'wex_1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          supersetGroupId: 'ss_1',
          supersetMode: 'superset',
          sets: [
            { id: 's1', phase: 'work', type: 'normal', weightKg: 100, reps: 10, done: false },
          ],
        },
        {
          id: 'wex_2',
          exerciseId: 'barbell-row',
          nameSnapshot: 'Barbell Row',
          supersetGroupId: 'ss_1',
          supersetMode: 'superset',
          sets: [
            { id: 'r1', phase: 'work', type: 'normal', weightKg: 70, reps: 10, done: false },
          ],
        },
      ],
      updatedAt: Date.now(),
    });

    const scrollMock = vi.fn();
    Element.prototype.scrollIntoView = scrollMock;

    render(<WorkoutStage />);
    const benchCard = await screen.findByTestId('exercise-card-wex_1');

    // Open KeypadSheet on weight input, then complete Set 1 while KeypadSheet is open
    const weightBtn = benchCard.querySelector('button[aria-label*="weight" i]')!;
    fireEvent.click(weightBtn);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    const checkBtn1 = benchCard.querySelector('button[aria-label="Complete set 1"]')!;
    fireEvent.click(checkBtn1);

    await waitFor(async () => {
      const d = await db.activeWorkout.get('current');
      expect(d?.exercises[0].sets[0].done).toBe(true);
    });

    // Must NOT fire live PR banner (0 prior sessions excluding reopened workout)
    expect(screen.queryByTestId('live-pr-banner')).toBeNull();
    // Must NOT call scrollIntoView while KeypadSheet is open
    expect(scrollMock).not.toHaveBeenCalled();
  });

  it('renders reps without BW prefix in PREV column when a weighted barbell lift had 0 kg prior sets', async () => {
    await db.workouts.clear();
    await db.workouts.put({
      id: 'wrk_zero_prev',
      date: '2026-12-08',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1800,
      pausedSec: 0,
      name: 'Push Day',
      exercises: [
        {
          id: 'wex_prev_zero',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'ps1', phase: 'work', type: 'normal', weightKg: 0, reps: 6, done: true },
          ],
        },
      ],
      createdAt: 1000,
      updatedAt: 2000,
    });

    render(<WorkoutStage />);

    const prevBtn = await screen.findByRole('button', {
      name: /copy previous 6 reps for set 1/i,
    });
    expect(prevBtn).toHaveTextContent('6 reps');
    expect(screen.queryByText(/BW ×/i)).toBeNull();

    // #13: Sticky workout navbar respects iOS safe-area-inset-top
    const header = screen.getByRole('banner');
    expect(header.className).toContain('sticky');
    expect(header.className).toContain('top-[env(safe-area-inset-top)]');
    expect(header.className).toContain('z-20');
  });

  it('opens SetOptionsSheet with all 6 set types even when intensifiers module is false, updates badge to F, and deletes set with Undo toast', async () => {
    const defaults = createDefaultUserSettings(100);
    await db.userSettings.put({
      ...defaults,
      modules: { ...defaults.modules, intensifiers: false },
    });

    render(<WorkoutStage />);

    const set1Badge = await screen.findByRole('button', { name: /set 1 options/i });
    expect(set1Badge).toHaveTextContent('1');
    expect(set1Badge.className).not.toContain('touch-target');
    fireEvent.click(set1Badge);

    const dialog = await screen.findByRole('dialog', { name: /set 1/i });
    expect(dialog.closest('.overflow-hidden')).toBeNull();
    expect(within(dialog).getByRole('button', { name: /normal/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /warmup/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /drop/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /failure/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /rest-pause/i })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /cluster/i })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /failure/i }));

    await waitFor(async () => {
      expect(screen.queryByRole('dialog', { name: /set 1/i })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /set 1 options/i })).toHaveTextContent('F');
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets[0].type).toBe('failure');
    });

    // Re-open Set 1 options and delete the set -> triggers Undo toast
    fireEvent.click(screen.getByRole('button', { name: /set 1 options/i }));
    const deleteDialog = await screen.findByRole('dialog', { name: /set 1/i });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: /delete set/i }));

    await waitFor(async () => {
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets).toHaveLength(1);
      expect(useUiStore.getState().undoToast?.message).toMatch(/removed set 1/i);
    });
  });

  it('opens RestDurationPicker from ExerciseCard rest chip, persists positive restSec in exerciseConfigs, and keeps Off session-only', async () => {
    render(<WorkoutStage />);

    const restChip = await screen.findByRole('button', {
      name: /rest timer for barbell bench press: 1min 30s/i,
    });
    fireEvent.click(restChip);

    const picker = await screen.findByRole('dialog', {
      name: /rest timer · barbell bench press/i,
    });
    expect(picker.closest('.overflow-hidden')).toBeNull();
    fireEvent.click(within(picker).getByRole('button', { name: /^2m$/i }));

    await waitFor(async () => {
      expect(
        screen.getByRole('button', { name: /rest timer for barbell bench press: 2min/i }),
      ).toHaveTextContent('2min');
      const cfg = await db.exerciseConfigs.get('barbell-bench-press');
      expect(cfg?.restSec).toBe(120);
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets[0].restSecOverride).toBe(120);
    });

    // Selecting Off updates chip and draft sets to 0 without overwriting persisted exerciseConfigs.restSec
    fireEvent.click(
      screen.getByRole('button', { name: /rest timer for barbell bench press: 2min/i }),
    );
    const pickerAgain = await screen.findByRole('dialog', {
      name: /rest timer · barbell bench press/i,
    });
    fireEvent.click(within(pickerAgain).getByRole('button', { name: /^off$/i }));

    await waitFor(async () => {
      expect(
        screen.getByRole('button', { name: /rest timer for barbell bench press: off/i }),
      ).toHaveTextContent('Off');
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets[0].restSecOverride).toBe(0);
      const cfg = await db.exerciseConfigs.get('barbell-bench-press');
      expect(cfg?.restSec).toBe(120);
    });
  });

  it('toggles L/R unilateral mode on ExerciseCard, persists eachSide in exerciseConfigs, and creates unilateral sets on Add Set', async () => {
    render(<WorkoutStage />);

    const lrToggle = await screen.findByRole('button', {
      name: /unilateral l\/r for barbell bench press/i,
    });
    expect(lrToggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(lrToggle);

    await waitFor(async () => {
      expect(lrToggle).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /set 1 l weight/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /set 1 r weight/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /complete set 1 side l/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /complete set 1 side r/i })).toBeInTheDocument();
      const cfg = await db.exerciseConfigs.get('barbell-bench-press');
      expect(cfg?.eachSide).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: /add set/i }));

    await waitFor(async () => {
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets).toHaveLength(3);
      expect(updated?.exercises[0].sets[2].sides).toBeTruthy();
      expect(screen.getByRole('button', { name: /complete set 3 side l/i })).toBeInTheDocument();
    });
  });

  it('creates a unilateral set when L/R is toggled on after all prior bilateral sets are completed', async () => {
    const cur = (await db.activeWorkout.get('current'))!;
    cur.exercises[0].sets = [
      { id: 's1', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true, restSecOverride: 90 },
    ];
    await db.activeWorkout.put(cur);

    render(<WorkoutStage />);

    // Completed exercise starts collapsed -> expand it
    const expandBtn = await screen.findByRole('button', { name: /barbell bench press/i });
    fireEvent.click(expandBtn);

    const lrToggle = await screen.findByRole('button', {
      name: /unilateral l\/r for barbell bench press/i,
    });
    fireEvent.click(lrToggle);

    await waitFor(async () => {
      const cfg = await db.exerciseConfigs.get('barbell-bench-press');
      expect(cfg?.eachSide).toBe(true);
      expect(lrToggle).toHaveAttribute('aria-pressed', 'true');
    });

    fireEvent.click(screen.getByRole('button', { name: /add set/i }));

    await waitFor(async () => {
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises[0].sets).toHaveLength(2);
      // Completed set 1 stays bilateral; new set 2 is unilateral
      expect(updated?.exercises[0].sets[0].sides).toBeFalsy();
      expect(updated?.exercises[0].sets[1].sides).toBeTruthy();
    });
  });

  it('reorders exercises via ExerciseReorderSheet and persists the new order in IndexedDB', async () => {
    await cacheDb.exercises.put({
      id: 'barbell-row',
      name: 'Barbell Row',
      aliases: [],
      instructions: [],
      primaryMuscle: 'upper-back',
      secondaryMuscles: ['lats'],
      equipment: 'barbell',
    });

    const cur = (await db.activeWorkout.get('current'))!;
    cur.exercises.push({
      id: 'wex_2',
      exerciseId: 'barbell-row',
      nameSnapshot: 'Barbell Row',
      sets: [
        { id: 'r1', phase: 'work', type: 'normal', weightKg: 70, reps: 10, done: false, restSecOverride: 90 },
      ],
    });
    await db.activeWorkout.put(cur);

    render(<WorkoutStage />);

    const reorderBtn = await screen.findByRole('button', { name: /reorder exercises/i });
    fireEvent.click(reorderBtn);

    const dialog = await screen.findByRole('dialog', { name: /reorder exercises/i });
    fireEvent.click(within(dialog).getByRole('button', { name: /move barbell row up/i }));
    fireEvent.click(within(dialog).getByRole('button', { name: /save order/i }));

    await waitFor(async () => {
      expect(screen.queryByRole('dialog', { name: /reorder exercises/i })).not.toBeInTheDocument();
      const updated = await db.activeWorkout.get('current');
      expect(updated?.exercises.map((e) => e.id)).toEqual(['wex_2', 'wex_1']);
    });
  });

  it('starts the rest timer using saved exerciseConfigs.restSec when a set has restSecOverride: null', async () => {
    await db.exerciseConfigs.put({
      id: 'barbell-bench-press',
      restSec: 150,
      updatedAt: 1000,
    });
    const cur = (await db.activeWorkout.get('current'))!;
    cur.exercises[0].sets = cur.exercises[0].sets.map((s) => ({
      ...s,
      restSecOverride: null,
    }));
    await db.activeWorkout.put(cur);

    render(<WorkoutStage />);

    expect(
      await screen.findByRole('button', {
        name: /rest timer for barbell bench press: 2min 30s/i,
      }),
    ).toHaveTextContent('2min 30s');

    fireEvent.click(screen.getByRole('button', { name: /complete set 1/i }));

    await waitFor(async () => {
      expect(useTimerStore.getState().mode).toBe('rest');
      expect(useTimerStore.getState().durationSec).toBe(150);
      const updated = await db.activeWorkout.get('current');
      expect(updated?.restTotalSec).toBe(150);
    });
  });

  it('persists holdEndsAt/holdTotalSec on hold timer adjust, preserves exIsUnilateral with undone bilateral warmups, passes custom photoDataUrl to ExerciseReorderSheet, and keeps reps null on hold Add Set', async () => {
    await db.customExercises.put({
      id: 'custom-photo-ex',
      name: 'Custom Photo Curl',
      aliases: [],
      instructions: [],
      primaryMuscle: 'biceps',
      secondaryMuscles: [],
      equipment: 'dumbbell',
      isCustom: true,
      photoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      createdAt: 1000,
      updatedAt: 1000,
    });

    const now = Date.now();
    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-11',
      startedAt: now - 60_000,
      pausedSec: 0,
      name: 'Unilateral & Hold',
      restEndsAt: null,
      restTotalSec: null,
      holdEndsAt: now + 30_000,
      holdTotalSec: 30,
      exercises: [
        {
          id: 'wex_uni',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            { id: 'w1', phase: 'warmup', type: 'normal', weightKg: 20, reps: 10, done: false, restSecOverride: 30 },
            {
              id: 's1',
              phase: 'work',
              type: 'normal',
              done: true,
              sides: {
                L: { weightKg: 20, reps: 10, done: true },
                R: { weightKg: 20, reps: 10, done: true },
              },
            },
          ],
        },
        {
          id: 'wex_custom',
          exerciseId: 'custom-photo-ex',
          nameSnapshot: 'Custom Photo Curl',
          sets: [{ id: 'c1', phase: 'work', type: 'normal', weightKg: 12, reps: 12, done: false }],
        },
      ],
      updatedAt: now,
    });

    useTimerStore.getState().startHold(30, 'Hold', now);
    render(<WorkoutStage />);

    // Undone non-unilateral warmup must NOT flip exIsUnilateral to false
    const lrToggle = await screen.findByRole('button', {
      name: /unilateral l\/r for barbell bench press/i,
    });
    expect(lrToggle).toHaveAttribute('aria-pressed', 'true');

    // Adjusting an active hold timer updates holdEndsAt/holdTotalSec (not restEndsAt)
    fireEvent.click(screen.getByRole('button', { name: '+15s' }));
    await waitFor(async () => {
      const updated = await db.activeWorkout.get('current');
      expect(updated?.holdTotalSec).toBe(45);
      expect(updated?.holdEndsAt).toBe(now + 45_000);
      expect(updated?.restEndsAt).toBeNull();
    });

    // ExerciseReorderSheet receives custom exercise photoDataUrl
    fireEvent.click(screen.getByRole('button', { name: /reorder exercises/i }));
    const reorderDialog = await screen.findByRole('dialog', { name: /reorder exercises/i });
    const img = reorderDialog.querySelector('img[src^="data:image/png"]');
    expect(img).not.toBeNull();

    // appendSetToExercise keeps reps: null for timed holds and ignores warmup restSecOverride
    const holdDraft: ActiveWorkoutDraft = {
      id: 'current',
      date: '2026-12-11',
      startedAt: now,
      pausedSec: 0,
      name: 'Holds',
      updatedAt: now,
      exercises: [
        {
          id: 'wex_hold',
          exerciseId: 'plank',
          nameSnapshot: 'Plank',
          sets: [
            { id: 'h1', phase: 'work', type: 'normal', weightKg: null, reps: null, durationSec: 45, done: false, restSecOverride: 60 },
          ],
        },
        {
          id: 'wex_warm',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Bench',
          sets: [
            { id: 'wm1', phase: 'warmup', type: 'normal', weightKg: 40, reps: 8, done: false, restSecOverride: 15 },
          ],
        },
      ],
    };
    const addedHold = appendSetToExercise(holdDraft, 0, now + 1);
    expect(addedHold.exercises[0].sets[1].durationSec).toBe(45);
    expect(addedHold.exercises[0].sets[1].reps).toBeNull();

    const addedAfterWarmup = appendSetToExercise(holdDraft, 1, now + 1, { restSec: 120 });
    expect(addedAfterWarmup.exercises[1].sets[1].restSecOverride).toBe(120);
  });
});
