# Hevy-Inspired Body Heatmap & Muscle Distribution Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overhaul OpenLyft's body heatmap into a sculpted, Hevy-inspired anatomical figure with uniform `1:2` proportions, unified `0.5` secondary-muscle weighting, a 7-day strip, horizontal distribution bars, a 6-axis radar chart, and a live active-workout Muscle Distribution sheet.

**Architecture:** Standardize muscle set weighting (`1.0` primary / `0.5` secondary) and add `src/lib/muscles/distribution.ts` for distribution rows, 7-day strips, and 6-axis radar totals. Normalize `body-paths.ts` / `muscles.ts` to uniform `1:2` viewBoxes paired with 4 lightweight grayscale WebP base figures (`public/art/body/`) and blend-mode SVG overlays in `BodyMap`, then build reusable Hevy-style muscle UI components and wire them across Home, Active Workout, Stats, Routine Editor, Muscle Focus Dialog, and Exercise Detail.

**Tech Stack:** Next.js (App Router, React 19, TypeScript), Tailwind CSS, Lucide icons, WebP raster assets + inline SVG overlays, Vanilla Service Worker (`public/sw.js`), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-body-heatmap-design.md`

## Global Constraints

- Preserve all 21 `MuscleSlug` groups (`MUSCLES_21`) and all 3 `BodyMapMode` modes (`volume`, `recovery`, `untrained`).
- Preserve interactive muscle selection (`onSelectMuscle`, `selected`), keyboard navigation (`Enter`/`Space`), and ARIA semantics (`role="button"`, `aria-pressed`, `data-muscle`, `data-intensity`, `data-selected`) so existing tests and `MuscleFocusDialog` continue to work.
- Keep base anatomical WebP assets lightweight (`<= 35 KB` each, `< 140 KB` total across all 4 views) and pre-cached/runtime-cached by `public/sw.js`.
- Work cleanly in both light mode and dark mode (Hevy-style deep charcoal/obsidian canvas in dark mode with crisp electric-blue `#0080FF` / `var(--accent-cobalt)` highlights and `--bm-base-filter` tuning).
- Keep body geometry and raster base art lazy-loaded (do not bloat the initial route bundle), with a unified SVG silhouette fallback that renders immediately while WebP loads or in headless/jsdom tests.
- Standardize secondary-muscle credit at `0.5` (primary `1.0`) everywhere (`distribution.ts`, `recovery.ts`, `monthly-report.ts`).
- Normalize `mapValues` against `weeklyGoals[slug]` (clamped `0..1`) when `weeklyGoals` is provided (Stats `Volume` mode), and against the highest-volume muscle when omitted (live workout sheet and monthly/period views).
- **Next.js 16 Docs Gate (`AGENTS.md` + `context7-mcp`):** Check `node_modules/next/dist/docs/` before editing Next.js routes or client/server boundaries.
- **UI/UX Craft Gate (`impeccable` + `riff` + `modern-web-guidance`):** Load `modern-web-guidance` before SVG/CSS/dialog changes, apply `riff` + `impeccable` for Hevy-inspired visual rhythm and contrast, and run `impeccable-finish-reviewer` at the end of UI tasks.
- **Milestone & Plan Exit Gate (`requesting-code-review` + `verification-before-completion`):** End Plan 2 with `npm run lint; npx tsc --noEmit; npm test; npm run build` (explicitly verifying `glass-performance.test.ts`, `license-hygiene.test.ts`, `service-worker.test.ts`, and `gauntlet.test.ts`).

## Review Focus

- A live workout with zero completed working sets (or only warmup/incomplete sets) must render a clean empty-state hint in `MuscleDistributionSheet` without `NaN` or division-by-zero in `mapValues` or `MuscleDistributionBars` (tested in Task 1 & Task 4).
- In Stats `Volume` mode, a muscle with `weeklyGoals[slug] === 0` or omitted must not divide by zero when normalizing `mapValues` (tested in Task 1).
- When the WebP base image fails to load or is absent in jsdom/offline cold start, `BodyMap` must still render the SVG silhouette fallback and all interactive `data-muscle` hit targets with intact `Enter`/`Space` keyboard selection (tested in Task 2).
- Stepping `< Week >` forward in Stats `Volume` mode must clamp at the current week (cannot navigate into future weeks) and keep `SevenDayStrip` aligned to the selected 7-day window (tested in Task 5).
- In `MonthlyReportView`, when the previous period has 0 logged sessions, `MuscleRadarChart` must render the current-period electric-blue polygon cleanly without `NaN` coordinates for the previous-period overlay (tested in Task 3 & Task 5).

---

## File Structure

- **Create:** `src/lib/muscles/distribution.ts` — Pure helpers `computeMuscleSetDistribution`, `computeLast7DaysStrip`, and `RADAR_AXES` 6-axis mapping.
- **Create:** `src/lib/muscles/__tests__/distribution.test.ts` — Unit tests for distribution weighting, target vs. max normalization, warmup exclusion, 6-axis radar groups, and 7-day strip.
- **Modify:** `src/lib/training/recovery.ts` & `src/lib/training/__tests__/recovery.test.ts` — Update default `secondaryWeight` from `0.4` to `0.5` and align test expectations.
- **Modify:** `src/lib/analytics/monthly-report.ts` & `src/lib/analytics/__tests__/monthly-report.test.ts` — Update secondary muscle multiplier from `0.4` to `0.5` and align test expectations.
- **Create:** `public/art/body/{male,female}-{front,back}.webp` — Four aligned grayscale anatomical base figures (`<= 35 KB` each).
- **Modify:** `public/sw.js` & `src/app/__tests__/service-worker.test.ts` — Cache `/art/body/*.webp` assets.
- **Modify:** `src/lib/muscles/muscles.ts`, `src/lib/muscles/body-paths.ts`, `src/lib/muscles/__tests__/muscles.test.ts` — Normalize all four views to uniform `1:2` (`600x1200`) viewBoxes and expose base art URL helper.
- **Modify:** `src/components/muscles/body-map.tsx` & `src/app/globals.css` — Layered WebP + blend-mode SVG overlay, silhouette fallback, `size` presets (`mini`/`compact`/`default`/`hero`), `showViewToggle`, and `valueLabels` callout pill.
- **Create:** `src/components/muscles/__tests__/body-map.test.tsx` — Component tests for sizes, fallback, view toggle, callout pill, and keyboard/ARIA preservation.
- **Create:** `src/components/muscles/muscle-distribution-bars.tsx`, `src/components/muscles/seven-day-strip.tsx`, `src/components/muscles/muscle-radar-chart.tsx` — Reusable Hevy-style muscle UI components.
- **Create:** `src/components/muscles/__tests__/muscle-widgets.test.tsx` — Component tests for bars (with/without targets), 7-day strip, and 6-axis radar chart.
- **Create:** `src/components/workout/muscle-distribution-sheet.tsx` — Live workout Muscle Distribution bottom sheet.
- **Modify:** `src/components/workout/workout-stage-bars.tsx`, `src/components/workout/workout-stage.tsx`, `src/components/workout/__tests__/workout-stage.test.tsx` — Add tappable mini live `BodyMap` to `WorkoutStageHeader` opening `MuscleDistributionSheet`.
- **Modify:** `src/app/page.tsx`, `src/components/stats/muscle-recovery-panel.tsx`, `src/components/stats/monthly-report-view.tsx`, `src/components/stats/__tests__/monthly-report-view.test.tsx`, `src/components/routines/routine-editor-sheet.tsx`, `src/components/workout/muscle-focus-dialog.tsx`, `src/components/stats/exercise-detail-sheet.tsx` — Center-stage layout upgrades across all screens.

---

### Task 1: Unified `0.5` Secondary Weighting & Muscle Distribution Utilities

**Files:**
- Create: `src/lib/muscles/distribution.ts`
- Modify: `src/lib/training/recovery.ts:89-99`
- Modify: `src/lib/analytics/monthly-report.ts:130-140`
- Test: `src/lib/muscles/__tests__/distribution.test.ts`
- Test: `src/lib/training/__tests__/recovery.test.ts`
- Test: `src/lib/analytics/__tests__/monthly-report.test.ts`

**Interfaces:**
- Consumes: `MUSCLES_21`, `MUSCLE_LABELS`, `type MuscleSlug` from `@/lib/muscles/muscles`; `CatalogExercise` from `@/types/exercise`; `WorkoutExercise`, `WorkoutSession` from `@/types/workout`.
- Produces:
  - `export type RadarAxis = 'back' | 'chest' | 'core' | 'shoulders' | 'arms' | 'legs';`
  - `export const RADAR_AXES: readonly { key: RadarAxis; label: string; muscles: readonly MuscleSlug[] }[];`
  - `export interface MuscleDistributionRow { slug: MuscleSlug; label: string; sets: number; target?: number; normalized: number; }`
  - `export interface MuscleSetDistribution { rows: MuscleDistributionRow[]; mapValues: Partial<Record<MuscleSlug, number>>; radarGroups: Record<RadarAxis, number>; totalWeightedSets: number; }`
  - `export interface SevenDayStripItem { weekdayLetter: string; dayNumber: number; dateIso: string; hasWorkout: boolean; isToday: boolean; }`
  - `export function computeMuscleSetDistribution(source: WorkoutSession[] | WorkoutExercise[], catalogById: Map<string, CatalogExercise>, options?: { weeklyGoals?: Partial<Record<MuscleSlug, number>>; includeZero?: boolean }): MuscleSetDistribution`
  - `export function computeLast7DaysStrip(sessions: WorkoutSession[], endDateIso?: string, todayIso?: string): SevenDayStripItem[]` (parses `YYYY-MM-DD` as local calendar dates via `new Date(y, m - 1, d)` so `isToday` only matches `todayIso`, never falsely marking past weeks' 7th day as today).

- [ ] **Step 1: Write failing unit tests in `src/lib/muscles/__tests__/distribution.test.ts` and update `0.5` expectations in `recovery.test.ts` and `monthly-report.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  computeLast7DaysStrip,
  computeMuscleSetDistribution,
} from '@/lib/muscles/distribution';
import type { CatalogExercise } from '@/types/exercise';
import type { WorkoutExercise, WorkoutSession } from '@/types/workout';

const catalog = new Map<string, CatalogExercise>([
  ['lat-pulldown', {
    id: 'lat-pulldown', name: 'Lat Pulldown', primaryMuscle: 'lats',
    secondaryMuscles: ['biceps', 'upper_back', 'forearms'], equipment: 'cable',
    category: 'compound', movement: 'pull', instructions: [],
  }],
  ['ohp', {
    id: 'ohp', name: 'OHP', primaryMuscle: 'front_delts',
    secondaryMuscles: ['triceps'], equipment: 'barbell',
    category: 'compound', movement: 'push', instructions: [],
  }],
]);

describe('computeMuscleSetDistribution', () => {
  it('credits 1.0 primary and 0.5 secondary for completed working sets only and normalizes to max when weeklyGoals omitted', () => {
    const exercises: WorkoutExercise[] = [{
      id: 'e1', exerciseId: 'lat-pulldown', nameSnapshot: 'Lat Pulldown',
      sets: [
        { id: 'w', phase: 'warmup', type: 'normal', weightKg: 30, reps: 10, done: true },
        { id: 's1', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
        { id: 's2', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
        { id: 's3', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: false },
      ],
    }];
    const res = computeMuscleSetDistribution(exercises, catalog);
    expect(res.rows[0]).toMatchObject({ slug: 'lats', sets: 2, normalized: 1 });
    expect(res.rows.find((r) => r.slug === 'biceps')?.sets).toBe(1);
    expect(res.mapValues.lats).toBe(1);
    expect(res.mapValues.biceps).toBe(0.5);
    expect(res.radarGroups.back).toBe(3);
    expect(res.radarGroups.arms).toBe(2);
  });

  it('normalizes against weeklyGoals (clamped 0..1) and guards zero targets without NaN', () => {
    const exercises: WorkoutExercise[] = [{
      id: 'e1', exerciseId: 'lat-pulldown', nameSnapshot: 'Lat Pulldown',
      sets: [
        { id: 's1', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
        { id: 's2', phase: 'work', type: 'normal', weightKg: 60, reps: 10, done: true },
      ],
    }];
    const res = computeMuscleSetDistribution(exercises, catalog, {
      weeklyGoals: { lats: 4, biceps: 0 },
    });
    expect(res.mapValues.lats).toBe(0.5);
    expect(Number.isNaN(res.mapValues.biceps ?? 0)).toBe(false);
    expect(res.rows.find((r) => r.slug === 'lats')?.target).toBe(4);
  });

  it('handles empty or warmup-only input cleanly without NaN', () => {
    const res = computeMuscleSetDistribution([], catalog);
    expect(res.rows).toEqual([]);
    expect(res.mapValues).toEqual({});
    expect(res.totalWeightedSets).toBe(0);
  });
});

describe('computeLast7DaysStrip', () => {
  it('returns 7 consecutive days ending on referenceDate with trained flags and isToday', () => {
    const sessions = [
      { id: 'w1', date: '2026-12-06', name: 'A', startedAt: 1, finishedAt: 2, durationSec: 1, exercises: [] },
      { id: 'w2', date: '2026-12-11', name: 'B', startedAt: 3, finishedAt: 4, durationSec: 1, exercises: [] },
    ] as WorkoutSession[];
    const strip = computeLast7DaysStrip(sessions, '2026-12-12');
    expect(strip).toHaveLength(7);
    expect(strip[0].dateIso).toBe('2026-12-06');
    expect(strip[0].hasWorkout).toBe(true);
    expect(strip[5].hasWorkout).toBe(true);
    expect(strip[6]).toMatchObject({ dateIso: '2026-12-12', isToday: true, hasWorkout: false });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/muscles/__tests__/distribution.test.ts`
Expected: FAIL — `@/lib/muscles/distribution` does not exist yet.

- [ ] **Step 3: Implement `src/lib/muscles/distribution.ts` and update secondary weight to `0.5` in `recovery.ts` and `monthly-report.ts`**

*(Skill: `test-driven-development`)* In `src/lib/muscles/distribution.ts`, map all 21 muscles into the 6 `RADAR_AXES` (`back`, `chest`, `core`, `shoulders`, `arms`, `legs`) and add a unit test asserting `RADAR_AXES.flatMap(a => a.muscles)` is an exact bijection of `MUSCLES_21` (zero orphans, zero duplicates). Use `'exercises' in item` as the runtime type guard between `WorkoutSession[]` and `WorkoutExercise[]`. Tally completed working sets (`s.done && s.phase !== 'warmup'`) with `1.0` primary / `0.5` secondary rounded to 1 decimal, sort rows descending by `sets`, and compute `mapValues` (using `weeklyGoals[slug] > 0 ? Math.min(1, sets / goal) : (maxSets > 0 ? sets / maxSets : 0)`). Parse `YYYY-MM-DD` locally in `computeLast7DaysStrip(sessions, endDateIso, todayIso)` so stepping `< Week >` backward never falsely flags `isToday`. Update `recovery.ts` default `secondaryWeight = 0.5` and `monthly-report.ts` `workCount * 0.5` (and update any hardcoded `0.4` assertions in `recovery.test.ts` and `monthly-report.test.ts`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/muscles/__tests__/distribution.test.ts src/lib/training/__tests__/recovery.test.ts src/lib/analytics/__tests__/monthly-report.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/muscles/distribution.ts src/lib/muscles/__tests__/distribution.test.ts src/lib/training/recovery.ts src/lib/training/__tests__/recovery.test.ts src/lib/analytics/monthly-report.ts src/lib/analytics/__tests__/monthly-report.test.ts; git commit -m "feat(muscles): add muscle set distribution utils and unify 0.5 secondary weighting"
```

---

### Task 2: Normalized `1:2` Body Geometry, Grayscale WebP Base Art & Upgraded `BodyMap`

**Files:**
- Create: `public/art/body/male-front.webp`, `public/art/body/male-back.webp`, `public/art/body/female-front.webp`, `public/art/body/female-back.webp`
- Modify: `public/sw.js`
- Modify: `src/lib/muscles/body-paths.ts`
- Modify: `src/lib/muscles/muscles.ts`
- Modify: `src/components/muscles/body-map.tsx`
- Modify: `src/app/globals.css`
- Test: `src/lib/muscles/__tests__/muscles.test.ts`
- Test: `src/app/__tests__/service-worker.test.ts`
- Create: `src/components/muscles/__tests__/body-map.test.tsx`

**Interfaces:**
- Consumes: `SplitBodyView`, `BodySex`, `BodySide`, `MUSCLE_LABELS`, `MuscleSlug` from `@/lib/muscles/muscles`.
- Produces:
  - `getBodyBaseArtUrl(sex: BodySex, side: BodySide): string` in `src/lib/muscles/muscles.ts` returning `/art/body/${sex}-${side}.webp`.
  - Uniform `1:2` `viewBox` (`0 0 600 1200`) across all 4 `SplitBodyView` entries.
  - `BodyMapSize = 'mini' | 'compact' | 'default' | 'hero'` and `BodyMapProps` extended with `size?: BodyMapSize`, `showViewToggle?: boolean`, `valueLabels?: Partial<Record<MuscleSlug, string>>`.

- [ ] **Step 1: Write failing tests in `src/lib/muscles/__tests__/muscles.test.ts`, `src/app/__tests__/service-worker.test.ts`, and `src/components/muscles/__tests__/body-map.test.tsx`**

- In `muscles.test.ts`: assert all 4 `SplitBodyView` viewBoxes have exact `1:2` aspect ratio (`width * 2 === height`) and `getBodyBaseArtUrl('male', 'front') === '/art/body/male-front.webp'`. Assert all 4 WebP files exist in `public/art/body/` and each is `<= 35 * 1024` bytes (`< 140 * 1024` bytes total).
- In `service-worker.test.ts`: assert `public/sw.js` caches `/art/body/` assets.
- In `body-map.test.tsx`: assert `BodyMap` renders `<image href="/art/body/male-front.webp" ... />` plus SVG silhouette fallback, respects `size="mini"` (non-interactive) vs. `size="hero"`, toggles `Both | Front | Back` when `showViewToggle` is true, displays the active muscle callout pill when `valueLabels` is passed and a muscle is tapped/focused, and preserves `role="button"`, `aria-pressed`, `data-muscle`, `data-intensity`, `data-selected`, and `Enter`/`Space` keyboard selection.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/muscles/__tests__/muscles.test.ts src/components/muscles/__tests__/body-map.test.tsx src/app/__tests__/service-worker.test.ts`
Expected: FAIL — normalized viewBoxes, WebP assets, and new `BodyMap` props do not exist yet.

- [ ] **Step 3: Normalize `body-paths.ts` viewBoxes to `0 0 600 1200`, generate/align the 4 grayscale WebP base figures (`<= 35 KB` each), update `public/sw.js`, and upgrade `BodyMap` + `globals.css`**

*(Skills: `image-generator`, `modern-web-guidance`, `impeccable`, `impeccable-finish-reviewer`)*
- Read `src/app/__tests__/service-worker.test.ts` and `src/lib/__tests__/license-hygiene.test.ts` first so cache/asset additions stay compliant.
- Deterministic alignment pipeline: (a) fit each of the 4 SVG path sets into a uniform `0 0 600 1200` coordinate frame (centering horizontally and aligning head-to-toe vertically so Front and Back stand at identical height) and render 4 high-contrast wireframe guide PNGs directly from those exact path coordinates; (b) pass each guide PNG as a structural reference to `image-generator` to generate the 4 sculpted medium-light silver-gray anatomical illustrations (`public/art/body/{male,female}-{front,back}.webp`, verified `<= 35 KB` each); (c) clip both `<image>` and tint `<g>` layers with a unified body `<clipPath>` derived from `body-paths.ts` so zero tint bleeds outside the figure; (d) visually inspect rendered light and dark screenshots via `impeccable-finish-reviewer` before committing.
- Add `/art/body/` runtime/precache handling to `public/sw.js` (keeping `service-worker.test.ts` and `gauntlet.test.ts` green).
- In `src/app/globals.css`, define `--bm-base-filter` for light and dark themes and blend-mode utility rules (`mix-blend-mode: multiply` in light mode, `mix-blend-mode: color` + translucent tint in dark mode) with `isolation: isolate` on the `<svg>` so WebKit/iOS Safari never blends muscle tints against the page background.
- In `src/components/muscles/body-map.tsx`: layer SVG silhouette fallback -> `<image href={getBodyBaseArtUrl(sex, side)} x="0" y="0" width="600" height="1200" preserveAspectRatio="xMidYMid meet" />` -> interactive muscle `<g data-muscle={slug}>` layer (inside `<clipPath>`) with transparent unworked muscles and Hevy electric-blue (`var(--accent-cobalt)` / `#0080FF`, 35%–92%) volume ramp. Add `size` presets (`mini`, `compact`, `default`, `hero`), optional `showViewToggle` (`Both | Front | Back`), and optional `valueLabels` bottom callout pill.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/muscles/__tests__/muscles.test.ts src/components/muscles/__tests__/body-map.test.tsx src/app/__tests__/service-worker.test.ts src/lib/__tests__/license-hygiene.test.ts src/lib/pwa/__tests__/gauntlet.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add public/art/body public/sw.js src/lib/muscles/body-paths.ts src/lib/muscles/muscles.ts src/components/muscles/body-map.tsx src/app/globals.css src/lib/muscles/__tests__/muscles.test.ts src/components/muscles/__tests__/body-map.test.tsx src/app/__tests__/service-worker.test.ts; git commit -m "feat(muscles): upgrade BodyMap with normalized 1:2 frames and sculpted grayscale base art"
```

---

### Task 3: Reusable Hevy-Style Muscle Widgets (`MuscleDistributionBars`, `SevenDayStrip`, `MuscleRadarChart`)

**Files:**
- Create: `src/components/muscles/muscle-distribution-bars.tsx`
- Create: `src/components/muscles/seven-day-strip.tsx`
- Create: `src/components/muscles/muscle-radar-chart.tsx`
- Create: `src/components/muscles/__tests__/muscle-widgets.test.tsx`

**Interfaces:**
- Consumes: `MuscleDistributionRow`, `SevenDayStripItem`, `RADAR_AXES`, `type RadarAxis` from `@/lib/muscles/distribution`; `type MuscleSlug` from `@/types/exercise`.
- Produces:
  - `export function MuscleDistributionBars(props: { rows: MuscleDistributionRow[]; selected?: MuscleSlug | null; onSelectMuscle?: (slug: MuscleSlug) => void; emptyMessage?: string }): React.ReactElement`
  - `export function SevenDayStrip(props: { days: SevenDayStripItem[]; className?: string }): React.ReactElement`
  - `export function MuscleRadarChart(props: { current: Record<RadarAxis, number>; previous?: Record<RadarAxis, number> | null; currentLabel?: string; previousLabel?: string }): React.ReactElement`

- [ ] **Step 1: Write failing component tests in `src/components/muscles/__tests__/muscle-widgets.test.tsx`**

- Test `MuscleDistributionBars`: renders `Muscle` and `Completed Sets` headers, fractional counts (`4.5`, `4`), inline target text (`8.5 / 12 sets`) when `row.target` is present, click selection via `onSelectMuscle`, and `emptyMessage` when `rows` is empty.
- Test `SevenDayStrip`: renders 7 day items, marks `hasWorkout` days with `data-trained="true"`, and marks `isToday` with a dot indicator (`data-today="true"`).
- Test `MuscleRadarChart`: renders all 6 axis labels (`Back`, `Chest`, `Core`, `Shoulders`, `Arms`, `Legs`), renders current polygon and previous polygon when `previous` has nonzero values, and renders cleanly without `NaN` when `previous` is null or all zeros.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/muscles/__tests__/muscle-widgets.test.tsx`
Expected: FAIL — widget modules do not exist yet.

- [ ] **Step 3: Implement `muscle-distribution-bars.tsx`, `seven-day-strip.tsx`, and `muscle-radar-chart.tsx`**

- `MuscleDistributionBars`: Hevy-style `Muscle | Completed Sets` header, rounded electric-blue bars (`bg-cobalt`), right-aligned `tabular-nums` counts (`5`, `4.5`, or `8.5 / 12 sets` with target marker when `target` is defined).
- `SevenDayStrip`: 7-column grid with weekday initial above day number, solid cobalt circle (`text-white`) on trained days, subtle blue dot under today.
- `MuscleRadarChart`: 6-axis hexagonal SVG radar (`role="img"`), electric-blue translucent fill/stroke for `current`, subtle gray dashed polygon for `previous` (guarded against `max === 0`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/muscles/__tests__/muscle-widgets.test.tsx`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/components/muscles/muscle-distribution-bars.tsx src/components/muscles/seven-day-strip.tsx src/components/muscles/muscle-radar-chart.tsx src/components/muscles/__tests__/muscle-widgets.test.tsx; git commit -m "feat(muscles): add MuscleDistributionBars, SevenDayStrip, and MuscleRadarChart"
```

---

### Task 4: Live Active-Workout Mini-Map & `MuscleDistributionSheet`

**Files:**
- Create: `src/components/workout/muscle-distribution-sheet.tsx`
- Modify: `src/components/workout/workout-stage-bars.tsx`
- Modify: `src/components/workout/workout-stage.tsx`
- Test: `src/components/workout/__tests__/workout-stage.test.tsx`

**Interfaces:**
- Consumes: `computeMuscleSetDistribution` from `@/lib/muscles/distribution`; `BodyMap` from `@/components/muscles/body-map`; `MuscleDistributionBars` from `@/components/muscles/muscle-distribution-bars`; `useDialogA11y` from `@/lib/a11y/use-dialog-a11y`.
- Produces:
  - `export function MuscleDistributionSheet(props: { open: boolean; distribution: MuscleSetDistribution; sex: 'male' | 'female'; onClose: () => void }): React.ReactElement | null`
  - `WorkoutStageHeader` optional props `muscleValues?: Partial<Record<MuscleSlug, number>>`, `bodyMapSex?: 'male' | 'female'`, `onOpenMuscleDistribution?: () => void`.

- [ ] **Step 1: Write failing integration test in `src/components/workout/__tests__/workout-stage.test.tsx`**

Add a test verifying that `WorkoutStageHeader` renders a tappable `Muscle distribution` button containing the mini `BodyMap`; clicking it opens `MuscleDistributionSheet` showing the empty-state hint before any working set is checked, and after completing a working set, re-opening shows the worked muscle and completed set count.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/workout/__tests__/workout-stage.test.tsx`
Expected: FAIL — `Muscle distribution` header button and sheet do not exist yet.

- [ ] **Step 3: Implement `MuscleDistributionSheet` and wire into `WorkoutStageHeader` and `WorkoutStage`**

- `MuscleDistributionSheet`: bottom sheet using `useDialogA11y` + `surface-elevated-sheet`, rendering `BodyMap` (`mode="volume"`, `size="hero"`, `values={distribution.mapValues}`) above `MuscleDistributionBars` (`emptyMessage="Complete your first working set to see live muscle distribution."`).
- `WorkoutStageHeader`: render compact `<button type="button" aria-label="Muscle distribution" onClick={onOpenMuscleDistribution}>` housing `<BodyMap mode="volume" size="mini" sex={bodyMapSex} values={muscleValues} />` beside Duration / Volume / Sets.
- `WorkoutStage`: memoize `liveDistribution = computeMuscleSetDistribution(draft.exercises, catalogById)` and manage `muscleSheetOpen` state.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/workout/__tests__/workout-stage.test.tsx`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/muscle-distribution-sheet.tsx src/components/workout/workout-stage-bars.tsx src/components/workout/workout-stage.tsx src/components/workout/__tests__/workout-stage.test.tsx; git commit -m "feat(workout): add live mini BodyMap and MuscleDistributionSheet"
```

---

### Task 5: Screen-by-Screen Center-Stage Integration (Home, Stats, Routine Editor, Dialogs, Exercise Detail)

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/components/stats/muscle-recovery-panel.tsx`
- Modify: `src/components/stats/monthly-report-view.tsx`
- Modify: `src/components/routines/routine-editor-sheet.tsx`
- Modify: `src/components/workout/muscle-focus-dialog.tsx`
- Modify: `src/components/stats/exercise-detail-sheet.tsx`
- Test: `src/components/stats/__tests__/monthly-report-view.test.tsx`
- Create: `src/components/stats/__tests__/muscle-recovery-panel.test.tsx`

**Interfaces:**
- Consumes: `BodyMap` (`size`, `showViewToggle`, `valueLabels`), `MuscleDistributionBars`, `SevenDayStrip`, `MuscleRadarChart`, `computeMuscleSetDistribution`, `computeLast7DaysStrip`.
- Produces: Upgraded visual layouts across all 6 screens with zero breaking prop changes.

- [ ] **Step 1: Write failing tests in `src/components/stats/__tests__/muscle-recovery-panel.test.tsx` and update `src/components/stats/__tests__/monthly-report-view.test.tsx`**

- `muscle-recovery-panel.test.tsx`: verify switching to `Volume` mode renders `< Week >` navigation (next-week button disabled on current week), `SevenDayStrip`, and `MuscleDistributionBars` with inline `weeklyGoals` (`sets / target`), and stepping back 1 week updates the displayed window.
- `monthly-report-view.test.tsx`: verify `MonthlyReportView` renders `MuscleRadarChart` (`Back`, `Chest`, `Core`, `Shoulders`, `Arms`, `Legs`) and `MuscleDistributionBars`, including when previous period has 0 sessions.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/stats/__tests__/muscle-recovery-panel.test.tsx src/components/stats/__tests__/monthly-report-view.test.tsx`
Expected: FAIL — week navigation and radar chart are not wired yet.

- [ ] **Step 3: Upgrade all 6 screens**

1. `src/app/page.tsx`: Convert top hero CTA to single-column with compact upcoming-routine muscle pills (derived from `computeRoutineMuscleLoad(activeDraft ?? nextRoutine, catalogById)`); place a full-width centered **Last 7 days body graph** card below with `SevenDayStrip`, centered `BodyMap` (`size="hero"`, rolling 7-day volume), and a link to `/stats?tab=muscles`.
2. `src/components/stats/muscle-recovery-panel.tsx`: Replace `w-52` sidebox with centered `BodyMap` (`size="hero"`, `showViewToggle`). In `Volume` mode, add `weekOffset` state (`<= 0`, next button disabled at `0`), `< Week >` switcher, `SevenDayStrip`, and `MuscleDistributionBars` using `computeMuscleSetDistribution(weekSessions, catalogById, { weeklyGoals })`. Keep `Recovery` and `Untrained` tabs with tap-to-highlight sync.
3. `src/components/stats/monthly-report-view.tsx`: Replace `w-32` body map with centered `BodyMap` (`size="default"`), `MuscleDistributionBars`, and `MuscleRadarChart` comparing current period against previous period.
4. `src/components/routines/routine-editor-sheet.tsx`, `src/components/workout/muscle-focus-dialog.tsx`, `src/components/stats/exercise-detail-sheet.tsx` (`About` tab): Upgrade cramped `w-40`/`max-w-[160px]` wrappers to centered `BodyMap` (`size="compact"` or `size="default"`).

- [ ] **Step 4: Run tests to verify they pass**

Run (`verification-before-completion` + `requesting-code-review` + `impeccable-finish-reviewer`): `npm run lint; npx tsc --noEmit; npm test; npm run build` (plus targeted `npx vitest run src/components/stats/__tests__/muscle-recovery-panel.test.tsx src/components/stats/__tests__/monthly-report-view.test.tsx src/components/routines/__tests__/routine-editor.test.tsx src/components/stats/__tests__/exercise-detail-sheet.test.tsx`)
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/app/page.tsx src/components/stats/muscle-recovery-panel.tsx src/components/stats/monthly-report-view.tsx src/components/routines/routine-editor-sheet.tsx src/components/workout/muscle-focus-dialog.tsx src/components/stats/exercise-detail-sheet.tsx src/components/stats/__tests__/muscle-recovery-panel.test.tsx src/components/stats/__tests__/monthly-report-view.test.tsx; git commit -m "feat(muscles): integrate Hevy-inspired body graph, 7-day strip, bars, and radar across screens"
```
