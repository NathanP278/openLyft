'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { MuscleSlug } from '@/types/exercise';

export type LauncherInitialView = 'launcher' | 'muscle-select';

export interface WorkoutLauncherContextValue {
  open: boolean;
  initialView: LauncherInitialView;
  initialMuscles: MuscleSlug[];
  openSeq: number;
  openLauncher: () => void;
  openMusclePicker: (muscles?: MuscleSlug[]) => void;
  closeLauncher: () => void;
}

const noop = () => {};

const WorkoutLauncherContext = createContext<WorkoutLauncherContextValue>({
  open: false,
  initialView: 'launcher',
  initialMuscles: [],
  openSeq: 0,
  openLauncher: noop,
  openMusclePicker: noop,
  closeLauncher: noop,
});

export function WorkoutLauncherProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [initialView, setInitialView] = useState<LauncherInitialView>('launcher');
  const [initialMuscles, setInitialMuscles] = useState<MuscleSlug[]>([]);
  const [openSeq, setOpenSeq] = useState(0);

  const openLauncher = useCallback(() => {
    setInitialView('launcher');
    setInitialMuscles([]);
    setOpenSeq((s) => s + 1);
    setOpen(true);
  }, []);

  const openMusclePicker = useCallback((muscles: MuscleSlug[] = []) => {
    setInitialView('muscle-select');
    setInitialMuscles(muscles);
    setOpenSeq((s) => s + 1);
    setOpen(true);
  }, []);

  const closeLauncher = useCallback(() => {
    setOpen(false);
  }, []);

  const value = useMemo<WorkoutLauncherContextValue>(
    () => ({
      open,
      initialView,
      initialMuscles,
      openSeq,
      openLauncher,
      openMusclePicker,
      closeLauncher,
    }),
    [open, initialView, initialMuscles, openSeq, openLauncher, openMusclePicker, closeLauncher],
  );

  return (
    <WorkoutLauncherContext.Provider value={value}>
      {children}
    </WorkoutLauncherContext.Provider>
  );
}

export function useWorkoutLauncher(): WorkoutLauncherContextValue {
  return useContext(WorkoutLauncherContext);
}
