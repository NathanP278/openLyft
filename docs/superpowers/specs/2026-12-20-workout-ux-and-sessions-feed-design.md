# Workout Floor UX Upgrades & Hevy-Style Sessions Feed — Design

**Date:** 2026-12-20
**Status:** Approved
**Scope Size:** Project (7 coordinated capabilities across active workout, routine editor, rest timer/audio, recap share card, dashboard, navigation, and a new `/sessions` feed page)

---

## 1. Intent & Why

openLyft's gym-floor logging and workout history have several friction points that get in the way during and right after training:

- Single-side exercises do not automatically track left/right sides even though the exercise catalog already knows which movements are unilateral.
- The rest timer silently respects mute by default, counts upward into `+overtime` forever instead of ending cleanly, and only lets you toggle default vs. Off on an exercise card rather than picking a duration.
- Changing set types or deleting sets during a workout feels broken/unreliable (intensifier set types are hidden behind a Settings toggle, and mobile `.touch-target::after` hitboxes collide on cramped set rows), while routine creation/editing has no set-type picker at all.
- Exercises cannot be reordered mid-workout, and routines lack both a clean reorder experience and a Replace Exercise button.
- The post-workout Weekly Streak card's fire icon visually glitches and disappears, especially in dark mode.
- The Dashboard's compact 4-row Recent Sessions widget is too cramped for reviewing past training; a dedicated, scrollable Hevy-style **Sessions** feed makes workout history scannable, motivating, and rich without cluttering the Dashboard.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Auto-unilateral logging (#1):** Single-side exercises automatically initialize with `L/R` sides across all workout entry points, with a quick on-card `L/R` toggle to override any exercise.
2. **Reliable, editable, non-overtime rest timer (#2):** Rest timer chimes audibly even when silent-respect is off, finishes cleanly at `0:00` without counting overtime anywhere in the app, and allows changing rest duration from both the exercise card and the active rest bar.
3. **Working set controls & set types everywhere (#3):** Add, delete, and change set types (`Normal`, `Warmup (W)`, `Drop (D)`, `Failure (F)`, `Rest-Pause (RP)`, `Cluster (C)`) reliably in both active workouts and routine creation/editing—always available without enabling a hidden Settings module.
4. **Compact exercise reorder + routine exercise replace (#4):** Reorder exercises via a compact drag + up/down sheet in both active workouts and routine editing, and replace any exercise slot in routine editing via a dedicated Replace button.
5. **Rock-solid post-workout Weekly Streak card (#5):** Fix the fire badge visual glitch/disappearance across dark, light, and transparent share-card themes (and keep PNG export visually consistent).
6. **Dashboard cleanup + dedicated Hevy-style Sessions feed (#6):** Remove Recent Sessions from Dashboard, move `Sessions` into primary navigation (`Home · Sessions · [+] · Routines · Stats` on mobile; added to desktop sidebar), and build `/sessions` as a scrollable feed of preview cards tapping into an upgraded Hevy-style `WorkoutDetailSheet`.

### Non-Goals
- No social/multi-user networking features (likes, comments, followers, public profiles) on the Sessions feed—it is a personal workout feed inspired by Hevy's card layout.
- No IndexedDB schema version bump or breaking migration; all storage changes must be additive and backward-compatible with existing local DBs, JSON backups, WebDAV, and cloud sync.
- No external catalog rebuild requiring `GYMMANE_DIR` / `OPENGYM_DIR` env vars at runtime.
- No new drag-and-drop npm dependency (`@dnd-kit`); use already-installed `motion/react`.

### Anti-Goals (what would make this fail even if it technically works)
- Mobile set-row or set-picker taps misfiring onto adjacent buttons (PREV/weight/next row).
- Opening a session detail from `/sessions` and closing it losing the user's scroll position in the feed.
- Rest timer staying stuck in `+0:xx` overtime in `RestBar`, `PocketLock`, `LiveSessionPill`, or `DesktopTopBar`.
- Streak flame badge vanishing or clipping inside the scroll-snap `ShareDeckShell` in dark mode.
- Requiring users to hunt through Settings toggles to use unilateral sets or Drop/Failure/RP/Cluster set types.

---

## 3. Constraints

- **Stack:** Next.js App Router (client pages with Dexie IndexedDB + `useLiveQuery`), Tailwind v4, `motion/react`, `lucide-react`, Zustand (`useTimerStore`, `useUiStore`), Zod backup validation (`src/lib/db/backup.ts`), Vitest + Testing Library.
- **Design System:** Preserve openLyft's Obsidian Precision surfaces (`surface-glass-card`, `surface-elevated-sheet`, `surface-floating-bar`, `liquid-pill-primary`, `liquid-pill-glass`, `liquid-input-well`, cobalt/emerald/amber/coral/violet semantic tokens) across dark and light modes.
- **Audio / Web Platform Reality:** On web/PWA, `navigator.audioSession.type = 'transient'` (Safari 17+) maps to `AVAudioSessionCategoryPlayback` with `DuckOthers`—playing through the silent switch while ducking (not pausing) Spotify/Apple Music, and automatically restoring music volume when the `AudioContext` suspends. On older/other iOS Safari configurations where the hardware switch still overrides Web Audio, we combine `'transient'`, gesture-time `unlockAudio()`, and vibration fallback.
- **Accessibility & Motion:** Respect `prefers-reduced-motion` and existing dialog accessibility (`useDialogA11y`). Every interactive touch target remains >= 44px effective hit area without overlapping neighbors.

---

## 4. Approaches Considered

### Approach 1 — Shared UI Primitives + Additive Schema + Sheet-Based Detail *(Selected)*
- Extract reusable cross-surface primitives used by both Active Workout and Routines:
  - Shared `SetOptionsSheet` / picker (set types + duplicate/move/delete where applicable)
  - Shared `ExerciseReorderSheet` (compact single-line rows using `motion/react` `Reorder.Group` + Up/Down buttons)
  - Shared `RestDurationPicker` (preset chips + custom input, used by `ExerciseCard` and `RestBar`)
- Keep all data model changes strictly additive/optional (`RoutineSetTarget.type?: SetType`, runtime unilateral resolution with `eachSideDefault` fallback).
- Render `/sessions` feed cards that open the upgraded Hevy-style `WorkoutDetailSheet` on tap (preserving exact feed scroll position) and reuse `WorkoutRecapSheet` for "Share Recap".
- **Trade-off:** Modest upfront component abstraction in exchange for zero duplicated UI/hitbox logic across Workout and Routines, zero new npm dependencies, and 100% backward-compatible sync/backup.

### Approach 2 — Local, Per-File Implementations
- Implement set pickers, reorder UI, and rest editing separately inside `SetRow`, `RoutineEditorSheet`, `WorkoutStage`, and `RestBar`.
- **Trade-off:** Less refactoring upfront and zero coupling between surfaces, but duplicates touch/drag/picker code in 2–3 places and risks UI drift or regression of mobile hitbox bugs.

### Approach 3 — Add `@dnd-kit` + Dedicated `/sessions/[id]` Route
- Install `@dnd-kit/core` + `@dnd-kit/sortable` and navigate to `/sessions/[id]` pages instead of using a detail sheet.
- **Trade-off:** Deep-linkable session URLs, but adds new dependencies when `motion/react` is already installed and loses feed scroll position on back-navigation without custom scroll restoration.

**Decision:** User selected **Approach 1**.

---

## 5. Detailed Design

### 5.1 Auto-Unilateral for Single-Side Exercises (#1)

- **Shared resolution helper** (new helper in `src/lib/training/unilateral.ts` or `src/lib/workout/session-starters.ts`):
  - `resolveIsUnilateral(catalogEx?: CatalogExercise | null, config?: ExerciseConfig | null): boolean`:
    1. If `typeof config?.eachSide === 'boolean'`, return `config.eachSide` (explicit user override always wins).
    2. If `catalogEx?.eachSideDefault === true`, return `true`.
    3. Fallback name regex matching single-side patterns (`single[- ]?(arm|leg|hand|side)`, `one[- ]?(arm|leg|hand|side)`, `unilateral`, `bulgarian`, `split squat`, `lunge`, `step[- ]?up`, `side plank`, `suitcase`, `concentration curl`, `kickback`, `bayesian`, `pistol`, `shrimp`, `cossack`, `archer`, `meadows row`, `kroc row`) so catalog and custom exercises without `eachSideDefault` still auto-enable.
  - Also export a `buildUnilateralSides(weightKg, reps, durationSec, origin)` helper and a `convertExerciseUnilateral(exercise, enableUnilateral)` helper for toggling mid-workout.
- **Apply consistently across all workout entry points:**
  - `startWorkoutFromRoutine` (`src/lib/workout/session-starters.ts`): pass `catalogMap` (optional parameter, backward-compatible) and use `resolveIsUnilateral(catalogMap?.get(slot.exerciseId), cfg)` for both `setTargets` and fallback set generation (applying to working sets; warmups remain single-row unless already unilateral or user converts).
  - `startSelectedExercisesWorkout` & `startMuscleWorkout` (`src/lib/workout/session-starters.ts`): pass `exerciseConfigs` (optional) and initialize unilateral `sides` via `resolveIsUnilateral(c, cfg)`.
  - `appendExerciseToDraft` (`src/components/workout/workout-stage-helpers.ts`): accept optional `config?: ExerciseConfig` and initialize unilateral `sides` via `resolveIsUnilateral(exercise, config)`.
  - `swapActiveExercise` (`src/lib/workout/session-engine.ts`): accept `isUnilateral?: boolean` on `replacement` so replacing a bilateral exercise with a unilateral one (or vice versa) updates remaining undone sets' `sides` shape cleanly while preserving already-completed sets untouched.
  - `appendSetToExercise` (`src/components/workout/workout-stage-helpers.ts`): already copies `last?.sides`, and also fall back to `isUnilateral` if `ex.sets` is empty.
- **Per-exercise L/R toggle during workout** *(builder/design proposal)*:
  - Add a compact `L/R` pill toggle in `ExerciseCard`'s action toolbar (alongside Rest Timer and Notes).
  - Toggling it converts undone sets (and if converting to bilateral, merges L/R conservatively using completed or L side values) in the current draft AND persists `{ id: exercise.exerciseId, eachSide: nextValue, updatedAt }` in `db.exerciseConfigs` so the choice sticks for future workouts.
- **Settings module cleanup *(builder/design call)*:** Default `modules.unilateral` to `true` in `createDefaultUserSettings` (`src/lib/settings/modules.ts`), do not gate auto-unilateral behind that flag, and remove the now-redundant `Unilateral L/R Sets` toggle from `ModulesPanel` UI (keeping the field in `UserSettings` & `backup.ts` for full backward compatibility with sync/backups and updating `GOAL_PRESETS` copy).

---

### 5.2 Rest Timer: Audible Chime, No Overtime & Editable Duration (#2)

- **Audible sound despite mute status (`src/lib/pwa/sound.ts`, `src/lib/settings/modules.ts`, `src/components/settings/modules-panel.tsx`):**
  - Default `audioRespectSilentSwitch` to `false` in `createDefaultUserSettings`.
  - *(Design call)* Keep `navigator.audioSession.type = 'transient'` when `respectSilentSwitch === false` (already in `sound.ts`), rather than `'playback'`, because `'transient'` plays over the silent switch while ducking Spotify/Apple Music instead of pausing background music.
  - *(Design call)* Pass `respectSilentSwitch={false}` unconditionally to `RestBar` from `WorkoutStage` so both new and existing users (who previously had `audioRespectSilentSwitch: true` persisted in IndexedDB) immediately get audible rest-done chimes without needing to flip a setting. Remove the obsolete `Respect Silent Switch` switch from `ModulesPanel` UI while keeping `audioRespectSilentSwitch` in `UserSettings` & `backup.ts` for sync/backup compatibility.
  - Call `unlockAudio()` on set completion, timer edit, and rest bar taps so the `AudioContext` is resumed inside a user gesture before the timer expires.
  - Remove the `overtimeMs <= LATE_END_MS` (2.5s) chime suppression when the timer expires while the tab was briefly throttled/backgrounded: as long as `chimeFiredForEndsAt !== state.endsAt`, fire the chime once when `now >= endsAt`, then mark it finished.
- **Finish cleanly without overtime (`src/lib/pwa/timer-store.ts`, `src/components/workout/rest-bar.tsx`, `src/components/workout/pocket-lock.tsx`, `src/components/workout/live-session-pill.tsx`, `src/components/shell/app-shell.tsx`):**
  - When `now >= endsAt` in `useTimerStore`:
    - Fire `shouldChime: true` once for that `endsAt`.
    - Transition the timer to a brief `done` / finished state (`remainingMs: 0`, `overtimeMs: 0`, `finished: true`) rather than counting `+0:01, +0:02` overtime.
    - `RestBar` displays a clean emerald `"Rest complete · 0:00"` confirmation pill for ~1.8s (or immediately dismissible on tap), then calls `skipTimer()` + `onClearTimer()` automatically to clear `restEndsAt` / `holdEndsAt` from `db.activeWorkout`.
    - `hydrateFromDraft` ignores already-expired `restEndsAt` / `holdEndsAt` timestamps (`<= Date.now()`) instead of resurrecting stale overtime timers on reload.
    - Remove all `+${formatOvertimeMs(...)}` rendering from `RestBar`, `PocketLock`, `LiveSessionPill`, and `DesktopTopBar` (`app-shell.tsx`): once `endsAt <= now`, show `0:00` / return to normal elapsed session clock.
- **Editable rest timer (`RestDurationPicker` shared component):**
  - Preset chips: `Off`, `30s`, `45s`, `60s`, `90s`, `2m`, `3m`, `5m` + custom duration input (minutes + seconds or seconds stepper, `-15s` / `+15s`).
  - **On `ExerciseCard`:** Tapping the rest chip (`1min 30s` / `Off`) opens `RestDurationPicker` anchored/sheet-style instead of only toggling default vs. Off. Applying updates `restSecOverride` on all working sets of that exercise immediately. *(Design call — persistence & precedence):* When the chosen duration is `> 0`, also persist `restSec` into `db.exerciseConfigs` so freestyle and muscle-picker workouts remember it (updating `appendExerciseToDraft` and `startSelectedExercisesWorkout` to read `cfg?.restSec`); when choosing `Off` (`0`), keep it session-only so turning rest off once does not permanently silence future workouts. Explicit `RoutineSlot.restSec` continues to take precedence for routine workouts (routine defaults remain editable in `RoutineEditorSheet`).
  - **On active `RestBar`:** Tapping the countdown time (`1:24`) opens `RestDurationPicker` (with presets + custom time) to immediately replace the remaining countdown (calling a new `setTimerDuration(sec)` action on `useTimerStore` and persisting `restEndsAt` / `restTotalSec` to the active draft), alongside keeping quick `-15s` / `+15s` / `Skip` buttons.

---

### 5.3 Set Controls & Set Types in Active Workout and Routines (#3)

- **Root-cause fixes for active workout (`src/components/workout/set-row.tsx`, `src/components/workout/workout-stage.tsx`, `src/app/globals.css`):**
  - **Un-gate intensifier set types:** Always show all 6 set kinds (`Normal`, `Warmup (W)`, `Drop (D)`, `Failure (F)`, `Rest-Pause (RP)`, `Cluster (C)`) in both active workouts and routine editing without requiring `effectiveSettings.modules.intensifiers` to be enabled. *(Design call)* Remove the obsolete `Advanced Set Types` gating switch from `ModulesPanel` UI while retaining `modules.intensifiers` in `UserSettings` & `backup.ts` for sync/backup compatibility.
  - **Fix mobile hitbox collision & flaky inline popover:**
    - In `SetRow`, remove `.touch-target` pseudo-element overlap on tightly packed 30px/44px grid columns (replace with clean minimum hit dimensions on the button itself or isolated `z-10` / proper column width `36px` so adjacent PREV/row hitboxes never steal taps from the SET badge).
    - Replace the inline expanding `motion.div` menu inside `SetRow` with a shared **`SetOptionsSheet`** (compact bottom sheet on mobile / centered popover modal on desktop via `useDialogA11y` and portal/overlay, so it can never be clipped by `overflow-hidden` cards or missed on mobile taps).
    - Inside `SetOptionsSheet` for active workouts:
      - 6 clear, color-coded Set Type buttons with active highlight (`Normal`, `Warmup · W`, `Drop · D`, `Failure · F`, `Rest-Pause · RP`, `Cluster · C`) + short 3-word subtitle for each.
      - Clear action row: **Duplicate Set**, **Move Up / Down**, and a prominent red **Delete Set** button (with existing Undo toast).
  - **Adding sets during workout:** Keep `Add Set` + `Add Warm-Up Sets` on `ExerciseCard`, ensuring newly added sets inherit unilateral `L/R` and exercise rest timer cleanly. Also allow deleting down to 0 sets or deleting any set cleanly (if last working set is deleted, exercise remains with Add Set available).
- **Routine making/editing set types (`src/types/workout.ts`, `src/lib/db/backup.ts`, `src/components/routines/routine-editor-sheet.tsx`, `src/lib/workout/session-starters.ts`, `src/app/page.tsx` / `/sessions`):**
  - Add optional `type?: SetType` to `RoutineSetTarget` in `src/types/workout.ts` (default `'normal'` when absent) and add `type: z.enum(['normal', 'drop', 'failure', 'restPause', 'cluster']).optional()` to `RoutineSetTargetSchema` in `src/lib/db/backup.ts`.
  - In `RoutineEditorSheet`, convert each set's static badge (`<span>`) into a real interactive `<button>` styled with the exact same color coding as `SetRow` (`W` amber, `D` cobalt, `F` coral, `RP`/`C` violet, numeric normal). Tapping it opens the shared `SetOptionsSheet` (showing all 6 set types + Duplicate Set + Remove Set).
  - In `ensureSlotSetTargets` and `syncSlotFromTargets`, preserve `type` on every `RoutineSetTarget`. When adding a new working set in `RoutineEditorSheet`, default `type: 'normal'`.
  - In `startWorkoutFromRoutine`, pass `type: target.phase === 'warmup' ? 'normal' : (target.type ?? 'normal')` into the generated `WorkoutSet`.
  - When saving a completed workout as a routine (`handleSaveSessionAsRoutine`), populate `setTargets` preserving each set's `phase` and `type` (as well as target reps/weight).

---

### 5.4 Compact Exercise Reorder (Active Workout + Routines) & Routine Replace Exercise (#4)

- **Shared `ExerciseReorderSheet` (`src/components/workout/exercise-reorder-sheet.tsx`):**
  - Accessible modal/bottom sheet (`useDialogA11y`) accepting an ordered list of `{ id, name, artSlug?, subtitle, supersetGroupId? }` items and returning the new order on confirm (or applying live with instant Cancel/Done).
  - Uses `motion/react` `Reorder.Group` (`axis="y"`) with explicit drag handles (`GripVertical`) so touch scrolling doesn't fight dragging, PLUS accessible `ArrowUp` / `ArrowDown` buttons on each compact single-line row for one-tap or keyboard reordering.
  - **In Active Workout (`WorkoutStage`):**
    - Add a `Reorder` button (`ArrowUpDown` icon) in the workout header/toolbar area (when `draft.exercises.length >= 2`).
    - Add pure `reorderExercises(draft, orderedIds)` (or `fromIdx, toIdx`) in `src/lib/workout/session-engine.ts` and persist via `mutateDraft`.
  - **In Routine Editor (`RoutineEditorSheet`):**
    - Add a `Reorder` button (`ArrowUpDown` icon) in the Exercises section header next to `Add Exercise` (when `slots.length >= 2`), opening the same `ExerciseReorderSheet` (with `z-[60]` above the routine sheet, suspending the parent `useDialogA11y` while open).
    - Replace the per-card Up/Down arrow pair on routine cards with this cleaner Reorder sheet + Replace button so card headers stay uncluttered on mobile.
- **Replace Exercise in Routine Editor (`RoutineEditorSheet`):**
  - Add a **Replace (`ArrowLeftRight`)** button on each exercise card header (next to Remove `Trash2`), matching `ExerciseCard`'s active-workout Replace button.
  - Tapping Replace opens `ExercisePickerSheet` in single-select mode (`multiSelect={false}`, title `"Replace Exercise"`), pre-filtered to the replaced exercise's `primaryMuscle`.
  - On selection:
    - Updates `slot.exerciseId` and `slot.nameSnapshot` to the new exercise.
    - Preserves `slot.sets`, `slot.warmupSets`, `slot.restSec`, `slot.supersetGroupId`, `slot.supersetMode`, `slot.note`, and per-set `phase` & `type` in `slot.setTargets`.
    - Resets `targetWeightKg` to `null` (both on slot and each `setTarget`) since working loads don't transfer across different movements.
    - Adapts hold vs. reps fields cleanly if switching between a hold exercise and a rep-based exercise.

---

### 5.5 Post-Workout Weekly Streak Card & Fire Icon Fix (#5)

- **Root causes identified:**
  1. `StreakFlameBadge` applies CSS `drop-shadow-[...]` directly onto an `<svg>` inside `ShareDeckShell`'s horizontal `overflow-x-auto snap-x snap-mandatory` track, which sits inside `.surface-elevated-sheet` (`backdrop-filter: blur(16px); transform: translateZ(0)`). WebKit/Chromium GPU compositing frequently clips or fails to paint filtered SVGs inside nested `backdrop-filter` + scroll-snap layers, making the flame vanish or flicker—especially on dark cards.
  2. The `<text>` inside the SVG uses `stroke="#111216" strokeWidth="8" paintOrder="stroke fill"` with CSS custom property `var(--font-sans)` inside SVG, which mis-renders/obscures the figure on dark mode when `paint-order` or font resolution glitches.
  3. The flame wrapper (`w-28 h-32`) lacks `shrink-0` and explicit SVG `width`/`height` attributes, allowing flex compression inside the fixed `aspect-[4/5] max-h-[430px]` card.
  4. The milestone progress bar track in `WorkoutRecapSheet` uses `bg-current/10`, which can render inconsistently in dark mode compared to explicit theme track tokens.
- **Fix (`src/components/share/streak-flame-badge.tsx`, `src/components/workout/workout-recap-sheet.tsx`, `src/lib/analytics/share-cards.ts`):**
  - Remove CSS `drop-shadow` filter from the `<svg>`; instead give the flame clean SVG `<linearGradient>` fills (unique `useId()` gradient IDs so multiple cards on screen never collide!) and a subtle non-filtered radial glow `<div>` behind it if desired.
  - Give `<svg>` explicit `width={112} height={124}` + `shrink-0` on the container so it never collapses.
  - Render the streak number as crisp HTML overlay text centered over the lower flame belly (`tabular-nums`, explicit high-contrast fill + clean dark/light `text-shadow` halo instead of SVG `paintOrder="stroke fill"`), ensuring 100% legibility in `dark`, `light`, and `transparent` themes.
  - Replace `bg-current/10` on the milestone bar track in `WorkoutRecapSheet` with explicit per-theme classes (`bg-slate-900/10` light, `bg-white/15` transparent, `bg-white/10` dark).
  - Verify `drawFlameBadgeOnCanvas` in `src/lib/analytics/share-cards.ts` matches the updated dark/light/transparent visual look cleanly.

---

### 5.6 Dashboard Cleanup, Navigation Update & Hevy-Style Sessions Feed (#6)

- **Dashboard (`src/app/page.tsx`):**
  - Remove the `Recent Sessions` section completely from the Dashboard (and remove unused session-detail sheet/handlers from `HomePage`).
  - Rebalance the main Dashboard layout below the 4 KPI cards so Today's Scheduled / Active Session card and the Last 7 Days Muscle Map + Top Muscles sit cleanly without dead vertical whitespace on desktop (`xl`) or mobile.
  - *(Builder proposal)* Add a subtle `"View Sessions ›"` link in the Dashboard header or Last 7 Days card footer for quick discovery.
- **Navigation (`src/components/shell/bottom-nav.tsx`, `src/components/shell/desktop-sidebar.tsx`, `src/components/shell/app-shell.tsx`, `src/lib/motion.ts`):**
  - **Mobile Bottom Nav:** Left: `Home` (`/`), `Sessions` (`/sessions`, e.g., `History` or `ListOrdered` / `ScrollText` icon) · Center: `[+]` Quick Start · Right: `Routines` (`/routines`), `Stats` (`/stats`).
  - **Mobile Top Header (`app-shell.tsx`):** Add a crisp `Exercises` (`Dumbbell`) icon button right beside the `Settings` icon button so the Exercise Library stays 1 tap away from every screen on mobile.
  - **Desktop Sidebar:** Primary items become `Home`, `Sessions`, `Routines`, `Exercises`, `Stats`; Secondary stays `Settings`.
  - **Route Transition Order (`src/lib/motion.ts`):** Update `ROUTE_ORDER` to `['/', '/sessions', '/routines', '/workout', '/stats', '/exercises', '/settings']`.
  - **Command Palette (`src/components/shell/command-palette.tsx`):** Add `/sessions` jump target if command palette lists routes.
- **Sessions Feed Page (`src/app/sessions/page.tsx` + modular components under `src/components/sessions/`):**
  - **Top Header + Search/Filter Bar:**
    - Search input (matches workout name, exercise name, or session note).
    - Filter pills: `All`, `PRs Only`, plus a **21-muscle granular filter** dropdown/picker (matching any session that trained the selected granular muscle from `MUSCLES_21` — e.g., `Lats`, `Upper Back`, `Side Delts`, `Biceps`, `Quadriceps`) and optional Routine filter.
  - **Scrollable Feed of Preview Cards (Hevy-style, Option A):**
    - Ordered reverse-chronologically (`startedAt` desc) with clean incremental pagination / "Load more" (e.g., 20 cards per page so hundreds of sessions stay buttery smooth).
    - Each **Session Feed Card** displays:
      - **Header:** Workout title, formatted date & time (e.g., `Dec 20, 2026 · 6:15 PM`), optional gym / Deload badge, and a **vs. last-time volume delta pill** (comparing working volume against the previous session with the same `routineId` or matching normalized `name`, e.g., `+6% vol` emerald / `-3% vol` muted, omitted when no prior comparable session exists).
      - **KPI Strip:** Duration, Volume, Working Sets, PR count (amber trophy highlight when `> 0`).
      - **Muscle Split (21 granular muscles) + Mini Body Map:** Compact horizontal Muscle Split percentage bars using `computeMuscleSetDistribution(...).rows` (top 3 granular muscles with `%` + `+N more`) paired with a compact `BodyMap` thumbnail (`size="compact"`, non-interactive preview).
      - **Session Note** (if present, clamped to 2 lines).
      - **Exercise Preview List (first 3–4 exercises):** Each row shows `ExerciseArt` thumbnail, exercise name, set count (e.g., `4 sets`), best working set summary (e.g., `90 kg × 8`), Superset pill if linked, and a compact PR star/trophy if that exercise hit a PR. If more exercises exist: `"See all N exercises ›"`.
      - **Card Footer Quick Actions:** `Repeat` (copies workout to draft with conflict guard), `Share Recap` (opens `WorkoutRecapSheet` in historical mode), `Edit` (reopens finished workout), and `Delete` (with Undo toast).
    - Tapping the card body opens the upgraded **`WorkoutDetailSheet`** without navigating away, preserving exact feed scroll position.
- **Historical `Share Recap` semantics & `/stats` parity *(design call)*:**
  - When `Share Recap` is opened for a past session (from `/sessions` or `/stats`), `buildWorkoutRecap` supports historical anchoring: `workoutNumber` reflects the session's chronological rank (`sessions` with `finishedAt <= session.finishedAt`), `streak` is computed as of `session.date`, and `WorkoutRecapSheet` renders a historical header (`"Workout Recap"` + `session.name · session.date`, suppressing `"Nice work!"` and the current-milestone bar).
  - Also wire `Share Recap` into `WorkoutDetailSheet` on `/stats` (Calendar tab) so sharing works consistently everywhere a session detail sheet can be opened.
- **Upgraded `WorkoutDetailSheet` (`src/components/workout/workout-detail-sheet.tsx`) matching the attached Hevy screenshot:**
  - **Muscle Split section (21 granular muscles):** Horizontal percentage bars per granular muscle (`computeMuscleSetDistribution([session], catalogById).rows`, e.g., `Lats [████████] 42%`, `Upper Back [████] 26%`, `Biceps [███] 18%`) with a `"Show N more"` / `"Show less"` toggle when more than 3 granular muscles are worked (matching Screen 1's visual layout at 21-muscle granularity).
  - **Exercise Breakdown cards:**
    - `ExerciseArt` thumbnail + cobalt clickable exercise title (`onInspectExercise` opens `ExerciseDetailSheet` at `z-[60]`).
    - Exercise note rendered directly underneath the title in muted text (matching Screens 1 & 2).
    - Zebra-striped `SET` / `WEIGHT & REPS` table (matching Screens 1–3):
      - Colored set-type badge (`W` amber, `F` coral, `D` cobalt, `RP`/`C` violet, numeric normal).
      - Combined readable `WEIGHT & REPS` readout (e.g., `60 kg × 10 reps`, bodyweight/hold/unilateral formatted cleanly) with inline `@ 9 RPE` / `@ 1 RIR` right beside it when effort is logged.
      - Inline PR medals underneath the set text (`Weight`, `Volume`, `1RM` gold/amber badges, matching Screen 3 — extending `prBySetId` / `computeExerciseHistory` or live-PR detection to include set Volume PRs alongside Weight & 1RM!).
    - Violet `Superset` / `Jump Set` pill badge rendered on supersetted exercises (matching Screen 2).
  - **Action Bar:** Keep `Edit Workout`, `Repeat Workout`, `Save as Routine` (preserving set types!), `Share Recap`, and `Delete`.

---

## 6. Data Model & Backward Compatibility

- `RoutineSetTarget` (`src/types/workout.ts`): add optional `type?: SetType`. Existing routines without `type` default seamlessly to `'normal'`.
- `RoutineSetTargetSchema` (`src/lib/db/backup.ts`): add `type: z.enum(['normal', 'drop', 'failure', 'restPause', 'cluster']).optional()`.
- `UserSettings` (`src/lib/settings/modules.ts`): defaults update `modules.unilateral: true` and `audioRespectSilentSwitch: false` for new profiles; existing saved profiles still get auto-unilateral (un-gated) and audible rest-done chimes.
- Zero IndexedDB schema version bump required.

---

## 7. What's Left to the Builder

- Exact component file names and internal prop interfaces for the shared primitives (`SetOptionsSheet`, `ExerciseReorderSheet`, `RestDurationPicker`, `SessionFeedCard`, `SessionFiltersBar`).
- Exact SVG flame path geometry and gradient hex stops (must remain legible and crisp across `dark`, `light`, and `transparent` share card themes, matching `drawFlameBadgeOnCanvas`).
- Exact breakpoint spacing tweaks on the rebalanced Dashboard bento once Recent Sessions is removed.
- Optimizing `SessionFeedCard` memoization / PR computation across the feed so scrolling 50+ sessions stays fast (precomputing exercise PRs once per loaded workout slice rather than recomputing inside every card render).
- Comprehensive unit tests (Vitest) for unilateral starters/toggles, non-overtime timer lifecycle & audio session mode, routine set-type persistence & replace-slot behavior, reorder engine, streak badge rendering, and `/sessions` feed + filtering, plus headless visual verification in dark and light modes.
