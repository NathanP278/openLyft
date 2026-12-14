# GitHub Heatmap Calendar & Final Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `GymCalendarPanel` to a true GitHub-style 4-level intensity contribution calendar across `Month | Quarter | Year` (`#6`), and ship the 3 remaining polish fixes: iOS safe-area sticky workout navbar offset (`#13`), Setup Wizard openCalory text removal (`#14`), and dynamic mobile bottom clearance for `LiveSessionPill` (`#15`).

**Architecture:** Add pure intensity bucketing (`computeDayIntensityLevel`) and ISO-week contribution matrix builders (`buildContributionMatrix`) in `src/lib/analytics/streaks.ts`; update `GymCalendarPanel` to render `Month` (intensity grid), `Quarter` (`7 × 13–14` zero-scroll GitHub matrix), and `Year` (`7 × 52–53` bounded horizontal-scroll GitHub matrix) with a shared `Less → More` legend and day-inspection drawer; then apply the three surgical UI fixes to `WorkoutStageHeader`, `OnboardingSteps`/`OnboardingWizard`, and `AppShell`.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript, Tailwind CSS v4 (Obsidian Precision matte tokens), Dexie + `dexie-react-hooks`, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-github-heatmap-calendar-and-polish-design.md`

## Global Constraints

- Work directly on `main`; never stage or commit `.openidea/`.
- Follow `v0.5.0` **Obsidian Precision** matte styling: crisp flat heatmap tiles (never raised 3D bevels), calibrated 4-level cobalt ramp in both Dark & Light themes, distinct subtle amber rest-day mark.
- Weeks start on **Monday** (`Mon–Sun`).
- Zero page-level horizontal overflow on `360px`–`1440px` viewports (Year matrix scrolls strictly inside its own bounded `overflow-x-auto` container).
- Every in-range calendar tile has an accessible `aria-label` (date, workout count, working sets) and opens the day detail drawer on click/Enter.
- Keep `Settings → openSuite` bridge intact; `#14` removes openCalory branding exclusively from the Setup Wizard.

## Review Focus

1. **Year & Quarter ISO-week alignment around leap years and Jan 1 mid-week** — `buildContributionMatrix('2026-01-01', '2026-12-31', ...)` must pad leading/trailing out-of-range days cleanly so Monday is always row 0, Sunday is row 6, month labels never overlap, and out-of-range padding cells aren't clickable or counted in `summary.activeDays`.
2. **Working-set intensity thresholds & rest-day precedence** — `0` workouts = level `0`, `1–6` sets = `1`, `7–14` = `2`, `15–22` = `3`, `>= 23` = `4`; if a day has both a workout AND a rest-day entry, the workout intensity takes precedence over rest-day styling.
3. **Zero horizontal page overflow at `360px` on Quarter & Year views** — Quarter (`7 × 13–14`) fits inside `360px` with no scroll; Year (`7 × 52–53`) scrolls strictly inside an `overflow-x-auto` wrapper auto-scrolled to the current week when viewing the current year.
4. **Silent prefill preservation after removing openCalory badges (`#14`)** — removing `"Matched to openCalory"` and `"Prefilled from openCalory"` from `onboarding-steps.tsx` must not break internal unit-conversion logic when toggling `kg`/`lb` in Step 1/Step 3.
5. **Dynamic `AppShell` padding when `LiveSessionPill` mounts/unmounts (`#15`)** — when `db.activeWorkout('current')` exists on non-`/workout` routes, `app-shell-container` uses `pb-[calc(9.5rem+env(safe-area-inset-bottom))]`; when discarded/finished or on `/workout`, it reverts cleanly.

## File Structure

- Modify: `src/lib/analytics/streaks.ts` — change `CalendarZoom` to `'month' | 'quarter' | 'year'`, add `computeDayIntensityLevel()`, `buildContributionMatrix()`, and include `workingSets` + `intensity` on `CalendarDayCell`.
- Test: `src/lib/analytics/__tests__/streaks.test.ts` — test intensity thresholds, Quarter (`Q1`–`Q4`) and Year matrix alignment, leap years, out-of-range padding, and rest-day precedence.
- Modify: `src/components/stats/gym-calendar-panel.tsx` — render `Month | Quarter | Year` GitHub intensity heatmaps, `Less ▢ ▣ ▣ ▣ ▣ More` + Rest legend, bounded Year scroll anchored to current week, and click-to-inspect drawer across all 3 views.
- Test: `src/components/stats/__tests__/gym-calendar-panel.test.tsx` — test Month/Quarter/Year switching, intensity classes, day inspection from Quarter & Year boxes, and keyboard/aria labels.
- Modify: `src/components/workout/workout-stage-bars.tsx:74` — change sticky header to `sticky top-[env(safe-area-inset-top)] z-20`.
- Modify: `src/components/onboarding/onboarding-steps.tsx` & `src/components/onboarding/onboarding-wizard.tsx` — remove `"Matched to openCalory"`, `"Prefilled from openCalory"`, and `"shared openSuite trends"` text.
- Modify: `src/components/shell/app-shell.tsx:350-365` — subscribe to `db.activeWorkout.get('current')` and apply `pb-[calc(9.5rem+env(safe-area-inset-bottom))]` when `LiveSessionPill` is mounted.
- Test: `src/components/shell/__tests__/shell.test.tsx`, `src/components/onboarding/__tests__/onboarding-wizard.test.tsx`, `src/components/workout/__tests__/workout-stage.test.tsx`.

---

### Task 1: Pure Intensity Levels & GitHub Contribution Matrix (`streaks.ts`)

**Files:**
- Modify: `src/lib/analytics/streaks.ts:1-165`
- Test: `src/lib/analytics/__tests__/streaks.test.ts`

**Interfaces:**
- Consumes: `WorkoutSession`, `RestDayEntry`, `countWorkingSets`, `computeWorkingVolumeKg`
- Produces:
  - `export type CalendarZoom = 'month' | 'quarter' | 'year'`
  - `export type HeatmapIntensity = 0 | 1 | 2 | 3 | 4`
  - `export function computeDayIntensityLevel(workingSets: number, workoutCount: number): HeatmapIntensity`
  - `export interface ContributionCell { dateIso: string; inRange: boolean; isToday: boolean; isFuture: boolean; workoutCount: number; workingSets: number; volumeKg: number; isRestDay: boolean; intensity: HeatmapIntensity }`
  - `export interface ContributionMatrix { weeks: ContributionCell[][]; monthLabels: Array<{ weekIndex: number; label: string }>; summary: { activeDays: number; totalWorkouts: number; totalWorkingSets: number } }`
  - `export function buildContributionMatrix(startDateIso: string, endDateIso: string, sessions: WorkoutSession[], restDays: RestDayEntry[], referenceDateIso?: string): ContributionMatrix`
  - `export function getQuarterDateRange(year: number, quarter: 1 | 2 | 3 | 4): { startDateIso: string; endDateIso: string; label: string }`

- [ ] **Step 1: Write the failing tests**

Create/extend `src/lib/analytics/__tests__/streaks.test.ts` asserting:
```ts
it('computeDayIntensityLevel maps working sets to 0..4 accurately', () => {
  expect(computeDayIntensityLevel(0, 0)).toBe(0);
  expect(computeDayIntensityLevel(4, 1)).toBe(1);
  expect(computeDayIntensityLevel(12, 1)).toBe(2);
  expect(computeDayIntensityLevel(18, 1)).toBe(3);
  expect(computeDayIntensityLevel(25, 2)).toBe(4);
});

it('buildContributionMatrix aligns Q4 2026 and full year 2026 on Monday-Sunday columns with accurate summary', () => {
  const q4 = getQuarterDateRange(2026, 4);
  expect(q4).toEqual({ startDateIso: '2026-10-01', endDateIso: '2026-12-31', label: 'Q4 2026 (Oct – Dec)' });
  const matrix = buildContributionMatrix(q4.startDateIso, q4.endDateIso, sessions, restDays, '2026-12-14');
  expect(matrix.weeks.every((col) => col.length === 7)).toBe(true);
  expect(matrix.weeks.length).toBeGreaterThanOrEqual(13);
  expect(matrix.monthLabels.map((m) => m.label)).toEqual(['Oct', 'Nov', 'Dec']);
  // Leap year check
  const leap = buildContributionMatrix('2024-01-01', '2024-12-31', [], [], '2024-06-01');
  expect(leap.weeks.flat().filter((c) => c.inRange)).toHaveLength(366);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/analytics/__tests__/streaks.test.ts`
Expected: FAIL with missing exports.

- [ ] **Step 3: Implement intensity & contribution matrix helpers in `src/lib/analytics/streaks.ts`**

Update `CalendarZoom` to `'month' | 'quarter' | 'year'`, add `workingSets` and `intensity` to `CalendarDayCell` in `buildCalendarDays()`, and implement `computeDayIntensityLevel`, `getQuarterDateRange`, and `buildContributionMatrix` (Monday = row `0`, Sunday = row `6`, padding leading/trailing days with `inRange: false`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/analytics/__tests__/streaks.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/streaks.ts src/lib/analytics/__tests__/streaks.test.ts
git commit -m "feat(analytics): add GitHub contribution heatmap matrix and working-set intensity buckets"
```

---

### Task 2: GitHub Heatmap `GymCalendarPanel` (`Month | Quarter | Year`)

**Files:**
- Modify: `src/components/stats/gym-calendar-panel.tsx`
- Test: `src/components/stats/__tests__/gym-calendar-panel.test.tsx`

**Interfaces:**
- Consumes: `buildCalendarDays`, `buildContributionMatrix`, `getQuarterDateRange`, `HeatmapIntensity`
- Produces: Upgraded `GymCalendarPanel` with `Month | Quarter | Year` 4-level cobalt heatmaps, `Less → More` + Rest legend, bounded Year scroll container, and shared day-detail inspection drawer across all 3 views.

- [ ] **Step 1: Write the failing tests**

Create/update `src/components/stats/__tests__/gym-calendar-panel.test.tsx` asserting:
1. Renders `Month`, `Quarter`, and `Year` zoom buttons (no `Multi-Year`).
2. Switching to `Quarter` renders `Q4 2026 (Oct – Dec)` with `Mon`/`Wed`/`Fri` axis labels, `Less` / `More` intensity legend, and clicking a day tile opens the day inspection drawer for that date.
3. Switching to `Year` renders the continuous `7 × 53` contribution grid inside an `overflow-x-auto` container with accessible `aria-label`s on every in-range square, and clicking a square opens the day inspection drawer.
4. A day with both a workout and a rest-day mark renders the workout cobalt intensity class (workout takes precedence over rest).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/stats/__tests__/gym-calendar-panel.test.tsx`
Expected: FAIL because `Quarter` view and GitHub matrix do not exist yet.

- [ ] **Step 3: Implement `Month | Quarter | Year` heatmaps in `src/components/stats/gym-calendar-panel.tsx`**

Define a 4-level cobalt intensity map (`0`: `bg-surface-elevated border border-border/60`, `1`: `bg-cobalt/25`, `2`: `bg-cobalt/50`, `3`: `bg-cobalt/75`, `4`: `bg-cobalt`, rest: `bg-amber/30 border border-amber/45`). Apply intensity fills to `Month` tiles, add `Quarter` (`◄ Q4 2026 (Oct – Dec) ►`, responsive zero-scroll 13–14 week matrix), replace `Year` mini-months with the continuous `7 × 52–53` GitHub matrix inside a ref'd `overflow-x-auto` container that auto-scrolls to the active week on current-year mount, and share the day inspection drawer across all 3 views.

- [ ] **Step 4: Run tests**

Run: `npm test -- src/components/stats/__tests__/gym-calendar-panel.test.tsx src/app/__tests__/stats-tab-routing.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/stats/gym-calendar-panel.tsx src/components/stats/__tests__/gym-calendar-panel.test.tsx
git commit -m "feat(stats): upgrade GymCalendarPanel to Month/Quarter/Year GitHub intensity heatmaps"
```

---

### Task 3: Final Polish Fixes (`#13` Safe-Area Sticky Header, `#14` Onboarding Cleanup, `#15` `LiveSessionPill` Clearance)

**Files:**
- Modify: `src/components/workout/workout-stage-bars.tsx:74`
- Modify: `src/components/onboarding/onboarding-steps.tsx:124-135,405-440`
- Modify: `src/components/onboarding/onboarding-wizard.tsx` (remove unused openCalory badge prop plumbing if any, preserving silent prefill)
- Modify: `src/components/shell/app-shell.tsx:330-365`
- Test: `src/components/workout/__tests__/workout-stage.test.tsx`
- Test: `src/components/onboarding/__tests__/onboarding-wizard.test.tsx`
- Test: `src/components/shell/__tests__/shell.test.tsx`

**Interfaces:**
- Consumes: `db.activeWorkout`, `useLiveQuery`
- Produces: Safe-area sticky `WorkoutStageHeader`, standalone openCalory-free onboarding copy, and `LiveSessionPill`-aware mobile bottom padding on `app-shell-container`.

- [ ] **Step 1: Write the failing tests**

Add focused regression assertions:
1. `workout-stage.test.tsx`: `WorkoutStageHeader` has `top-[env(safe-area-inset-top)]` alongside `sticky z-20`.
2. `onboarding-wizard.test.tsx`: `"Matched to openCalory"`, `"Prefilled from openCalory"`, and `"openSuite"` never render in the Setup Wizard even when suite hints exist, while silent prefill conversion on `kg`↔`lb` toggle still works.
3. `shell.test.tsx`: when `db.activeWorkout('current')` is seeded on `/`, `app-shell-container` includes `pb-[calc(9.5rem+env(safe-area-inset-bottom))]`; when cleared, reverts to `pb-[calc(6.25rem+env(safe-area-inset-bottom))]`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/components/workout/__tests__/workout-stage.test.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx src/components/shell/__tests__/shell.test.tsx`
Expected: FAIL on all 3 new assertions.

- [ ] **Step 3: Apply the 3 surgical fixes**

- `src/components/workout/workout-stage-bars.tsx`: update `<header className="sticky top-[env(safe-area-inset-top)] z-20 border-b border-border bg-background/95">`.
- `src/components/onboarding/onboarding-steps.tsx` & `onboarding-wizard.tsx`: remove the `"Matched to openCalory"` and `"Prefilled from openCalory"` pills and update the Step 3 helper sentence to `"Used to calculate bodyweight exercise loads and relative strength metrics. Leave blank to skip."` while keeping silent unit/bodyweight conversion intact.
- `src/components/shell/app-shell.tsx`: add `const activeWorkout = useLiveQuery(() => db.activeWorkout.get('current'), []);` and `const hasMinimizedWorkout = !isWorkoutRoute && Boolean(activeWorkout);`, switching `app-shell-container` bottom padding to `pb-[calc(9.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-8` when `hasMinimizedWorkout` is true.

- [ ] **Step 4: Run full verification gate**

Run: `npm test -- src/components/workout/__tests__/workout-stage.test.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx src/components/shell/__tests__/shell.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/workout-stage-bars.tsx src/components/onboarding/onboarding-steps.tsx src/components/onboarding/onboarding-wizard.tsx src/components/shell/app-shell.tsx src/components/workout/__tests__/workout-stage.test.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx src/components/shell/__tests__/shell.test.tsx
git commit -m "fix(workout,onboarding,shell): add iOS sticky offset, clean onboarding copy, and LiveSessionPill clearance"
```
