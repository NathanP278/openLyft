'use client';

import React from 'react';
import { ChevronDown, Filter, RotateCcw, Search, Trophy, X } from 'lucide-react';
import { MUSCLE_METADATA, MUSCLE_REGIONS, type MuscleRegion } from '@/lib/muscles/muscles';
import { triggerHaptic } from '@/lib/motion';
import type { MuscleSlug } from '@/types/exercise';

export interface SessionFiltersBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  prsOnly: boolean;
  onPrsOnlyChange: (next: boolean) => void;
  selectedMuscle: MuscleSlug | 'all';
  onMuscleChange: (muscle: MuscleSlug | 'all') => void;
  selectedRoutineId: string | 'all';
  onRoutineChange: (routineId: string | 'all') => void;
  routines: Array<{ id: string; name: string }>;
  totalCount: number;
  filteredCount: number;
}

const REGION_GROUPS: readonly { key: MuscleRegion; label: string }[] = [
  { key: 'push', label: 'Push' },
  { key: 'pull', label: 'Pull' },
  { key: 'legs', label: 'Legs' },
  { key: 'core', label: 'Core' },
];

export function SessionFiltersBar({
  searchQuery,
  onSearchChange,
  prsOnly,
  onPrsOnlyChange,
  selectedMuscle,
  onMuscleChange,
  selectedRoutineId,
  onRoutineChange,
  routines,
  totalCount,
  filteredCount,
}: SessionFiltersBarProps) {
  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    prsOnly ||
    selectedMuscle !== 'all' ||
    selectedRoutineId !== 'all';

  const handleClearAll = () => {
    triggerHaptic(6);
    onSearchChange('');
    onPrsOnlyChange(false);
    onMuscleChange('all');
    onRoutineChange('all');
  };

  return (
    <section
      aria-label="Filter sessions"
      className="surface-glass-card rounded-xl p-3.5 sm:p-4 space-y-3"
    >
      {/* Row 1: Search + All / PRs Only segmented toggle */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search workouts, exercises, or notes…"
            aria-label="Search sessions"
            className="liquid-input-well w-full h-10 pl-9 pr-9 rounded-lg text-sm text-foreground placeholder:text-muted-foreground"
          />
          {searchQuery.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic(5);
                onSearchChange('');
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div
          role="group"
          aria-label="Personal record filter"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-sub border border-border shrink-0 self-start sm:self-auto"
        >
          <button
            type="button"
            aria-pressed={!prsOnly}
            onClick={() => {
              triggerHaptic(6);
              onPrsOnlyChange(false);
            }}
            className={`touch-target h-8 px-3 rounded-md text-xs font-semibold transition-colors ${
              !prsOnly
                ? 'segmented-pill-active text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={prsOnly}
            onClick={() => {
              triggerHaptic(6);
              onPrsOnlyChange(true);
            }}
            className={`touch-target h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              prsOnly
                ? 'segmented-pill-active text-amber'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>PRs Only</span>
          </button>
        </div>
      </div>

      {/* Row 2: 22-Muscle Granular Filter + Optional Routine Filter + Results / Clear */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px] sm:flex-none sm:w-52">
          <Filter
            className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <select
            aria-label="Filter by muscle"
            value={selectedMuscle}
            onChange={(e) => onMuscleChange(e.target.value as MuscleSlug | 'all')}
            className="liquid-input-well w-full h-9 pl-8 pr-8 rounded-lg text-xs font-medium text-foreground appearance-none cursor-pointer"
          >
            <option value="all">All muscles</option>
            {REGION_GROUPS.map((group) => (
              <optgroup key={group.key} label={group.label}>
                {MUSCLE_REGIONS[group.key].map((slug) => (
                  <option key={slug} value={slug}>
                    {MUSCLE_METADATA[slug].label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <ChevronDown
            className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
        </div>

        {routines.length > 0 ? (
          <div className="relative flex-1 min-w-[160px] sm:flex-none sm:w-52">
            <select
              aria-label="Filter by routine"
              value={selectedRoutineId}
              onChange={(e) => onRoutineChange(e.target.value)}
              className="liquid-input-well w-full h-9 pl-3 pr-8 rounded-lg text-xs font-medium text-foreground appearance-none cursor-pointer"
            >
              <option value="all">All routines</option>
              {routines.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
          </div>
        ) : null}

        <div className="flex items-center gap-2 ml-auto">
          <span className="text-xs text-muted-foreground tabular-nums">
            {hasActiveFilters
              ? `${filteredCount} of ${totalCount} ${totalCount === 1 ? 'session' : 'sessions'}`
              : `${totalCount} ${totalCount === 1 ? 'session' : 'sessions'}`}
          </span>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleClearAll}
              className="touch-target h-8 px-2.5 rounded-lg liquid-pill-glass text-xs font-medium text-foreground inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
              <span>Clear</span>
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
