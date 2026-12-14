import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ShareDeckShell, type ShareDeckSlide } from '@/components/share/share-deck-shell';
import { PeriodDotCalendar } from '@/components/share/period-dot-calendar';
import { StreakFlameBadge } from '@/components/share/streak-flame-badge';

const SLIDES: ShareDeckSlide[] = [
  { id: 'one', label: 'Slide One', render: (theme) => <div>One ({theme})</div> },
  { id: 'two', label: 'Slide Two', render: (theme) => <div>Two ({theme})</div> },
  { id: 'three', label: 'Slide Three', render: (theme) => <div>Three ({theme})</div> },
];

describe('ShareDeckShell, PeriodDotCalendar & StreakFlameBadge', () => {
  it('renders scroll-snap track, pagination dots, arrow & keyboard nav, theme toggle, and share actions', () => {
    const onActiveIndexChange = vi.fn();
    const onCycleTheme = vi.fn();
    const onShare = vi.fn();
    const onDownloadPng = vi.fn();
    const onCopyText = vi.fn();

    render(
      <ShareDeckShell
        slides={SLIDES}
        activeIndex={0}
        onActiveIndexChange={onActiveIndexChange}
        theme="dark"
        onCycleTheme={onCycleTheme}
        onShare={onShare}
        onDownloadPng={onDownloadPng}
        onCopyText={onCopyText}
        copied={false}
      />,
    );

    const track = screen.getByTestId('share-deck-track');
    expect(track.className).toContain('snap-x');
    expect(track.className).toContain('snap-mandatory');

    const dots = screen.getAllByRole('tab');
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveAttribute('aria-selected', 'true');
    expect(dots[1]).toHaveAttribute('aria-selected', 'false');

    fireEvent.click(dots[2]);
    expect(onActiveIndexChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole('button', { name: /next card/i }));
    expect(onActiveIndexChange).toHaveBeenCalledWith(1);

    fireEvent.keyDown(track, { key: 'ArrowRight' });
    expect(onActiveIndexChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: /theme/i }));
    expect(onCycleTheme).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /^share$/i }));
    expect(onShare).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /save png/i }));
    expect(onDownloadPng).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /^copy$/i }));
    expect(onCopyText).toHaveBeenCalledTimes(1);
  });

  it('renders exact Month (28/29 days), Quarter (3 months), and Year (12 months) dot calendars', () => {
    const { container, rerender } = render(
      <PeriodDotCalendar periodKey="2026-02" activeDates={['2026-02-14']} theme="dark" />,
    );
    expect(container.querySelectorAll('[data-cal-day]')).toHaveLength(28);
    expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(1);

    // Leap year Feb 2028
    rerender(
      <PeriodDotCalendar periodKey="2028-02" activeDates={['2028-02-29']} theme="light" />,
    );
    expect(container.querySelectorAll('[data-cal-day]')).toHaveLength(29);
    expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(1);

    // Quarter Q4 -> 3 months (Oct, Nov, Dec)
    rerender(
      <PeriodDotCalendar
        periodKey="2026-Q4"
        activeDates={['2026-10-05', '2026-12-14']}
        theme="dark"
      />,
    );
    expect(screen.getByText('Oct')).toBeInTheDocument();
    expect(screen.getByText('Nov')).toBeInTheDocument();
    expect(screen.getByText('Dec')).toBeInTheDocument();
    expect(screen.queryByText('Jan')).not.toBeInTheDocument();
    expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(2);

    // Year -> 12 months (Jan..Dec)
    rerender(
      <PeriodDotCalendar
        periodKey="2026"
        activeDates={['2026-01-10', '2026-06-15', '2026-12-14']}
        theme="dark"
      />,
    );
    expect(screen.getByText('Jan')).toBeInTheDocument();
    expect(screen.getByText('Dec')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-cal-month]')).toHaveLength(12);
    expect(container.querySelectorAll('[data-active="true"]')).toHaveLength(3);
  });

  it('renders StreakFlameBadge with bold streak figure and singular/plural week label', () => {
    const { rerender } = render(<StreakFlameBadge weeks={30} theme="dark" />);
    expect(screen.getByText('30')).toBeInTheDocument();
    expect(screen.getByText('weeks')).toBeInTheDocument();

    rerender(<StreakFlameBadge weeks={1} theme="light" />);
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('week')).toBeInTheDocument();
  });
});
