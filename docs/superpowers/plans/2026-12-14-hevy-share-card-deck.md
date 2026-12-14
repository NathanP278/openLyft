# Hevy-Style Workout Recap & Period Review Share Card Deck Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `WorkoutRecapSheet` and upgrade Stats' `ShareCardCarousel` into one unified, Hevy-inspired swipeable share-card deck (`5–6` post-workout slides + `6` period/year review slides) with Dark, Light, and Transparent themes and a 1:1 offline `1080×1350` HTML5 Canvas PNG exporter featuring true anatomical `BodyMap` compositing.

**Architecture:** Extract a shared `ShareDeckShell` horizontal scroll-snap carousel (`src/components/share/share-deck-shell.tsx`) plus reusable SVG/calendar primitives (`StreakFlameBadge`, `PeriodDotCalendar`), decouple `<BodyMap />` from global app theme via an optional `surfaceTheme` prop (including translucent vector-only silhouettes on Transparent stickers), enrich `buildWorkoutRecap()` with `last7Days` and `exerciseHighlights`, and consolidate both PNG renderers into `src/lib/analytics/share-cards.ts`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Motion (`motion/react`), Lucide React, HTML5 Canvas 2D (`Path2D` + WebP base art), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-hevy-share-card-deck-design.md`

## Global Constraints

- **Offline-first, zero new dependencies:** Pure HTML5 Canvas + existing local `/art/body/{sex}-{side}.webp` and `splitBodyPaths()` vectors; no `html2canvas` or DOM-to-image libraries.
- **Obsidian Precision CSS contract (`src/app/__tests__/glass-performance.test.ts`):** `globals.css` must stay `<= 450` LOC; `backdrop-filter` stays strictly on `.surface-elevated-sheet` and `.surface-floating-bar`; preserve all existing hex palette tokens.
- **No gimmicky copy:** Zero `"compact cars"` / `"blue whales"` / `"grand pianos"` strings in any live preview or exported PNG.
- **Canvas safety & a11y:** Every `ctx.fillText(...)` call supplies a finite 4th argument `maxWidth`; `drawRoundedRect` uses `arcTo`/`quadraticCurveTo` fallback when `ctx.roundRect` is unavailable; all dialogs preserve `useDialogA11y`, `tabular-nums`, WCAG AA contrast (`#926706` / `#9A6B00` dark amber on Light cards), and `>= 44px` `.touch-target` controls.
- **Viewport fit & scroll safety:** Every modal uses `modal-viewport-sheet` without `overflow: hidden` cascade conflicts and fits comfortably on `360×800` and `390×844` mobile viewports with zero horizontal page overflow.
- **Git hygiene:** Work on `main`; commit each task cleanly with explicit `git add <files>`; never stage `.openidea/`.

## Review Focus

1. **Backlogged or reopened past workout (`session.date < referenceDateIso`)** — `last7Days` must anchor to `session.date` so editing a 2-week-old workout still includes that session in its own 7-day strip and muscle map instead of showing `"0 days"`.
2. **Unweighted, bodyweight/assisted, and timed-hold exercises in `exerciseHighlights`** — must never print `"0 kg × 12"`; must format cleanly as `"+10 kg × 8"`, `"-15 kg × 10"`, `"BW × 12"`, `"12 reps"`, or `"60s"`.
3. **Zero-PR workout vs. 6+ PR / 7+ exercise workout** — `WorkoutRecapSheet` must omit the `personal-records` slide entirely when `recap.prs.length === 0`, cap Exercise Highlights at 6 rows (`+N more exercises`), and cap PRs at 5 rows (`+N more PRs`).
4. **Cross-theme card parity & offline/jsdom Canvas export** — a Light share card opened in Dark Mode (and vice versa) must render with the card's own `BodyMap` filter/blend mode, Transparent cards must render translucent vector silhouettes with no opaque `.webp` slab, and `drawBodyMapOnCanvas` must gracefully fall back to vector silhouettes within `800ms` if `Image` never fires `onload` (e.g. jsdom / offline cache miss).
5. **Leap-year / 28-day February / Quarter / Year dot-calendars & Year heading deduplication** — `PeriodDotCalendar` and Canvas `activity-calendar` must render exact day counts (28 for Feb 2026, 29 for Feb 2028), 3 months for `YYYY-Qn`, 12 months for `YYYY`, and `formatPeriodReviewHeading` must produce `"2026 in Review"` (never `"Year in Review · 2026 in Review"`).

---

## File Structure

- **Modify:** `src/lib/analytics/workout-recap.ts` — add `last7Days` (`trainedDays`, `strip`, `muscleSets`) and `exerciseHighlights` to `WorkoutRecapData`.
- **Modify:** `src/components/muscles/body-map.tsx` & `src/app/globals.css` — add `surfaceTheme?: 'dark' | 'light' | 'transparent'` prop with card-scoped filter/blend styling and vector-only Transparent sticker mode.
- **Create:** `src/components/share/streak-flame-badge.tsx` — authored SVG sculpted flame emblem with bold outlined streak figure.
- **Create:** `src/components/share/period-dot-calendar.tsx` — crisp Month (7-col), Quarter (3-month), and Year (3×4 12-month) dot-calendar matrices.
- **Create:** `src/components/share/share-deck-shell.tsx` — shared horizontal scroll-snap swipe carousel, pagination dots, desktop chevrons, keyboard Left/Right nav, and Theme/Share/Save PNG/Copy toolbar.
- **Modify:** `src/lib/analytics/share-cards.ts` — unified `1080×1350` Canvas renderer (`renderWorkoutRecapCardPng`, `renderShareCardPng`, `drawBodyMapOnCanvas`, `formatOrdinal`, `formatCompactVolume`, `formatDurationHuman`, `formatPeriodReviewHeading`).
- **Modify:** `src/components/workout/workout-recap-sheet.tsx` — card-first 5–6 slide post-workout deck powered by `ShareDeckShell` + `renderWorkoutRecapCardPng`.
- **Modify:** `src/components/stats/share-card-carousel.tsx` & `src/components/stats/monthly-report-view.tsx` — 6-slide Period & Year-in-Review deck powered by `ShareDeckShell` + `renderShareCardPng` with `bodyMapSex` wired through.

---

### Task 1: Enrich `WorkoutRecapData` with `last7Days` & `exerciseHighlights`

**Files:**
- Modify: `src/lib/analytics/workout-recap.ts`
- Test: `src/lib/analytics/__tests__/workout-recap.test.ts`

**Interfaces:**
- Consumes: `computeLast7DaysStrip(sessions, windowEndIso, todayIso)` and `SevenDayStripItem` from `@/lib/muscles/distribution`; `effectiveSetWeightAndReps` from `@/lib/training/effort`; `formatWeight`, `formatSignedWeight`, `WeightUnit` from `@/lib/units`.
- Produces:
  - `export interface WorkoutExerciseHighlight { exerciseId: string; exerciseName: string; workingSets: number; bestSetLabel: string; hasPr: boolean; }`
  - Extended `WorkoutRecapData`:
    - `last7Days: { trainedDays: number; strip: SevenDayStripItem[]; muscleSets: Partial<Record<MuscleSlug, number>>; }`
    - `exerciseHighlights: WorkoutExerciseHighlight[];`

- [ ] **Step 1: Write failing tests in `src/lib/analytics/__tests__/workout-recap.test.ts`**

Add tests covering:
1. `last7Days` anchors to `session.date` (including when `session.date < referenceDateIso` on a backlogged/reopened workout), sets `trainedDays` equal to distinct `strip.filter(d => d.hasWorkout).length` (even on two-a-days), and aggregates primary (`1.0`) + secondary (`0.5`) working sets across `[strip[0].dateIso, session.date]`.
2. `exerciseHighlights` picks each completed exercise's best working set (skipping warmup-only exercises), marks `hasPr` when that exercise appears in `recap.prs`, and formats weighted (`"85 kg × 8"`), added-BW (`"BW +10 kg × 10"`), assisted (`"BW -15 kg × 8"`), pure BW (`"BW × 12"`), unweighted (`"15 reps"`), and timed-hold (`"60s"`) sets without ever outputting `"0 kg"`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npm test -- src/lib/analytics/__tests__/workout-recap.test.ts`
Expected: FAIL (missing `last7Days` and `exerciseHighlights` on `WorkoutRecapData`).

- [ ] **Step 3: Implement `last7Days` and `exerciseHighlights` in `src/lib/analytics/workout-recap.ts`**

- Anchor `computeLast7DaysStrip(deduped, session.date, referenceDateIso)` to `session.date`.
- Compute `windowStartIso = strip[0]?.dateIso ?? session.date` and aggregate `last7Days.muscleSets` across all `deduped` sessions with `s.date >= windowStartIso && s.date <= session.date`.
- Add helper `formatBestSetLabel(set, ex, sessionBodyweightKg, unit)` handling:
  - Weighted normal/unilateral sets (`w > 0 && reps > 0`): `${formatWeight(w, unit)} × ${reps}` (or for `bodyweight` mode: `added > 0 ? "BW +..." : "BW × reps"`; for `assisted` mode: `assist > 0 ? "BW -..." : "BW × reps"`).
  - Pure timed holds (`durationSec > 0 && !reps`): `${Math.round(durationSec)}s`.
  - Unweighted rep sets (`reps > 0`): `${reps} reps`.
- Rank candidate completed working sets per exercise by `(effectiveWeightKg > 0 ? effectiveWeightKg : -1)` desc, then `reps` desc, then `durationSec` desc; assign `hasPr: bestPrByExercise.has(ex.exerciseId)` after the PR loop completes.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- src/lib/analytics/__tests__/workout-recap.test.ts`
Expected: PASS (all existing + new assertions green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/workout-recap.ts src/lib/analytics/__tests__/workout-recap.test.ts
git commit -m "feat(analytics): add last7Days rhythm and exercise highlights to workout recap"
```

---

### Task 2: Decouple `<BodyMap />` Theme via `surfaceTheme` + Vector-Only Transparent Mode

**Files:**
- Modify: `src/components/muscles/body-map.tsx`
- Modify: `src/app/globals.css`
- Test: `src/components/muscles/__tests__/muscle-widgets.test.tsx`
- Test: `src/app/__tests__/glass-performance.test.ts`

**Interfaces:**
- Produces:
  - `export type BodyMapSurfaceTheme = 'dark' | 'light' | 'transparent';`
  - Optional prop `surfaceTheme?: BodyMapSurfaceTheme;` on `BodyMapProps`.

- [ ] **Step 1: Write failing tests in `src/components/muscles/__tests__/muscle-widgets.test.tsx`**

Add tests asserting:
1. `<BodyMap mode="volume" values={{ chest: 1 }} surfaceTheme="light" />` sets `data-surface-theme="light"` on its root wrapper and uses card-scoped light cobalt (`#3b63e6`) without relying on document `.light`.
2. `<BodyMap mode="volume" values={{ chest: 1 }} surfaceTheme="transparent" />` sets `data-surface-theme="transparent"` and omits the opaque `<image href="/art/body/..." />` element so translucent vector silhouettes show through cleanly.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npm test -- src/components/muscles/__tests__/muscle-widgets.test.tsx src/app/__tests__/glass-performance.test.ts`
Expected: FAIL (`data-surface-theme` missing and `<image>` still rendered on transparent mode).

- [ ] **Step 3: Implement `surfaceTheme` in `src/components/muscles/body-map.tsx` and `src/app/globals.css`**

- In `src/components/muscles/body-map.tsx`:
  - Accept `surfaceTheme?: BodyMapSurfaceTheme` on `BodyMapProps` and pass it into `BodyViewSvg`.
  - When `surfaceTheme` is set, attach `data-surface-theme={surfaceTheme}` on the root element and override `--bm-base-filter`, `--accent-cobalt`, `--bm-base`, `--bm-inert`, and `--bm-stroke` locally on the root `style`:
    - `'dark'`: `--bm-base-filter: brightness(0.56) contrast(1.18) saturate(0.85)`, `--accent-cobalt: #6c8eff`.
    - `'light'`: `--bm-base-filter: brightness(0.90) contrast(1.10)`, `--accent-cobalt: #3b63e6`.
    - `'transparent'`: `--accent-cobalt: #6c8eff`, `--bm-base: rgba(255,255,255,0.20)`, `--bm-inert: rgba(255,255,255,0.12)`, `--bm-stroke: rgba(255,255,255,0.42)`.
  - In `BodyViewSvg`: when `surfaceTheme === 'transparent'`, skip rendering `<image>` and keep the vector silhouette `<g data-body-inert="true">` permanently visible (`opacity-100`) while rendering trained muscle overlays with `mix-blend-mode: normal`.
- In `src/app/globals.css` (keep total LOC `<= 450`):
  - Add 3 concise scoped rules right beside `.bm-muscle-layer`:
    - `[data-surface-theme="dark"] .bm-muscle-layer { mix-blend-mode: color; }`
    - `[data-surface-theme="light"] .bm-muscle-layer { mix-blend-mode: multiply; }`
    - `[data-surface-theme="transparent"] .bm-muscle-layer { mix-blend-mode: normal; }`

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- src/components/muscles/__tests__/muscle-widgets.test.tsx src/app/__tests__/glass-performance.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/muscles/body-map.tsx src/app/globals.css src/components/muscles/__tests__/muscle-widgets.test.tsx
git commit -m "feat(muscles): add surfaceTheme prop to BodyMap for card-scoped and transparent rendering"
```

---

### Task 3: Build Shared Share Deck Primitives (`StreakFlameBadge`, `PeriodDotCalendar`, `ShareDeckShell`)

**Files:**
- Create: `src/components/share/streak-flame-badge.tsx`
- Create: `src/components/share/period-dot-calendar.tsx`
- Create: `src/components/share/share-deck-shell.tsx`
- Test: `src/components/share/__tests__/share-deck-shell.test.tsx`

**Interfaces:**
- Produces:
  - `export type ShareCardTheme = 'dark' | 'light' | 'transparent';` (re-exported or aligned with `ShareCardBackground` in `@/lib/analytics/share-cards`)
  - `export interface ShareDeckSlide { id: string; label: string; render: (theme: ShareCardTheme) => React.ReactNode; }`
  - `export function StreakFlameBadge({ weeks, theme }: { weeks: number; theme: ShareCardTheme })`
  - `export function PeriodDotCalendar({ periodKey, activeDates, theme }: { periodKey: string; activeDates: string[]; theme: ShareCardTheme })`
  - `export function ShareDeckShell(props: { slides: ShareDeckSlide[]; activeIndex: number; onActiveIndexChange: (idx: number) => void; theme: ShareCardTheme; onCycleTheme: () => void; onShare: () => void; onDownloadPng: () => void; onCopyText: () => void; copied: boolean; exporting?: boolean; exportError?: string | null; primaryAction?: React.ReactNode; })`

- [ ] **Step 1: Write failing tests in `src/components/share/__tests__/share-deck-shell.test.tsx`**

Test assertions:
1. `ShareDeckShell` renders all slide panels inside a `snap-x snap-mandatory` track, renders one pagination dot per slide (`aria-selected="true"` on active dot), advances/rewinds via Next/Prev buttons and `ArrowRight`/`ArrowLeft` keyboard events, cycles `Theme` (`Dark`, `Light`, `Transparent`), and invokes `onShare`, `onDownloadPng`, and `onCopyText`.
2. `PeriodDotCalendar` renders exact day counts: `28` day dots for `'2026-02'`, `29` day dots for `'2028-02'` (leap year), `3` month mini-grids (`Oct`, `Nov`, `Dec`) for `'2026-Q4'`, and `12` month mini-grids (`Jan`..`Dec`) for `'2026'`, marking active dates with `data-active="true"`.
3. `StreakFlameBadge` renders the streak number (`30`) and singular/plural `"week"` / `"weeks"` label.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npm test -- src/components/share/__tests__/share-deck-shell.test.tsx`
Expected: FAIL (modules do not exist yet).

- [ ] **Step 3: Implement `StreakFlameBadge`, `PeriodDotCalendar`, and `ShareDeckShell`**

- `src/components/share/streak-flame-badge.tsx`: Clean authored geometric SVG flame (`viewBox="0 0 120 132"`, warm coral-amber silhouette) with bold outlined SVG/HTML centered streak count (`tabular-nums`) and `weeks` / `week` caption underneath.
- `src/components/share/period-dot-calendar.tsx`: Pure UTC calendar grid builder supporting:
  - `YYYY-MM`: 7-col Monday-aligned dot grid with `M T W T F S S` headers and day numbers/dots (`data-active="true"` on trained dates).
  - `YYYY-Qn`: 3-column mini month grids for the quarter's 3 months with Monday-aligned dots.
  - `YYYY`: 3×4 (`grid-cols-3`) 12-month mini dot-calendar matrix (`Jan`..`Dec`) with crisp circular dots matching Image 3 Slide 2.
- `src/components/share/share-deck-shell.tsx`:
  - Outer card frame styled cleanly for `dark` (`bg-[#111216] border-white/10 text-[#FAFAFA]`), `light` (`bg-white border-slate-900/10 text-[#09090B]`), and `transparent` (subtle dark translucent checker preview with dashed white/30 border and white ink).
  - Horizontal scroll-snap viewport (`overflow-x-auto snap-x snap-mandatory`) syncing scroll position to `activeIndex` via debounced `onScroll` (computing nearest slide index by `scrollLeft / clientWidth`), plus desktop chevron prev/next buttons (`hidden sm:inline-flex`), clickable pagination dots, keyboard `ArrowLeft`/`ArrowRight` handler, and compact 4-button action toolbar (`Theme`, `Share`, `Save PNG`, `Copy`).
  - Uses `prefers-reduced-motion` check to pass `behavior: 'auto'` vs `'smooth'` on programmatic `scrollTo`.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- src/components/share/__tests__/share-deck-shell.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/share/streak-flame-badge.tsx src/components/share/period-dot-calendar.tsx src/components/share/share-deck-shell.tsx src/components/share/__tests__/share-deck-shell.test.tsx
git commit -m "feat(share): add ShareDeckShell, StreakFlameBadge, and PeriodDotCalendar primitives"
```

---

### Task 4: Unify 1080×1350 Offline Canvas PNG Renderer + Anatomical BodyMap Compositor

**Files:**
- Modify: `src/lib/analytics/share-cards.ts`
- Test: `src/lib/analytics/__tests__/share-cards.test.ts`

**Interfaces:**
- Consumes: `getBodyBaseArtUrl`, `splitBodyPaths`, `INERT_BODY_PARTS`, `MUSCLES_21`, `MUSCLE_METADATA` from `@/lib/muscles/muscles`; `WorkoutRecapData` from `@/lib/analytics/workout-recap`; `MonthlyReport` from `@/lib/analytics/monthly-report`.
- Produces (exported from `src/lib/analytics/share-cards.ts`):
  - `export type ShareCardBackground = 'dark' | 'light' | 'transparent';`
  - `export type WorkoutRecapSlideId = 'session-muscles' | 'seven-day-rhythm' | 'workout-breakdown' | 'exercise-highlights' | 'personal-records' | 'streak-milestone';`
  - `export type ShareSlideKind = 'period-hero' | 'activity-calendar' | 'longest-streak' | 'muscle-focus' | 'top-exercises' | 'period-prs' | 'overview' | 'muscles' | 'prs' | 'calendar';`
  - `export interface RenderShareCardOptions { background?: ShareCardBackground; transparentBg?: boolean; bodyMapSex?: 'male' | 'female'; }`
  - `export interface RenderWorkoutRecapCardOptions { background?: ShareCardBackground; bodyMapSex?: 'male' | 'female'; isReopened?: boolean; }`
  - `export function formatOrdinal(n: number): string`
  - `export function formatCompactVolume(volumeKg: number, unit: WeightUnit): string`
  - `export function formatDurationHuman(sec: number, minOneMinute?: boolean): string`
  - `export function formatPeriodReviewHeading(periodKey: string, periodLabel: string): string`
  - `export async function renderWorkoutRecapCardPng(slide: WorkoutRecapSlideId, session: WorkoutSession, recap: WorkoutRecapData, unit?: WeightUnit, options?: RenderWorkoutRecapCardOptions): Promise<Blob>`
  - `export async function renderShareCardPng(slide: ShareSlideKind, report: MonthlyReport, unit?: WeightUnit, options?: RenderShareCardOptions): Promise<Blob>`

- [ ] **Step 1: Write failing tests in `src/lib/analytics/__tests__/share-cards.test.ts`**

Test assertions:
1. Pure formatters:
   - `formatOrdinal(1) === '1st'`, `2 -> '2nd'`, `3 -> '3rd'`, `11 -> '11th'`, `12 -> '12th'`, `13 -> '13th'`, `42 -> '42nd'`, `472 -> '472nd'`.
   - `formatCompactVolume(12610, 'kg') === '12,610 kg'` (or formatted cleanly without `k`), `formatCompactVolume(805000, 'kg') === '805k kg'`.
   - `formatDurationHuman(4740, true) === '1h 19m'`, `formatDurationHuman(30, true) === '1m'`, `formatDurationHuman(0, false) === '0m'`.
   - `formatPeriodReviewHeading('2026', 'Year in Review · 2026') === '2026 in Review'` (never double `"in Review"`), `'2026-Q4'` -> `'Q4 2026 in Review'`, `'2026-12'` -> `'December 2026'`.
2. Canvas mock tests across ALL 6 `WorkoutRecapSlideId` values and ALL 6 `ShareSlideKind` values (plus legacy `'overview' | 'muscles' | 'prs' | 'calendar'` aliases) in Dark, Light, and Transparent modes:
   - Succeeds cleanly returning a PNG `Blob` without hanging on `Image` load (falls back to vector silhouettes cleanly in jsdom).
   - Every `ctx.fillText` call passes a positive finite `maxWidth` (4th arg).
   - Never prints `"compact cars"`, `"blue whales"`, or `"grand pianos"`.
   - Works when `ctx.roundRect` is undefined (Safari `<15.4` fallback via `quadraticCurveTo`/`arcTo`).
   - Transparent mode skips opaque background `fillRect` and skips `.webp` image loading.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npm test -- src/lib/analytics/__tests__/share-cards.test.ts`
Expected: FAIL (missing new exports & `renderWorkoutRecapCardPng`).

- [ ] **Step 3: Implement unified `1080×1350` Canvas renderer in `src/lib/analytics/share-cards.ts`**

- Implement `formatOrdinal`, `formatCompactVolume`, `formatDurationHuman`, `formatPeriodReviewHeading`, safe `drawRoundedRect` (never calling `ctx.roundRect`), and `drawBrandFooter` (`oL` cobalt badge + `openLyft` left, date/period right).
- Implement `drawBodyMapOnCanvas(ctx, rect, sex, normalizedValues, theme)`:
  - Calls `await splitBodyPaths()` to obtain `front` and `back` `SplitBodyView` paths.
  - On `'dark'` or `'light'`, attempts `loadLocalImage(getBodyBaseArtUrl(sex, side), 800)` into an offscreen canvas with tonal filter, then composites muscle `Path2D` fills (`rgba(108,142,255, alpha)` on dark / `rgba(59,99,230, alpha)` on light) using `globalCompositeOperation = theme === 'light' ? 'multiply' : 'color'` (falling back to clean vector silhouette paths when `Image` is unavailable or times out in jsdom/offline).
  - On `'transparent'`, skips image loading entirely and draws translucent vector `Path2D` silhouettes (`rgba(255,255,255,0.20)` fill, `rgba(255,255,255,0.42)` stroke) + bright cobalt trained muscle fills.
- Implement `drawFlameBadgeOnCanvas(ctx, cx, cy, weeks, theme)` drawing the clean sculpted flame emblem + bold outlined streak number.
- Implement `drawPeriodDotCalendarOnCanvas(ctx, rect, periodKey, activeDates, theme)` drawing the exact 12-month 3×4 grid (Year), 3-month grid (Quarter), or 7-col grid (Month).
- Implement all 6 post-workout slide drawers inside `renderWorkoutRecapCardPng` and all 6 period slide drawers inside `renderShareCardPng` (mapping legacy aliases `'overview' -> 'period-hero'`, `'muscles' -> 'muscle-focus'`, `'prs' -> 'period-prs'`, `'calendar' -> 'activity-calendar'`).
- Ensure every `ctx.fillText(...)` passes a finite positive `maxWidth`.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- src/lib/analytics/__tests__/share-cards.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/share-cards.ts src/lib/analytics/__tests__/share-cards.test.ts
git commit -m "feat(share): unify 1080x1350 offline Canvas PNG renderer with BodyMap compositing"
```

---

### Task 5: Redesign `WorkoutRecapSheet` as Card-First Swipeable Deck (Deck 1)

**Files:**
- Modify: `src/components/workout/workout-recap-sheet.tsx`
- Test: `src/components/workout/__tests__/workout-recap-sheet.test.tsx`

**Interfaces:**
- Consumes: `ShareDeckShell`, `StreakFlameBadge` from `@/components/share/*`; `BodyMap` (`surfaceTheme`) from `@/components/muscles/body-map`; `renderWorkoutRecapCardPng`, `formatOrdinal`, `formatCompactVolume`, `formatDurationHuman`, `WorkoutRecapSlideId`, `ShareCardBackground` from `@/lib/analytics/share-cards`.
- Preserves existing `WorkoutRecapSheetProps` (`open`, `session`, `recap`, `unit`, `bodyMapSex`, `isReopened`, `onDone`) so `WorkoutStage` needs zero breaking changes.

- [ ] **Step 1: Update & add failing tests in `src/components/workout/__tests__/workout-recap-sheet.test.tsx`**

Test assertions:
1. Renders centered celebration header (`"Nice work!"` + `"This is your 42nd workout"` on normal finish; `"Milestone #50!"` on milestone hit; `"Workout updated"` on `isReopened`).
2. Renders all 6 slides when `prs.length > 0` (`Session Muscles`, `7-Day Consistency`, `Workout Breakdown`, `Top Sets`, `Personal Records`, `Streak & Milestone`), including `BodyMap`, 7-day strip checkmarks + `"You trained N days in the last 7 days"`, exercise highlights with PR star, itemized PRs, and flame streak badge.
3. Omits the `Personal Records` slide cleanly when `prs.length === 0` (renders 5 dots instead of 6, no `"New Personal Record"` slide).
4. Cycles Dark / Light / Transparent theme, calls `renderWorkoutRecapCardPng` for the active slide on `Save PNG` / `Share`, copies text on `Copy`, invokes `onDone` on `Done` & `Close`, and keeps `.modal-viewport-sheet` scrollable (`overflow-y-auto overscroll-contain`) on short viewports.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npm test -- src/components/workout/__tests__/workout-recap-sheet.test.tsx`
Expected: FAIL (old stacked layout still in place).

- [ ] **Step 3: Implement card-first swipeable `WorkoutRecapSheet` in `src/components/workout/workout-recap-sheet.tsx`**

- Build the ordered `slides: ShareDeckSlide[]` via `useMemo` (omitting `exercise-highlights` only if `recap.exerciseHighlights.length === 0`, and omitting `personal-records` whenever `recap.prs.length === 0`).
- Reset `activeIndex` to `0`, `copied` to `false`, and `exportError` to `null` when closed or when `session.id` changes.
- Render compact centered celebration header + `X` button, `<ShareDeckShell ... />` with `primaryAction` = full-width `Done` button.
- Wire `Share` (native `navigator.share({ files })` with download fallback), `Save PNG` (`renderWorkoutRecapCardPng(activeSlide.id, session, recap, unit, { background: theme, bodyMapSex, isReopened })`), and `Copy` (clean plain-text summary).
- Keep `modal-viewport-sheet w-full sm:max-w-md max-h-[92dvh] rounded-t-2xl sm:rounded-xl p-4 sm:p-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-5 overflow-y-auto overscroll-contain` so it fits on a single `390×844` screen without scrolling AND still scrolls cleanly on tiny landscape viewports.

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- src/components/workout/__tests__/workout-recap-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/workout-recap-sheet.tsx src/components/workout/__tests__/workout-recap-sheet.test.tsx
git commit -m "feat(workout): redesign WorkoutRecapSheet into Hevy-style swipeable share card deck"
```

---

### Task 6: Upgrade Stats `ShareCardCarousel` to 6-Slide Period & Year-in-Review Deck (Deck 2)

**Files:**
- Modify: `src/components/stats/share-card-carousel.tsx`
- Modify: `src/components/stats/monthly-report-view.tsx`
- Test: `src/components/stats/__tests__/monthly-report-view.test.tsx`

**Interfaces:**
- Consumes: `ShareDeckShell`, `StreakFlameBadge`, `PeriodDotCalendar` from `@/components/share/*`; `BodyMap` (`surfaceTheme`) from `@/components/muscles/body-map`; `renderShareCardPng`, `formatCompactVolume`, `formatDurationHuman`, `formatPeriodReviewHeading` from `@/lib/analytics/share-cards`.
- Produces:
  - Updated `ShareCardCarouselProps`: `{ open: boolean; report: MonthlyReport; unit: WeightUnit; bodyMapSex?: 'male' | 'female'; onClose: () => void; }`

- [ ] **Step 1: Update & add failing tests in `src/components/stats/__tests__/monthly-report-view.test.tsx`**

Update the existing `ShareCardCarousel` test block to verify:
1. Renders all 6 review slides (`Period Hero`, `Activity Calendar`, `Longest Streak`, `Muscle Map & Focus`, `Top Exercises`, `Personal Records`) with pagination dots and Dark/Light/Transparent theme cycling.
2. Slide 2 (`Activity Calendar`) renders exact 28 days for Feb 2026 (`YYYY-MM`), 3 mini month grids for Quarter (`YYYY-Q4`), and 12 mini month grids (`Jan`..`Dec`) for Year (`YYYY`).
3. Slide 1 (`Period Hero`) renders normalized `"2026 in Review"` (no duplicate `"in Review"`), compact volume, and zero gimmicky volume metaphors.
4. Slide 3 (`Longest Streak`) renders `StreakFlameBadge` with `report.longestWeeklyStreak`; Slide 4 renders `<BodyMap surfaceTheme={...} />`; Slide 6 renders accessible dark-amber `#926706` / `#9A6B00` PR accents on Light theme.
5. Clicking `Save PNG` / `Share` / `Copy` triggers export/copy cleanly.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `npm test -- src/components/stats/__tests__/monthly-report-view.test.tsx`
Expected: FAIL (old 3-slide carousel still in place).

- [ ] **Step 3: Upgrade `src/components/stats/share-card-carousel.tsx` & wire `bodyMapSex` in `src/components/stats/monthly-report-view.tsx`**

- Pass `bodyMapSex={bodyMapSex}` from `MonthlyReportView` into `<ShareCardCarousel />`.
- Rebuild `ShareCardCarousel` on top of `<ShareDeckShell />` with all 6 slides:
  1. `period-hero`: Subtle SVG diagonal accent stripes, `formatPeriodReviewHeading(...)`, giant hero `report.workoutCount` + `"Workouts"`, bold 2-col `Duration` + `Volume` (`formatCompactVolume`), subtle delta chip when available.
  2. `activity-calendar`: Hero workout count + `"Workouts this year/quarter/month"` + `{activeDates.length} active day(s)` + `<PeriodDotCalendar />`.
  3. `longest-streak`: `"Your Longest Streak"`, `<StreakFlameBadge weeks={report.longestWeeklyStreak} theme={theme} />`, subtitle + active days & working sets line.
  4. `muscle-focus`: `"Muscles Trained"`, `<BodyMap mode="volume" size="compact" sex={bodyMapSex} surfaceTheme={theme} values={normalizedMuscleMap} />`, top 4 muscle hairline bars.
  5. `top-exercises`: `"Most Trained Lifts"`, top 5 exercises from `report.topExercises` with rank, sessions, sets, and volume (or calm empty state).
  6. `period-prs`: `"Personal Records (${report.prs.length})"`, up to 5 itemized PR rows with semantic `1RM` / `VOL` / `RM` badges and WCAG-AA light-mode dark-amber text `#9A6B00` / `#926706` (or calm empty state).
- Wire `Share` (Web Share API with download fallback), `Save PNG` (`renderShareCardPng(activeSlide.id, report, unit, { background: theme, bodyMapSex })`), and `Copy` (clean plain-text period summary).

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- src/components/stats/__tests__/monthly-report-view.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/stats/share-card-carousel.tsx src/components/stats/monthly-report-view.tsx src/components/stats/__tests__/monthly-report-view.test.tsx
git commit -m "feat(stats): upgrade ShareCardCarousel to 6-slide period and year-in-review deck"
```

---

### Task 7: Full Verification & Multi-Viewport Visual QA

**Files:**
- No code changes unless visual/test audit discovers defects.

- [ ] **Step 1: Run full typecheck, lint, test suite, and production build**

```powershell
npx.cmd tsc --noEmit; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run lint; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build
```
Expected: `0` TypeScript errors, `0` ESLint errors/warnings, all Vitest suites passing, production build succeeding.

- [ ] **Step 2: Live multi-viewport browser visual check (`390×844` mobile + `360×800` narrow mobile + `1280×800` desktop, Dark & Light & Transparent)**

- Start `npm run start -- -p 3005`, inspect:
  1. Post-workout `WorkoutRecapSheet`: swipe/click through all slides, cycle Dark → Light → Transparent, verify `BodyMap` parity across themes, verify single-viewport fit on `390×844` with `0` clipping and `0` console/HTTP errors.
  2. Stats `ShareCardCarousel` (Month, Quarter, and Year): inspect Period Hero, 12-month mini dot-calendar, Streak Flame, Muscle Map, Top Exercises, and PR slides across Dark, Light, and Transparent themes with `0` console/HTTP errors and `0px` horizontal overflow.
- Stop the local server daemon cleanly afterward.
