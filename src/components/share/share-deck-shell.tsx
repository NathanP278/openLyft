'use client';

import React, { useEffect, useRef } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Download, Palette, Share2 } from 'lucide-react';

export type ShareCardTheme = 'dark' | 'light' | 'transparent';

export interface ShareDeckSlide {
  id: string;
  label: string;
  render: (theme: ShareCardTheme) => React.ReactNode;
}

export interface ShareCardPalette {
  cardClass: string;
  primaryText: string;
  mutedText: string;
  cobaltText: string;
  amberText: string;
  emeraldText: string;
  subSurface: string;
  dividerBorder: string;
}

export function getShareCardPalette(theme: ShareCardTheme): ShareCardPalette {
  if (theme === 'light') {
    return {
      cardClass: 'bg-[#FFFFFF] text-[#09090B] border border-slate-900/10 shadow-sm',
      primaryText: 'text-[#09090B]',
      mutedText: 'text-[#525C6B]',
      cobaltText: 'text-[#3B63E6]',
      amberText: 'text-[#926706]',
      emeraldText: 'text-[#217A4B]',
      subSurface: 'bg-[#F1F5F9] border border-slate-900/8',
      dividerBorder: 'border-slate-900/8',
    };
  }
  if (theme === 'transparent') {
    return {
      cardClass:
        'bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.10)_1px,transparent_0)] [background-size:12px_12px] bg-zinc-950/75 text-white border border-dashed border-white/30',
      primaryText: 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]',
      mutedText: 'text-white/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]',
      cobaltText: 'text-[#6C8EFF]',
      amberText: 'text-[#E8C547]',
      emeraldText: 'text-[#4CAF79]',
      subSurface: 'bg-black/45 border border-white/15',
      dividerBorder: 'border-white/15',
    };
  }
  return {
    cardClass: 'bg-[#111216] text-[#FAFAFA] border border-white/10',
    primaryText: 'text-[#FAFAFA]',
    mutedText: 'text-[#8B909A]',
    cobaltText: 'text-[#6C8EFF]',
    amberText: 'text-[#E8C547]',
    emeraldText: 'text-[#4CAF79]',
    subSurface: 'bg-white/[0.05] border border-white/[0.08]',
    dividerBorder: 'border-white/[0.08]',
  };
}

export function ShareCardFooter({
  rightLabel,
  theme,
}: {
  rightLabel: string;
  theme: ShareCardTheme;
}) {
  const palette = getShareCardPalette(theme);
  const badgeClass =
    theme === 'light' ? 'bg-[#3B63E6] text-white' : 'bg-[#6C8EFF] text-[#09090B]';
  return (
    <div
      className={`pt-2.5 mt-auto border-t ${palette.dividerBorder} flex items-center justify-between gap-2 text-[11px]`}
    >
      <span className="inline-flex items-center gap-1.5 font-bold tracking-tight">
        <span
          className={`w-4 h-4 rounded-[4px] text-[9px] font-extrabold inline-flex items-center justify-center shrink-0 ${badgeClass}`}
          aria-hidden="true"
        >
          oL
        </span>
        <span className={palette.primaryText}>openLyft</span>
      </span>
      <span className={`${palette.mutedText} tabular-nums truncate`}>{rightLabel}</span>
    </div>
  );
}

const THEME_LABEL: Record<ShareCardTheme, string> = {
  dark: 'Dark',
  light: 'Light',
  transparent: 'Clear',
};

const THEME_SWATCH: Record<ShareCardTheme, string> = {
  dark: 'bg-[#111216] border-white/30',
  light: 'bg-[#FFFFFF] border-slate-400',
  transparent: 'bg-transparent border-dashed border-muted-foreground',
};

export interface ShareDeckShellProps {
  slides: ShareDeckSlide[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  theme: ShareCardTheme;
  onCycleTheme: () => void;
  onShare: () => void;
  onDownloadPng: () => void;
  onCopyText: () => void;
  copied: boolean;
  exporting?: boolean;
  exportError?: string | null;
  primaryAction?: React.ReactNode;
}

export function ShareDeckShell({
  slides,
  activeIndex,
  onActiveIndexChange,
  theme,
  onCycleTheme,
  onShare,
  onDownloadPng,
  onCopyText,
  copied,
  exporting = false,
  exportError = null,
  primaryAction,
}: ShareDeckShellProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const scrollTimerRef = useRef<number | null>(null);
  const programmaticUntilRef = useRef<number>(0);
  const internalNavIndexRef = useRef<number | null>(null);
  const safeIndex = Math.max(0, Math.min(slides.length - 1, activeIndex));
  const safeIndexRef = useRef(safeIndex);
  useEffect(() => {
    safeIndexRef.current = safeIndex;
  }, [safeIndex]);
  const palette = getShareCardPalette(theme);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  // Keep scrollLeft synced only when activeIndex or slide count changes EXTERNALLY (e.g. reopen/session switch)
  // so internal scrollToSlide() smooth-scroll animations are never aborted on frame 0.
  useEffect(() => {
    if (internalNavIndexRef.current === safeIndex) {
      internalNavIndexRef.current = null;
      return;
    }
    internalNavIndexRef.current = null;
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const expectedLeft = safeIndex * track.clientWidth;
    if (Math.abs(track.scrollLeft - expectedLeft) > track.clientWidth * 0.45) {
      programmaticUntilRef.current = Date.now() + 120;
      track.scrollLeft = expectedLeft;
    }
  }, [safeIndex, slides.length]);

  // Keep current slide aligned on viewport resize or mobile orientation change
  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof window === 'undefined') return;
    const alignToCurrent = () => {
      const el = trackRef.current;
      if (!el || el.clientWidth <= 0) return;
      programmaticUntilRef.current = Date.now() + 120;
      el.scrollLeft = safeIndexRef.current * el.clientWidth;
    };
    window.addEventListener('resize', alignToCurrent, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(alignToCurrent);
      observer.observe(track);
    }
    return () => {
      window.removeEventListener('resize', alignToCurrent);
      observer?.disconnect();
    };
  }, []);

  const scrollToSlide = (targetIndex: number, focusTab = false) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, targetIndex));
    internalNavIndexRef.current = clamped;
    onActiveIndexChange(clamped);
    if (focusTab) {
      tabRefs.current[clamped]?.focus();
    }
    const track = trackRef.current;
    if (!track || typeof track.scrollTo !== 'function') return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const slideWidth = track.clientWidth || 1;
    programmaticUntilRef.current = Date.now() + (prefersReduced ? 100 : 480);
    track.scrollTo({
      left: clamped * slideWidth,
      behavior: (prefersReduced ? 'instant' : 'smooth') as ScrollBehavior,
    });
  };

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    if (Date.now() < programmaticUntilRef.current) return;
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      if (Date.now() < programmaticUntilRef.current) return;
      const idx = Math.round(track.scrollLeft / track.clientWidth);
      const clamped = Math.max(0, Math.min(slides.length - 1, idx));
      if (clamped !== safeIndex) {
        onActiveIndexChange(clamped);
      }
    }, 80);
  };

  const handleNavKeyDown = (e: React.KeyboardEvent<HTMLElement>, focusTab = false) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (safeIndex < slides.length - 1) scrollToSlide(safeIndex + 1, focusTab);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (safeIndex > 0) scrollToSlide(safeIndex - 1, focusTab);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Carousel Stage */}
      <div className="relative flex items-center justify-center">
        {slides.length > 1 ? (
          <button
            type="button"
            aria-label="Previous card"
            disabled={safeIndex <= 0}
            onClick={() => scrollToSlide(safeIndex - 1)}
            className="hidden sm:inline-flex touch-target w-8 h-8 rounded-full liquid-pill-glass items-center justify-center text-foreground disabled:opacity-30 shrink-0 mr-2"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : null}

        <div
          ref={trackRef}
          data-testid="share-deck-track"
          tabIndex={0}
          aria-label="Shareable recap cards"
          onScroll={handleTrackScroll}
          onKeyDown={handleNavKeyDown}
          className="flex-1 min-w-0 max-w-[328px] mx-auto flex overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-2xl focus-visible:outline-2 focus-visible:outline-ring"
        >
          {slides.map((slide, idx) => (
            <div
              key={slide.id}
              data-testid={`share-slide-${slide.id}`}
              aria-hidden={idx !== safeIndex}
              className="w-full shrink-0 snap-center px-0.5"
            >
              <div
                className={`w-full aspect-[4/5] max-h-[430px] sm:max-h-[450px] rounded-2xl p-4 sm:p-5 flex flex-col overflow-hidden ${palette.cardClass}`}
              >
                {slide.render(theme)}
              </div>
            </div>
          ))}
        </div>

        {slides.length > 1 ? (
          <button
            type="button"
            aria-label="Next card"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => scrollToSlide(safeIndex + 1)}
            className="hidden sm:inline-flex touch-target w-8 h-8 rounded-full liquid-pill-glass items-center justify-center text-foreground disabled:opacity-30 shrink-0 ml-2"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Pagination Dots + Active Slide Caption */}
      {slides.length > 1 ? (
        <div className="flex flex-col items-center gap-1">
          <div
            role="tablist"
            aria-label="Select share card"
            onKeyDown={(e) => handleNavKeyDown(e, true)}
            className="flex items-center justify-center gap-0.5"
          >
            {slides.map((slide, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={slide.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  tabIndex={active ? 0 : -1}
                  aria-selected={active}
                  aria-label={slide.label}
                  onClick={() => scrollToSlide(idx)}
                  className="touch-target p-1.5 rounded-full inline-flex items-center justify-center"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full transition-[transform,background-color] duration-200 [transition-timing-function:var(--ease-out-expo)] motion-reduce:transition-none block ${
                      active
                        ? 'scale-x-[2.2] bg-cobalt'
                        : 'scale-x-100 bg-muted-foreground/35 hover:bg-muted-foreground/60'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <p className="text-[11px] font-medium text-muted-foreground">
            {slides[safeIndex]?.label}
          </p>
        </div>
      ) : null}

      {exportError ? (
        <p role="alert" className="text-xs text-coral text-center">
          {exportError}
        </p>
      ) : null}

      {/* Compact 4-Button Share Action Toolbar */}
      <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={onCycleTheme}
          aria-label={`Theme: ${THEME_LABEL[theme]}`}
          className="touch-target flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl liquid-pill-glass text-[11px] font-medium text-foreground"
        >
          <span className="relative inline-flex items-center justify-center w-5 h-5">
            <Palette className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <span
              aria-hidden="true"
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border ${THEME_SWATCH[theme]}`}
            />
          </span>
          <span className="leading-none">{THEME_LABEL[theme]}</span>
        </button>

        <button
          type="button"
          disabled={exporting}
          onClick={onShare}
          className="touch-target flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl liquid-pill-glass text-[11px] font-medium text-foreground disabled:opacity-50"
        >
          <Share2 className="w-4 h-4 text-cobalt" aria-hidden="true" />
          <span className="leading-none">Share</span>
        </button>

        <button
          type="button"
          disabled={exporting}
          onClick={onDownloadPng}
          className="touch-target flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl liquid-pill-glass text-[11px] font-medium text-foreground disabled:opacity-50"
        >
          <Download className="w-4 h-4 text-foreground" aria-hidden="true" />
          <span className="leading-none">Save PNG</span>
        </button>

        <button
          type="button"
          onClick={onCopyText}
          className="touch-target flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl liquid-pill-glass text-[11px] font-medium text-foreground"
        >
          {copied ? (
            <Check className="w-4 h-4 text-emerald" aria-hidden="true" />
          ) : (
            <Copy className="w-4 h-4 text-foreground" aria-hidden="true" />
          )}
          <span className="leading-none">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>

      {primaryAction ? <div>{primaryAction}</div> : null}
    </div>
  );
}
