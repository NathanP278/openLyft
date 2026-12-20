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

  it('renders StreakFlameBadge with explicit SVG size, no drop-shadow, HTML count overlay, and accessible label without duplicate SR numbers', () => {
    const { container, rerender } = render(<StreakFlameBadge weeks={30} theme="dark" />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('width', '112');
    expect(svg).toHaveAttribute('height', '124');
    expect(svg?.getAttribute('class') ?? '').not.toContain('drop-shadow');
    expect(svg?.style.filter ?? '').toBe('');
    expect(container.querySelector('svg text')).toBeNull();

    const countEl = screen.getByText('30');
    expect(countEl.tagName.toLowerCase()).toBe('span');
    expect(screen.getByText('weeks')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '30 weeks' })).toBeInTheDocument();
    expect(container.querySelector('.sr-only')).toBeNull();

    rerender(<StreakFlameBadge weeks={1} theme="light" />);
    expect(screen.getByText('1').tagName.toLowerCase()).toBe('span');
    expect(screen.getByText('week')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '1 week' })).toBeInTheDocument();
  });

  it('produces unique linearGradient IDs when two StreakFlameBadge instances mount simultaneously across themes and edge counts (0, 1, 12, 105)', () => {
    const themes = ['dark', 'light', 'transparent'] as const;
    const counts = [0, 1, 12, 105] as const;

    for (const theme of themes) {
      for (const weeks of counts) {
        const { container, unmount } = render(
          <div>
            <StreakFlameBadge weeks={weeks} theme={theme} />
            <StreakFlameBadge weeks={weeks} theme={theme} />
          </div>,
        );

        const svgs = container.querySelectorAll('svg');
        expect(svgs).toHaveLength(2);
        svgs.forEach((svg) => {
          expect(svg).toHaveAttribute('width', '112');
          expect(svg).toHaveAttribute('height', '124');
          expect(svg.getAttribute('class') ?? '').not.toContain('drop-shadow');
        });
        expect(container.querySelector('svg text')).toBeNull();

        const gradients = Array.from(container.querySelectorAll('linearGradient'));
        expect(gradients.length).toBeGreaterThanOrEqual(4);
        const ids = gradients.map((g) => g.getAttribute('id')).filter(Boolean);
        expect(ids).toHaveLength(gradients.length);
        expect(new Set(ids).size).toBe(ids.length);

        const countEls = screen.getAllByText(String(weeks));
        expect(countEls).toHaveLength(2);
        countEls.forEach((el) => {
          expect(el.tagName.toLowerCase()).toBe('span');
          expect(el.style.textShadow).not.toBe('');
        });

        const labelEls = screen.getAllByText(weeks === 1 ? 'week' : 'weeks');
        expect(labelEls).toHaveLength(2);
        labelEls.forEach((el) => {
          if (theme === 'transparent') {
            expect(el.className).toContain('drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]');
            expect(el.style.textShadow).not.toBe('');
          } else {
            expect(el.className).not.toContain('drop-shadow');
          }
        });

        unmount();
      }
    }
  });

  it('sets aria-hidden on inactive slides, omits CSS scroll-smooth for reduced-motion, supports tablist Arrow keys, and uses WCAG-AA text-slate-600 on light month calendar', () => {
    const onActiveIndexChange = vi.fn();
    render(
      <ShareDeckShell
        slides={SLIDES}
        activeIndex={1}
        onActiveIndexChange={onActiveIndexChange}
        theme="dark"
        onCycleTheme={vi.fn()}
        onShare={vi.fn()}
        onDownloadPng={vi.fn()}
        onCopyText={vi.fn()}
        copied={false}
      />,
    );

    const track = screen.getByTestId('share-deck-track');
    expect(track.className).not.toContain('scroll-smooth');
    expect(track.className).toContain('flex-1');
    expect(track.className).toContain('min-w-0');
    expect(screen.getByTestId('share-slide-one')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('share-slide-two')).toHaveAttribute('aria-hidden', 'false');
    expect(screen.getByTestId('share-slide-three')).toHaveAttribute('aria-hidden', 'true');

    const tablist = screen.getByRole('tablist');
    fireEvent.keyDown(tablist, { key: 'ArrowLeft' });
    expect(onActiveIndexChange).toHaveBeenCalledWith(0);

    const { container } = render(
      <PeriodDotCalendar periodKey="2026-02" activeDates={['2026-02-14']} theme="light" />,
    );
    const inactiveDay = container.querySelector('[data-cal-day="1"]');
    expect(inactiveDay?.className).toContain('text-slate-600');
  });

  it('preserves smooth scroll on internal dot/button nav, resyncs scrollLeft on resize, and applies roving tabIndex + padded dot targets', () => {
    const scrollToMock = vi.fn();
    function Harness() {
      const [idx, setIdx] = React.useState(0);
      return (
        <ShareDeckShell
          slides={SLIDES}
          activeIndex={idx}
          onActiveIndexChange={setIdx}
          theme="dark"
          onCycleTheme={vi.fn()}
          onShare={vi.fn()}
          onDownloadPng={vi.fn()}
          onCopyText={vi.fn()}
          copied={false}
        />
      );
    }

    render(<Harness />);
    const track = screen.getByTestId('share-deck-track') as HTMLDivElement;
    let width = 320;
    Object.defineProperty(track, 'clientWidth', { get: () => width, configurable: true });
    let scrollLeftVal = 0;
    const scrollLeftSetter = vi.fn((v: number) => {
      scrollLeftVal = v;
    });
    Object.defineProperty(track, 'scrollLeft', {
      get: () => scrollLeftVal,
      set: scrollLeftSetter,
      configurable: true,
    });
    track.scrollTo = scrollToMock;

    const tabs = screen.getAllByRole('tab');
    // Roving tabIndex + padded touch-target on pagination dots
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    expect(tabs[1]).toHaveAttribute('tabindex', '-1');
    expect(tabs[0].className).toContain('touch-target');

    // Internal click to slide 2 must invoke smooth scrollTo and NOT immediately clobber scrollLeft = 640
    fireEvent.click(tabs[2]);
    expect(scrollToMock).toHaveBeenCalledWith({ left: 640, behavior: 'smooth' });
    expect(scrollLeftSetter).not.toHaveBeenCalled();

    // Resizing viewport updates track width and resyncs scrollLeft to safeIndex * newWidth
    width = 340;
    fireEvent(window, new Event('resize'));
    expect(scrollLeftVal).toBe(680);
  });
});
