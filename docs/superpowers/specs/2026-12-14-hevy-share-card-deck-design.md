# Hevy-Style Workout Recap & Period Review Share Card Deck — Design Spec

**Date:** 2026-12-14
**Status:** Draft (Pending User Approval)
**Scope:** Post-Workout Recap (`WorkoutRecapSheet`) + Stats Period/Yearly Review (`ShareCardCarousel`) + Unified Offline 1080×1350 PNG Renderer

---

## 1. Intent & Why

Today, openLyft has two disconnected sharing surfaces:
1. **`WorkoutRecapSheet` (`src/components/workout/workout-recap-sheet.tsx`)** stacks four separate bordered boxes vertically (streak/milestone, KPI strip, BodyMap, and a tiny hidden text-only share preview at the bottom). Its canvas PNG export draws plain text boxes with no anatomy map or 7-day rhythm.
2. **`ShareCardCarousel` (`src/components/stats/share-card-carousel.tsx`)** in `/stats` uses an older 3-tab Liquid Glass card without swipe navigation, pagination dots, 12-month dot calendars, sculpted streak badges, or an anatomical BodyMap slide, and its PNG renderer still prints gimmicky copy (`report.volumeComparison`, e.g. `"≈ 6.2 compact cars"`).

The goal is to unify both surfaces into a **gallery-grade, Hevy-inspired swipeable share-card deck** grounded in openLyft's Obsidian Precision visual language:
- Every slide is designed as a standalone, share-ready visual artifact with generous breathing room, crisp typography, and real lifting signal (no gimmicks or social bloat).
- What the lifter sees on the active slide is **1:1** what downloads or shares as a high-resolution `1080×1350` PNG—including the actual front/back anatomical `BodyMap`, 7-day check strip, 12-month mini dot-calendar matrix, and sculpted flame streak badge—rendered 100% offline.
- The entire modal fits cleanly on a single mobile viewport (`390×844` / `360×800`) without cluttered box-in-box scrolling.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Replace the stacked post-workout `WorkoutRecapSheet` layout with a card-first swipeable deck (5–6 focused slides) under a calm celebration header and above a compact 1-row share toolbar + `Done` CTA.
- Upgrade Stats' `ShareCardCarousel` to the exact same `ShareDeckShell` and theme system with 6 Period/Year-in-Review slides (including 12-month mini dot-calendars for Year, 3-month dot grids for Quarter, 7-column dot grid for Month, and a sculpted Streak Flame slide).
- Unify both PNG exporters onto a single offline HTML5 Canvas (`1080×1350`) renderer supporting **Dark**, **Light**, and **Transparent** themes and true vector+base-art `BodyMap` compositing.
- Support touch horizontal swipe (`scroll-snap-type: x mandatory`), clickable pagination dots, desktop prev/next arrows, and keyboard `ArrowLeft`/`ArrowRight` navigation.
- Preserve full accessibility (`useDialogA11y`, `prefers-reduced-motion`, WCAG AA contrast in Dark & Light themes, `tabular-nums`, `>=44px` coarse touch targets).

### Non-Goals
- No social network features, user handles (`@username`), profile photo uploads, deep workout URL links, or Instagram Stories deep-link schemes (openLyft is offline-first and privacy-first; native Web Share API `navigator.share({ files })` handles sharing to any installed app on iOS/Android).
- No third-party DOM-to-image libraries (`html2canvas`, `dom-to-image`, `html-to-image`) that break on Tailwind v4 `color-mix()` / `oklch` or add bundle weight.
- No changes to the Finish Date/Time Phase 1 sheet (`FinishSheet`), database schema, or cloud sync schema.

### Anti-Goals (Failure Conditions)
- No gimmicky volume metaphors (`compact cars`, `blue whales`, `grand pianos`) anywhere in live previews or PNG exports.
- No nested bordered cards inside cards, no rainbow gradients, and no clipped action buttons on `360×800` or `390×844` mobile viewports.
- No empty/broken "0 PRs" celebration slide in the post-workout deck (PR slide is conditionally omitted when `recap.prs.length === 0`).
- No Canvas CORS tainting or unhandled promise rejections when offline or running in jsdom tests.

---

## 3. Approaches Considered

### Approach A — Card-First Swipeable Deck + Unified 1:1 Canvas Exporter *(Selected)*
- Extracts a shared `ShareDeckShell` component (scroll-snap track, active slide sync, pagination dots, desktop arrows, keyboard nav, compact toolbar: `Theme`, `Share`, `Save PNG`, `Copy Text`).
- Replaces `WorkoutRecapSheet`'s stacked boxes with a 5–6 slide post-workout deck directly inside the modal.
- Upgrades `ShareCardCarousel` in `/stats` to use the same `ShareDeckShell` with 6 Month/Quarter/Year review slides.
- Consolidates both PNG renderers into `src/lib/analytics/share-cards.ts` with shared theme tokens, typography helpers, and offline `BodyMap` canvas compositing.
- **Trade-off:** Replaces the vertical stacked post-workout layout with swiping between focused slides, so every slide stays uncluttered and mobile-viewport-safe.

### Approach B — Keep Stacked Recap + Launch Swipeable Deck on "Share Card" Tap
- Keeps the stacked multi-box `WorkoutRecapSheet` as default and launches a nested share modal only on tap.
- **Rejected:** Preserves the cluttered stacked UI the user explicitly wants replaced and forces an extra tap + nested modal to view the redesigned cards.

---

## 4. Product & Visual Design

### 4.1 Card Visual System (3 Themes)
All slides across both decks render inside a consistent portrait-ish stage (`aspect-[4/5]` capped cleanly to fit mobile viewport height, e.g. `max-h-[430px] sm:max-h-[470px]` with `w-full max-w-[356px] mx-auto`) exporting to `1080×1350` (`4:5`):

| Token | Dark (Default) | Light | Transparent (Sticker) |
| :--- | :--- | :--- | :--- |
| Canvas / Outer Frame | `#111216` card on `#09090b` bg | `#FFFFFF` card on `#F6F7F9` bg | Transparent (`rgba(0,0,0,0)`) in PNG; subtle checkered dark preview frame in UI |
| Border | `rgba(255,255,255,0.09)` | `rgba(15,23,42,0.10)` | Dashed `rgba(255,255,255,0.28)` in preview only (omitted in PNG) |
| Primary Ink | `#FAFAFA` | `#09090B` | `#FFFFFF` (with subtle dark text-shadow legibility halo in PNG) |
| Muted Ink | `#8B909A` | `#525C6B` | `rgba(255,255,255,0.78)` |
| Brand Accent (Cobalt) | `#6C8EFF` | `#3B63E6` | `#6C8EFF` |
| PR / Medal Accent (Amber) | `#E8C547` | `#9A6B00` | `#E8C547` |
| Streak Flame Accent | `#E56B4E` / `#F59E0B` | `#D45338` / `#C59610` | `#E56B4E` / `#F59E0B` |
| Sub-surface / Pill | `rgba(255,255,255,0.06)` | `#F1F5F9` | `rgba(9,9,11,0.45)` |
| Brand Footer | `oL` monogram + `openLyft` left, session date or period label right | same | same |

### 4.2 Deck 1: Post-Workout Recap (`WorkoutRecapSheet`)
- **Top Header (compact, centered, above deck):**
  - Reopened edit (`isReopened === true`): Title `"Workout updated"`, subtitle `"{session.name} · {session.date}"`.
  - Milestone hit (`recap.isMilestoneHit === true`): Title `"Milestone #{recap.workoutNumber}!"` with subtle amber trophy badge, subtitle `"{session.name} · {session.date}"`.
  - Normal finish: Title `"Nice work!"`, subtitle `"This is your {ordinal(workoutNumber)} workout"` (e.g., `"This is your 42nd workout"`).
  - Compact `X` close button in the top-right corner.
- **Slides (ordered for immediate post-workout reward):**
  1. **`session-muscles` (Session Muscles & Summary)** *(always shown; default Slide 1)*
     - Session name centered at top.
     - Front + Back anatomical `BodyMap` (`mode="volume"`, `size="compact"`, matching user's `bodyMapSex`) highlighting muscles trained in this session.
     - Clean 3-column typographic footer row inside card: `Duration` (`1h 19m` / `45m`), `Volume` (`12,610 kg` or `12.6k kg` for >=100k), `Sets` (`14`).
  2. **`seven-day-rhythm` (7-Day Consistency)** *(always shown)*
     - Front + Back `BodyMap` showing cumulative muscles trained across the session's trailing 7-day window (`[session.date - 6d, session.date]`).
     - Pill-framed `7-day strip` showing weekday initials (`W T F S S M T` matching the trailing 7 days) with filled cobalt circular checkmarks on trained days and quiet dots on rest/off days.
     - Single sentence underneath: `"You trained {N} {N === 1 ? 'day' : 'days'} in the last 7 days"` (distinct trained days in the strip, always matching the exact checkmark count above it).
  3. **`workout-breakdown` (Workout Breakdown)** *(always shown)*
     - Session name top-left.
     - Bold editorial 2×2 stat grid (open whitespace, zero nested boxes — matching Image 4 Slide 3):
       - `Duration` (e.g. `1h 19m`)
       - `Volume` (e.g. `12,610 kg`)
       - `Exercises` (e.g. `7`)
       - `Records` (e.g. `2` + inline gold medal icon when `> 0`, or `0`)
     - Subtle metadata line underneath: `"{workingSets} working sets · {totalReps} total reps"`.
  4. **`exercise-highlights` (Workout Log / Top Lifts)** *(shown when `recap.exerciseHighlights.length > 0`)*
     - Header: Session name + `"Top Sets"`.
     - Up to **6** clean rows: Exercise name (truncated cleanly), working set count (`3 sets`), best set readout (`85 kg × 8`, or bodyweight/assisted formatted cleanly e.g. `BW +10 kg × 10` / `12 reps` / `60s`), and an inline amber star icon if that exercise logged a PR in this session.
     - If more than 6 exercises were logged: quiet `"+N more exercises"` footer note.
  5. **`personal-records` (Personal Records)** *(conditional: shown ONLY when `recap.prs.length > 0`)*
     - Header: Amber trophy emblem + `"{N} New Personal {N === 1 ? 'Record' : 'Records'}"`.
     - Up to **5** itemized PR rows with exercise name, best set (`85 kg × 8`), and amber delta pill (`+5 kg e1RM`, `+2.5 kg weight`, etc.); `"+N more PRs"` if > 5.
  6. **`streak-milestone` (Streak & Milestone)** *(always shown)*
     - Centered sculpted SVG Flame emblem with bold outlined weekly streak number (`4`) and `"weeks"` label (matching Image 3 Slide 3), plus `"{thisWeekDays}/{weeklyGoalDays} this week"` status pill.
     - Milestone progress footer (omitted when `isReopened`): progress bar + `"Workout #{workoutNumber} · {remaining} to #{nextMilestone}"` (or `"Milestone #{workoutNumber} reached · Next: #{nextMilestone}"`).

- **Bottom Controls:**
  - Centered pagination dots (`role="tablist"` / slide indicator buttons) + subtle prev/next chevron arrows on `sm+` / desktop.
  - Compact single-row action bar:
    1. `Theme` (cycles `Dark → Light → Transparent` with live label + color swatch)
    2. `Share` (native `navigator.share({ files })`, falls back cleanly to PNG download if Web Share with files is unsupported)
    3. `Save PNG` (direct download of the currently active slide at `1080×1350`)
    4. `Copy` (copies plain-text workout summary, flips to `Copied` with emerald checkmark for 1.8s)
  - Full-width primary `Done` button (`onDone`).

### 4.3 Deck 2: Stats Period & Year-in-Review (`ShareCardCarousel`)
Accessible from `MonthlyReportView` (`Share Report` button) for **Month**, **Quarter**, and **Year** periods:
- **Top Header:** Title `"Share {periodTitle}"` (e.g. `"2026 in Review"`, `"Q4 2026 in Review"`, `"December 2026"`), compact `X` close button.
- **Slides (6 slides):**
  1. **`period-hero` (Period Hero)**
     - Subtle diagonal geometric accent bars in background (low-opacity `#6C8EFF`/border tint, echoing Image 3 Slide 1 without clutter).
     - Top caption: normalized review heading via `formatPeriodReviewHeading(report.periodKey, report.periodLabel)` (e.g. `"2026 in Review"` for `YYYY`, `"Q4 2026 in Review"` for `YYYY-Qn`, `"December 2026"` for `YYYY-MM`—never double-appending `"in Review"` since `report.periodLabel` already contains `"Year in Review · YYYY"` for Year reports).
     - Giant centered hero number: `{report.workoutCount}` + `"Workouts"`.
     - Bold 2-column typographic footer row: `Duration` (`87h` / `45m`) + `Volume` (compact `805k kg` when >= 100,000, exact `12,610 kg` otherwise), plus clean period-over-period delta chips when prior-period data exists (`+12% vs prev`).
  2. **`activity-calendar` (Activity Calendar)**
     - Top hero count: `{report.workoutCount}` + `"Workouts this {year|quarter|month}"` (plus `{activeDates.length} active days` subtitle).
     - **Year (`YYYY`):** Crisp **3×4 grid of 12 mini month dot-calendars** (`Jan`–`Dec`), each Monday-aligned with circular dots (`bg-cobalt` for trained days, muted dot for untracked days — exact Image 3 Slide 2 layout!).
     - **Quarter (`YYYY-Qn`):** **3-column mini month dot-calendar** for the 3 months in the quarter, with slightly larger crisp dots and active day count per month.
     - **Month (`YYYY-MM`):** Clean **7-column dot-calendar** with `M T W T F S S` weekday headers and numbered/circled cobalt active days.
  3. **`longest-streak` (Longest Streak)**
     - Header: `"Your Longest Streak"`.
     - Centered sculpted Flame emblem with bold outlined number (`{report.longestWeeklyStreak}`) + `"weeks"` (singular `"week"` when `=== 1`).
     - Subtitle: `"was your longest streak {in this period}"` + clean supporting stat line (`"{activeDates.length} active days · {totalWorkingSets} working sets"`).
  4. **`muscle-focus` (Muscle Map & Top Focus)**
     - Header: `"Muscles Trained"`.
     - Highlighted Front + Back anatomical `BodyMap` (`mode="volume"`, `bodyMapSex`).
     - Top 4 trained muscle groups rendered as compact hairline proportion bars (`Chest · 48 sets`, etc.).
  5. **`top-exercises` (Top Exercises)**
     - Header: `"Most Trained Lifts"`.
     - Top 5 exercises from `report.topExercises`: rank (`1–5`), exercise name, `"{sessions} sessions · {sets} sets"`, and compact volume readout. Calm empty message if `topExercises.length === 0`.
  6. **`period-prs` (Personal Records)**
     - Header: `"Personal Records ({report.prs.length})"`.
     - Up to 5 itemized PR rows with circular `1RM` / `VOL` / `RM` semantic badges, exercise name, and PR detail; calm empty state when 0 PRs.
- **Bottom Controls:** Identical pagination dots + `Theme` / `Share` / `Save PNG` / `Copy` toolbar (no extra `Done` button needed since `X` and scrim dismiss handle closing).

---

## 5. Data & Architecture Decisions

### 5.1 Data Enrichment (Pure, Zero Extra DB Queries)
1. **`src/lib/analytics/workout-recap.ts` (`WorkoutRecapData`):**
   Extend `WorkoutRecapData` cleanly with two additive fields (keeping all existing fields backward-compatible):
   - `last7Days: { trainedDays: number; strip: SevenDayStripItem[]; muscleSets: Partial<Record<MuscleSlug, number>> }`
     - Computed via existing `computeLast7DaysStrip(deduped, session.date, referenceDateIso)` from `src/lib/muscles/distribution.ts` (`SevenDayStripItem` has `dateIso`, `dayLetter`, `hasWorkout`, `isToday`), always anchored to `session.date` so both today's workouts and backlogged/reopened past workouts include themselves in their trailing 7-day window `[session.date - 6d, session.date]`.
     - `trainedDays` = number of items in `strip` with `hasWorkout === true` (`0..7`), matching the checkmarks 1:1.
     - `muscleSets` = primary (`+1.0`) + secondary (`+0.5`) working sets aggregated across sessions in `[strip[0].dateIso, session.date]`.
   - `exerciseHighlights: Array<{ exerciseId: string; exerciseName: string; workingSets: number; bestSetLabel: string; hasPr: boolean }>`
     - Built directly during the existing session-exercise loop in `buildWorkoutRecap()`, selecting the highest-load (effective weight, breaking ties by reps; or highest reps/duration for unweighted/timed sets) completed working set per exercise, formatted with unit + bodyweight/assisted notation (`+10 kg`, `-15 kg`, `BW`, `60s`), and marking `hasPr = bestPrByExercise.has(ex.exerciseId)`.
2. **`src/components/stats/share-card-carousel.tsx` (`ShareCardCarouselProps`):**
   - Add optional `bodyMapSex?: 'male' | 'female'` (default `'male'`), passed from `MonthlyReportView` (`bodyMapSex={bodyMapSex}`).
3. **`src/components/muscles/body-map.tsx` & `src/app/globals.css` (Theme-Decoupled `BodyMap`):**
   - Add optional `surfaceTheme?: 'dark' | 'light' | 'transparent'` prop on `<BodyMap />` (`data-surface-theme` attribute) so share cards decouple from the app's global theme (a Light card inside Dark Mode or Dark card inside Light Mode renders with the exact card-scoped brightness filter, cobalt token, and `mix-blend-mode`).
   - On `surfaceTheme="transparent"`, omit the opaque `.webp` base slab and render clean **translucent vector-only SVG muscle silhouettes** (`rgba(255,255,255,0.20)` fill, `rgba(255,255,255,0.38)` stroke, bright `#6C8EFF` trained fills) so sticker exports float cleanly over user photos with 1:1 live-to-PNG parity.

### 5.2 Shared Carousel Primitive (`src/components/share/share-deck-shell.tsx`)
- Horizontal CSS scroll-snap container (`flex overflow-x-auto snap-x snap-mandatory scrollbar-none`) so mobile users get native 60fps momentum swipe with zero gesture-library overhead.
- `IntersectionObserver` / debounced scroll index tracking syncs active slide index to pagination dots and export state; clicking a dot or pressing `ArrowLeft`/`ArrowRight` or clicking desktop `<` / `>` chevrons calls `scrollTo` smoothly (`behavior: 'auto'` under `prefers-reduced-motion`).
- Renders compact action bar (`Theme`, `Share`, `Save PNG`, `Copy`) + optional error alert + optional primary footer slot (`Done`).

### 5.3 Offline 1:1 Canvas PNG Renderer (`src/lib/analytics/share-cards.ts`)
- Unified exports:
  - `renderWorkoutRecapCardPng(slideId, session, recap, unit, options?: RenderWorkoutRecapCardOptions)` -> `Promise<Blob>` (options include `background`, `bodyMapSex`, `isReopened`)
  - `renderShareCardPng(slideId, report, unit, options?: RenderShareCardOptions)` -> `Promise<Blob>` (options include `background`, `transparentBg`, `bodyMapSex`; supports all 6 new period slide IDs while mapping legacy `'overview' | 'muscles' | 'prs' | 'calendar'` aliases cleanly so existing callers/tests remain compatible)
- **Anatomical `BodyMap` Canvas Compositor (`drawBodyMapOnCanvas`):**
  - Uses existing `getBodyBaseArtUrl(sex, 'front' | 'back')` (local same-origin `/art/body/{sex}-{side}.webp`) + `splitBodyPaths()` (0-arg function returning `{ front, back }` pure vector SVG path strings).
  - On **Dark** and **Light** themes: loads base `.webp` art into an offscreen `HTMLImageElement` (with `<=800ms` timeout and graceful vector-silhouette fallback if offline image load fails or in jsdom), composites onto an isolated offscreen canvas with theme-matched tonal adjustment + `Path2D` muscle fills shaded with cobalt intensity (`35%–92%` alpha), side-by-side (`Front` + `Back`) inside the target rect.
  - On **Transparent** theme: draws crisp **translucent vector-only `Path2D` silhouettes** (no opaque `.webp` background slab) matching `<BodyMap surfaceTheme="transparent" />` 1:1.
  - Every `fillText` call passes an explicit finite `maxWidth` (4th argument) and uses a `drawRoundedRect` helper with safe arc fallback (Safari `<15.4` compatible).
- **Compact Formatting Utilities:**
  - `formatOrdinal(n)` (`1st`, `2nd`, `3rd`, `11th`, `12th`, `13th`, `42nd`, `472nd`).
  - `formatCompactVolume(kg, unit)`: displays exact rounded weight below `100,000` (e.g. `12,610 kg` or `8,420 lb`) and compact `k` notation at `>= 100,000` (e.g. `805k kg`) so big yearly totals never overflow card columns.
  - `formatDurationHuman(sec)`: `1h 19m`, `45m`, `87h` (never `0m` for completed workouts — minimum `1m` for single workouts, `0m` allowed for empty periods).

### 5.4 Component & File Map
- Modify: `src/lib/analytics/workout-recap.ts` (add `last7Days` and `exerciseHighlights`, pure helper tests).
- Modify: `src/components/muscles/body-map.tsx` & `src/app/globals.css` (add `surfaceTheme?: 'dark' | 'light' | 'transparent'` prop so share-card BodyMaps decouple cleanly from global app theme and support vector-only transparent stickers; keep `globals.css <= 450` lines).
- Create: `src/components/share/share-deck-shell.tsx` (reusable swipeable card deck + dots + arrows + Theme/Share/Save/Copy toolbar).
- Create: `src/components/share/streak-flame-badge.tsx` (clean authored SVG flame badge with bold outlined streak number, used in both live cards).
- Create: `src/components/share/period-dot-calendar.tsx` (Month / Quarter / 12-Month Year mini dot-calendar matrix for live preview).
- Modify: `src/lib/analytics/share-cards.ts` (unified 1080×1350 Canvas renderer for both Post-Workout slides and Stats Period/Year slides + `drawBodyMapOnCanvas` + formatting helpers).
- Modify: `src/components/workout/workout-recap-sheet.tsx` (card-first 5–6 slide deck using `ShareDeckShell` + `renderWorkoutRecapCardPng`).
- Modify: `src/components/stats/share-card-carousel.tsx` (6-slide review deck using `ShareDeckShell` + `renderShareCardPng`).
- Modify: `src/components/stats/monthly-report-view.tsx` (pass `bodyMapSex={bodyMapSex}` to `ShareCardCarousel`).

---

## 6. Left to the Builder

- Exact SVG path coordinates for the sculpted Flame badge and subtle diagonal geometric accent lines (must match Obsidian Precision's clean geometric craft, crisp in Dark, Light, and Transparent).
- Exact Tailwind spacing/font scale tuning inside each `aspect-[4/5]` slide so mobile (`360×800`, `390×844`) fits Header + Card + Dots + Action Bar + `Done` inside `90dvh` cleanly without clipping.
- Exact `canvas` font fallback stack (`Geist, Inter, system-ui, -apple-system, sans-serif`) and `Image` load timeout guard (`<= 800ms`) so offline/test PNG export never hangs.
- Updating unit tests (`workout-recap.test.ts`, `workout-recap-sheet.test.tsx`, `monthly-report-view.test.tsx`, plus new `share-cards.test.ts` / `share-deck-shell.test.tsx`) to verify all slides, conditional PR slide omission, dot-calendar counts, canvas `maxWidth` bounds, and swipe/dot/keyboard navigation.
