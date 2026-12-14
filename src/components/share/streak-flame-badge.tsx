'use client';

import React from 'react';
import type { ShareCardTheme } from '@/components/share/share-deck-shell';

export interface StreakFlameBadgeProps {
  weeks: number;
  theme: ShareCardTheme;
}

export function StreakFlameBadge({ weeks, theme }: StreakFlameBadgeProps) {
  const isLight = theme === 'light';
  const strokeColor = isLight ? '#FFFFFF' : theme === 'transparent' ? '#09090B' : '#111216';
  const numberFill = isLight ? '#09090B' : '#FAFAFA';
  const outerFlame = isLight ? '#E0533C' : '#E56B4E';
  const innerFlame = isLight ? '#F59E0B' : '#F4B942';
  const labelText = weeks === 1 ? 'week' : 'weeks';

  return (
    <div className="flex flex-col items-center justify-center select-none">
      <div className="relative w-28 h-32 flex items-center justify-center">
        <svg
          viewBox="0 0 120 132"
          aria-hidden="true"
          className="w-full h-full drop-shadow-[0_6px_16px_rgba(229,107,78,0.28)]"
        >
          {/* Outer sculpted flame */}
          <path
            d="M62 8C59 24 46 34 39 46C31 58 26 70 28 84C30 104 45 118 62 118C81 118 95 103 95 82C95 66 87 53 79 44C79 52 75 58 70 61C73 45 70 24 62 8Z"
            fill={outerFlame}
          />
          {/* Inner warm flame tongue */}
          <path
            d="M61 46C58 57 50 64 47 74C44 84 49 98 61 98C72 98 79 89 78 77C77 67 71 58 61 46Z"
            fill={innerFlame}
            opacity="0.92"
          />
          {/* Bold outlined streak figure centered across the lower flame */}
          <text
            x="60"
            y="95"
            textAnchor="middle"
            fontSize={weeks >= 100 ? '36' : '46'}
            fontWeight="800"
            fontFamily="var(--font-sans), system-ui, sans-serif"
            fill={numberFill}
            stroke={strokeColor}
            strokeWidth="8"
            paintOrder="stroke fill"
            strokeLinejoin="round"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {weeks}
          </text>
        </svg>
      </div>
      <span
        className={`text-lg font-bold tracking-tight -mt-1 ${
          isLight ? 'text-[#09090B]' : 'text-[#FAFAFA]'
        }`}
      >
        <span className="sr-only">{weeks} </span>
        {labelText}
      </span>
    </div>
  );
}
