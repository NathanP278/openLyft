import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { RestDurationPicker } from '@/components/workout/rest-duration-picker';
import { RestBar } from '@/components/workout/rest-bar';
import { PocketLock } from '@/components/workout/pocket-lock';
import { useTimerStore } from '@/lib/pwa/timer-store';
import * as soundLib from '@/lib/pwa/sound';

describe('RestDurationPicker & non-overtime RestBar', () => {
  beforeEach(() => {
    useTimerStore.getState().skipTimer();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('selects preset chip (2m) and closes', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <RestDurationPicker
        open
        valueSec={90}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    expect(screen.queryByRole('button', { name: /^off$/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '2m' }));

    expect(onSelect).toHaveBeenCalledWith(120);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('selects Off when allowOff is true and closes', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <RestDurationPicker
        open
        valueSec={90}
        allowOff
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^off$/i }));

    expect(onSelect).toHaveBeenCalledWith(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('submits custom 1 min 45 sec via Apply and closes', () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <RestDurationPicker
        open
        valueSec={60}
        onSelect={onSelect}
        onClose={onClose}
      />,
    );

    fireEvent.change(screen.getByLabelText(/minutes/i), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText(/seconds/i), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: /apply/i }));

    expect(onSelect).toHaveBeenCalledWith(105);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders Rest complete and 0:00 without overtime, chimes with respectSilentSwitch=false, and auto-clears after 1800ms', () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    const chimeSpy = vi.spyOn(soundLib, 'playRestChime').mockImplementation(() => {});
    const onClearTimer = vi.fn();

    // Start a rest timer that expired 5 seconds ago
    useTimerStore.getState().startRest(60, 'Rest', baseNow - 65_000);

    render(<RestBar onClearTimer={onClearTimer} />);

    const bar = screen.getByTestId('rest-bar');
    expect(bar.textContent).toContain('Rest complete');
    expect(bar.textContent).toContain('0:00');
    expect(bar.textContent).not.toContain('+0:');
    expect(chimeSpy).toHaveBeenCalledTimes(1);
    expect(chimeSpy).toHaveBeenCalledWith({ respectSilentSwitch: false });

    act(() => {
      vi.advanceTimersByTime(1799);
    });
    expect(onClearTimer).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClearTimer).toHaveBeenCalledTimes(1);
    expect(useTimerStore.getState().mode).toBe('idle');
  });

  it('opens RestDurationPicker when tapping countdown readout and updates timer duration', () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    const unlockSpy = vi.spyOn(soundLib, 'unlockAudio').mockImplementation(() => {});
    const onAdjustTimer = vi.fn();

    useTimerStore.getState().startRest(90, 'Rest', baseNow);
    render(<RestBar onAdjustTimer={onAdjustTimer} />);

    const countdownBtn = screen.getByRole('button', { name: /edit rest timer duration/i });
    expect(countdownBtn.textContent).toContain('1:30');
    fireEvent.click(countdownBtn);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^off$/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2m' }));

    expect(unlockSpy).toHaveBeenCalled();
    expect(useTimerStore.getState().durationSec).toBe(120);
    expect(useTimerStore.getState().endsAt).toBe(baseNow + 120_000);
    expect(onAdjustTimer).toHaveBeenCalledWith(baseNow + 120_000, 120, 'rest');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancels the 1800ms auto-clear cleanly if user edits duration before timeout elapses', () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);

    vi.spyOn(soundLib, 'playRestChime').mockImplementation(() => {});
    const onClearTimer = vi.fn();
    const onAdjustTimer = vi.fn();

    useTimerStore.getState().startRest(60, 'Rest', baseNow - 65_000);
    render(<RestBar onClearTimer={onClearTimer} onAdjustTimer={onAdjustTimer} />);

    // Open picker during the 1800ms window and extend to 2m
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.click(screen.getByRole('button', { name: /edit rest timer duration/i }));

    // Even if >1800ms passes while picker is open, timer is NOT auto-cleared
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(onClearTimer).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '2m' }));
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(onClearTimer).not.toHaveBeenCalled();
    expect(useTimerStore.getState().mode).toBe('rest');
    expect(onAdjustTimer).toHaveBeenCalled();
  });

  it('shows 0:00 instead of +overtime in PocketLock when expired', () => {
    const now = Date.now();
    useTimerStore.getState().startRest(60, 'Rest', now - 70_000);

    render(<PocketLock open nextSetSummary="Next set" onUnlock={() => {}} />);

    const overlay = screen.getByTestId('oled-pocket-lock');
    expect(overlay.textContent).toContain('0:00');
    expect(overlay.textContent).not.toContain('+0:');
  });

  it('uses hold labels and passes mode="hold" to onAdjustTimer for hold timers', () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);
    const onAdjustTimer = vi.fn();

    useTimerStore.getState().startHold(45, 'Hold', baseNow);
    render(<RestBar onAdjustTimer={onAdjustTimer} />);

    fireEvent.click(screen.getByRole('button', { name: '+15s' }));
    expect(onAdjustTimer).toHaveBeenCalledWith(baseNow + 60_000, 60, 'hold');

    const countdownBtn = screen.getByRole('button', { name: /edit hold timer duration/i });
    fireEvent.click(countdownBtn);
    expect(screen.getByRole('dialog', { name: 'Edit Hold Timer' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2m' }));
    expect(onAdjustTimer).toHaveBeenLastCalledWith(baseNow + 120_000, 120, 'hold');
  });

  it('disables -15s when expired and never leaks pickerOpen across externally skipped timers', () => {
    vi.useFakeTimers();
    const baseNow = 1_700_000_000_000;
    vi.setSystemTime(baseNow);
    vi.spyOn(soundLib, 'playRestChime').mockImplementation(() => {});
    const onAdjustTimer = vi.fn();

    useTimerStore.getState().startRest(60, 'Rest', baseNow - 65_000);
    render(<RestBar onAdjustTimer={onAdjustTimer} />);

    const minusBtn = screen.getByRole('button', { name: '-15s' });
    expect(minusBtn).toBeDisabled();
    fireEvent.click(minusBtn);
    expect(onAdjustTimer).not.toHaveBeenCalled();

    // Open picker on timer 1, then skip externally and start timer 2 -> picker must NOT leak open
    fireEvent.click(screen.getByRole('button', { name: /edit rest timer duration/i }));
    expect(screen.getByRole('dialog', { name: 'Edit Rest Timer' })).toBeInTheDocument();

    act(() => {
      useTimerStore.getState().skipTimer();
      useTimerStore.getState().startRest(90, 'Rest', baseNow + 1_000);
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
