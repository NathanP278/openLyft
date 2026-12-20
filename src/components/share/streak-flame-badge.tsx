'use client';

import React, { useId } from 'react';
import type { ShareCardTheme } from '@/components/share/share-deck-shell';

export interface StreakFlameBadgeProps {
  weeks: number;
  theme: ShareCardTheme;
}

export function StreakFlameBadge({ weeks, theme }: StreakFlameBadgeProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const outerGradId = `streak-flame-outer-${uid}`;
  const innerGradId = `streak-flame-inner-${uid}`;

  const isLight = theme === 'light';
  const isTransparent = theme === 'transparent';

  const outerTop = isLight ? '#F97316' : '#FB923C';
  const outerMid = isLight ? '#E0533C' : '#E56B4E';
  const outerBot = isLight ? '#C83E2B' : '#C94B31';

  const innerTop = isLight ? '#FDE047' : '#FDE68A';
  const innerMid = isLight ? '#F59E0B' : '#F4B942';
  const innerBot = isLight ? '#EA580C' : '#E57A3C';

  const numberColorClass = isLight
    ? 'text-[#09090B]'
    : isTransparent
      ? 'text-white'
      : 'text-[#FAFAFA]';
  const numberSizeClass = weeks >= 100 ? 'text-[30px]' : 'text-[42px]';
  const textShadow = isLight
    ? '0 0 2px #FFFFFF, 0 1px 2px #FFFFFF, 1px 0 2px #FFFFFF, -1px 0 2px #FFFFFF, 0 -1px 2px #FFFFFF, 0 2px 5px rgba(255,255,255,0.92)'
    : isTransparent
      ? '0 0 2px #09090B, 0 1px 2px #09090B, 1px 0 2px #09090B, -1px 0 2px #09090B, 0 -1px 2px #09090B, 0 2px 6px rgba(9,9,11,0.92)'
      : '0 0 2px #111216, 0 1px 2px #111216, 1px 0 2px #111216, -1px 0 2px #111216, 0 -1px 2px #111216, 0 2px 6px rgba(9,9,11,0.85)';

  const labelText = weeks === 1 ? 'week' : 'weeks';

  return (
    <div
      role="img"
      aria-label={`${weeks} ${labelText}`}
      className="flex flex-col items-center justify-center select-none shrink-0"
    >
      <div className="relative w-28 h-32 shrink-0 flex items-center justify-center">
        {/* Subtle non-filtered radial glow on opaque themes (avoids CSS filter/drop-shadow GPU compositing bugs) */}
        {!isTransparent ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-1 rounded-full"
            style={{
              background: isLight
                ? 'radial-gradient(circle, rgba(224,83,60,0.16) 0%, rgba(224,83,60,0) 70%)'
                : 'radial-gradient(circle, rgba(229,107,78,0.22) 0%, rgba(229,107,78,0) 70%)',
            }}
          />
        ) : null}
        <svg
          width={112}
          height={124}
          viewBox="0 0 120 132"
          aria-hidden="true"
          className="block w-28 h-32 shrink-0"
        >
          <defs>
            <linearGradient id={outerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={outerTop} />
              <stop offset="55%" stopColor={outerMid} />
              <stop offset="100%" stopColor={outerBot} />
            </linearGradient>
            <linearGradient id={innerGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={innerTop} />
              <stop offset="65%" stopColor={innerMid} />
              <stop offset="100%" stopColor={innerBot} />
            </linearGradient>
          </defs>
          {/* Outer sculpted flame */}
          <path
            d="M62 8C59 24 46 34 39 46C31 58 26 70 28 84C30 104 45 118 62 118C81 118 95 103 95 82C95 66 87 53 79 44C79 52 75 58 70 61C73 45 70 24 62 8Z"
            fill={`url(#${outerGradId})`}
          />
          {/* Inner warm flame tongue */}
          <path
            d="M61 46C58 57 50 64 47 74C44 84 49 98 61 98C72 98 79 89 78 77C77 67 71 58 61 46Z"
            fill={`url(#${innerGradId})`}
            opacity="0.94"
          />
        </svg>
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-[62%] -translate-x-1/2 -translate-y-1/2 font-extrabold tabular-nums leading-none tracking-tight ${numberSizeClass} ${numberColorClass}`}
          style={{ textShadow }}
        >
          {weeks}
        </span>
      </div>
      <span
        aria-hidden="true"
        className={`text-lg font-bold tracking-tight -mt-1 ${
          isLight
            ? 'text-[#09090B]'
            : isTransparent
              ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]'
              : 'text-[#FAFAFA]'
        }`}
        style={
          isTransparent
            ? { textShadow: '0 1px 3px rgba(0,0,0,0.85), 0 0 2px rgba(9,9,11,0.9)' }
            : undefined
        }
      >
        {labelText}
      </span>
    </div>
  );
}
