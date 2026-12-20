import React from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import { useTimerStore } from '@/lib/pwa/timer-store';
import * as soundLib from '@/lib/pwa/sound';
import { useUiStore } from '@/stores/ui-store';
import { BottomNav } from '@/components/shell/bottom-nav';
import { DesktopSidebar } from '@/components/shell/desktop-sidebar';
import { AppShell } from '@/components/shell/app-shell';
import { PwaRegister } from '@/components/shell/pwa-register';
import { UndoToast } from '@/components/shell/undo-toast';
import { OnboardingWizardGate } from '@/components/onboarding/onboarding-wizard-gate';
import { ROUTE_ORDER } from '@/lib/motion';
import {
  ONBOARDING_DISMISSED_KEY,
  ONBOARDING_DRAFT_KEY,
} from '@/lib/onboarding/onboarding';

let mockPathname = '/';
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

describe('Liquid Glass shell ergonomics & onboarding', () => {
  beforeEach(async () => {
    mockPathname = '/';
    mockPush.mockReset();
    useTimerStore.getState().skipTimer();
    useUiStore.setState({
      activeSheet: null,
      undoToast: null,
      isCommandPaletteOpen: false,
    });
    window.localStorage.removeItem(ONBOARDING_DISMISSED_KEY);
    window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
    await Promise.all([
      db.userSettings.clear(),
      db.workouts.clear(),
      db.routines.clear(),
      db.activeWorkout.clear(),
    ]);
  });

  it('renders 4 mobile BottomNav tabs (Home, Sessions, Routines, Stats) + quick start FAB and hides cleanly on /workout', () => {
    const { rerender } = render(<BottomNav />);
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    // BottomNav outer wrapper stays at z-30 so z-50 modals never render behind it
    expect(screen.getByTestId('bottom-nav').closest('.mobile-bottom-chrome')?.className).toContain('z-30');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Sessions' })).toHaveAttribute('href', '/sessions');
    expect(screen.getByRole('link', { name: 'Routines' })).toHaveAttribute('href', '/routines');
    expect(screen.getByRole('link', { name: 'Stats' })).toHaveAttribute('href', '/stats');
    expect(screen.queryByRole('link', { name: 'Exercises' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quick start workout' })).toBeInTheDocument();

    mockPathname = '/workout';
    rerender(<BottomNav />);
    expect(screen.queryByTestId('bottom-nav')).not.toBeInTheDocument();
  });

  it('renders DesktopSidebar with Home, Sessions, Routines, Exercises, Stats, and Settings, and mobile header with Exercises beside Settings', () => {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    const { unmount } = render(<DesktopSidebar />);
    const sidebar = screen.getByTestId('desktop-sidebar');
    const sidebarLinks = Array.from(sidebar.querySelectorAll('nav a')).map((a) => ({
      text: a.textContent?.trim(),
      href: a.getAttribute('href'),
    }));
    expect(sidebarLinks).toEqual([
      { text: 'Home', href: '/' },
      { text: 'Sessions', href: '/sessions' },
      { text: 'Routines', href: '/routines' },
      { text: 'Exercises', href: '/exercises' },
      { text: 'Stats', href: '/stats' },
      { text: 'Settings', href: '/settings' },
    ]);
    unmount();

    expect(ROUTE_ORDER).toEqual([
      '/',
      '/sessions',
      '/routines',
      '/workout',
      '/stats',
      '/exercises',
      '/settings',
    ]);

    render(
      <AppShell>
        <div>Body</div>
      </AppShell>,
    );
    const mobileHeader = document.querySelector('header.lg\\:hidden');
    expect(mobileHeader).not.toBeNull();
    const exercisesLink = mobileHeader!.querySelector('a[aria-label="Exercises"]');
    const settingsLink = mobileHeader!.querySelector('a[aria-label="Settings"]');
    expect(exercisesLink).toHaveAttribute('href', '/exercises');
    expect(settingsLink).toHaveAttribute('href', '/settings');
  });

  it('triggers UndoToast callback via Cmd/Ctrl+Z and dismisses cleanly', async () => {
    const onUndo = vi.fn();
    useUiStore.getState().showUndoToast('Deleted set', onUndo);

    render(<UndoToast />);
    expect(screen.getByTestId('undo-toast')).toHaveTextContent('Deleted set');

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(onUndo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(useUiStore.getState().undoToast).toBeNull());
  });

  it('allows 1-tap skip on OnboardingWizardGate and persists dismissal flag', async () => {
    render(<OnboardingWizardGate initialSyncDone forceAutoOpen />);

    const dialog = await screen.findByTestId('onboarding-wizard');
    expect(dialog).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Skip for now/i }));

    await waitFor(async () => {
      const saved = await db.userSettings.get('active');
      expect(saved?.onboardingCompleted).toBe(true);
      expect(window.localStorage.getItem(ONBOARDING_DISMISSED_KEY)).toBe('1');
    });
  });

  it('shows dismissible iOS Safari Add to Home Screen storage-protection nudge', () => {
    const origUa = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      configurable: true,
    });
    try {
      render(<PwaRegister />);
      const banner = screen.getByTestId('ios-a2hs-nudge');
      expect(banner).toHaveTextContent(/7-day offline storage protection/i);

      fireEvent.click(
        screen.getByRole('button', { name: 'Dismiss Add to Home Screen notice' })
      );
      expect(screen.queryByTestId('ios-a2hs-nudge')).not.toBeInTheDocument();
      expect(window.localStorage.getItem('openlyft_ios_a2hs_dismissed_v1')).toBe('1');
    } finally {
      Object.defineProperty(navigator, 'userAgent', {
        value: origUa,
        configurable: true,
      });
    }
  });

  it('opens StartWorkoutSheet instead of immediately routing to /workout on Quick Start click', async () => {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    render(
      <AppShell>
        <div>Body</div>
      </AppShell>,
    );

    const quickStartButtons = screen.getAllByRole('button', { name: /quick start workout|start workout/i });
    fireEvent.click(quickStartButtons[0]);

    expect(await screen.findByRole('dialog', { name: /start workout/i })).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalledWith('/workout');
  });

  it('increases mobile bottom padding on app-shell-container when LiveSessionPill is mounted and reverts when cleared (#15)', async () => {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    render(
      <AppShell>
        <div>Body</div>
      </AppShell>,
    );

    const container = screen.getByTestId('app-shell-container');
    expect(container.className).toContain('pb-[calc(6.25rem+env(safe-area-inset-bottom))]');

    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: Date.now() - 60_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Minimized Push',
      routineId: null,
      gymId: null,
      exercises: [],
      updatedAt: Date.now(),
    });

    await waitFor(() => {
      expect(screen.getByTestId('app-shell-container').className).toContain(
        'pb-[calc(9.5rem+env(safe-area-inset-bottom))]',
      );
      const pill = screen.getByTestId('live-session-pill');
      expect(pill.className).toContain('z-[35]');
      expect(pill.className).toContain('bottom-[calc(5.75rem+env(safe-area-inset-bottom))]');
    });
    const topBar = screen.getByTestId('desktop-top-bar');
    expect(topBar.className).toContain('top-[env(safe-area-inset-top)]');
    expect(topBar.firstElementChild?.className).toContain('max-w-[1280px]');

    await db.activeWorkout.delete('current');
    await waitFor(() => {
      expect(screen.getByTestId('app-shell-container').className).toContain(
        'pb-[calc(6.25rem+env(safe-area-inset-bottom))]',
      );
    });
  });

  it('stacks CommandPalette at z-[60] above StartWorkoutSheet when Cmd/Ctrl+K is pressed', async () => {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    render(
      <AppShell>
        <div>Body</div>
      </AppShell>,
    );

    const quickStartButtons = screen.getAllByRole('button', { name: /quick start workout|start workout/i });
    fireEvent.click(quickStartButtons[0]);
    const launcher = await screen.findByRole('dialog', { name: /start workout/i });

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const palette = await screen.findByTestId('command-palette');
    expect(palette.className).toContain('z-[60]');
    expect(palette).toHaveTextContent('Sessions');
    expect(
      launcher.compareDocumentPosition(palette) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('displays Hold and Switch timer prefixes in LiveSessionPill and DesktopTopBar and chimes/clears expired timers off /workout', async () => {
    window.localStorage.setItem(ONBOARDING_DISMISSED_KEY, '1');
    const chimeSpy = vi.spyOn(soundLib, 'playRestChime').mockImplementation(() => {});
    const now = Date.now();

    await db.activeWorkout.put({
      id: 'current',
      date: '2026-12-14',
      startedAt: now - 60_000,
      pausedAt: null,
      pausedSec: 0,
      name: 'Core & Legs',
      routineId: null,
      gymId: null,
      exercises: [],
      holdEndsAt: now + 45_000,
      holdTotalSec: 45,
      updatedAt: now,
    });

    useTimerStore.getState().startHold(45, 'Hold', now);

    render(
      <AppShell>
        <div>Body</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('live-session-pill')).toHaveTextContent(/Hold 0:4[45]/);
      expect(screen.getByTestId('desktop-live-session-link')).toHaveTextContent(/Hold 0:4[45]/);
    });

    useTimerStore.getState().startRest(20, 'Switch Sides', now, true);
    await waitFor(() => {
      expect(screen.getByTestId('live-session-pill')).toHaveTextContent(/Switch 0:(19|20)/);
      expect(screen.getByTestId('desktop-live-session-link')).toHaveTextContent(/Switch 0:(19|20)/);
    });

    // Expire timer while off /workout -> AppShell chimes once, clears timer store and draft timestamps
    useTimerStore.getState().startRest(1, 'Rest', now - 2_000);
    await waitFor(async () => {
      expect(chimeSpy).toHaveBeenCalledWith({ respectSilentSwitch: false });
      expect(useTimerStore.getState().mode).toBe('idle');
      const cur = await db.activeWorkout.get('current');
      expect(cur?.restEndsAt).toBeNull();
      expect(cur?.holdEndsAt).toBeNull();
    });

    chimeSpy.mockRestore();
  });
});
