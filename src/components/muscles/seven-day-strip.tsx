'use client';

import React from 'react';
import type { SevenDayStripItem } from '@/lib/muscles/distribution';

export interface SevenDayStripProps {
  days: SevenDayStripItem[];
  className?: string;
}

export function SevenDayStrip({
  days,
  className = '',
}: SevenDayStripProps): React.ReactElement {
  return (
    <div
      role="list"
      aria-label="7-day training consistency"
      className={`grid grid-cols-7 gap-1 ${className}`.trim()}
    >
      {days.map((day) => (
        <div
          key={day.dateIso}
          role="listitem"
          data-testid="seven-day-item"
          data-date={day.dateIso}
          data-trained={day.hasWorkout ? 'true' : 'false'}
          data-today={day.isToday ? 'true' : 'false'}
          aria-label={`${day.dateIso}: ${day.hasWorkout ? 'Workout logged' : 'Rest day'}${day.isToday ? ' (Today)' : ''}`}
          className="flex flex-col items-center gap-1"
        >
          <span className="text-[11px] font-medium text-muted-foreground leading-none">
            {day.weekdayLetter}
          </span>
          <span
            className={`w-8 h-8 rounded-full inline-flex items-center justify-center text-xs font-semibold tabular-nums transition-colors ${
              day.hasWorkout
                ? 'bg-cobalt text-primary-foreground shadow-xs'
                : day.isToday
                  ? 'bg-surface-sub text-foreground ring-1 ring-cobalt/50'
                  : 'text-muted-foreground'
            }`}
          >
            {day.dayNumber}
          </span>
          <span className="h-1.5 flex items-center justify-center">
            {day.isToday ? (
              <span
                data-testid="seven-day-today-dot"
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-cobalt"
              />
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

export default SevenDayStrip;
