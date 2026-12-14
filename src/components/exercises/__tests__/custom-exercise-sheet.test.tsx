import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import { CustomExerciseSheet } from '@/components/exercises/custom-exercise-sheet';
import { compressExercisePhoto } from '@/lib/exercises/photo-compress';
import ExercisesPage from '@/app/exercises/page';
import type { CatalogExercise, CustomExercise } from '@/types/exercise';

const BUILTIN_CATALOG: CatalogExercise[] = [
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
    id: 'dumbbell-curl',
    name: 'Dumbbell Biceps Curl',
    aliases: [],
    instructions: [],
    primaryMuscle: 'biceps',
    secondaryMuscles: [],
    equipment: 'dumbbell',
  },
];

vi.mock('@/lib/exercises/catalog-client', () => ({
  loadExerciseCatalog: vi.fn(async () => BUILTIN_CATALOG),
  loadExerciseArt: vi.fn(async () => null),
  peekExerciseArt: vi.fn(() => null),
}));

describe('<CustomExerciseSheet /> & ExercisesPage Custom Tab', () => {
  beforeEach(async () => {
    await Promise.all([
      db.customExercises.clear(),
      db.workouts.clear(),
      db.exerciseConfigs.clear(),
      db.gymProfiles.clear(),
      db.userSettings.clear(),
    ]);
  });

  it('creates a guided custom exercise with secondary muscles, BW% / assisted logic, and instructions', async () => {
    const onSaved = vi.fn();
    render(<CustomExerciseSheet open onSaved={onSaved} onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: /create custom exercise/i });
    fireEvent.change(within(dialog).getByLabelText(/exercise name/i), {
      target: { value: 'Ring Archer Push-up' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^equipment/i), {
      target: { value: 'bodyweight' },
    });

    // Bodyweight % appears defaulting to 65
    const bwInput = within(dialog).getByLabelText(/bodyweight load %/i) as HTMLInputElement;
    expect(bwInput.value).toBe('65');
    fireEvent.change(bwInput, { target: { value: '55' } });

    // Select a secondary muscle chip
    fireEvent.click(within(dialog).getByRole('button', { name: 'Triceps' }));

    // Add cues
    fireEvent.change(within(dialog).getByLabelText(/form cues/i), {
      target: { value: 'Keep rings turned out\nControl the descent' },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: /save exercise/i }));

    await waitFor(async () => {
      const saved = await db.customExercises.toArray();
      expect(saved).toHaveLength(1);
      expect(saved[0].name).toBe('Ring Archer Push-up');
      expect(saved[0].secondaryMuscles).toEqual(['triceps']);
      expect(saved[0].bodyweightLoadPct).toBe(0.55);
      expect(saved[0].bodyweightMode).toBe('bodyweight');
      expect(saved[0].instructions).toEqual(['Keep rings turned out', 'Control the descent']);
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows Bodyweight Load % = 95% when Assisted is toggled on and sets bodyweightMode=none at 0%', async () => {
    const onSaved = vi.fn();
    render(<CustomExerciseSheet open onSaved={onSaved} onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog', { name: /create custom exercise/i });
    fireEvent.change(within(dialog).getByLabelText(/exercise name/i), {
      target: { value: 'Band Dip Machine' },
    });
    fireEvent.change(within(dialog).getByLabelText(/^equipment/i), {
      target: { value: 'machine' },
    });

    // Toggle Assisted ON
    fireEvent.click(within(dialog).getByRole('switch', { name: /assisted/i }));
    const bwInput = within(dialog).getByLabelText(/bodyweight load %/i) as HTMLInputElement;
    expect(bwInput.value).toBe('95');

    // Setting 0% opts out cleanly
    fireEvent.change(bwInput, { target: { value: '0' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /save exercise/i }));

    await waitFor(async () => {
      const saved = await db.customExercises.toArray();
      expect(saved[0].assisted).toBe(true);
      expect(saved[0].bodyweightLoadPct).toBe(0);
      expect(saved[0].bodyweightMode).toBe('none');
    });
  });

  it('edits and deletes custom exercises in the dedicated Custom tab without touching historical workouts', async () => {
    const existing: CustomExercise = {
      id: 'custom-landmine-press',
      name: 'Landmine Press',
      aliases: [],
      instructions: ['Brace core'],
      primaryMuscle: 'front-delts',
      secondaryMuscles: ['triceps'],
      equipment: 'barbell',
      isCustom: true,
      createdAt: 1000,
      updatedAt: 1000,
    };
    await db.customExercises.put(existing);
    await db.workouts.put({
      id: 'wrk-keep-1',
      date: '2026-12-10',
      startedAt: 1000,
      finishedAt: 2000,
      durationSec: 1000,
      pausedSec: 0,
      name: 'Shoulders',
      routineId: null,
      gymId: null,
      exercises: [
        {
          id: 'wex-1',
          exerciseId: existing.id,
          nameSnapshot: 'Landmine Press',
          sets: [{ id: 's1', phase: 'work', type: 'normal', weightKg: 40, reps: 10, done: true }],
        },
      ],
      createdAt: 2000,
      updatedAt: 2000,
    });

    render(<ExercisesPage />);

    // Library tab shows built-in catalog, NOT custom exercises mixed in
    expect(await screen.findByText('Barbell Bench Press')).toBeInTheDocument();
    expect(screen.queryByText('Landmine Press')).not.toBeInTheDocument();

    // Dedicated Custom tab shows Landmine Press with Edit & Delete
    fireEvent.click(screen.getByRole('tab', { name: /custom/i }));
    expect(await screen.findByText('Landmine Press')).toBeInTheDocument();

    // Edit name
    fireEvent.click(screen.getByRole('button', { name: /edit landmine press/i }));
    const editDialog = await screen.findByRole('dialog', { name: /edit custom exercise/i });
    const nameInput = within(editDialog).getByLabelText(/exercise name/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Landmine Press');
    fireEvent.change(nameInput, { target: { value: 'Kneeling Landmine Press' } });
    fireEvent.click(within(editDialog).getByRole('button', { name: /save changes/i }));

    expect(await screen.findByText('Kneeling Landmine Press')).toBeInTheDocument();

    // Delete with confirmation — preserves workout history
    fireEvent.click(screen.getByRole('button', { name: /delete kneeling landmine press/i }));
    fireEvent.click(await screen.findByRole('button', { name: /confirm delete/i }));

    await waitFor(async () => {
      expect(await db.customExercises.get(existing.id)).toBeUndefined();
    });
    const keptWorkout = await db.workouts.get('wrk-keep-1');
    expect(keptWorkout?.exercises[0].nameSnapshot).toBe('Landmine Press');
  });

  it('resets BW% to 65% when editing a weighted custom exercise (0%/none) into a bodyweight exercise, and preserves Custom tab recency + Escape on delete confirm', async () => {
    const weighted: CustomExercise = {
      id: 'custom-weighted-1',
      name: 'Alpha Weighted Press',
      aliases: [],
      instructions: [],
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'barbell',
      bodyweightLoadPct: 0,
      bodyweightMode: 'none',
      isCustom: true,
      createdAt: 1000,
      updatedAt: 1000,
    };
    const newerCustom: CustomExercise = {
      id: 'custom-z-newer',
      name: 'Zeta Newer Move',
      aliases: [],
      instructions: [],
      primaryMuscle: 'lats',
      secondaryMuscles: [],
      equipment: 'bodyweight',
      bodyweightLoadPct: 0.95,
      bodyweightMode: 'bodyweight',
      isCustom: true,
      createdAt: 2000,
      updatedAt: 5000,
    };
    await db.customExercises.bulkPut([weighted, newerCustom]);

    const onSaved = vi.fn();
    const { unmount } = render(
      <CustomExerciseSheet open initialExercise={weighted} onSaved={onSaved} onClose={vi.fn()} />,
    );
    const dialog = screen.getByRole('dialog', { name: /edit custom exercise/i });
    fireEvent.change(within(dialog).getByLabelText(/^equipment/i), {
      target: { value: 'bodyweight' },
    });
    const bwInput = within(dialog).getByLabelText(/bodyweight load %/i) as HTMLInputElement;
    expect(bwInput.value).toBe('65');
    fireEvent.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await waitFor(async () => {
      const updated = await db.customExercises.get('custom-weighted-1');
      expect(updated?.bodyweightLoadPct).toBe(0.65);
      expect(updated?.bodyweightMode).toBe('bodyweight');
    });
    unmount();

    await db.customExercises.update('custom-z-newer', { updatedAt: Date.now() + 5000 });

    render(<ExercisesPage />);
    const equipSelect = await screen.findByLabelText(/equipment filter/i);
    expect(within(equipSelect).getByRole('option', { name: /sled/i })).toBeInTheDocument();
    expect(within(equipSelect).getByRole('option', { name: /cardio/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /custom/i }));
    const zeta = await screen.findByText('Zeta Newer Move');
    const alpha = screen.getByText('Alpha Weighted Press');
    expect(zeta.compareDocumentPosition(alpha) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /delete alpha weighted press/i }));
    expect(await screen.findByRole('dialog', { name: /delete custom exercise/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /delete custom exercise/i })).not.toBeInTheDocument();
    });
  });

  it('rejects SVG uploads and invalid canvas data URLs in compressExercisePhoto', async () => {
    const svgFile = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
    await expect(compressExercisePhoto(svgFile)).rejects.toThrow(/jpg|png|webp|image/i);

    const origFR = globalThis.FileReader;
    const origImg = globalThis.Image;
    const origCreate = document.createElement.bind(document);
    class MockFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,AAAA';
        setTimeout(() => this.onload?.(), 0);
      }
    }
    class MockImage {
      naturalWidth = 100;
      naturalHeight = 100;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        setTimeout(() => this.onload?.(), 0);
      }
    }
    globalThis.FileReader = MockFileReader as unknown as typeof FileReader;
    globalThis.Image = MockImage as unknown as typeof Image;
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ({ clearRect: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }),
          toDataURL: () => 'data:,',
        } as unknown as HTMLCanvasElement;
      }
      return origCreate(tag);
    }) as typeof document.createElement);

    try {
      const pngFile = new File(['fake'], 'photo.png', { type: 'image/png' });
      await expect(compressExercisePhoto(pngFile)).rejects.toThrow(/encode|compress|supported/i);
    } finally {
      createSpy.mockRestore();
      globalThis.FileReader = origFR;
      globalThis.Image = origImg;
    }
  });
});
