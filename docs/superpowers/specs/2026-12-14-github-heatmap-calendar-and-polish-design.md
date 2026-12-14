# GitHub Heatmap Calendar & Final Polish Design

**Date:** 2026-12-14
**Tracks / Feedback Items:** Track 5 (`#6`, `#13`, `#14`, `#15`)
**Status:** Draft (Pending Builder Check & User Approval)

---

## Intent & Why

In `/stats`, the Calendar tab currently offers Month, a flat 12-mini-month Year grid, and Multi-Year — with binary trained/untrained colors, no **Quarter** view, and no continuous GitHub-style contribution heatmap. Separately, three small edge-case polish items remain from the pre-`v0.5.0` feedback list: notched iOS PWA safe-area overlap on the sticky active-workout navbar (`#13`), `"Matched to openCalory"` branding badges in the Setup Wizard (`#14`), and mobile bottom content clearance when a minimized workout's `LiveSessionPill` is floating (`#15`).

This design upgrades `GymCalendarPanel` into a true GitHub-style 4-level intensity contribution calendar across **Month, Quarter, and Year** and resolves all three remaining polish items cleanly.

## Goals, Non-Goals & Anti-Goals

### Goals
- Replace the `Month | Year | Multi-Year` calendar zoom with **`Month | Quarter | Year`** featuring 4-level intensity shading (based on daily working sets, with a distinct rest-day mark) and a `Less ▢ ▣ ▣ ▣ ▣ More` legend.
- **Month view:** 7-column numbered calendar boxes shaded by 4-level cobalt intensity + click-to-inspect day detail drawer.
- **Quarter view (`Q1`–`Q4`):** True GitHub-style 7-row (Mon–Sun) × 13-week horizontal contribution square matrix with month headers, quarter summary stats, and tap/click day inspection — fitting 100% on-screen on both mobile (`360px`) and desktop.
- **Year view:** True GitHub-style 7-row × 53-week continuous horizontal contribution matrix with month headers, year summary stats, tap/click day inspection, full-width display on desktop, and smooth horizontal scrolling auto-anchored to the current month on mobile.
- **`#13`:** Offset `WorkoutStageHeader`'s sticky `top` by `env(safe-area-inset-top)` so notched standalone iOS PWAs never overlap the top of the locked workout navbar on scroll.
- **`#14`:** Remove `"Matched to openCalory"`, `"Prefilled from openCalory"`, and `"shared openSuite trends"` text from the Onboarding Setup Wizard (`onboarding-steps.tsx`).
- **`#15`:** Dynamically increase `AppShell`'s mobile bottom padding whenever `LiveSessionPill` is mounted so scrolled page content at the bottom is never covered by the floating pill + bottom bar.

### Non-Goals
- Removing the optional `openSuite` bridge panel inside **Settings** (item `#14` is strictly about removing openCalory references from the Setup Wizard).
- Rebuilding the Stats Overview charts or Body Metrics tab.

### Anti-Goals
- Never bring back raised 3D bevel buttons on calendar cells; keep every heatmap tile crisp, flat, and matte.
- Never cause horizontal page overflow on `360px` or `390px` viewports (the Year contribution grid scrolls strictly inside its own bounded `overflow-x-auto` container).

## Constraints
- Follow `v0.5.0` **Obsidian Precision** matte palette (`cobalt` 4-step intensity ramp calibrated for both Dark and Light themes with accessible contrast, `amber/45` for intentional rest days, `surface-elevated` / subtle border for empty days).
- All calendar computations live in pure, unit-tested helpers inside `src/lib/analytics/streaks.ts` (or `src/lib/analytics/calendar-heatmap.ts`).
- Weeks start on **Monday** (consistent with existing `GymCalendarPanel` `Mon–Sun` convention).
- Every day tile in Month, Quarter, and Year views has a descriptive `aria-label` (e.g., `"Dec 14, 2026: 1 workout, 15 working sets"`) and supports keyboard/click selection to open the day detail drawer.

## Approaches Considered

### Approach A — True GitHub 7×N Contribution Matrix (Quarter & Year) + Intensity Month Grid *(Selected)*
- 3-way zoom switcher: **`Month | Quarter | Year`**.
- Quarter (`7 × 13–14`) and Year (`7 × 52–53`) render authentic horizontal GitHub contribution grids (rows = Mon–Sun, columns = ISO weeks, month labels above the first week column of each month).
- Month renders a 7-column calendar grid with day numbers and the same 4-level cobalt intensity fill.
- **Trade-offs:** On narrow `360px–390px` phones, the 53-week Year matrix scrolls horizontally inside its card (auto-scrolled to the latest week on mount, identical to GitHub mobile), whereas Month and Quarter fit without scrolling.

### Approach B — Grouped Mini-Month Cards (3 for Quarter, 12 for Year)
- Keep 12 mini-month cards for Year, add 3 mini-month cards for Quarter, and add 4-level intensity shading.
- **Trade-offs:** No horizontal scroll on mobile Year view, but looks like miniature wall calendars instead of a true continuous GitHub contribution graph.

**Why Approach A was chosen:** Directly delivers the authentic GitHub contribution box calendar requested for Month, Quarter, and Year while keeping mobile ergonomics clean via Quarter (zero-scroll) and bounded scroll for Year.

## Decisions Made

### 1. Intensity Buckets (`0–4`) & Rest-Day Encoding
- Pure helper `computeDayIntensityLevel(workingSets: number, workoutCount: number): 0 | 1 | 2 | 3 | 4`:
  - `0`: `workoutCount === 0` (empty matte cell)
  - `1`: `workoutCount > 0` and `workingSets <= 6` (light session / mobility / quick workout)
  - `2`: `7 <= workingSets <= 14` (standard session)
  - `3`: `15 <= workingSets <= 22` (high-volume session)
  - `4`: `workingSets >= 23` (heavy/long or double session)
- Using working sets (rather than raw kg tonnage) ensures intensity shading stays fair and consistent across bodyweight sessions, hypertrophy days, and heavy low-rep strength days.
- Intentional rest days (`workoutCount === 0 && isRestDay`) render a distinct subtle amber-tinted square (`bg-amber/30 border border-amber/45`) and appear in the legend alongside the `Less ▢ ▣ ▣ ▣ ▣ More` scale.

### 2. Quarter & Year Matrix Geometry (`src/lib/analytics/streaks.ts`)
- Extend `CalendarZoom` to `'month' | 'quarter' | 'year'`.
- Add pure builder `buildContributionMatrix(startDateIso, endDateIso, sessions, restDays, referenceDateIso)` returning:
  - `weeks`: array of 7-slot week columns (Mon=0 … Sun=6), each cell carrying `{ dateIso, inRange, isToday, isFuture, workoutCount, workingSets, volumeKg, isRestDay, intensity: 0|1|2|3|4 }`.
  - `monthLabels`: `{ weekIndex: number; label: string }[]` positioned above the first column where each month begins.
  - `summary`: `{ activeDays, totalWorkouts, totalWorkingSets }`.
- **Quarter view (`Q1` Jan–Mar, `Q2` Apr–Jun, `Q3` Jul–Sep, `Q4` Oct–Dec):**
  - Header shows `◄ Q4 2026 (Oct – Dec) ►` + `{activeDays} active days · {totalWorkingSets} sets`.
  - Cells use responsive sizing (`w-full aspect-square max-w-[20px] rounded-[3px]`) across `13–14` week columns with compact `Mon / Wed / Fri` weekday labels on the left — fits cleanly at `360px` with zero horizontal scroll.
- **Year view (`2026`):**
  - Header shows `◄ 2026 ►` + `{activeDays} active days · {totalWorkouts} workouts`.
  - Renders 52–53 week columns of crisp `11px–12px` square tiles (`rounded-[2px]`) inside a bounded `overflow-x-auto` container; on mobile, `useEffect` scrolls the container horizontally so the current week (when viewing the current year) is visible immediately.
- **Day inspection drawer:** Clicking/tapping any in-range box in **Month, Quarter, or Year** selects that `dateIso` and shows the existing day detail panel below the grid (listing workouts for that day, `Log workout for this day`, or `Mark / Remove Rest Day`).

### 3. Three Final Polish Fixes (`#13`, `#14`, `#15`)
- **`#13` — Active Workout Sticky Navbar Safe-Area Fix (`src/components/workout/workout-stage-bars.tsx`):**
  - Change `WorkoutStageHeader`'s sticky positioning from `sticky top-0 z-20` to `sticky top-[env(safe-area-inset-top)] z-20` so it locks cleanly right below `AppShell`'s `fixed top-0 h-[env(safe-area-inset-top)]` notch cover on standalone iOS PWAs (resolving to `0px` on desktop/non-notched devices).
- **`#14` — Setup Wizard openCalory Removal (`src/components/onboarding/onboarding-steps.tsx`, `onboarding-wizard.tsx`):**
  - Remove the `"Matched to openCalory"` pill in Step 1 (`Units`), remove the `"Prefilled from openCalory"` pill in Step 3 (`Bodyweight`), and replace `"Used for bodyweight exercises, relative strength metrics, and shared openSuite trends."` with `"Used to calculate bodyweight exercise loads and relative strength metrics. Leave blank to skip."`.
  - Remove any now-unused `sharedOpenCaloryHint` / `bodyweightSource` UI badge props while keeping any background prefill values silent and non-intrusive.
- **`#15` — Dynamic Mobile Bottom Clearance for `LiveSessionPill` (`src/components/shell/app-shell.tsx`):**
  - Subscribe `AppShell` (via `useLiveQuery` on `db.activeWorkout.get('current')`) to whether a minimized workout pill is mounted (`hasMinimizedWorkout = !isWorkoutRoute && Boolean(activeWorkout)`).
  - When `hasMinimizedWorkout` is true, increase mobile bottom padding on `app-shell-container` from `pb-[calc(6.25rem+env(safe-area-inset-bottom))]` to `pb-[calc(9.5rem+env(safe-area-inset-bottom))]` (`sm:pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-8`) so the floating `LiveSessionPill` + `BottomNav` never overlap the bottom of any scrolled page.

## What's Left to the Builder
- Exact CSS token names or Tailwind alpha stops for the 4 cobalt heatmap intensity levels (must pass visual distinguishability in both Dark and Light themes).
- Updating any existing unit tests in `gym-calendar-panel` or `onboarding-wizard.test.tsx` that asserted `"Multi-Year"` or `"Matched to openCalory"`.
