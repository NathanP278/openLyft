# openLyft UI Architecture Redesign — Obsidian Precision (v2 Audited)

**Date:** 2026-12-14
**Status:** Audited & Hardened (Awaiting Final Approval)
**Direction:** Approach A — Clean Precision Architecture + Ruthless Decluttering
**Visual Reference:** Zenith Dashboard aesthetic (obsidian matte dark canvas, hairline borders, docked navigation rail, crisp top bar, solid white primary CTA, quiet data-first cards)

---

## 1. Problem Diagnosis

Across 15 live screenshots of the app (`v0.4.7`) plus a full codebase UI audit, six systemic issues hold the UI back:

1. **Global 3D Bevel, Radius & Shadow Overload (`src/app/globals.css`):** `.bg-surface-sub` injects `--glass-pill-gradient` and `--shadow-glass-pill` globally, turning 365 Year calendar cells, set rows, and nested containers into glossy 3D pills. Meanwhile `--radius: 0.875rem` makes `rounded-xl` render at `19.6px` (soft bubbles instead of crisp `12px` geometry), and `.tactile-press:hover` scales buttons `1.02×` causing subpixel jitter.
2. **Broken BodyMap Framing & Glaring Base Art (`src/components/muscles/body-map.tsx`):** The SVG grid container lacks `grid-rows-[minmax(0,1fr)]` and `overflow-hidden`, and `<svg>` uses `overflow-visible`, causing feet to hang past card borders and collide with chips. In addition, the bright silver-white WebP base art glares on dark obsidian cards, and the loading skeleton shares the same overflow bug.
3. **Unanchored Desktop Proportions & Breakpoint Collapses:** Floating `m-3 rounded-3xl` sidebar, `max-w-6xl` wrapper clipping full-width bars, double page padding risks, and `lg` (`1024px`) narrow-column crushes when placing `7/5` grids beside a `232px` sidebar.
4. **Fixed-Chrome Z-Index & Mobile Collisions:** `RoutineEditorSheet` (`z-40`) collides with mobile `BottomNav` (`z-40`), `RestBar` lacks desktop sidebar offset (`lg:left-[232px]`) and `.mobile-bottom-chrome`, `PwaRegister` sits on top of the desktop top bar, `LiveSessionPill` floats over mobile keyboards and desktop bottom actions, and `RoutineEditorSheet` squeezes the mobile name input to `146px`.
5. **Contrast, Focus & Data Bugs:** Light-mode `--muted-foreground` (`#64748b`) fails WCAG AA (`4.18–4.45:1`); `bg-cobalt text-white` fails contrast (`3.03:1`); `globals.css` strips `:focus-visible` rings on focused inputs; Barbell Bench Press shows `0 kg × 8 · Climb reps -> 8 @ 0 kg`, `PREV: BW × 6`, and `Load: Bodyweight`; 6-month chart highlights two bars on past months; PWA chrome still hardcodes legacy `#1e2229` / `#f2f4f8`.
6. **Cluttered Information Architecture & Jargon:** Oversized `Training Schedule`, permanent 6-card `Starter Programs`, 8-card clipping `Calisthenics Ladders` billboard, stranded `Gym Profiles` in Stats header, `+ 6.2 compact cars` gimmick, 5-card Stats scroll wall, redundant Home KPIs/kickers, and dense jargon (`%TM waves`, `ACWR`, `DP plate solver`) across Settings, Onboarding, and Recovery.

---

## 2. Design System — Obsidian Precision

### 2.1 Surface, Color & Contrast Tokens (`src/app/globals.css`)

Replace glossy 3D gradients, ambient radial glow blobs (`body::before`/`body::after`), and drop-shadow pills with flat, crisp matte surfaces separated by `1px` hairlines. Preserve existing semantic CSS class names (`.surface-glass-card`, `.bg-surface-sub`, `.surface-glass-pill`, `.liquid-pill-primary`, `.liquid-pill-glass`, `.liquid-input-well`, `.surface-elevated-sheet`, `.surface-floating-bar`) so every screen inherits the new architecture cleanly.

| Token / Role | Dark Mode (Default) | Light Mode | Notes |
| :--- | :--- | :--- | :--- |
| `--surface-canvas` | `#09090b` | `#f6f7f9` | Pure matte obsidian / cool alabaster; remove ambient glow blobs |
| `--surface-sidebar` | `#0c0d10` | `#ffffff` | Full-height docked left rail with `1px` right border |
| `--surface-card` | `#111216` | `#ffffff` | Primary cards (`border: 1px solid var(--border)`, `box-shadow: none`) |
| `--surface-sub` | `#0d0e12` | `#f0f2f5` | Recessed tracks, input wells, secondary rows — **NO gradient, NO drop shadow** |
| `--surface-elevated` | `#181a20` | `#e8ecf2` | Hover states, active nav/command row, active segmented tile, heatmap empty cell |
| `--surface-track` | `rgba(255, 255, 255, 0.08)` | `rgba(15, 23, 42, 0.09)` | Dedicated track fill so progress bars stay visible even inside `bg-surface-sub` |
| `--border` | `rgba(255, 255, 255, 0.08)` | `rgba(15, 23, 42, 0.09)` | Crisp `1px` hairline |
| `--border-focus` | `rgba(255, 255, 255, 0.20)` | `rgba(15, 23, 42, 0.24)` | Hover / focus border |
| `--foreground` | `#fafafa` | `#09090b` | High-contrast primary ink |
| `--muted-foreground` | `#8b909a` | `#525c6b` | Verified WCAG AA `>= 5.8:1` on all light & dark surfaces |
| `--primary-foreground` | `#09090b` | `#ffffff` | High-contrast ink for solid primary & cobalt badges (`6.67:1` on `#6c8eff`) |
| Primary CTA (`.liquid-pill-primary`) | `#ffffff` bg / `#09090b` text | `#09090b` bg / `#ffffff` text | Flat, crisp, zero bevel/glow (Zenith `+ New Order` feel) |
| Secondary CTA (`.liquid-pill-glass`) | `#16181e` bg / `1px` hairline | `#ffffff` bg / `1px` hairline | Quiet matte button with `#1e2129` / `#f3f5f8` hover |
| Tier 1 Overlays (`.surface-elevated-sheet`, `.surface-floating-bar`) | `rgba(17, 18, 22, 0.94)` + `blur(16px)` | `rgba(255, 255, 255, 0.94)` + `blur(16px)` | Strictly modals, sheets, mobile nav; disabled under `html.keyboard-open` |
| `--bm-base-filter` | `brightness(0.56) contrast(1.18) saturate(0.85)` | `brightness(0.90) contrast(1.10)` | Sculpted obsidian-graphite silhouette on dark cards; crisp slate on light cards |

**Semantic Lifting Palette (Retained & Used Strictly for Data Meaning):**
- Cobalt `#6c8eff` (dark) / `#4f6fe6` (light) — active navigation accent, muscle volume, progress bars. Always pair filled `bg-cobalt` badges with `text-primary-foreground` (never `text-white` in dark mode).
- Emerald `#4caf79` / `#2e965e` — PRs, completed sets, streaks, positive deltas.
- Coral `#e56b4e` / `#d45338` — destructive actions, high fatigue, negative deltas. Destructive buttons use accessible tinted style (`bg-coral/15 border border-coral/35 text-coral hover:bg-coral/25`) rather than low-contrast solid fills.
- Amber `#e8c547` / `#c59610` (plus accessible light-text ink `--accent-amber-ink: #926706` for `text-amber` in light mode so contrast is `5.05:1` on `#ffffff` while keeping `#c59610` token intact).
- Violet `#9f85ff` / `#7c5ce6` — intensifiers, overdue muscles.

### 2.2 Crisp Geometry, Browser Surfaces, Focus & Motion (`src/app/globals.css`)
- **Exact Radius Scale (fixing the Tailwind v4 `19.6px` `rounded-xl` bug):**
  - `--radius: 0.5rem;` (`8px`)
  - Explicit `@theme inline` tokens: `--radius-sm: 0.25rem` (`4px`), `--radius-md: 0.375rem` (`6px`), `--radius-lg: 0.5rem` (`8px`), `--radius-xl: 0.75rem` (`12px`), `--radius-2xl: 1rem` (`16px`).
  - Remove dead concentric rules (`.concentric-outer`, `.concentric-card`, `.concentric-inner`) and flatten `.liquid-glass-active-pill` so zero legacy gloss leaks into `BottomNav` or `DesktopSidebar`.
  - Standardize cards/modals to `rounded-xl` (`12px`), mobile bottom sheets to `rounded-t-2xl sm:rounded-xl`, controls/buttons/inputs to `rounded-lg` (`8px`), compact chips/badges to `rounded-md` (`6px`), and reserve `rounded-full` strictly for circular icon buttons, switches, and status dots.
- **Browser Surface Polish (Impeccable Craft Floor):**
  - Theme `::selection` (subtle cobalt tint + crisp foreground), `caret-color: var(--accent-cobalt)`, slim custom scrollbars (`scrollbar-width: thin; scrollbar-color: var(--border-focus) transparent;`), and `text-underline-offset: 3px`.
- **Accessibility & Motion Discipline:**
  - Remove `outline: 2px solid transparent` on focused `input/textarea/select` and remove `focus:outline-none` / `focus-visible:outline-none` traps (`command-palette.tsx`, `body-metrics-panel.tsx`) so keyboard focus rings remain visible everywhere (except custom SVG path strokes in `BodyMap`).
  - Remove bouncy `.tactile-press:hover` (`scale(1.02) translateY(-1px)`) and `.lift-card-interactive:hover` float jitter; use crisp border/surface color transitions on hover + subtle `active:scale-[0.98]` press feedback.
  - Extend `@media (prefers-reduced-motion: reduce)` to disable `html.theme-transitioning` transitions, `.undo-toast-bar`, and `animate-pulse`.
- **PWA Chrome Color Sync:** Update hardcoded legacy `#1e2229` / `#f2f4f8` to `#09090b` / `#f6f7f9` in `src/app/layout.tsx`, `src/app/manifest.ts`, `src/components/theme/theme-provider.tsx`, and `src/components/stats/share-card-carousel.tsx`.
- **Performance Contract (`src/app/__tests__/glass-performance.test.ts`):**
  - Keep `src/app/globals.css` `<= 450` LOC (target ~320 LOC) with zero dead CSS stubs.
  - Preserve every real performance invariant: live `backdrop-filter` exclusively on `.surface-elevated-sheet` and `.surface-floating-bar`, disabled under `html.keyboard-open`; zero `backdrop-filter` on Tier 2 surfaces/scrims; zero `filter: blur()` on `body::after`; zero `backdrop-filter` transitions; `.exercise-search-row` CSS containment; lifting semantic hex tokens.
  - Update `glass-performance.test.ts` to assert `#09090b` / `#f6f7f9` canvas tokens, assert no `body::after` blur when present (without requiring `>= 2` removed blob blocks), and allow `.bg-card`/`.bg-surface-sub`/`.bg-surface-elevated` to come purely from flat Tailwind tokens (asserting no `backdrop-filter` if explicit rules exist).

---

## 3. Application Shell, Navigation & Fixed Chrome

### 3.1 Full-Height Docked Sidebar (`src/components/shell/desktop-sidebar.tsx`)
- Full-height docked left rail: `hidden lg:flex lg:flex-col lg:w-[232px] lg:shrink-0 lg:sticky lg:top-0 lg:h-dvh bg-[var(--surface-sidebar)] border-r border-border`.
- **Brand Header (`h-14 border-b border-border px-4 flex items-center gap-2.5`):** Cobalt `rounded-lg` icon (`oL`), bold `openLyft`, muted uppercase `STRENGTH LOG` subtitle.
- **Grouped Navigation:**
  - `TRAINING`: `Home` (`/`), `Routines` (`/routines`), `Exercises` (`/exercises`)
  - `ANALYTICS`: `Stats` (`/stats`)
  - `SYSTEM`: `Settings` (`/settings`)
- **Active Item State:** Clean `rounded-lg bg-surface-elevated` fill with cobalt icon and `#fafafa` text (no glossy bevel pill).

### 3.2 Edge-to-Edge Desktop Top Bar & Clean Layout Ownership (`src/components/shell/app-shell.tsx`)
- **Container Fix (Eliminating Top-Bar Clipping & Double Padding):**
  - `app-shell-container` spans full workspace width beside the sidebar: `flex-1 min-w-0 min-h-dvh flex flex-col relative` (NO `max-w-6xl mx-auto`).
  - `<main>` owns the page container:
    - Non-workout routes: `w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6`. Strip duplicate outer `px-* py-*` wrappers from all 5 non-workout pages (`page.tsx`, `routines/page.tsx`, `stats/page.tsx`, `exercises/page.tsx`, `settings/page.tsx`).
    - Active workout route (`/workout`): full-width unpadded `<main>` so `WorkoutStageHeader` sticks cleanly flush at `top-0`.
- **Desktop Sticky Top Header Bar (`hidden lg:flex h-14 sticky top-0 z-30 border-b border-border bg-background/95 px-6 items-center justify-between gap-4`, hidden on `/workout`):**
  - **Left:** Matte command trigger (`Quick jump...  ⌘K`, `w-64 rounded-lg bg-surface-sub border border-border px-3 h-9 text-xs text-muted-foreground hover:border-border-focus`) opening `CommandPalette`.
  - **Right (State-Aware CTA — Zero Duplicate White CTAs, Zero Dead-End Route):**
    - **If `activeDraft` exists:** Live clickable session pill (`Resume: {draft.name} · {elapsed/rest}` with emerald dot + cobalt timer) linking directly to `/workout`.
    - **If no `activeDraft` exists:** Clicking `+ Quick Workout` starts a freestyle workout directly (`startFreestyleWorkout` -> `/workout`, never dumping the user onto `"No active workout"`). Styled as a crisp white primary CTA (`liquid-pill-primary rounded-lg h-9 px-3.5`) on pages without their own primary CTA (`/stats`, `/settings`), and as a quiet matte secondary CTA (`liquid-pill-glass rounded-lg h-9 px-3.5`) on pages that already own a primary CTA (`/`, `/routines`, `/exercises`).
    - Compact Theme Toggle icon button (`Dark / Light / Auto` cycle, `h-9 w-9 rounded-lg liquid-pill-glass`).

### 3.3 Mobile Navigation & Fixed Chrome Collision Fixes
- **`BottomNav` (`src/components/shell/bottom-nav.tsx`):** Clean matte `rounded-2xl` bar (`surface-floating-bar border border-border`), flat `rounded-lg bg-surface-elevated` active indicator + cobalt icon (remove `.liquid-glass-active-pill`, `scale-110`, and `rotate-90` bounce).
- **`LiveSessionPill` (`src/components/workout/live-session-pill.tsx`):**
  - Add `mobile-bottom-chrome` class so it hides cleanly when mobile keyboards open.
  - Bump mobile clearance to `bottom-[calc(5.25rem+env(safe-area-inset-bottom))]` and style as crisp `rounded-xl`.
  - Hide on desktop (`lg:hidden`) because desktop live sessions render directly inside the sticky Top Header Bar (zero overlap with bottom-right actions or toasts!).
- **Z-Index & Sidebar-Offset Alignment:**
  - `RoutineEditorSheet`: raise `z-40` -> **`z-50`** so mobile `BottomNav` never renders above it.
  - `RestBar`: add `lg:left-[232px]` + `mobile-bottom-chrome` so it centers cleanly in the desktop workspace and stays clear of mobile keyboards.
  - `PwaRegister`: update to `lg:top-16 lg:left-[232px]` so banners never cover the `h-14` desktop top bar.
  - `UndoToast`: update to `lg:left-[232px]`, `rounded-xl`, `rounded-lg` Undo button.
- **`CommandPalette` (`src/components/shell/command-palette.tsx`):** Change active selection from `bg-surface-sub` (sunken) to `bg-surface-elevated` (highlighted), update `'Home Cockpit'` -> `'Home'`, switch `rounded-3xl`/`rounded-2xl` -> `rounded-xl`/`rounded-lg`.

---

## 4. Cross-Cutting Structural & Data Bug Fixes

### 4.1 BodyMap Framing, Loading Skeleton & Base Art (`src/components/muscles/body-map.tsx`)
- **Bounded Layout (Both Loaded & Skeleton States):**
  - Loaded SVG wrapper and `data-testid="body-map-loading"` skeleton both use `flex items-center justify-center w-full ${isMini ? 'gap-0.5' : 'gap-4'} ${heightClass} overflow-hidden py-0.5`.
  - `<svg>` uses `bm-svg h-full w-auto max-h-full ${showFront && showBack ? 'max-w-[48%]' : 'max-w-full'} min-h-0 shrink-0 select-none` (removing `overflow-visible`).
- **Base Art & Focus Polish:**
  - Track `imgLoaded` in `BodyViewSvg`; apply `opacity-0` to `<g data-body-inert="true">` once `imgLoaded && !imgFailed` (eliminating edge halos under the darkened obsidian WebP while preserving the DOM node for `body-map.test.tsx`).
  - Add `focus-visible:outline-none` on interactive `<g data-muscle>` so keyboard focus renders only the crisp anatomical contour stroke without a rectangular bounding box.
  - Update `showViewToggle` to a flat matte segmented control (`rounded-lg bg-surface-sub border border-border p-0.5`) and callout to a flat chip (`rounded-md bg-surface-sub border border-border px-2.5 py-1`).

### 4.2 Weighted Lift `0 kg` / `BW` Display Fixes (Complete Prop Threading)
- **Thread `equipment` through Workout Logging:** Pass `equipment={exMeta?.equipment}` from `WorkoutStage` -> `ExerciseCard` -> `SetRow`.
- **`SetRow` (`src/components/workout/set-row.tsx`):** Only print `BW × N` when `prevHint.weightKg == null` AND `(!equipment || equipment === 'bodyweight' || equipment === 'band')`; for weighted equipment (`barbell`, `dumbbell`, `cable`, `machine`, `smith`, `kettlebell`, `ez-bar`, `trap-bar`, `sled`), print `— × N`.
- **`ExerciseContextStrip` (`src/components/workout/exercise-context-strip.tsx`):** When `equipment` requires external weight (not `bodyweight`/`band`/`cardio`/`other`) and `!assisted`, suppress any prescription with `weightKg != null && weightKg <= 0` (omitting `0 kg × 8 · Climb reps -> 8 @ 0 kg` and `Apply`). Style the strip as a flat hairline bar (`rounded-lg bg-surface-sub border border-border px-3 py-1.5`).
- **`ExerciseDetailSheet` (`src/components/stats/exercise-detail-sheet.tsx`) & `WorkoutDetailSheet` (`src/components/workout/workout-detail-sheet.tsx`):** Display `Bodyweight` / `BW` only when the catalog exercise's `equipment === 'bodyweight'` (or `'band'`); otherwise show `Unweighted` / `—`.
- **Shared `formatEquipment` helper (`src/lib/exercises/format.ts` or similar):** Reuse clean labels (`Barbell`, `EZ Bar`, `Trap Bar`) in `ExercisePickerSheet` too so raw slugs like `ez-bar` never appear in UI rows or `<select>` options.

---

## 5. Page-by-Page Redesign Blueprint

### 5.1 Home (`src/app/page.tsx`)
- **Header:** `Dashboard` heading + concise subtitle (`Your scheduled session and 7-day volume snapshot.`).
- **4-Card KPI Strip (`grid-cols-2 xl:grid-cols-4 gap-4`, Zenith top row):**
  1. **Weekly Goal:** `{trainedThisWeek} / {weeklyGoal} days` + slim `4px` (`h-1.5`) cobalt bar on `bg-[var(--surface-track)]`.
  2. **Last 7 Days:** `{totalSets}` sets + `{last7Sessions.length} sessions` muted sub-line.
  3. **Bodyweight:** `{latestWeight}` (or `Not logged`) linking to `/stats?tab=body`.
  4. **Streak / Readiness:** `{activeWeeklyStreak}-week streak` (from `computeWeeklyStreak`) — avoiding the redundant `Next Up` repetition; when `modules.recovery` is enabled and a muscle is fatigued (`recoveryNudge`), render `{Muscle} {X}% ready` as a clean clickable sub-line -> `/stats?tab=muscles`.
- **Main 2-Column Bento (`grid-cols-1 xl:grid-cols-12 gap-5` — avoiding `lg` narrow-column crush):**
  - **Left (`xl:col-span-7`, stacked `space-y-5`):**
    - **Scheduled / Active Session Card:** Let the heading carry its own weight (NO eyebrow/kicker pill above the title per Impeccable Craft Floor!). Display **`Full Body A`** (or `Active: {draft.name}` / `Rest Day`) with a clean subtitle (`Scheduled today · 5 exercises`), concise muted exercise summary (drop the 5 noisy muscle pill chips), solid white `Start Full Body A` CTA (`rounded-lg`) + quiet `Rest Today` secondary button. Place compact ghost footer actions (`Freestyle Workout` and `Pick Muscles`) below a crisp `1px` top border—eliminating the two bloated quick-start cards underneath.
    - **Recent Sessions Card:** Crisp header (`Recent Sessions` + `View all` link to `/stats?tab=calendar`) + flat `divide-y divide-border` rows. Clicking a row opens `WorkoutDetailSheet` to inspect/repeat/edit, with a clean quiet `Continue` action on the right. Include a clean empty state when no sessions exist yet.
  - **Right (`xl:col-span-5`):**
    - **Last 7 Days Card:** Header (`Last 7 Days` + quiet `Muscle Stats` link -> `/stats?tab=muscles`), flat `SevenDayStrip` (clean circular day buttons, cobalt active day with `text-primary-foreground`), and bounded `BodyMap` (`size="default"`, feet cleanly inside with comfortable bottom margin).

### 5.2 Active Workout (`src/app/workout/page.tsx`, `workout-stage.tsx`, `workout-stage-bars.tsx`, `exercise-card.tsx`, `set-row.tsx`, `muscle-distribution-sheet.tsx`, `keypad-sheet.tsx`, `finish-sheet.tsx`)
- **Sticky Workout Header (`sticky top-0 z-20 border-b border-border bg-background/95`, outside padded body so cards never peek above it):**
  - Centered inner container (`max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2`).
  - Left: Back button + read-only `<h1>{name}</h1>` (renamed in `FinishSheet` as today) + muted `tabular-nums` stats (`0:27 · 0 sets · 0 kg`).
  - Right: Clean matte `Muscles` button (`rounded-lg liquid-pill-glass`, `aria-label="Muscle distribution"`, crisp icon + `Muscles` text on `sm+`; `BodyMap` retains `size="mini"` API support while `workout-stage.test.tsx` updates to verify button behavior), Pause/Resume button, Screen Lock toggle, and crisp white `Finish` button (`rounded-lg`).
- **Dual Empty States (inside `max-w-3xl mx-auto px-4 sm:px-6 py-5 pb-36`):**
  - `!draft` (`EmptyWorkoutView`): Clean centered matte card with Start Freestyle & Browse Routines actions.
  - `draft.exercises.length === 0`: Calm centered matte card (`Add your first exercise to start logging sets`) with a crisp white `+ Add Exercise` button and quiet `Discard` text link (suppressing the floating bottom bar until exercises exist).
- **Exercise Card (`exercise-card.tsx`):**
  - Matte `rounded-xl border border-border bg-card p-3 sm:p-4 space-y-3`.
  - Header: Exercise thumbnail (`rounded-lg bg-surface-sub`), exercise title button (`hover:text-cobalt`), subtle Swap & Delete ghost buttons.
  - Quiet Inline Controls Row: Compact flat ghost buttons (`Rest: 1m 30s`, `Notes`) instead of chunky glossy pills.
  - Conditional `ExerciseContextStrip`: Flat hairline strip, only rendered when a valid prescription or plate readout exists (no `0 kg` clutter).
  - **Flat Scannable Set Table (`set-row.tsx`):** Clean column headers (`SET`, `PREV`, `KG`, `REPS`, optional `RIR`/`RPE`, `✓`). Tightened mobile columns (`34px` SET, `38px` check) so `PREV` stays legible even on `390px` with RIR/RPE enabled. Flat rows (`rounded-lg`, transparent default, `bg-emerald/10 border-emerald/25` when completed), flat recessed matte input buttons (`bg-surface-sub border border-border rounded-md h-9`), and accessible `gap-1.5` spacing on expanded set-menu buttons so `44px` touch targets never overlap.
  - Card Footer: Equal-weight quiet `+ Add Set` and `+ Warm-up` secondary buttons (`rounded-lg`).
- **Bottom Action Row (when `exercises.length > 0`):** Restrained full-width secondary `+ Add Exercise` button (`bg-surface-elevated border border-border text-foreground rounded-lg`) + quiet destructive `Discard` ghost button (`bg-coral/15 border-coral/35 text-coral` on confirmation).
- **Workout Modals (`muscle-distribution-sheet.tsx`, `keypad-sheet.tsx`, `finish-sheet.tsx`, `workout-detail-sheet.tsx`, `active-session-conflict-dialog.tsx`, `muscle-focus-dialog.tsx`):**
  - Unified matte `rounded-t-2xl sm:rounded-xl` sheets, flat divided summary grids (zero nested cards inside cards), `rounded-lg` buttons, bounded `BodyMap`, and quiet inline empty text.

### 5.3 Routines (`src/app/routines/page.tsx`, `schedule-switcher.tsx`, `routine-list.tsx`, `routine-editor-sheet.tsx`)
- **Header:** `Routines` + plain subtitle (`Organize your training split and templates.`) + right actions: `Import` ghost button (removing the duplicate `Import Routine` button inside `RoutineList`) + crisp white `+ New Routine` button (`rounded-lg`).
- **Compact Schedule Bar (`schedule-switcher.tsx`):** Slim matte bar (`rounded-xl border border-border bg-card px-4 py-3`) with `Rotation | Weekly` segmented toggle (`rounded-lg`), compact queue chips (`rounded-md`: `1. Full Body A ×`, `2. Full Body B ×`, `+ Rest`), and an inline **`Edit Queue`** toggle expanding the routine-inclusion chips (`✓ Full Body A`, etc.) on demand—retaining 100% of rotation management with half the vertical footprint.
- **My Routines First (`routine-list.tsx`):** Clean `grid-cols-1 md:grid-cols-2 gap-4` matte cards:
  - Header: Routine title + quiet mono `{n} ex · {m} sets` (folder badge only if in a folder).
  - Body: 2-line exercise list + at most **one** clean inline coach insight text if actionable (removing multi-pill muscle fraction clusters like `Quads 3/12`, `Glutes 3/12` from card faces).
  - Footer: Crisp white `Start` button (`rounded-lg h-8 px-3.5`) + quiet icon buttons (`Share`, `Edit`, `Duplicate`, `Delete`), clean hairline share popover (zero `shadow-lg`).
- **Progressive Disclosure for Starter Programs:**
  - When `routines.length === 0`: Display Starter Programs inline so new users start fast.
  - When `routines.length > 0`: Collapse Starter Programs behind a clean `"Browse Starter Programs (6)"` expandable bar at the bottom of the page.
- **Routine Editor Sheet (`routine-editor-sheet.tsx`):**
  - Raise to `z-50`. Fix mobile header squeezing by placing compact header bar (`Edit Routine` / `New Routine` | `Share` | `Save` | `X`) above a full-width routine name input.
  - Flat slot rows (`rounded-lg border border-border`), `gap-1.5 w-9 h-9` stepper controls, `touch-target` on `Move Up` / `Move Down` / `Remove`, and cleanly bounded `Live Muscle Volume Map` with guaranteed `gap-4` spacing above compact muscle tags.

### 5.4 Stats (`src/app/stats/page.tsx`, `monthly-report-view.tsx`, `gym-calendar-panel.tsx`, `main-exercises-panel.tsx`, `muscle-recovery-panel.tsx`, `body-metrics-panel.tsx`, `exercise-detail-sheet.tsx`, `share-card-carousel.tsx`)
- **Header:** `Stats` + plain subtitle (`Volume trends, consistency, muscle balance, and body tracking.`). **Remove `Gym Profiles` button from Stats header** (keep it in Settings).
- **Focused 4-Tab Bar:** Matte segmented tabs (`rounded-lg bg-surface-sub border border-border p-1`): **`Overview`** | **`Calendar`** | **`Muscles`** | **`Body`**.
  - Deep-link compatibility: `?tab=muscles` / `?tab=recovery` -> `Muscles`, `?tab=body` -> `Body`, `?tab=calendar` -> `Calendar`, default -> `Overview`.
- **`Overview` Tab (`monthly-report-view.tsx` + `main-exercises-panel.tsx`):**
  - Single aligned toolbar: `Month | Quarter | Year` matte segmented control on left; period `<select>` + `Share Report` button on right.
  - **4-KPI Row (`grid-cols-2 xl:grid-cols-4 gap-4`):** Workouts, Duration, Volume, Working Sets with clean emerald positive AND coral negative `% vs prev` deltas (fixing the muted-negative bug). **Remove `+ 6.2 compact cars` from the Stats Overview card** (keep `share-cards.ts` export cards untouched).
  - **Primary Charts Row (`grid-cols-1 xl:grid-cols-12 gap-5`):**
    - Left (`xl:col-span-7`): **6-Month Trend Card** — clean bar chart with subtle horizontal gridlines, crisp `rx={4}` corners, metric switcher (`Volume | Workouts | Sets | Time`), and **fixed single-bar highlight** (highlight only `bar.yearMonth === activeKey` in month view, never highlighting two bars at once!).
    - Right (`xl:col-span-5`): **Personal Records Card** (`divide-y divide-border` crisp rows).
  - **Muscle Balance & Main Exercises Row (`grid-cols-1 xl:grid-cols-12 gap-5`):**
    - Left (`xl:col-span-7`): **Muscle Focus Card** (`MonthlyReportView`) pairing bounded `BodyMap` (`size="compact"`) + `MuscleRadarChart` (stacked below `xl` to prevent SVG overlap) alongside compact thin **`MuscleDistributionBars`** (`h-1.5` track on `bg-[var(--surface-track)]`, `rounded-lg` rows). Remove redundant `report.topExercises` sub-list inside `MonthlyReportView` and accept an optional `sidePanel?: React.ReactNode` slot for `MainExercisesPanel`.
    - Right (`xl:col-span-5`): **Main Exercises Card** (`MainExercisesPanel`) — remove the `82px` `"Progressing"/"Maintaining"` text pill (relying on the emerald vs muted sparkline + crisp value) so exercise names never truncate.
- **`Calendar` Tab (`gym-calendar-panel.tsx`):**
  - Clean matte card for streaks + `Month | Year | Multi-Year` switcher.
  - **Theme-Aware Flat Heatmap Cells:** `rounded-[3px]`, empty `bg-surface-elevated` (obsidian `#181a20` dark / `#e8ecf2` light), trained `bg-cobalt`, rest `bg-amber/40`. Active selected day uses `bg-cobalt text-primary-foreground` (fixing `3.03:1` white-on-cobalt contrast).
- **`Muscles` Tab (`muscle-recovery-panel.tsx`):**
  - Plain-language subtitle (`Estimated muscle readiness and weekly working-set targets.` — removing `ACWR-modulated` jargon).
  - Clean `grid-cols-1 xl:grid-cols-12 gap-5` layout: bounded `BodyMap` (`Recovery` | `Weekly Sets` | `Untrained` mode buttons — manual tab clicks default to `Recovery`, `?tab=muscles` deep-links to `Weekly Sets`) + flat divided muscle readiness rows with visible `bg-[var(--surface-track)]` bars.
- **`Body` Tab (`body-metrics-panel.tsx`):** Clean matte cards (`rounded-xl`), flat measurement grid, accessible keyboard focus on photo thumbnails.

### 5.5 Exercises (`src/app/exercises/page.tsx`, `calisthenics-ladder-strip.tsx`, `exercise-picker-sheet.tsx`)
- **Header:** `Exercises` + `{count} movements` + crisp white `+ Custom Exercise` button (`rounded-lg`).
- **View Switcher:** Matte segmented tabs: **`Library`** | **`Favorites`** | **`Progressions`** (when `calisthenics` module is enabled) — removing the 8-card billboard from above Bench Press.
- **`Progressions` View (`calisthenics-ladder-strip.tsx`):** Upgrade from a clipping horizontal scroll strip (`overflow-x-auto`) to a clean responsive **`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4`** grid of matte `rounded-xl` ladder cards!
- **Filter Toolbar:** Single clean row with search input (`rounded-lg bg-surface-sub border border-border`), Muscle filter, Equipment filter, and `Already Used` toggle button (`rounded-lg`).
- **Exercise List:** Unified matte container (`rounded-xl border border-border bg-card divide-y divide-border`) with crisp flat rows (`exercise-search-row` CSS containment preserved) and `hover:bg-surface-elevated`.

### 5.6 Settings, Onboarding & Boot Chrome (`src/app/settings/page.tsx`, `modules-panel.tsx`, `sync-panel.tsx`, `offline-art-panel.tsx`, `suite-bridge-panel.tsx`, `webdav-panel.tsx`, `backup-panel.tsx`, `gym-profile-sheet.tsx`, `import-wizard-sheet.tsx`, `onboarding-steps.tsx`, `onboarding-wizard.tsx`, `boot-splash-overlay.tsx`, `sync-unlock-card.tsx`, `src/lib/settings/modules.ts`)
- **Settings (`max-w-4xl`):**
  - Header: `Settings` + plain subtitle + quiet `Run Setup Wizard` secondary button (`rounded-lg`).
  - **Preferences Card:** Clean `grid-cols-1 sm:grid-cols-2 gap-4` aligned controls (`Appearance`, `Weight Unit`, `Effort Scale`, `Body Map Silhouette`, `Default Rest (sec)`) + divided toggle list (`Keep Screen Awake`, `Respect Silent Switch`, `Smart Superset Scrolling`).
  - **Training Modules Card:** Compact one-tap `Goal Presets` row (`General`, `Hypertrophy`, `Powerlifting`, `Calisthenics`, `Power User`) at top, followed by divided module toggles with plain-language descriptions:
    - `Auto-Progression`: *"Suggest next weights and reps based on your recent sessions"*
    - `Effort Tracking (RIR / RPE)`: *"Log how close each set was to failure"*
    - `Equipment & Plate Math`: *"Barbell plate calculator, machine pin stacks, and gym profiles"*
    - `Unilateral L/R Sets`: *"Track left and right sides separately with a side-switch timer"*
    - `Advanced Set Types`: *"Drop sets, rest-pause, cluster reps, and failure sets"*
    - `Muscle Recovery`: *"Estimated recovery readiness and weekly set targets by muscle"*
    - `Calisthenics & Holds`: *"Timed hold timer, assisted exercises, and skill progression ladders"*
  - **Equipment & Data Sections:** Consistent matte `rounded-xl` cards and `rounded-lg` buttons across `Gym Equipment Profiles` (removing `"DP plate solver"` jargon in `gym-profile-sheet.tsx`), `SyncPanel`, `OfflineArtPanel`, `SuiteBridgePanel`, `WebdavPanel`, `BackupPanel`, `ImportWizardSheet`, and Attribution footer.
- **Onboarding & Boot Chrome:**
  - Clean matte `rounded-xl` dialog and option cards, `rounded-lg` buttons, plain-language `GOAL_PRESETS` descriptions (zero `%TM waves` / `ACWR` / `31-exercise progression ladders` jargon).
  - Clean up `BootSplashOverlay` and `SyncUnlockCard` (remove dead `var(--canvas-ambient)` references, match `#09090b` / `#111216` matte tokens and `rounded-xl`/`rounded-lg` geometry).

---

## 6. Verification & Quality Gates

1. **Automated Tests:**
   - Update `glass-performance.test.ts` (canvas hexes, `body::after` non-blur guard, flat Tailwind surface compatibility while keeping every Tier 1 / Tier 2 / containment / LOC guard intact), `stats-tab-routing.test.tsx` (`Overview`/`Calendar`/`Muscles`/`Body`), `monthly-report-view.test.tsx`, and `workout-stage.test.tsx`.
   - Add regression tests for:
     - `BodyMap` bounded flex container + `overflow-hidden` on both loaded and skeleton states.
     - Weighted lift `0 kg` / `BW` suppression across `SetRow`, `ExerciseContextStrip`, `ExerciseDetailSheet`, and `WorkoutDetailSheet`.
     - Stats 4-tab routing (`Overview`, `Calendar`, `Muscles`, `Body`) and single-bar 6-month chart highlight.
     - Routines starter-program progressive disclosure & Schedule `Edit Queue` toggle.
2. **Impeccable Craft Audit:** Run `impeccable.cmd detect --json --changed` once after UI edits and resolve every finding.
3. **Visual Render Audit:** Inspect live desktop (`1440×900`), tablet (`1024×768`), and mobile (`390×844`) screenshots in both dark and light mode across every route to confirm zero clipping, zero contrast traps, zero bevel clutter, and clean Zenith Obsidian Precision fidelity.
4. **Full Build Gate:** `npm run lint`, `npx tsc --noEmit`, `npm test`, and `npm run build` all green with zero errors.
