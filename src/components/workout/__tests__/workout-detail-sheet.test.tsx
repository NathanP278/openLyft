import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { WorkoutDetailSheet } from '@/components/workout/workout-detail-sheet';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

const CATALOG = new Map<string, CatalogExercise>([
  [
    'lat-pulldown',
    {
      id: 'lat-pulldown',
      name: 'Lat Pulldown',
      aliases: [],
      artSlug: 'lat-pulldown',
      instructions: [],
      primaryMuscle: 'lats',
      secondaryMuscles: ['upper-back', 'biceps', 'rear-delts'],
      equipment: 'cable',
    },
  ],
  [
    'face-pull',
    {
      id: 'face-pull',
      name: 'Face Pull',
      aliases: [],
      artSlug: 'face-pull',
      instructions: [],
      primaryMuscle: 'rear-delts',
      secondaryMuscles: ['trapezius', 'side-delts'],
      equipment: 'cable',
    },
  ],
  [
    'hammer-curl',
    {
      id: 'hammer-curl',
      name: 'Hammer Curl',
      aliases: [],
      artSlug: 'hammer-curl',
      instructions: [],
      primaryMuscle: 'biceps',
      secondaryMuscles: ['forearm'],
      equipment: 'dumbbell',
    },
  ],
]);

const PRIOR_SESSION: WorkoutSession = {
  id: 'w-prior',
  date: '2026-12-01',
  startedAt: 1_765_000_000_000,
  finishedAt: 1_765_003_600_000,
  durationSec: 3600,
  pausedSec: 0,
  name: 'Pull A',
  exercises: [
    {
      id: 'ex-p1',
      exerciseId: 'lat-pulldown',
      nameSnapshot: 'Lat Pulldown',
      sets: [
        { id: 'sp-1', phase: 'work', type: 'normal', weightKg: 60, reps: 8, done: true },
      ],
    },
  ],
  createdAt: 1,
  updatedAt: 1,
};

const CURRENT_SESSION: WorkoutSession = {
  id: 'w-cur',
  date: '2026-12-08',
  startedAt: 1_765_500_000_000,
  finishedAt: 1_765_503_600_000,
  durationSec: 3600,
  pausedSec: 0,
  name: 'Pull A',
  exercises: [
    {
      id: 'ex-1',
      exerciseId: 'lat-pulldown',
      nameSnapshot: 'Lat Pulldown',
      note: 'Pause 1s at chest',
      supersetGroupId: 'ss-1',
      supersetMode: 'superset',
      sets: [
        { id: 's-w', phase: 'warmup', type: 'normal', weightKg: 30, reps: 12, done: true },
        { id: 's-1', phase: 'work', type: 'normal', weightKg: 70, reps: 10, rir: 1, done: true }, // beats Weight, Volume, and 1RM!
        { id: 's-d', phase: 'work', type: 'drop', weightKg: 55, reps: 10, done: true },
        { id: 's-f', phase: 'work', type: 'failure', weightKg: 50, reps: 12, done: true },
        { id: 's-rp', phase: 'work', type: 'restPause', weightKg: 50, reps: 15, done: true },
        { id: 's-c', phase: 'work', type: 'cluster', weightKg: 60, reps: 8, done: true },
      ],
    },
    {
      id: 'ex-2',
      exerciseId: 'face-pull',
      nameSnapshot: 'Face Pull',
      supersetGroupId: 'ss-1',
      supersetMode: 'superset',
      sets: [
        { id: 'fp-1', phase: 'work', type: 'normal', weightKg: 25, reps: 15, rir: 2, done: true },
      ],
    },
    {
      id: 'ex-3',
      exerciseId: 'hammer-curl',
      nameSnapshot: 'Hammer Curl',
      sets: [
        { id: 'hc-1', phase: 'work', type: 'normal', weightKg: 16, reps: 10, done: true },
      ],
    },
  ],
  createdAt: 2,
  updatedAt: 2,
};

describe('<WorkoutDetailSheet /> (Hevy layout + 21-muscle split)', () => {
  it('renders 21-muscle horizontal Muscle Split bars showing top 3 by default with Show N more / Show less toggle', () => {
    render(
      <WorkoutDetailSheet
        session={CURRENT_SESSION}
        allSessions={[PRIOR_SESSION, CURRENT_SESSION]}
        catalogById={CATALOG}
        unit="kg"
        effortScale="rpe"
        onEdit={vi.fn()}
        onRepeat={vi.fn()}
        onSaveAsRoutine={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const muscleSection = screen.getByTestId('muscle-split-section');
    // Granular muscles worked: lats (5), upper-back (2.5), biceps (3.5), rear-delts (3.5), trapezius (0.5), side-delts (0.5), forearm (0.5) => 7 granular muscles
    const visibleBars = within(muscleSection).getAllByTestId('muscle-split-bar');
    expect(visibleBars).toHaveLength(3);

    // Granular names (NOT broad "Back" / "Arms" / "Shoulders")
    expect(within(muscleSection).getByText('Lats')).toBeInTheDocument();
    expect(within(muscleSection).queryByText('Forearms')).not.toBeInTheDocument();

    const expandBtn = within(muscleSection).getByRole('button', { name: /show 4 more/i });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expandBtn);

    expect(within(muscleSection).getAllByTestId('muscle-split-bar')).toHaveLength(7);
    expect(within(muscleSection).getByText('Forearms')).toBeInTheDocument();

    const collapseBtn = within(muscleSection).getByRole('button', { name: /show less/i });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapseBtn);
    expect(within(muscleSection).getAllByTestId('muscle-split-bar')).toHaveLength(3);
    expect(within(muscleSection).getByRole('button', { name: /show 4 more/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('renders ExerciseArt, exercise note, zebra SET/WEIGHT & REPS rows with colored badges, inline @ RPE/RIR, Weight/Volume/1RM PR medals, violet Superset pill, and Share Recap action', () => {
    const onShareRecap = vi.fn();
    const onInspectExercise = vi.fn();

    const { container, rerender } = render(
      <WorkoutDetailSheet
        session={CURRENT_SESSION}
        allSessions={[PRIOR_SESSION, CURRENT_SESSION]}
        catalogById={CATALOG}
        unit="kg"
        effortScale="rpe"
        onEdit={vi.fn()}
        onRepeat={vi.fn()}
        onSaveAsRoutine={vi.fn()}
        onShareRecap={onShareRecap}
        onInspectExercise={onInspectExercise}
        onClose={vi.fn()}
      />,
    );

    // ExerciseArt rendered for each exercise
    expect(screen.getAllByTestId('exercise-art-fallback').length).toBeGreaterThanOrEqual(3);

    // Clickable exercise title + note underneath
    fireEvent.click(screen.getByRole('button', { name: /Lat Pulldown/i }));
    expect(onInspectExercise).toHaveBeenCalledWith('lat-pulldown');
    expect(screen.getByText('Pause 1s at chest')).toBeInTheDocument();

    // Violet Superset pill badge
    const supersetPills = screen.getAllByText('Superset');
    expect(supersetPills.length).toBe(2);
    expect(supersetPills[0].className).toContain('text-violet');

    // Zebra-striped SET / WEIGHT & REPS table headers
    expect(screen.getAllByText('WEIGHT & REPS').length).toBeGreaterThanOrEqual(1);
    const rows = container.querySelectorAll('tbody tr');
    expect(rows.length).toBe(8);
    expect(rows[0].className).toContain('even:bg-surface-sub/45');

    // Colored set badges (W, D, F, RP, C)
    expect(screen.getByText('W')).toBeInTheDocument();
    expect(screen.getByText('D')).toBeInTheDocument();
    expect(screen.getByText('F')).toBeInTheDocument();
    expect(screen.getByText('RP')).toBeInTheDocument();
    expect(screen.getByText('C')).toBeInTheDocument();

    // Combined Weight & Reps + inline @ 9 RPE
    expect(screen.getByText(/70 kg × 10 reps/i)).toBeInTheDocument();
    expect(screen.getByText(/@ 9 RPE/i)).toBeInTheDocument();

    // Inline Weight, Volume, 1RM PR medals
    const medals = container.querySelectorAll('[data-pr-medal="true"]');
    const medalLabels = Array.from(medals).map((el) => el.textContent?.trim());
    expect(medalLabels).toContain('Weight');
    expect(medalLabels).toContain('Volume');
    expect(medalLabels).toContain('1RM');

    // Share Recap button
    fireEvent.click(screen.getByRole('button', { name: /share recap/i }));
    expect(onShareRecap).toHaveBeenCalledWith(CURRENT_SESSION);

    // Re-render with effortScale="rir" -> shows inline @ 1 RIR
    rerender(
      <WorkoutDetailSheet
        session={CURRENT_SESSION}
        allSessions={[PRIOR_SESSION, CURRENT_SESSION]}
        catalogById={CATALOG}
        unit="kg"
        effortScale="rir"
        onEdit={vi.fn()}
        onRepeat={vi.fn()}
        onSaveAsRoutine={vi.fn()}
        onShareRecap={onShareRecap}
        onInspectExercise={onInspectExercise}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText(/@ 1 RIR/i)).toBeInTheDocument();
  });

  it('mutes undone bilateral sets with a Skipped badge and renders PRs: 0 in text-foreground instead of text-amber', () => {
    const zeroPrSession: WorkoutSession = {
      ...PRIOR_SESSION,
      id: 'w-skipped',
      exercises: [
        {
          id: 'ex-sk',
          exerciseId: 'lat-pulldown',
          nameSnapshot: 'Lat Pulldown',
          sets: [
            { id: 'sk-done', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
            { id: 'sk-todo', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: false },
          ],
        },
      ],
    };

    const { container } = render(
      <WorkoutDetailSheet
        session={zeroPrSession}
        allSessions={[zeroPrSession]}
        catalogById={CATALOG}
        unit="kg"
        onEdit={vi.fn()}
        onRepeat={vi.fn()}
        onSaveAsRoutine={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(2);
    expect(rows[0].className).not.toContain('opacity-60');
    expect(within(rows[0] as HTMLElement).queryByText('Skipped')).not.toBeInTheDocument();

    expect(rows[1].className).toContain('opacity-60');
    expect(within(rows[1] as HTMLElement).getByText('Skipped')).toBeInTheDocument();

    // PRs KPI value is 0 -> uses text-foreground, not text-amber
    const prLabel = screen.getByText('PRs');
    const prValue = prLabel.nextElementSibling as HTMLElement;
    expect(prValue).toHaveTextContent('0');
    expect(prValue.className).toContain('text-foreground');
    expect(prValue.className).not.toContain('text-amber');
  });
});
