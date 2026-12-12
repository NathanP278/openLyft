# Design: Hevy-Inspired Body Heatmap & Muscle Distribution Overhaul

**Date:** 2026-12-12  
**Status:** Approved  
**Scope:** Project 2 of 4 (Per-exercise history, Body heatmap upgrade, Cross-app import compatibility, Hevy parity overhaul)  
**Depends on:** Project 1 (`docs/superpowers/specs/2026-12-12-exercise-history-design.md` — 3-tab `ExerciseDetailSheet` with `About` tab)

## Intent & Why

OpenLyft's current body heatmap (`src/components/muscles/body-map.tsx`) looks cramped, flat, and unevenly proportioned:
- Front and back figures are squeezed side-by-side into narrow `w-32`–`w-52` sideboxes across Home, Stats, Routine Editor, and Exercise Detail, shrinking each figure to ~60–100px wide.
- Male (`727×1280`) and female (`650×1450`) viewBoxes in `src/lib/muscles/body-paths.ts` have mismatched aspect ratios and extra whitespace.
- Muscles render as disconnected flat polygons with thin `0.75px` strokes and no unified anatomical body form or depth.

This overhaul brings the visual clarity, generous framing, and live workout feedback of Hevy's body graph and Muscle Distribution screens to OpenLyft—while preserving OpenLyft's 21-muscle granularity, male/female views, and `volume` / `recovery` / `untrained` modes.

## Goals, Non-Goals, and Anti-Goals

### Goals
- **Sculpted anatomical figure (Approach A):** Pair cleanly proportioned grayscale anatomical base illustrations (male/female × front/back) with 1:1-aligned SVG muscle tint overlays so muscle contours and shading show through worked-muscle highlights.
- **Consistent, balanced proportions:** Normalize all four viewBoxes to identical aspect ratios and tight bounds so Front and Back figures stand at the exact same height and scale cleanly at every size.
- **Bigger, center-stage layouts:** Replace cramped sideboxes on Home, Stats (`MuscleRecoveryPanel` & `MonthlyReportView`), Routine Editor, Muscle Focus Dialog, and Exercise Detail (`About` tab) with generous centered framing.
- **7-day training strip & weekly breakdown:** Pair the hero body graph on Home and Stats with a 7-day consistency strip (solid blue circles on trained days, dot under today), `< Week >` navigation on Stats, and Hevy-style `Muscle | Completed Sets` horizontal blue bars.
- **Live active-workout mini-map + Muscle Distribution sheet:** Add a tappable miniature live body map to `WorkoutStageHeader` that opens a **Muscle Distribution** bottom sheet showing the full body graph and live sorted set-count bars.
- **6-axis Muscle Distribution Radar Chart *(agent call)*:** Add a 6-axis radar chart (`Back`, `Chest`, `Core`, `Shoulders`, `Arms`, `Legs`) to `MonthlyReportView` comparing the current period (electric blue) against the previous period (muted gray).

### Non-Goals
- 3D WebGL/Three.js rotatable anatomy models.
- Changing the underlying 21-muscle `MuscleSlug` taxonomy in `src/types/exercise.ts`.
- Altering workout logging mechanics or import/export pipelines (covered in Design #1 and Design #3).

### Anti-Goals
- Cramped side-by-side `w-32` thumbnails where forearms, traps, and calves are unreadable.
- Flat opaque fills that hide the anatomical shading underneath.
- Breaking offline PWA support, dark-mode contrast, or jsdom/Vitest rendering when raster assets are unavailable.
- Bloating the initial route bundle (body geometry and raster base art must remain lazy-loaded).

## Constraints
- Preserve all 21 `MuscleSlug` groups (`MUSCLES_21`) and all 3 `BodyMapMode` modes (`volume`, `recovery`, `untrained`).
- Preserve interactive muscle selection (`onSelectMuscle`, `selected`), keyboard navigation (`Enter`/`Space`), and ARIA semantics (`role="button"`, `aria-pressed`, `data-muscle`, `data-intensity`, `data-selected`) so existing tests and `MuscleFocusDialog` continue to work.
- Keep base anatomical WebP assets lightweight (`<= 35 KB` each, `< 140 KB` total across all 4 views) and pre-cached/runtime-cached by `public/sw.js`.
- Work cleanly in both light mode and dark mode (Hevy-style deep charcoal/obsidian canvas in dark mode with crisp electric-blue `#0080FF` / `var(--accent-cobalt)` highlights).

## Approaches

1. **Approach A — Shaded Anatomical Base Layer + Aligned SVG Muscle Masks (Chosen)**
   - Render sculpted grayscale anatomical base art (`public/art/body/{male,female}-{front,back}.webp`) inside the SVG `viewBox` beneath the aligned 21-muscle SVG overlay paths, blended via CSS `mix-blend-mode` so 3D muscle contours and shading show through the blue/recovery tint—closely matching Hevy's aesthetic.
   - *Trade-offs:* Closest visual match to Hevy and sharp at any screen size; requires generating/verifying 4 aligned grayscale base images against normalized `body-paths.ts` coordinates and providing a clean SVG silhouette fallback for loading/test environments.

2. **Approach B — Pure Layered SVG Overhaul (Rejected)**
   - Normalize viewBoxes and add an SVG silhouette outline plus directional `<linearGradient>` shading to existing paths.
   - *Trade-offs:* Zero raster assets and zero alignment work, but reads as flat vector art rather than Hevy's sculpted anatomical figure.

3. **Approach C — Replace Geometry with a Different Open-Source SVG Set (Rejected)**
   - Swap `body-paths.ts` for another open-source anatomical vector set and remap all 21 `MuscleSlug` regions.
   - *Trade-offs:* Higher licensing and 21-muscle remapping risk, and still requires Approach A/B shading work to achieve Hevy's look.

**Decision:** Approach A.

## Detailed Design

### 1. Normalized Geometry & Anatomical Base Assets
- **Normalized Coordinate Space (`src/lib/muscles/muscles.ts` & `body-paths.ts`):**
  - Compute/apply tight, symmetric viewBoxes with a uniform `1:2` aspect ratio (`600×1200` normalized frame, or uniform padding around each figure's exact path bounds) across all 4 views (`male`/`female` × `front`/`back`) so Front and Back figures align head-to-toe at identical scale.
  - Provide a unified SVG silhouette fallback layer (`inert` + subtle base body fill) that renders immediately while the WebP base image loads or in headless/test environments.
- **Sculpted Grayscale Base Art (`public/art/body/`):**
  - Four transparent-background grayscale anatomical illustrations: `male-front.webp`, `male-back.webp`, `female-front.webp`, `female-back.webp`.
  - Each image is authored/fitted to match the exact normalized `viewBox` of its corresponding `SplitBodyView` so all 21 muscle paths sit cleanly over their anatomical regions.
  - Include subtle dark-mode brightness/contrast tuning via CSS variables (`--bm-base-filter`) so the grayscale anatomy stays crisp on both light and dark surfaces without harsh white edges.

### 2. Upgraded `BodyMap` Component (`src/components/muscles/body-map.tsx`)
- **Layered SVG Composition:**
  - Inside each `<svg data-body-side={side} viewBox={viewData.vb}>`:
    1. `<image href={baseArtUrl} x={...} y={...} width={...} height={...} preserveAspectRatio="xMidYMid meet" />` (grayscale anatomical base).
    2. Interactive muscle tint `<g data-muscle={slug}>` layer with `mix-blend-mode: multiply` in light mode and `mix-blend-mode: color` + soft opacity tint in dark mode so anatomical striations remain visible through the highlight.
    3. Unworked muscles (`intensity === 0` or `undefined`) render transparent over the grayscale base (with a subtle hover outline when interactive) instead of muddy opaque gray polygons.
- **Volume Color Ramp (Hevy-inspired):**
  - `volume`: Electric blue (`var(--accent-cobalt)` / `#0080FF`) scaling smoothly from 35% tint at low volume to 92% saturated electric blue at peak volume.
  - `recovery` and `untrained`: Keep existing semantic palettes (emerald/amber/coral and amber/violet), tuned for translucent blend-mode legibility over the grayscale base.
- **Props & Sizing Presets:**
  - Add `size?: 'mini' | 'compact' | 'default' | 'hero'`:
    - `mini`: `h-10`–`h-12` (header live indicator, non-interactive).
    - `compact`: `h-44`–`h-52` (routine editor / exercise About tab).
    - `default`: `h-56`–`h-64` (monthly report / dialogs).
    - `hero`: `h-64 sm:h-72` (Home 7-day graph, Stats body distribution, live Muscle Distribution sheet).
  - Optional `showViewToggle?: boolean` (compact `Both | Front | Back` pill control for narrow mobile widths when inspecting small muscles).
  - Optional `valueLabels?: Partial<Record<MuscleSlug, string>>` + interactive tap/hover callout pill at the bottom of the map showing the active muscle's name and metric (e.g., `Lats · 4 sets`).

### 3. Muscle Set Distribution & 7-Day Strip Utilities
- **Unified `0.5` secondary-muscle weighting across the app:**
  - Standardize secondary-muscle set credit at `0.5` (primary `1.0`) everywhere—updating `src/lib/training/recovery.ts` (`computeMuscleRecovery` / `weeklyHardSets`) and `src/lib/analytics/monthly-report.ts` (`aggregateMuscleLoad`) from `0.4` to `0.5` so Recovery, Volume, Monthly Report, and the live workout sheet always report matching set counts for the same period.
- **`src/lib/muscles/distribution.ts`:**
  - `computeMuscleSetDistribution(sessionsOrExercises, catalogById, options?)`: tallies completed working sets (excluding warmups and incomplete sets) with `1.0` credit for `primaryMuscle` and `0.5` credit for each `secondaryMuscles` entry—matching Hevy's fractional set counts (`4.5`, `2`, etc.). Accepts optional `weeklyGoals` for weekly-target normalization. Returns:
    - `rows`: sorted list of `{ slug, label, sets, target?, normalized }` (descending by sets, filtered to `sets > 0` by default).
    - `mapValues`: `Partial<Record<MuscleSlug, number>>` normalized `0..1` against `weeklyGoals[slug]` (clamped `0..1`) when `weeklyGoals` is provided (Stats `Volume` mode), or against the highest-volume muscle when omitted (live workout sheet and monthly/period views).
    - `radarGroups`: 6-axis totals for `Back`, `Chest`, `Core`, `Shoulders`, `Arms`, `Legs` (mapped cleanly from `MUSCLES_21`).
  - `computeLast7DaysStrip(sessions, referenceDate)`: returns 7 consecutive day items (`weekdayLetter`, `dayNumber`, `dateIso`, `hasWorkout`, `isToday`) for the 7-day consistency strip.
- **Reusable UI Components:**
  - `src/components/muscles/muscle-distribution-bars.tsx`: Hevy-style `Muscle | Completed Sets` header with horizontal rounded electric-blue bars (`bg-cobalt`) and right-aligned `tabular-nums` counts (`5`, `4.5`, `4`). When rows include `target` (Stats `Volume` mode), displays inline target progress (e.g., `8.5 / 12 sets` with a subtle target fill/marker) so user-configured weekly goals remain actionable.
  - `src/components/muscles/seven-day-strip.tsx`: 7-column strip with weekday initial above day number; trained days get a solid cobalt circle with white text, today gets a subtle blue dot indicator beneath the number.
  - `src/components/muscles/muscle-radar-chart.tsx` *(agent call)*: Clean 6-axis SVG spider/radar chart (`Back`, `Chest`, `Core`, `Shoulders`, `Arms`, `Legs`) overlaying current period (electric blue fill/stroke) against previous period (subtle gray dashed/tinted polygon).

### 4. Screen-by-Screen Integration
- **Home (`src/app/page.tsx`):**
  - Convert the top hero CTA card into a clean single-column card, replacing its small upcoming-routine `BodyMap` with compact muscle pills for the next/active routine (e.g., `Chest · Side Delts · Triceps`, derived from `computeRoutineMuscleLoad(activeDraft ?? nextRoutine)`).
  - Place a dedicated full-width centered **Last 7 days body graph** card directly below the hero CTA: `SevenDayStrip` on top, centered `BodyMap` (`size="hero"`, rolling 7-day volume), and a subtle link/tap target to open the full Stats Muscle view.
- **Active Workout (`src/components/workout/workout-stage-bars.tsx`, `workout-stage.tsx`, and new `src/components/workout/muscle-distribution-sheet.tsx`):**
  - Add a compact tappable live `BodyMap` (`size="mini"`) button inside `WorkoutStageHeader` beside the Duration / Volume / Sets summary.
  - Tapping it opens `MuscleDistributionSheet` (bottom sheet using `useDialogA11y` and `surface-elevated-sheet`): `BodyMap` (`size="hero"`) showing live completed-set distribution on top, followed by `MuscleDistributionBars` (`Muscle | Completed Sets`) below. Shows a friendly empty-state hint before the first working set is completed.
- **Stats — Muscle Recovery & Weekly Distribution (`src/components/stats/muscle-recovery-panel.tsx`):**
  - Replace the `w-52` sidebox with centered `size="hero"` `BodyMap` framing.
  - In `Volume` mode, show a `< Week >` switcher (stepping backward/forward by 7-day weeks, defaulting to Last 7 days) + `SevenDayStrip` + `MuscleDistributionBars` with `weeklyGoals` shown inline on each bar (e.g., `8.5 / 12 sets` with a subtle target marker/fill) and the weekly `BodyMap` scaled against `weeklyGoals` (while the live workout sheet scales against the session's top muscle). Keep `Recovery` and `Untrained` tabs with their readiness/overdue cards and interactive tap-to-highlight sync between the body map and muscle cards.
- **Stats — Monthly Report (`src/components/stats/monthly-report-view.tsx`):**
  - Replace the `w-32` body map with centered `size="default"` `BodyMap` + `MuscleDistributionBars`, and include `MuscleRadarChart` comparing the selected month/period against the previous period.
- **Routine Editor (`src/components/routines/routine-editor-sheet.tsx`), Muscle Focus Dialog (`src/components/workout/muscle-focus-dialog.tsx`), and Exercise Detail About Tab (`src/components/stats/exercise-detail-sheet.tsx`):**
  - Upgrade containers from `w-40` / `max-w-[160px]` to centered `size="compact"` / `size="default"` layouts so figures have generous breathing room.

## What's Left to the Builder
- Authoring/generating and alignment-checking the 4 grayscale anatomical WebP assets (`public/art/body/{male,female}-{front,back}.webp`) against the normalized `body-paths.ts` coordinates and updating `public/sw.js` cache patterns.
- Exact SVG viewBox padding math and dark/light CSS blend-mode tuning for crisp contrast across themes.
- Unit and component tests for `computeMuscleSetDistribution` (primary 1.0 + secondary 0.5 weighting, `weeklyGoals` vs. max-set normalization, warmup exclusion, 6-axis radar aggregation), updated `recovery.test.ts` and `monthly-report.test.ts` expectations for unified `0.5` secondary weighting, `computeLast7DaysStrip`, upgraded `BodyMap` rendering/a11y/fallback, and `WorkoutStageHeader` → `MuscleDistributionSheet` interaction.
