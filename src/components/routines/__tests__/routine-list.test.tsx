import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RoutineList } from '@/components/routines/routine-list';
import { ScheduleSwitcher } from '@/components/routines/schedule-switcher';
import { createDefaultUserSettings } from '@/lib/settings/modules';
import type { Routine } from '@/types/workout';

const SAMPLE_ROUTINE: Routine = {
  id: 'rtn-full-a',
  name: 'Full Body A',
  folderId: null,
  order: 0,
  slots: [
    {
      id: 'slot-1',
      exerciseId: 'barbell-bench-press',
      nameSnapshot: 'Barbell Bench Press',
      sets: 3,
      repsMin: 8,
      repsMax: 10,
      restSec: 90,
    },
  ],
  createdAt: 100,
  updatedAt: 100,
};

describe('RoutineList & ScheduleSwitcher progressive disclosure', () => {
  it('collapses Starter Programs behind Browse Starter Programs when routines exist and expands on click', () => {
    render(
      <RoutineList
        routines={[SAMPLE_ROUTINE]}
        folders={[]}
        onStartRoutine={vi.fn()}
        onEditRoutine={vi.fn()}
      />,
    );

    const toggleBtn = screen.getByRole('button', { name: /browse starter programs/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('heading', { name: /StrongLifts 5×5/i })).toBeNull();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: /StrongLifts 5×5/i })).toBeInTheDocument();
  });

  it('shows Starter Programs open by default when user has no routines yet', () => {
    render(
      <RoutineList
        routines={[]}
        folders={[]}
        onStartRoutine={vi.fn()}
        onEditRoutine={vi.fn()}
      />,
    );

    expect(screen.getByText(/StrongLifts 5×5/i)).toBeInTheDocument();
  });

  it('keeps ScheduleSwitcher rotation editor collapsed behind Edit Queue until toggled', () => {
    const settings = {
      ...createDefaultUserSettings(100),
      scheduleMode: 'rotation' as const,
      rotationIds: [SAMPLE_ROUTINE.id],
    };

    render(<ScheduleSwitcher settings={settings} routines={[SAMPLE_ROUTINE]} />);

    const editBtn = screen.getByRole('button', { name: /edit queue/i });
    expect(editBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /\+ rest slot/i })).toBeNull();

    fireEvent.click(editBtn);
    expect(editBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /\+ rest slot/i })).toBeInTheDocument();
  });
});
