import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  ExerciseReorderSheet,
  type ReorderExerciseItem,
} from '@/components/workout/exercise-reorder-sheet';

const SAMPLE_ITEMS: ReorderExerciseItem[] = [
  { id: 'id-1', name: 'Barbell Bench Press', artSlug: 'barbell-bench-press', subtitle: '4 sets' },
  { id: 'id-2', name: 'Incline Dumbbell Press', artSlug: 'incline-dumbbell-press', subtitle: '3 sets', supersetGroupId: 'ss-1' },
  { id: 'id-3', name: 'Cable Fly', artSlug: 'cable-fly', subtitle: '3 sets', supersetGroupId: 'ss-1' },
];

describe('ExerciseReorderSheet', () => {
  it('renders nothing when closed', () => {
    render(
      <ExerciseReorderSheet
        open={false}
        items={SAMPLE_ITEMS}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders all items in initial order with drag handle and Move Up / Move Down buttons', () => {
    render(
      <ExerciseReorderSheet
        open
        items={SAMPLE_ITEMS}
        zIndexClass="z-[60]"
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Reorder Exercises' });
    expect(dialog).toBeInTheDocument();
    expect(dialog.className).toContain('z-[60]');

    const rows = screen.getAllByTestId(/^reorder-exercise-row-/);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'reorder-exercise-row-id-1',
      'reorder-exercise-row-id-2',
      'reorder-exercise-row-id-3',
    ]);

    for (const item of SAMPLE_ITEMS) {
      expect(screen.getByText(item.name)).toBeInTheDocument();
      expect(screen.getByTestId(`drag-handle-${item.id}`)).toBeInTheDocument();
      expect(screen.getByTestId(`drag-handle-${item.id}`).style.touchAction).toBe('none');
    }

    expect(screen.getByRole('button', { name: 'Move Barbell Bench Press up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Barbell Bench Press down' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move Incline Dumbbell Press up' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move Incline Dumbbell Press down' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move Cable Fly up' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move Cable Fly down' })).toBeDisabled();
  });

  it('moves item 0 down below item 1 and saves updated order', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <ExerciseReorderSheet
        open
        items={SAMPLE_ITEMS}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Move Barbell Bench Press down' }));

    const rowsAfterMove = screen.getAllByTestId(/^reorder-exercise-row-/);
    expect(rowsAfterMove.map((r) => r.getAttribute('data-testid'))).toEqual([
      'reorder-exercise-row-id-2',
      'reorder-exercise-row-id-1',
      'reorder-exercise-row-id-3',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /save order/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(['id-2', 'id-1', 'id-3']);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('moves last item up and saves updated order', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <ExerciseReorderSheet
        open
        items={SAMPLE_ITEMS}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Move Cable Fly up' }));
    fireEvent.click(screen.getByRole('button', { name: /save order/i }));

    expect(onSave).toHaveBeenCalledWith(['id-1', 'id-3', 'id-2']);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onClose without calling onSave when Cancel is clicked, and resets draft on reopen', () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <ExerciseReorderSheet
        open
        items={SAMPLE_ITEMS}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Move Barbell Bench Press down' }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();

    // Close and reopen with updated items -> draft must start fresh from latest items
    rerender(
      <ExerciseReorderSheet
        open={false}
        items={SAMPLE_ITEMS}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    const updatedItems = [SAMPLE_ITEMS[2], SAMPLE_ITEMS[0], SAMPLE_ITEMS[1]];
    rerender(
      <ExerciseReorderSheet
        open
        title="Reorder Routine"
        items={updatedItems}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Reorder Routine' })).toBeInTheDocument();
    const rows = screen.getAllByTestId(/^reorder-exercise-row-/);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'reorder-exercise-row-id-3',
      'reorder-exercise-row-id-1',
      'reorder-exercise-row-id-2',
    ]);
  });
});
