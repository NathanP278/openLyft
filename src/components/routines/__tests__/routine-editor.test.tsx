import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RoutineEditorSheet } from '@/components/routines/routine-editor-sheet';
import { ExercisePickerSheet } from '@/components/exercises/exercise-picker-sheet';
import { db } from '@/lib/db/openlyft-db';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import { RoutineSchema } from '@/lib/db/backup';
import { startWorkoutFromRoutine } from '@/lib/workout/session-starters';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';
import * as catalogClient from '@/lib/exercises/catalog-client';

const SAMPLE_CATALOG: CatalogExercise[] = [
  {
    id: 'barbell-bench-press',
    name: 'Barbell Bench Press',
    aliases: ['bench'],
    artSlug: 'barbell-bench-press',
    instructions: ['Lower bar to chest', 'Press up'],
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'front-delts'],
    equipment: 'barbell',
  },
  {
    id: 'pull-up',
    name: 'Pull-up',
    aliases: ['pullup'],
    artSlug: 'pull-up',
    instructions: ['Pull chin above bar'],
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps', 'upper-back'],
    equipment: 'bodyweight',
  },
];

describe('RoutineEditorSheet & ExercisePickerSheet', () => {
  beforeEach(async () => {
    await db.routines.clear();
    await db.exerciseConfigs.clear();
    await db.customExercises.clear();
    await db.workouts.clear();
    vi.restoreAllMocks();
    vi.spyOn(catalogClient, 'loadExerciseCatalog').mockResolvedValue(SAMPLE_CATALOG);
    vi.spyOn(catalogClient, 'prefetchRoutineArt').mockResolvedValue({
      cached: 1,
      failed: 0,
    });
  });

  it('updates live muscle heatmap counts immediately when adding an exercise and prefetches art on save', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();

    render(
      <RoutineEditorSheet
        open
        initialRoutine={null}
        catalog={SAMPLE_CATALOG}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    // Name the routine
    const nameInput = screen.getByLabelText(/routine name/i);
    fireEvent.change(nameInput, { target: { value: 'Push A' } });

    // Open multi-select exercise picker and add Barbell Bench Press
    fireEvent.click(screen.getByRole('button', { name: /add exercise/i }));
    const benchCheck = await screen.findByRole('checkbox', {
      name: /^barbell bench press/i,
    });
    fireEvent.click(benchCheck);
    fireEvent.click(screen.getByRole('button', { name: /add 1 exercise/i }));

    // Default 3 working sets should immediately show Chest 3 sets in live heatmap summary
    const heatmap = await screen.findByTestId('routine-live-heatmap');
    expect(heatmap.textContent).toMatch(/chest/i);
    expect(heatmap.textContent).toContain('3');

    // Add a 4th working set and verify live heatmap updates immediately
    fireEvent.click(screen.getByRole('button', { name: /^add set$/i }));
    expect(screen.getByTestId('routine-live-heatmap').textContent).toContain('4');

    // Edit inline Hold (sec) duration directly on the card
    const holdInput = screen.getByLabelText(/hold \(sec\)/i);
    fireEvent.change(holdInput, { target: { value: '45' } });

    // Save routine -> persists Zod-valid Routine and triggers prefetchRoutineArt
    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    await waitFor(async () => {
      const stored = await db.routines.toArray();
      expect(stored).toHaveLength(1);
      expect(() => RoutineSchema.parse(stored[0])).not.toThrow();
      expect(stored[0].name).toBe('Push A');
      expect(stored[0].slots[0].sets).toBe(4);
      expect(stored[0].slots[0].targetDurationSec).toBe(45);
    });

    expect(catalogClient.prefetchRoutineArt).toHaveBeenCalledWith(['barbell-bench-press']);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('supports 1-tap favourite star and custom exercise creation in ExercisePickerSheet', async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();

    render(
      <ExercisePickerSheet
        open
        catalog={SAMPLE_CATALOG}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    const starBtn = await screen.findByRole('button', {
      name: /favou?rite barbell bench press/i,
    });
    fireEvent.click(starBtn);

    await waitFor(async () => {
      const cfg = await db.exerciseConfigs.get('barbell-bench-press');
      expect(cfg?.favourite).toBe(true);
    });

    // Create custom exercise inline
    fireEvent.click(screen.getByRole('button', { name: /new custom/i }));
    fireEvent.change(screen.getByLabelText(/exercise name/i), {
      target: { value: 'Single-Arm Cable Pullover' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create & add/i }));

    await waitFor(async () => {
      const customs = await db.customExercises.toArray();
      expect(customs).toHaveLength(1);
      expect(customs[0].name).toBe('Single-Arm Cable Pullover');
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('opens ExerciseDetailSheet stacked above RoutineEditorSheet and dismisses only ExerciseDetailSheet on Escape or close', async () => {
    const onClose = vi.fn();

    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-1',
          name: 'Push A',
          order: 0,
          slots: [
            {
              id: 'slot-1',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 3,
              repsMin: 8,
              repsMax: 12,
              restSec: 90,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={onClose}
      />,
    );

    const slotBtn = screen.getByRole('button', { name: /inspect barbell bench press/i });
    expect(slotBtn.className).toContain('touch-target');
    fireEvent.click(slotBtn);

    const tablist = await screen.findByRole('tablist', { name: /exercise detail sections/i });
    expect(tablist).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(2);

    // Pressing Escape should close only ExerciseDetailSheet, keeping RoutineEditorSheet open
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(
        screen.queryByRole('tablist', { name: /exercise detail sections/i }),
      ).not.toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit Routine' })).toBeInTheDocument();

    // Reopen and close via backdrop click -> still keeps RoutineEditorSheet open
    fireEvent.click(screen.getByRole('button', { name: /inspect barbell bench press/i }));
    await screen.findByRole('tablist', { name: /exercise detail sections/i });
    fireEvent.click(screen.getByRole('dialog', { name: 'Barbell Bench Press' }));

    await waitFor(() => {
      expect(
        screen.queryByRole('tablist', { name: /exercise detail sections/i }),
      ).not.toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit Routine' })).toBeInTheDocument();

    // Reopen and close via close button -> still keeps RoutineEditorSheet open
    fireEvent.click(screen.getByRole('button', { name: /inspect barbell bench press/i }));
    await screen.findByRole('tablist', { name: /exercise detail sections/i });
    fireEvent.click(screen.getByRole('button', { name: /close exercise details/i }));

    await waitFor(() => {
      expect(
        screen.queryByRole('tablist', { name: /exercise detail sections/i }),
      ).not.toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit Routine' })).toBeInTheDocument();
  });

  it('exports/shares a routine as Hevy-style text or JSON from RoutineEditorSheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-routine');

    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-share-1',
          name: 'Push A',
          order: 0,
          slots: [
            {
              id: 'slot-1',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 4,
              repsMin: 6,
              repsMax: 8,
              restSec: 120,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /export or share routine/i }));
    fireEvent.click(screen.getByRole('button', { name: /copy hevy text/i }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('Push A');
    expect(writeText.mock.calls[0][0]).toContain('Barbell Bench Press');

    fireEvent.click(screen.getByRole('button', { name: /export or share routine/i }));
    fireEvent.click(screen.getByRole('button', { name: /download json/i }));

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledWith('blob:test-routine');
  });

  it('falls back to textarea execCommand copy when navigator.clipboard.writeText rejects', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Permission denied')) },
    });
    const execMock = vi.fn().mockReturnValue(true);
    document.execCommand = execMock;

    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-share-fallback',
          name: 'Pull A',
          order: 0,
          slots: [
            {
              id: 'slot-1',
              exerciseId: 'pull-up',
              nameSnapshot: 'Pull-up',
              sets: 3,
              repsMin: 8,
              repsMax: 12,
              restSec: 90,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /export or share routine/i }));
    fireEvent.click(screen.getByRole('button', { name: /copy hevy text/i }));

    await waitFor(() => {
      expect(execMock).toHaveBeenCalledWith('copy');
    });
  });

  it('supports multi-select batch add in RoutineEditorSheet, workout-style per-set cards, and history-first startWorkoutFromRoutine precedence', async () => {
    render(
      <RoutineEditorSheet
        open
        initialRoutine={null}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText(/routine name/i), { target: { value: 'Upper Mix' } });
    fireEvent.click(screen.getByRole('button', { name: /add exercise/i }));

    // Multi-select both exercises without picker closing
    fireEvent.click(await screen.findByRole('checkbox', { name: /barbell bench press/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /pull-up/i }));
    fireEvent.click(screen.getByRole('button', { name: /add 2 exercises/i }));

    // Both exercises render workout-style cards with visible + Add Set and + Warm-up buttons
    expect(await screen.findByText('Barbell Bench Press')).toBeInTheDocument();
    expect(screen.getByText('Pull-up')).toBeInTheDocument();

    const addWarmupBtns = screen.getAllByRole('button', { name: /\+ warm-up/i });
    fireEvent.click(addWarmupBtns[0]);

    const addSetBtns = screen.getAllByRole('button', { name: /^add set$/i });
    fireEvent.click(addSetBtns[0]);

    // Edit set 1 target weight on Barbell Bench Press
    const weightInputs = screen.getAllByLabelText(/target weight for set 1/i);
    fireEvent.change(weightInputs[0], { target: { value: '80' } });

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    let savedRoutineId = '';
    await waitFor(async () => {
      const stored = await db.routines.toArray();
      expect(stored).toHaveLength(1);
      savedRoutineId = stored[0].id;
      expect(stored[0].slots).toHaveLength(2);
      expect(stored[0].slots[0].warmupSets).toBe(1);
      expect(stored[0].slots[0].sets).toBe(4);
      expect(stored[0].slots[0].setTargets).toHaveLength(5);
      expect(stored[0].slots[0].targetWeightKg).toBe(80);
    });

    const saved = (await db.routines.get(savedRoutineId))!;
    // Without history: uses setTargets targetWeightKg (80)
    const freshDraft = startWorkoutFromRoutine(saved, { prevHistory: [] });
    expect(freshDraft.exercises[0].sets.find((s) => s.phase === 'work')?.weightKg).toBe(80);

    // With history (progressed to 95): history still wins over static routine targetWeightKg
    const history: WorkoutSession[] = [
      {
        id: 'wrk-h1',
        date: '2026-12-10',
        startedAt: 1000,
        finishedAt: 2000,
        durationSec: 1000,
        pausedSec: 0,
        name: 'Upper Mix',
        routineId: saved.id,
        gymId: null,
        exercises: [
          {
            id: 'wex-h1',
            exerciseId: 'barbell-bench-press',
            nameSnapshot: 'Barbell Bench Press',
            sets: [{ id: 's-h1', phase: 'work', type: 'normal', weightKg: 95, reps: 8, done: true }],
          },
        ],
        createdAt: 2000,
        updatedAt: 2000,
      },
    ];
    const progressedDraft = startWorkoutFromRoutine(saved, { prevHistory: history });
    expect(progressedDraft.exercises[0].sets.find((s) => s.phase === 'work')?.weightKg).toBe(95);
  });

  it('converts target weights between lb display and kg storage and allows typing multi-digit hold seconds without premature clamping', async () => {
    await db.userSettings.put({
      ...createDefaultUserSettings(Date.now()),
      weightUnit: 'lb',
      unitSystem: 'imperial',
      onboardingCompleted: true,
    });

    const { unmount } = render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-lb-1',
          name: 'LB Push',
          order: 0,
          slots: [
            {
              id: 'slot-lb-1',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 1,
              repsMin: 5,
              repsMax: 5,
              restSec: 90,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
      />,
    );

    await screen.findByText(/Target \(lb\)/i);
    const weightInput = screen.getByLabelText(/target weight for set 1/i) as HTMLInputElement;
    fireEvent.change(weightInput, { target: { value: '135' } });
    expect(weightInput.value).toBe('135');

    // Typing '3' then '30' in Hold (sec) must NOT clamp '3' to '5' mid-typing
    const holdInput = screen.getByLabelText(/hold \(sec\) for barbell bench press/i) as HTMLInputElement;
    fireEvent.change(holdInput, { target: { value: '3' } });
    expect(holdInput.value).toBe('3');
    fireEvent.change(holdInput, { target: { value: '30' } });
    expect(holdInput.value).toBe('30');

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));
    await waitFor(async () => {
      const saved = await db.routines.get('rtn-lb-1');
      expect(saved?.slots[0].targetWeightKg).toBeCloseTo(61.23, 1);
      expect(saved?.slots[0].setTargets?.[0].targetWeightKg).toBeCloseTo(61.23, 1);
      expect(saved?.slots[0].targetDurationSec).toBe(30);
    });

    const saved = (await db.routines.get('rtn-lb-1'))!;
    unmount();

    // Reopen and verify 135 lb renders back (not 61.23)
    render(
      <RoutineEditorSheet
        open
        initialRoutine={saved}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
      />,
    );
    await screen.findByText(/Target \(lb\)/i);
    const reopenedWeight = screen.getByLabelText(/target weight for set 1/i) as HTMLInputElement;
    expect(Number(reopenedWeight.value)).toBeCloseTo(135, 0);
    await db.userSettings.clear();
  });

  it('always displays My Custom Exercises in ExercisePickerSheet even when >120 built-in exercises precede them alphabetically', async () => {
    const bigCatalog: CatalogExercise[] = Array.from({ length: 130 }, (_, idx) => ({
      id: `aaa-built-in-${String(idx).padStart(3, '0')}`,
      name: `AAA Built-In ${String(idx).padStart(3, '0')}`,
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'barbell',
    }));
    await db.customExercises.put({
      id: 'custom-z-press',
      name: 'Z-Press Custom',
      aliases: [],
      instructions: [],
      primaryMuscle: 'front-delts',
      secondaryMuscles: [],
      equipment: 'barbell',
      isCustom: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    render(
      <ExercisePickerSheet
        open
        catalog={bigCatalog}
        onSelect={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(await screen.findByText(/My Custom Exercises/i)).toBeInTheDocument();
    expect(screen.getByText('Z-Press Custom')).toBeInTheDocument();
  });

  it('allows changing per-set types via SetOptionsSheet, suspends parent dialog on Escape, and persists setTargets.type on save', async () => {
    const onClose = vi.fn();
    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-set-types',
          name: 'Hypertrophy Chest',
          order: 0,
          slots: [
            {
              id: 'slot-1',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 3,
              warmupSets: 0,
              repsMin: 8,
              repsMax: 12,
              restSec: 90,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={onClose}
      />,
    );

    // Tap working set 1 badge -> opens SetOptionsSheet
    const set1Badge = screen.getByRole('button', { name: /set 1 options/i });
    expect(set1Badge.textContent).toBe('1');
    fireEvent.click(set1Badge);

    expect(await screen.findByText(/set type/i)).toBeInTheDocument();

    // Pressing Escape dismisses only SetOptionsSheet, keeping RoutineEditorSheet open
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText(/set type/i)).not.toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Edit Routine' })).toBeInTheDocument();

    // Re-open Set 1 options and select Drop
    fireEvent.click(screen.getByRole('button', { name: /set 1 options/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^drop/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /set 1 options/i }).textContent).toBe('D');
    });

    // Open Set 2 options and switch it to Warmup
    fireEvent.click(screen.getByRole('button', { name: /set 2 options/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^warmup/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /warmup 2 options/i }).textContent).toBe('W');
    });

    // Duplicate Set 1 (Drop) -> inserts a second Drop set right after it, then Delete that duplicate
    fireEvent.click(screen.getByRole('button', { name: /set 1 options/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^duplicate$/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /set 2 options/i }).textContent).toBe('D');
    });
    fireEvent.click(screen.getByRole('button', { name: /set 2 options/i }));
    fireEvent.click(await screen.findByRole('button', { name: /delete set/i }));

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    await waitFor(async () => {
      const saved = await db.routines.get('rtn-set-types');
      expect(saved).toBeDefined();
      expect(() => RoutineSchema.parse(saved)).not.toThrow();
      expect(saved?.slots[0].sets).toBe(2);
      expect(saved?.slots[0].warmupSets).toBe(1);
      expect(saved?.slots[0].setTargets?.[0]).toMatchObject({ phase: 'work', type: 'drop' });
      expect(saved?.slots[0].setTargets?.[1]).toMatchObject({ phase: 'warmup', type: 'normal' });
    });
  });

  it('guards the sole working set from deletion or conversion to warmup while still allowing working set type changes', async () => {
    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-single-set',
          name: 'Top Set',
          order: 0,
          slots: [
            {
              id: 'slot-single',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 1,
              warmupSets: 0,
              repsMin: 5,
              repsMax: 5,
              restSec: 180,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /set 1 options/i }));
    expect(await screen.findByRole('button', { name: /delete set/i })).toBeDisabled();

    // Warmup option is disabled on the sole working set (keeps >= 1 working set)
    const warmupBtn = screen.getByRole('button', { name: /^warmup/i });
    expect(warmupBtn).toBeDisabled();
    fireEvent.click(warmupBtn);
    expect(screen.getByText(/set type/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /set 1 options/i }).textContent).toBe('1');

    // Switching its working type to Rest-Pause IS allowed
    fireEvent.click(screen.getByRole('button', { name: /^rest-pause/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /set 1 options/i }).textContent).toBe('RP');
    });
  });

  it('opens compact ExerciseReorderSheet from Exercises header, removes per-card arrows, and saves reordered slots', async () => {
    const onClose = vi.fn();
    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-reorder',
          name: 'Upper Split',
          order: 0,
          slots: [
            {
              id: 'slot-bench',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 3,
              repsMin: 8,
              repsMax: 12,
              restSec: 90,
            },
            {
              id: 'slot-pullup',
              exerciseId: 'pull-up',
              nameSnapshot: 'Pull-up',
              sets: 3,
              repsMin: 8,
              repsMax: 12,
              restSec: 90,
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={onClose}
      />,
    );

    // Per-card Move up/down arrows should be removed
    expect(screen.queryByRole('button', { name: /move barbell bench press up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /move pull-up down/i })).not.toBeInTheDocument();

    // Open Reorder sheet
    fireEvent.click(screen.getByRole('button', { name: /^reorder$/i }));
    expect(await screen.findByRole('dialog', { name: /reorder exercises/i })).toBeInTheDocument();

    // Escape closes only the reorder sheet
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /reorder exercises/i })).not.toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Re-open, move Pull-up above Barbell Bench Press, save order
    fireEvent.click(screen.getByRole('button', { name: /^reorder$/i }));
    fireEvent.click(await screen.findByRole('button', { name: /move pull-up up/i }));
    fireEvent.click(screen.getByRole('button', { name: /save order/i }));

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    await waitFor(async () => {
      const saved = await db.routines.get('rtn-reorder');
      expect(saved?.slots.map((s) => s.exerciseId)).toEqual(['pull-up', 'barbell-bench-press']);
    });
  });

  it('replaces a rep-based exercise with a hold exercise and back while preserving metadata, set types, and adapting hold vs reps cleanly', async () => {
    const plank: CatalogExercise = {
      id: 'plank',
      name: 'Plank',
      aliases: ['front plank'],
      artSlug: 'plank',
      instructions: ['Hold straight body line'],
      primaryMuscle: 'abs',
      secondaryMuscles: ['obliques'],
      equipment: 'bodyweight',
      hold: true,
    };
    const catalogWithPlank = [...SAMPLE_CATALOG, plank];
    const onClose = vi.fn();

    const { unmount } = render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-replace',
          name: 'Core & Chest',
          order: 0,
          slots: [
            {
              id: 'slot-1',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 3,
              warmupSets: 0,
              repsMin: 6,
              repsMax: 8,
              targetWeightKg: 80,
              restSec: 120,
              supersetGroupId: 'ss-1',
              supersetMode: 'superset',
              note: 'Pause 1s on chest',
              setTargets: [
                { phase: 'work', type: 'normal', targetWeightKg: 80, repsMin: 6, repsMax: 8 },
                { phase: 'work', type: 'normal', targetWeightKg: 80, repsMin: 6, repsMax: 8 },
                { phase: 'work', type: 'failure', targetWeightKg: 80, repsMin: 6, repsMax: 8 },
              ],
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={catalogWithPlank}
        onClose={onClose}
      />,
    );

    // Click Replace on Barbell Bench Press -> opens single-select Replace Exercise picker stacked at z-[60] pre-filtered to chest
    fireEvent.click(screen.getByRole('button', { name: /replace barbell bench press/i }));
    const replaceDialog = await screen.findByRole('dialog', { name: /replace exercise/i });
    expect(replaceDialog).toBeInTheDocument();
    expect(replaceDialog.className).toContain('z-[60]');

    const muscleSelect = screen.getByLabelText(/filter by muscle/i) as HTMLSelectElement;
    expect(muscleSelect.value).toBe('chest');

    // Escape closes only Replace picker, keeping RoutineEditorSheet open
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /replace exercise/i })).not.toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Re-open Replace picker, clear muscle filter, select Plank (hold: true)
    fireEvent.click(screen.getByRole('button', { name: /replace barbell bench press/i }));
    const muscleSelect2 = (await screen.findByLabelText(/filter by muscle/i)) as HTMLSelectElement;
    fireEvent.change(muscleSelect2, { target: { value: '' } });
    fireEvent.click(await screen.findByRole('button', { name: /^plank$/i }));

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    await waitFor(async () => {
      const saved = await db.routines.get('rtn-replace');
      expect(saved).toBeDefined();
      const slot = saved!.slots[0];
      expect(slot.exerciseId).toBe('plank');
      expect(slot.nameSnapshot).toBe('Plank');
      expect(slot.sets).toBe(3);
      expect(slot.restSec).toBe(120);
      expect(slot.supersetGroupId).toBe('ss-1');
      expect(slot.supersetMode).toBe('superset');
      expect(slot.note).toBe('Pause 1s on chest');
      expect(slot.targetWeightKg).toBeNull();
      expect(slot.repsMin).toBeNull();
      expect(slot.repsMax).toBeNull();
      expect(slot.targetDurationSec).toBe(30);
      expect(slot.setTargets).toHaveLength(3);
      expect(slot.setTargets?.[0]).toMatchObject({
        phase: 'work',
        targetWeightKg: null,
        repsMin: null,
        repsMax: null,
        targetDurationSec: 30,
      });
      expect(slot.setTargets?.[2]).toMatchObject({
        phase: 'work',
        type: 'failure',
        targetWeightKg: null,
        repsMin: null,
        repsMax: null,
        targetDurationSec: 30,
      });
    });

    const holdRoutine = (await db.routines.get('rtn-replace'))!;
    unmount();

    // Now replace hold exercise (Plank) back with rep-based exercise (Barbell Bench Press)
    render(
      <RoutineEditorSheet
        open
        initialRoutine={holdRoutine}
        catalog={catalogWithPlank}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /replace plank/i }));
    const muscleSelectBack = (await screen.findByLabelText(/filter by muscle/i)) as HTMLSelectElement;
    expect(muscleSelectBack.value).toBe('abs');
    fireEvent.change(muscleSelectBack, { target: { value: '' } });
    fireEvent.click(await screen.findByRole('button', { name: /^barbell bench press$/i }));

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    await waitFor(async () => {
      const saved = await db.routines.get('rtn-replace');
      const slot = saved!.slots[0];
      expect(slot.exerciseId).toBe('barbell-bench-press');
      expect(slot.nameSnapshot).toBe('Barbell Bench Press');
      expect(slot.sets).toBe(3);
      expect(slot.restSec).toBe(120);
      expect(slot.supersetGroupId).toBe('ss-1');
      expect(slot.targetWeightKg).toBeNull();
      expect(slot.targetDurationSec).toBeNull();
      expect(slot.repsMin).toBe(8);
      expect(slot.repsMax).toBe(12);
      expect(slot.setTargets?.[0]).toMatchObject({
        phase: 'work',
        targetWeightKg: null,
        repsMin: 8,
        repsMax: 12,
        targetDurationSec: null,
      });
      expect(slot.setTargets?.[2]).toMatchObject({
        phase: 'work',
        type: 'failure',
        targetWeightKg: null,
        repsMin: 8,
        repsMax: 12,
        targetDurationSec: null,
      });
    });
  });

  it('clears slot.targetDurationSec when per-set hold targets are cleared and preserves existing reps when replacing a slot with targetDurationSec + reps', async () => {
    render(
      <RoutineEditorSheet
        open
        initialRoutine={{
          id: 'rtn-hold-clear',
          name: 'Hold Clear Test',
          order: 0,
          slots: [
            {
              id: 'slot-h1',
              exerciseId: 'barbell-bench-press',
              nameSnapshot: 'Barbell Bench Press',
              sets: 1,
              repsMin: 6,
              repsMax: 8,
              targetDurationSec: 30,
              restSec: 90,
              setTargets: [
                {
                  phase: 'work',
                  type: 'normal',
                  targetWeightKg: 80,
                  repsMin: 6,
                  repsMax: 8,
                  targetDurationSec: 30,
                },
              ],
            },
          ],
          createdAt: 100,
          updatedAt: 100,
        }}
        catalog={SAMPLE_CATALOG}
        onClose={vi.fn()}
      />,
    );

    // Clearing per-set hold target clears slot.targetDurationSec to null (no stale fallback)
    const perSetHold = screen.getByLabelText(/target hold for set 1/i);
    fireEvent.change(perSetHold, { target: { value: '' } });

    // Replace Barbell Bench Press with Pull-up -> should preserve 6-8 reps rather than resetting to 8-12
    fireEvent.click(screen.getByRole('button', { name: /replace barbell bench press/i }));
    const muscleSelect = (await screen.findByLabelText(/filter by muscle/i)) as HTMLSelectElement;
    fireEvent.change(muscleSelect, { target: { value: '' } });
    fireEvent.click(await screen.findByRole('button', { name: /^pull-up$/i }));

    fireEvent.click(screen.getByRole('button', { name: /save routine/i }));

    await waitFor(async () => {
      const saved = await db.routines.get('rtn-hold-clear');
      expect(saved?.slots[0].exerciseId).toBe('pull-up');
      expect(saved?.slots[0].targetDurationSec).toBeNull();
      expect(saved?.slots[0].repsMin).toBe(6);
      expect(saved?.slots[0].repsMax).toBe(8);
    });
  });
});
