import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SetOptionsSheet } from '@/components/workout/set-options-sheet';

describe('SetOptionsSheet', () => {
  it('renders nothing when closed', () => {
    render(
      <SetOptionsSheet
        open={false}
        title="Set 1 Options"
        currentPhase="work"
        currentType="normal"
        onSelectKind={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders all 6 set types unconditionally with active aria-pressed="true" on current selection', () => {
    render(
      <SetOptionsSheet
        open
        title="Set 2 Options"
        currentPhase="work"
        currentType="drop"
        onSelectKind={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Set 2 Options' });
    expect(dialog).toBeInTheDocument();
    expect(dialog.className).toContain('z-50');

    const normalBtn = screen.getByRole('button', { name: /normal/i });
    const warmupBtn = screen.getByRole('button', { name: /warmup/i });
    const dropBtn = screen.getByRole('button', { name: /drop/i });
    const failureBtn = screen.getByRole('button', { name: /failure/i });
    const restPauseBtn = screen.getByRole('button', { name: /rest-pause/i });
    const clusterBtn = screen.getByRole('button', { name: /cluster/i });

    expect(normalBtn).toHaveAttribute('aria-pressed', 'false');
    expect(warmupBtn).toHaveAttribute('aria-pressed', 'false');
    expect(dropBtn).toHaveAttribute('aria-pressed', 'true');
    expect(failureBtn).toHaveAttribute('aria-pressed', 'false');
    expect(restPauseBtn).toHaveAttribute('aria-pressed', 'false');
    expect(clusterBtn).toHaveAttribute('aria-pressed', 'false');

    expect(screen.getByText('Standard working set')).toBeInTheDocument();
    expect(screen.getByText('Excluded from volume')).toBeInTheDocument();
    expect(screen.getByText('Strip weight, keep going')).toBeInTheDocument();
    expect(screen.getByText('Taken to muscle failure')).toBeInTheDocument();
    expect(screen.getByText('Brief pause, extra reps')).toBeInTheDocument();
    expect(screen.getByText('Intra-set mini rests')).toBeInTheDocument();
  });

  it('marks Warmup active when currentPhase is warmup', () => {
    render(
      <SetOptionsSheet
        open
        title="Warmup Set"
        currentPhase="warmup"
        currentType="normal"
        onSelectKind={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /warmup/i })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /normal/i })).toHaveAttribute('aria-pressed', 'false');
  });

  it('calls onSelectKind("work", "failure") and onClose() when clicking Failure', () => {
    const onSelectKind = vi.fn();
    const onClose = vi.fn();

    render(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        onSelectKind={onSelectKind}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /failure/i }));

    expect(onSelectKind).toHaveBeenCalledTimes(1);
    expect(onSelectKind).toHaveBeenCalledWith('work', 'failure');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls onSelectKind("warmup", "normal") and onClose() when clicking Warmup', () => {
    const onSelectKind = vi.fn();
    const onClose = vi.fn();

    render(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        onSelectKind={onSelectKind}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /warmup/i }));

    expect(onSelectKind).toHaveBeenCalledTimes(1);
    expect(onSelectKind).toHaveBeenCalledWith('warmup', 'normal');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('dispatches correct (phase, type) for Normal, Drop, Rest-Pause, and Cluster', () => {
    const cases: Array<{ label: RegExp; expected: ['work' | 'warmup', 'normal' | 'drop' | 'failure' | 'restPause' | 'cluster'] }> = [
      { label: /normal/i, expected: ['work', 'normal'] },
      { label: /drop/i, expected: ['work', 'drop'] },
      { label: /rest-pause/i, expected: ['work', 'restPause'] },
      { label: /cluster/i, expected: ['work', 'cluster'] },
    ];

    for (const c of cases) {
      const onSelectKind = vi.fn();
      const onClose = vi.fn();
      const { unmount } = render(
        <SetOptionsSheet
          open
          title="Set 1"
          currentPhase="warmup"
          currentType="normal"
          onSelectKind={onSelectKind}
          onClose={onClose}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: c.label }));
      expect(onSelectKind).toHaveBeenCalledWith(...c.expected);
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('renders Delete Set when onDelete is provided, invokes it on click, and disables when canDelete is false', () => {
    const onDelete = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        canDelete
        onSelectKind={vi.fn()}
        onDelete={onDelete}
        onClose={onClose}
      />,
    );

    const deleteBtn = screen.getByRole('button', { name: /delete set/i });
    expect(deleteBtn).toBeEnabled();
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    onDelete.mockClear();
    onClose.mockClear();

    rerender(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        canDelete={false}
        onSelectKind={vi.fn()}
        onDelete={onDelete}
        onClose={onClose}
      />,
    );

    const disabledDeleteBtn = screen.getByRole('button', { name: /delete set/i });
    expect(disabledDeleteBtn).toBeDisabled();
    fireEvent.click(disabledDeleteBtn);
    expect(onDelete).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders optional Duplicate, Move Up, Move Down, and Delete Set only when callbacks are passed and respects canMoveUp / canMoveDown', () => {
    const { rerender } = render(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        zIndexClass="z-[60]"
        onSelectKind={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog').className).toContain('z-[60]');
    expect(screen.queryByRole('button', { name: /duplicate/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /move up/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /move down/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete set/i })).not.toBeInTheDocument();

    const onDuplicate = vi.fn();
    const onMove = vi.fn();
    const onClose = vi.fn();

    rerender(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        canMoveUp={false}
        canMoveDown
        onSelectKind={vi.fn()}
        onDuplicate={onDuplicate}
        onMove={onMove}
        onClose={onClose}
      />,
    );

    const dupBtn = screen.getByRole('button', { name: /duplicate/i });
    const upBtn = screen.getByRole('button', { name: /move up/i });
    const downBtn = screen.getByRole('button', { name: /move down/i });

    expect(upBtn).toBeDisabled();
    expect(downBtn).toBeEnabled();

    fireEvent.click(dupBtn);
    expect(onDuplicate).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(downBtn);
    expect(onMove).toHaveBeenCalledWith(1);
    expect(onClose).toHaveBeenCalledTimes(2);

    rerender(
      <SetOptionsSheet
        open
        title="Set 2"
        currentPhase="work"
        currentType="normal"
        canMoveUp
        canMoveDown={false}
        onSelectKind={vi.fn()}
        onMove={onMove}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('button', { name: /move up/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: /move down/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /move up/i }));
    expect(onMove).toHaveBeenCalledWith(-1);
  });

  it('disables Warmup button when canSelectWarmup is false and ignores clicks', () => {
    const onSelectKind = vi.fn();
    const onClose = vi.fn();

    render(
      <SetOptionsSheet
        open
        title="Set 1"
        currentPhase="work"
        currentType="normal"
        canSelectWarmup={false}
        onSelectKind={onSelectKind}
        onClose={onClose}
      />,
    );

    const warmupBtn = screen.getByRole('button', { name: /warmup/i });
    expect(warmupBtn).toBeDisabled();
    fireEvent.click(warmupBtn);
    expect(onSelectKind).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
