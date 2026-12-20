import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RoutinesPage from '@/app/routines/page';
import { db } from '@/lib/db/openlyft-db';
import * as catalogClient from '@/lib/exercises/catalog-client';
import type { CatalogExercise } from '@/types/exercise';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/routines',
}));

describe('RoutinesPage fast-start catalog hydration', () => {
  beforeEach(async () => {
    mockPush.mockReset();
    vi.restoreAllMocks();
    await Promise.all([
      db.routines.clear(),
      db.routineFolders.clear(),
      db.activeWorkout.clear(),
      db.workouts.clear(),
      db.exerciseConfigs.clear(),
      db.customExercises.clear(),
      db.userSettings.clear(),
    ]);
  });

  it('awaits loadExerciseCatalog before starting a routine on fast first tap so eachSideDefault auto-unilateral applies', async () => {
    const unilateralCatalog: CatalogExercise[] = [
      {
        id: 'mystery-iso-press',
        name: 'ISO Press', // Name does NOT match SINGLE_SIDE_NAME_RE; relies strictly on eachSideDefault
        aliases: [],
        instructions: [],
        primaryMuscle: 'chest',
        secondaryMuscles: [],
        equipment: 'machine',
        eachSideDefault: true,
      },
    ];

    let resolveInitialCatalog!: (items: CatalogExercise[]) => void;
    const initialCatalogPromise = new Promise<CatalogExercise[]>((resolve) => {
      resolveInitialCatalog = resolve;
    });

    const loadSpy = vi
      .spyOn(catalogClient, 'loadExerciseCatalog')
      .mockImplementationOnce(() => initialCatalogPromise)
      .mockResolvedValue(unilateralCatalog);

    await db.routines.put({
      id: 'rtn-fast-tap',
      name: 'Fast Tap Routine',
      folderId: null,
      order: 0,
      slots: [
        {
          id: 'slot-iso',
          exerciseId: 'mystery-iso-press',
          nameSnapshot: 'ISO Press',
          sets: 2,
          repsMin: 8,
          repsMax: 12,
          restSec: 90,
        },
      ],
      createdAt: 100,
      updatedAt: 100,
    });

    render(<RoutinesPage />);

    // Tap Start while initial catalog useEffect is still pending (catalog.length === 0)
    const startBtn = await screen.findByRole('button', { name: /^start$/i });
    fireEvent.click(startBtn);

    await waitFor(async () => {
      const draft = await db.activeWorkout.get('current');
      expect(draft).toBeDefined();
      expect(draft?.exercises[0].sets[0].sides).toBeTruthy();
      expect(mockPush).toHaveBeenCalledWith('/workout');
    });

    expect(loadSpy).toHaveBeenCalledTimes(2);
    resolveInitialCatalog(unilateralCatalog);
  });
});
