# openLyft UI Architecture Redesign (Obsidian Precision) Implementation Plan

> **For agentic workers:** Execute task-by-task directly on `main` (per user constraint — never branch off or create worktrees). Verify each phase with targeted tests, then run full lint/typecheck/test/build + Impeccable detector + live rendered visual verification.

**Goal:** Rebuild openLyft's visual foundation, desktop/mobile shell, and every route/modal into the crisp, calm, high-contrast **Obsidian Precision** architecture (Zenith Dashboard aesthetic + Approach A ruthless decluttering) while keeping 100% of working features intact.

**Architecture:** Refactor design tokens and utility classes once at the foundation (`src/app/globals.css`), fix desktop/mobile shell geometry and fixed-chrome z-index/offset collisions, repair structural `BodyMap` overflow and weighted-lift `0 kg` / `BW` data bugs, then methodically declutter and polish all 6 routes and every modal/sheet/panel with regression tests and visual render audits.

**Tech Stack:** Next.js App Router, React 19, TypeScript, Tailwind CSS v4 (`@theme inline`), Dexie IndexedDB, Motion (`motion/react`), Lucide React, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-ui-architecture-redesign-design.md`

## Global Constraints
- Stay strictly on **`main`** (never create feature branches or git worktrees); never stage `.openidea/`.
- `src/app/globals.css` `<= 450` LOC; Tier 1 live `backdrop-filter` restricted exclusively to `.surface-elevated-sheet` and `.surface-floating-bar`, disabled under `html.keyboard-open`; zero `backdrop-filter` on Tier 2 cards/rows/scrims; zero `filter: blur()` on `body::after`; zero `backdrop-filter` transitions; `.exercise-search-row` CSS containment preserved.
- Exact Tailwind v4 radius tokens: `--radius: 0.5rem`, `--radius-sm: 0.25rem`, `--radius-md: 0.375rem`, `--radius-lg: 0.5rem`, `--radius-xl: 0.75rem`, `--radius-2xl: 1rem`.
- WCAG AA contrast `>= 4.5:1` in both Dark (`#09090b` canvas, `#111216` card) and Light (`#f6f7f9` canvas, `#ffffff` card, `#525c6b` muted ink, `#926706` light amber text); `bg-cobalt` badges paired with `text-primary-foreground`; zero eyebrows/kickers above headings.
- `public/sw.js` `CACHE_NAME = 'openlyft-v1'` untouched; `db.progressPhotos` strictly local-only.

## Review Focus
1. **BodyMap on narrow viewports & loading state:** Both loaded and `body-map-loading` containers use bounded `flex` + `overflow-hidden` + `min-h-0` so feet never clip or overlap adjacent chips/empty states.
2. **Weighted lift `0 kg` / `BW` edge cases:** Barbell/dumbbell/machine exercises with `weightKg: null | 0` never render `BW × N`, `Load: Bodyweight`, or `0 kg × 8 · Climb reps -> 8 @ 0 kg [Apply]` across `SetRow`, `ExerciseContextStrip`, `ExerciseDetailSheet`, and `WorkoutDetailSheet`.
3. **1024px (`lg`) vs 1280px (`xl`) breakpoint math:** Asymmetric `7/5` grids activate only at `xl:grid-cols-12`, and `MainExercisesPanel` removes the `82px` trend pill so exercise names remain legible at `1024px`.
4. **Mobile (`390px`) chrome & keyboard-open collisions:** `RoutineEditorSheet` (`z-50`) stacks above `BottomNav` (`z-40`); `RestBar` and `LiveSessionPill` carry `.mobile-bottom-chrome`; `PwaRegister` clears the `h-14` desktop top bar (`lg:top-16 lg:left-[232px]`).
5. **Stats deep-link & chart correctness:** `?tab=muscles` opens `Muscles` in `Weekly Sets` (`volume`) mode, manual click resets to `Recovery`; 6-month chart highlights strictly one selected month bar and renders negative deltas in `text-coral`; Year/Multi-Year heatmap cells remain readable in Light Mode.

---

### Task 1: Obsidian Precision Tokens, Radius Scale & PWA Chrome
**Files:**
- Modify: `src/app/globals.css`, `src/app/layout.tsx`, `src/app/manifest.ts`, `src/components/theme/theme-provider.tsx`, `src/components/ui/glass-switch.tsx`, `src/components/shell/boot-splash-overlay.tsx`, `src/components/auth/sync-unlock-card.tsx`
- Test: `src/app/__tests__/glass-performance.test.ts`

**Interfaces:**
- Produces CSS custom properties `--surface-canvas`, `--surface-sidebar`, `--surface-card`, `--surface-sub`, `--surface-elevated`, `--surface-track`, `--accent-amber-ink`, `--bm-base-filter` and flat matte utility classes `.surface-glass-card`, `.surface-glass-pill`, `.liquid-pill-primary`, `.liquid-pill-glass`, `.liquid-input-well`, `.surface-elevated-sheet`, `.surface-floating-bar`.

- [ ] Rewrite `src/app/globals.css` (~290–330 LOC) to Obsidian Precision tokens (dark `#09090b`/`#0c0d10`/`#111216`/`#0d0e12`/`#181a20`, light `#f6f7f9`/`#ffffff`/`#f0f2f5`/`#e8ecf2`/`#525c6b`), exact radius tokens, browser surface theming (`::selection`, `caret-color`, thin scrollbars, `text-underline-offset`), accessible `:focus-visible` rings on inputs, calm hover transitions (no `scale(1.02)` jitter), complete `prefers-reduced-motion`, sculpted `--bm-base-filter`, and Tier 1-only `backdrop-filter` disabled under `html.keyboard-open`.
- [ ] Sync `#09090b` / `#f6f7f9` theme colors in `layout.tsx`, `manifest.ts`, `theme-provider.tsx`; flatten `glass-switch.tsx`, `boot-splash-overlay.tsx` (removing dead `--canvas-ambient`), and `sync-unlock-card.tsx`.
- [ ] Update `src/app/__tests__/glass-performance.test.ts` for `#09090b`/`#f6f7f9` and flat surface utilities while preserving every performance invariant; verify with `npx vitest run src/app/__tests__/glass-performance.test.ts`.

---

### Task 2: Docked Navigation Rail, Edge-to-Edge Desktop Top Bar & Fixed Chrome
**Files:**
- Modify: `src/components/shell/desktop-sidebar.tsx`, `src/components/shell/app-shell.tsx`, `src/components/shell/bottom-nav.tsx`, `src/components/shell/command-palette.tsx`, `src/components/shell/pwa-register.tsx`, `src/components/shell/undo-toast.tsx`, `src/components/workout/live-session-pill.tsx`, `src/components/workout/rest-bar.tsx`
- Test: `src/components/shell/__tests__/shell.test.tsx`

**Interfaces:**
- `AppShell` renders full-width `app-shell-container` (`flex-1 min-w-0`), edge-to-edge sticky `h-14` Desktop Top Bar on `lg+` non-workout routes (state-aware `Resume` live session or `+ Quick Workout` freestyle launcher + theme toggle + `Quick jump... ⌘K`), and `<main>` owning `max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6` (unpadded on `/workout`).

- [ ] Redesign `DesktopSidebar` as a full-height `232px` docked rail (`bg-[var(--surface-sidebar)] border-r border-border`) with grouped sections (`TRAINING`, `ANALYTICS`, `SYSTEM`) and cobalt-accented matte active rows.
- [ ] Update `AppShell` with edge-to-edge desktop top bar, live-session integration, and clean `<main>` padding ownership.
- [ ] Polish `BottomNav` (`rounded-2xl` matte bar, flat active indicator), `LiveSessionPill` (`lg:hidden`, `mobile-bottom-chrome`, higher mobile bottom clearance, `rounded-xl`), `CommandPalette` (`bg-surface-elevated` selection, `Home` copy, `rounded-xl`), `PwaRegister` (`lg:top-16 lg:left-[232px]`), `UndoToast` (`lg:left-[232px]`), and `RestBar` (`lg:left-[232px]`, `mobile-bottom-chrome`, `bg-[var(--surface-track)]`).
- [ ] Run `npx vitest run src/components/shell/__tests__/shell.test.tsx`.

---

### Task 3: BodyMap Framing/Blending & Weighted Lift `0 kg` / `BW` Fixes
**Files:**
- Create: `src/lib/exercises/format.ts` (shared `formatEquipment` & `isWeightedEquipment` helpers)
- Modify: `src/components/muscles/body-map.tsx`, `src/components/workout/set-row.tsx`, `src/components/workout/exercise-context-strip.tsx`, `src/components/workout/exercise-card.tsx`, `src/components/workout/workout-stage.tsx`, `src/components/workout/workout-detail-sheet.tsx`, `src/components/stats/exercise-detail-sheet.tsx`, `src/components/exercises/exercise-picker-sheet.tsx`
- Test: `src/components/muscles/__tests__/body-map.test.tsx`, `src/components/workout/__tests__/workout-stage.test.tsx`, `src/components/stats/__tests__/exercise-detail-sheet.test.tsx`

**Interfaces:**
- `formatEquipment(eq: EquipmentKind): string` and `isWeightedEquipment(eq?: EquipmentKind): boolean` exported from `@/lib/exercises/format`.
- `ExerciseCardProps` and `SetRowProps` accept optional `equipment?: EquipmentKind`.

- [ ] Create `src/lib/exercises/format.ts`.
- [ ] Fix `BodyMap`: bounded flex `overflow-hidden` wrapper on both loaded and `body-map-loading` states, `min-h-0` SVG without `overflow-visible`, `imgLoaded` fallback fade (`opacity-0` preserving DOM node), `focus-visible:outline-none` on muscle `<g>`, flat matte view toggle & callout.
- [ ] Fix weighted lift `0 kg` / `BW` bugs across `SetRow`, `ExerciseContextStrip`, `ExerciseDetailSheet`, and `WorkoutDetailSheet`, threading `equipment` from `WorkoutStage` -> `ExerciseCard` -> `SetRow`, and formatting equipment labels cleanly in `ExercisePickerSheet`.
- [ ] Add regression tests and run targeted Vitest suites.

---

### Task 4: Home & Active Workout (Plus All Workout Modals)
**Files:**
- Modify: `src/app/page.tsx`, `src/components/muscles/seven-day-strip.tsx`, `src/components/workout/workout-stage.tsx`, `src/components/workout/workout-stage-bars.tsx`, `src/components/workout/exercise-card.tsx`, `src/components/workout/set-row.tsx`, `src/components/workout/muscle-distribution-sheet.tsx`, `src/components/workout/keypad-sheet.tsx`, `src/components/workout/finish-sheet.tsx`, `src/components/workout/workout-detail-sheet.tsx`, `src/components/workout/active-session-conflict-dialog.tsx`, `src/components/workout/muscle-focus-dialog.tsx`
- Test: `src/components/workout/__tests__/workout-stage.test.tsx`, `src/components/workout/__tests__/keypad-sheet.test.tsx`, `src/components/workout/__tests__/finish-sheet.test.tsx`

- [ ] Rebuild `HomePage`: strip duplicate outer padding, add Zenith 4-KPI row (Weekly Goal, 7-Day Sets, Bodyweight, Weekly Streak + optional recovery nudge), `xl:grid-cols-12` 2-column bento (`Full Body A` hero without eyebrow kicker or muscle pill clutter + footer `Freestyle` / `Pick Muscles`, clickable `Recent Sessions` opening `WorkoutDetailSheet` + empty state, right-side bounded `Last 7 Days` BodyMap).
- [ ] Rebuild Active Workout: flush `sticky top-0` header with clean `Muscles` button, calm `exercises.length === 0` empty card, flat scannable `ExerciseCard` & `SetRow` (tightened mobile columns, `gap-1.5` touch spacing, quiet inline Rest/Notes, subtle `+ Add Exercise` + accessible coral `Discard`), and unified `rounded-t-2xl sm:rounded-xl` matte workout modals.
- [ ] Run all workout tests.

---

### Task 5: Routines, Stats, Exercises, Settings & Onboarding
**Files:**
- Routines: `src/app/routines/page.tsx`, `src/components/routines/schedule-switcher.tsx`, `src/components/routines/routine-list.tsx`, `src/components/routines/routine-editor-sheet.tsx`
- Stats: `src/app/stats/page.tsx`, `src/components/stats/monthly-report-view.tsx`, `src/components/muscles/muscle-distribution-bars.tsx`, `src/components/stats/main-exercises-panel.tsx`, `src/components/stats/gym-calendar-panel.tsx`, `src/components/stats/muscle-recovery-panel.tsx`, `src/components/stats/body-metrics-panel.tsx`, `src/components/stats/exercise-detail-sheet.tsx`, `src/components/stats/share-card-carousel.tsx`
- Exercises: `src/app/exercises/page.tsx`, `src/components/exercises/calisthenics-ladder-strip.tsx`, `src/components/exercises/exercise-picker-sheet.tsx`
- Settings & Onboarding: `src/app/settings/page.tsx`, `src/components/settings/modules-panel.tsx`, `src/components/settings/sync-panel.tsx`, `src/components/settings/offline-art-panel.tsx`, `src/components/settings/suite-bridge-panel.tsx`, `src/components/settings/webdav-panel.tsx`, `src/components/settings/backup-panel.tsx`, `src/components/settings/gym-profile-sheet.tsx`, `src/components/settings/import-wizard-sheet.tsx`, `src/components/onboarding/onboarding-wizard.tsx`, `src/components/onboarding/onboarding-steps.tsx`, `src/lib/settings/modules.ts`
- Tests: `src/app/__tests__/stats-tab-routing.test.tsx`, `src/components/stats/__tests__/monthly-report-view.test.tsx`, `src/components/stats/__tests__/gym-calendar-panel.test.tsx`, `src/components/routines/__tests__/routine-list.test.tsx`

- [ ] Redesign Routines: compact Schedule bar with `Edit Queue` expansion, decluttered routine cards, single header `Import`, progressive disclosure for Starter Programs when `routines.length > 0`, `z-50` `RoutineEditorSheet` with stacked mobile header + bounded BodyMap.
- [ ] Redesign Stats: remove `Gym Profiles` header button and `+ 6.2 compact cars` Overview copy; 4 focused tabs (`Overview` | `Calendar` | `Muscles` | `Body`), Zenith 4-KPI + `xl:grid-cols-12` charts, fixed single-bar 6-month highlight + coral negative deltas, `sidePanel` slot for `MainExercisesPanel` (without `82px` pill), thin `MuscleDistributionBars`, theme-aware flat Year/Multi-Year heatmap, plain recovery copy.
- [ ] Redesign Exercises: `Library` | `Favorites` | `Progressions` tabs, single filter toolbar with `Already Used`, unified flat `divide-y` list, responsive grid for `CalisthenicsLadderStrip`.
- [ ] Redesign Settings & Onboarding: aligned 2-column Preferences grid, 5 one-tap Goal Presets + plain-language module/onboarding copy, matte `rounded-xl` cards & `rounded-lg` buttons across all sub-panels and dialogs.
- [ ] Run updated Vitest suites across routines, stats, exercises, settings, and onboarding.

---

### Task 6: Impeccable Detector, Visual Render Verification & Full Build Gate
- [ ] Run `& "C:\Users\Nathan\.gemini\config\plugins\impeccable\skills\impeccable\scripts\impeccable.cmd" detect --json --changed` and fix any findings.
- [ ] Start local dev server and visually verify rendered screenshots across desktop (`1440×900`), tablet (`1024×768`), and mobile (`390×844`) in dark & light mode for Home, Active Workout, Routines, Stats (all 4 tabs), Exercises, and Settings; fix any visual blemish immediately.
- [ ] Run full verification gate in one compiled command: `npm run lint; npx tsc --noEmit; npm test; npm run build`.
