import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StatsPage from '@/app/stats/page';

let mockSearchParams = new URLSearchParams('tab=muscles');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock('@/lib/exercises/catalog-client', () => ({
  loadExerciseCatalog: () => Promise.resolve([]),
}));

describe('StatsPage ?tab query param deep-link', () => {
  beforeEach(() => {
    mockSearchParams = new URLSearchParams('tab=muscles');
  });

  it('opens Weekly Sets on ?tab=muscles, resets to Recovery after manual tab switch, and re-syncs when param changes', async () => {
    const { rerender } = render(<StatsPage />);

    // Deep-linked via /stats?tab=muscles -> opens Recovery tab in Weekly Sets (volume) mode
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: 'Recovery' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: 'Weekly Sets' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Manually switch to Monthly Reports, then back to Recovery -> should open Recovery mode (not stuck in Weekly Sets)
    fireEvent.click(screen.getByRole('tab', { name: 'Monthly Reports' }));
    expect(screen.getByRole('tab', { name: 'Monthly Reports' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Recovery' }));
    expect(screen.getByRole('button', { name: 'Recovery' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // Navigating to a different ?tab param overrides previous manual selection
    mockSearchParams = new URLSearchParams('tab=body');
    rerender(<StatsPage />);
    expect(screen.getByRole('tab', { name: 'Body' })).toHaveAttribute('aria-selected', 'true');
  });
});
