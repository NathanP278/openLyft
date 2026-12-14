import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import { FinishSheet } from '@/components/workout/finish-sheet';
import { resolveFinishTimeWindow } from '@/lib/workout/finish-time';
import type { ActiveWorkoutDraft, WorkoutSession } from '@/types/workout';

function makeDraft(overrides?: Partial<ActiveWorkoutDraft>): ActiveWorkoutDraft {
  const start = new Date(2026, 11, 14, 18, 0, 15).getTime();
  return {
    id: 'current',
    date: '2026-12-14',
    startedAt: start,
    pausedAt: null,
    pausedSec: 900, // 15 min paused
    name: 'Upper A',
    routineId: null,
    gymId: null,
    exercises: [
      {
        id: 'wex-1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        sets: [
          {
            id: 'set-1',
            phase: 'work',
            type: 'normal',
            weightKg: 80,
            reps: 8,
            done: true,
            completedAt: start + 20 * 60_000,
          },
        ],
      },
    ],
    updatedAt: start,
    ...overrides,
  };
}

describe('resolveFinishTimeWindow & <FinishSheet /> date/time controls', () => {
  beforeEach(async () => {
    await Promise.all([db.workouts.clear(), db.activeWorkout.clear(), db.trainingDays.clear()]);
  });

  it('handles midnight rollover validly and rejects same-day reverse times', () => {
    const midnight = resolveFinishTimeWindow('2026-12-14', '23:15', '00:25');
    expect(midnight.valid).toBe(true);
    expect(midnight.crossedMidnight).toBe(true);
    expect(midnight.durationSec).toBe(70 * 60);

    const invalid = resolveFinishTimeWindow('2026-12-14', '14:00', '13:00');
    expect(invalid.valid).toBe(false);
    expect(invalid.error).toMatch(/after start/i);

    // Rejects impossible calendar dates (no silent rollover to March 3)
    expect(resolveFinishTimeWindow('2026-02-31', '10:00', '11:00').valid).toBe(false);
    expect(resolveFinishTimeWindow('2026-04-31', '10:00', '11:00').valid).toBe(false);
    expect(resolveFinishTimeWindow('2024-02-29', '10:00', '11:00').valid).toBe(true);

    // Accepts valid overnight sessions <= 12h outside 20:00..06:00
    const eveningOvernight = resolveFinishTimeWindow('2026-12-14', '18:00', '01:00');
    expect(eveningOvernight.valid).toBe(true);
    expect(eveningOvernight.crossedMidnight).toBe(true);
    expect(eveningOvernight.durationSec).toBe(420 * 60);

    const lateOvernight = resolveFinishTimeWindow('2026-12-14', '22:00', '07:00');
    expect(lateOvernight.valid).toBe(true);
    expect(lateOvernight.durationSec).toBe(540 * 60);
  });

  it('preserves exact timestamps and pausedSec when date/time inputs are untouched', async () => {
    const start = new Date(2026, 11, 14, 18, 0, 15).getTime();
    const openedAt = new Date(2026, 11, 14, 19, 0, 45).getTime();
    const draft = makeDraft({ startedAt: start, pausedSec: 900 });
    let finishedSession: WorkoutSession | null = null;

    render(
      <FinishSheet
        open
        openedAt={openedAt}
        draft={draft}
        sourceRoutine={null}
        unit="kg"
        onClose={vi.fn()}
        onFinished={(s) => {
          finishedSession = s;
        }}
      />,
    );

    // Disable idle-trim first if triggered (here 40m idle -> toggle off to test untouched exact clock)
    const trimSwitch = screen.queryByRole('switch', { name: /trim workout end time/i });
    if (trimSwitch && trimSwitch.getAttribute('aria-checked') === 'true') {
      fireEvent.click(trimSwitch);
    }

    fireEvent.click(screen.getByRole('button', { name: /finish & save workout/i }));

    await waitFor(() => expect(finishedSession).not.toBeNull());
    expect(finishedSession!.startedAt).toBe(start);
    expect(finishedSession!.finishedAt).toBe(openedAt);
    expect(finishedSession!.pausedSec).toBe(900);
  });

  it('couples Start, End, and Duration edits, blocks invalid reverse end time, and saves edited timestamps', async () => {
    const start = new Date(2026, 11, 14, 18, 0, 0).getTime();
    const openedAt = new Date(2026, 11, 14, 18, 45, 0).getTime();
    const draft = makeDraft({
      startedAt: start,
      pausedSec: 0,
      exercises: [
        {
          id: 'wex-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            {
              id: 'set-1',
              phase: 'work',
              type: 'normal',
              weightKg: 80,
              reps: 8,
              done: true,
              completedAt: openedAt - 60_000,
            },
          ],
        },
      ],
    });
    let finishedSession: WorkoutSession | null = null;

    render(
      <FinishSheet
        open
        openedAt={openedAt}
        draft={draft}
        sourceRoutine={null}
        unit="kg"
        onClose={vi.fn()}
        onFinished={(s) => {
          finishedSession = s;
        }}
      />,
    );

    const dateInput = screen.getByLabelText(/workout date/i) as HTMLInputElement;
    const startInput = screen.getByLabelText(/start time/i) as HTMLInputElement;
    const endInput = screen.getByLabelText(/end time/i) as HTMLInputElement;
    const durationInput = screen.getByLabelText(/duration \(min\)/i) as HTMLInputElement;

    // Invalid reverse time disables Save
    fireEvent.change(startInput, { target: { value: '14:00' } });
    fireEvent.change(endInput, { target: { value: '13:00' } });
    expect(screen.getByText(/after start/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /finish & save workout/i })).toBeDisabled();

    // Valid edit: change Date + Start + Duration -> End shifts cleanly
    fireEvent.change(dateInput, { target: { value: '2026-12-12' } });
    fireEvent.change(startInput, { target: { value: '17:30' } });
    fireEvent.change(durationInput, { target: { value: '55' } });
    expect(endInput.value).toBe('18:25');
    expect(screen.getByRole('button', { name: /finish & save workout/i })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /finish & save workout/i }));

    await waitFor(() => expect(finishedSession).not.toBeNull());
    expect(finishedSession!.date).toBe('2026-12-12');
    expect(finishedSession!.durationSec).toBe(55 * 60);
    expect(finishedSession!.pausedSec).toBe(0);
  });

  it('blocks saving when Duration (min) is empty or out of bounds and keeps date edits intact across idle-trim and back-logged drafts', () => {
    const start = new Date(2026, 11, 14, 10, 0, 0).getTime();
    const openedAt = new Date(2026, 11, 14, 10, 40, 0).getTime();
    const backlogged = makeDraft({
      date: '2026-12-10',
      startedAt: start,
      pausedSec: 0,
    });

    render(
      <FinishSheet
        open
        openedAt={openedAt}
        draft={backlogged}
        sourceRoutine={null}
        unit="kg"
        onClose={vi.fn()}
        onFinished={vi.fn()}
      />,
    );

    const startInput = screen.getByLabelText(/start time/i) as HTMLInputElement;
    const endInput = screen.getByLabelText(/end time/i) as HTMLInputElement;
    const durationInput = screen.getByLabelText(/duration \(min\)/i) as HTMLInputElement;

    // Back-logged draft anchors Start=12:00 and End after 12:00 (not 10:40 before noon)
    expect(startInput.value).toBe('12:00');
    expect(endInput.value > '12:00').toBe(true);

    // Clearing or setting >720 disables Save with inline alert
    fireEvent.change(durationInput, { target: { value: '' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /finish & save workout/i })).toBeDisabled();

    fireEvent.change(durationInput, { target: { value: '800' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /finish & save workout/i })).toBeDisabled();
  });
});
