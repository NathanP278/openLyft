import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RoutineEditorSheet } from '@/components/routines/routine-editor-sheet';
import { ExercisePickerSheet } from '@/components/exercises/exercise-picker-sheet';
import { db } from '@/lib/db/openlyft-db';
import { RoutineSchema } from '@/lib/db/backup';
import type { CatalogExercise } from '@/types/exercise';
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

    // Open exercise picker and add Barbell Bench Press
    fireEvent.click(screen.getByRole('button', { name: /add exercise/i }));
    const benchBtn = await screen.findByRole('button', {
      name: /^barbell bench press/i,
    });
    fireEvent.click(benchBtn);

    // Default 3 working sets should immediately show Chest 3 sets in live heatmap summary
    const heatmap = await screen.findByTestId('routine-live-heatmap');
    expect(heatmap.textContent).toMatch(/chest/i);
    expect(heatmap.textContent).toContain('3');

    // Increment working sets to 4 and verify live heatmap updates immediately
    const incBtn = screen.getByRole('button', { name: /increase sets for barbell bench press/i });
    fireEvent.click(incBtn);
    expect(screen.getByTestId('routine-live-heatmap').textContent).toContain('4');

    // Open expanded slot options and edit Hold (sec) duration
    fireEvent.click(screen.getByRole('button', { name: /more options for barbell bench press/i }));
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
});
