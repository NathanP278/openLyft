'use client';

import React, { useMemo } from 'react';
import type { ShareCardTheme } from '@/components/share/share-deck-shell';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

interface MonthGridData {
  monthIndex: number;
  label: string;
  startOffset: number;
  daysInMonth: number;
  activeDays: Set<number>;
}

function buildMonthGrid(
  year: number,
  monthIndex: number,
  activeDateSet: Set<string>,
): MonthGridData {
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const startOffset = (new Date(Date.UTC(year, monthIndex, 1)).getUTCDay() + 6) % 7; // Mon = 0
  const activeDays = new Set<number>();
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  for (let d = 1; d <= daysInMonth; d++) {
    if (activeDateSet.has(`${prefix}${String(d).padStart(2, '0')}`)) {
      activeDays.add(d);
    }
  }
  return {
    monthIndex,
    label: SHORT_MONTHS[monthIndex] ?? '',
    startOffset,
    daysInMonth,
    activeDays,
  };
}

export interface PeriodDotCalendarProps {
  periodKey: string;
  activeDates: string[];
  theme: ShareCardTheme;
}

export function PeriodDotCalendar({
  periodKey,
  activeDates,
  theme,
}: PeriodDotCalendarProps) {
  const isLight = theme === 'light';
  const activeDotClass = isLight
    ? 'bg-[#3B63E6] text-white'
    : 'bg-[#6C8EFF] text-[#09090B]';
  const inactiveDotClass = isLight
    ? 'bg-slate-900/10 text-slate-600'
    : theme === 'transparent'
      ? 'bg-white/20 text-white/65'
      : 'bg-white/10 text-white/45';
  const labelClass = isLight
    ? 'text-[#525C6B]'
    : theme === 'transparent'
      ? 'text-white/80'
      : 'text-[#8B909A]';

  const parsed = useMemo(() => {
    const activeSet = new Set(activeDates);
    const monthMatch = /^(\d{4})-(\d{2})$/.exec(periodKey);
    if (monthMatch) {
      const y = Number(monthMatch[1]);
      const mIdx = Math.max(0, Math.min(11, Number(monthMatch[2]) - 1));
      return { kind: 'month' as const, months: [buildMonthGrid(y, mIdx, activeSet)] };
    }
    const quarterMatch = /^(\d{4})-Q([1-4])$/i.exec(periodKey);
    if (quarterMatch) {
      const y = Number(quarterMatch[1]);
      const q = Number(quarterMatch[2]);
      const startM = (q - 1) * 3;
      return {
        kind: 'quarter' as const,
        months: [startM, startM + 1, startM + 2].map((mIdx) =>
          buildMonthGrid(y, mIdx, activeSet),
        ),
      };
    }
    const yearMatch = /^(\d{4})$/.exec(periodKey);
    const y = yearMatch ? Number(yearMatch[1]) : new Date().getUTCFullYear();
    return {
      kind: 'year' as const,
      months: Array.from({ length: 12 }, (_, mIdx) => buildMonthGrid(y, mIdx, activeSet)),
    };
  }, [periodKey, activeDates]);

  if (parsed.kind === 'month') {
    const m = parsed.months[0];
    return (
      <div className="w-full space-y-1.5 tabular-nums">
        <div className={`grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold ${labelClass}`}>
          {WEEKDAY_INITIALS.map((wd, idx) => (
            <span key={idx}>{wd}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: m.startOffset }, (_, i) => (
            <span key={`pad-${i}`} aria-hidden="true" className="h-6" />
          ))}
          {Array.from({ length: m.daysInMonth }, (_, i) => i + 1).map((day) => {
            const active = m.activeDays.has(day);
            return (
              <span
                key={day}
                data-cal-day={day}
                data-active={active ? 'true' : 'false'}
                className={`h-6 w-6 mx-auto rounded-full text-[10px] font-semibold inline-flex items-center justify-center ${
                  active ? activeDotClass : inactiveDotClass
                }`}
              >
                {day}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  if (parsed.kind === 'quarter') {
    return (
      <div className="w-full grid grid-cols-3 gap-3 tabular-nums">
        {parsed.months.map((m) => (
          <div key={m.monthIndex} data-cal-month={m.label} className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold">
              <span className={labelClass}>{m.label}</span>
              <span className={isLight ? 'text-[#3B63E6]' : 'text-[#6C8EFF]'}>
                {m.activeDays.size}d
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: m.startOffset }, (_, i) => (
                <span key={`p-${i}`} aria-hidden="true" className="aspect-square" />
              ))}
              {Array.from({ length: m.daysInMonth }, (_, i) => i + 1).map((day) => {
                const active = m.activeDays.has(day);
                return (
                  <span
                    key={day}
                    data-cal-day={`${m.monthIndex + 1}-${day}`}
                    data-active={active ? 'true' : 'false'}
                    className={`aspect-square rounded-full ${
                      active ? activeDotClass : inactiveDotClass
                    }`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Year: compact 3×4 12-month mini dot-calendar matrix sized cleanly for 4:5 mobile & desktop cards
  return (
    <div className="w-full grid grid-cols-3 gap-x-2.5 gap-y-1.5 tabular-nums">
      {parsed.months.map((m) => (
        <div key={m.monthIndex} data-cal-month={m.label} className="space-y-0.5">
          <p className={`text-[8.5px] font-semibold leading-none ${labelClass}`}>{m.label}</p>
          <div className="grid grid-cols-7 gap-[2px]">
            {Array.from({ length: m.startOffset }, (_, i) => (
              <span key={`p-${i}`} aria-hidden="true" className="w-[5px] h-[5px]" />
            ))}
            {Array.from({ length: m.daysInMonth }, (_, i) => i + 1).map((day) => {
              const active = m.activeDays.has(day);
              return (
                <span
                  key={day}
                  data-cal-day={`${m.monthIndex + 1}-${day}`}
                  data-active={active ? 'true' : 'false'}
                  className={`w-[5px] h-[5px] rounded-full ${
                    active ? activeDotClass : inactiveDotClass
                  }`}
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
