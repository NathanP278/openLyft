# Workout Floor UX Upgrades & Hevy-Style Sessions Feed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver auto-unilateral exercise tracking, a non-overtime editable rest timer with mute-bypassing transient audio, reliable un-gated set-type/delete controls in active workouts and routines, compact exercise reordering + routine exercise replacement, a dark-mode-safe post-workout streak flame badge, and a dedicated Hevy-style `/sessions` feed with 21-muscle granularity replacing Dashboard Recent Sessions.

**Architecture:** Extract three shared modal/sheet UI primitives (`SetOptionsSheet`, `ExerciseReorderSheet`, `RestDurationPicker`) used by both Active Workout and Routine Editor so touch targets, drag/arrow reordering, and set-type pickers behave identically with zero duplicated logic. Keep all IndexedDB/backup schema updates strictly additive (`RoutineSetTarget.type?: SetType`) and add a pure `src/lib/sessions/session-metrics.ts` layer feeding both the new `/sessions` feed cards and the upgraded Hevy-style `WorkoutDetailSheet`.

**Tech Stack:** Next.js App Router (React 19 client pages), TypeScript, Dexie IndexedDB (`useLiveQuery`), Zustand (`useTimerStore`, `useUiStore`), Tailwind v4, `motion/react` (`Reorder.Group`), `lucide-react`, Zod (`src/lib/db/backup.ts`), Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-20-workout-ux-and-sessions-feed-design.md`

## Global Constraints

- Zero new npm dependencies (use already-installed `motion/react` for drag reordering; do not add `@dnd-kit`).
- Zero IndexedDB schema version bump; all data additions (`RoutineSetTarget.type`) must be optional and 100% backward-compatible with local DBs, JSON backups, WebDAV, and cloud sync.
- Preserve existing `UserSettings` fields (`modules.unilateral`, `modules.intensifiers`, `audioRespectSilentSwitch`) in TypeScript types and Zod schemas even after removing their obsolete UI switches from `ModulesPanel`.
- Audio session mode stays `'transient'` (not `'playback'`) when `respectSilentSwitch === false`, so chimes play over mute without pausing Spotify/Apple Music.
- Muscle Split bars and `/sessions` muscle filtering use **21 granular muscles** (`MUSCLES_21` via `computeMuscleSetDistribution(...).rows`), NOT the 6 broad radar groups.
- Mobile bottom nav is `Home · Sessions · [+] · Routines · Stats`; mobile top header adds `Exercises` (`Dumbbell`) beside `Settings`; desktop sidebar adds `Sessions`.
- Preserve Obsidian Precision surfaces (`surface-glass-card`, `surface-elevated-sheet`, `surface-floating-bar`, `liquid-pill-*`, `liquid-input-well`), `useDialogA11y`, and `prefers-reduced-motion`.
- No CSS `filter: drop-shadow(...)` on `<svg>` inside `ShareDeckShell` scroll-snap cards.

## Review Focus

1. **Mid-workout L/R toggle with partially completed sets:** Toggling unilateral mode when Set 1 is already `done` and Sets 2–3 are undone must preserve Set 1's logged values/completion state untouched while converting undone sets cleanly. *(Pinned in Task 1)*
2. **Throttled/backgrounded rest timer expiry vs. stale draft reload:** If `now - endsAt` is 8s on tab wake, `evaluateTick` must still fire `shouldChime: true` once and report `overtimeMs: 0`; on fresh page load, `hydrateFromDraft` must ignore already-expired `restEndsAt` (`<= now`) instead of chiming or showing overtime. *(Pinned in Task 2)*
3. **Routine slot replacement across rep-based ↔ hold-based exercises:** Replacing a rep exercise (with custom set types like `failure`) with a hold exercise (and vice versa) must preserve set count & set types, reset `targetWeightKg: null`, and cleanly swap `repsMin/repsMax` ↔ `targetDurationSec` without NaN or leftover conflicting fields. *(Pinned in Task 5)*
4. **Multiple `StreakFlameBadge` instances & edge counts (`0`, `1`, `105`):** Each badge must generate unique SVG gradient IDs (`useId`) so mounting multiple cards never breaks fills, must omit SVG `drop-shadow`, and must render legible HTML overlay text across `dark`, `light`, and `transparent` themes. *(Pinned in Task 6)*
5. **`/sessions` volume-delta divide-by-zero & secondary-muscle filtering:** Comparing against a prior session with `0 kg` working volume must return `null` (never `Infinity%`/`NaN%`), and filtering `/sessions` by a granular muscle must match sessions where that muscle was trained either primarily or secondarily (`sets > 0`). *(Pinned in Task 7 & Task 8)*

---

## File Structure

### New Files
- `src/lib/training/unilateral.ts` — Pure unilateral detection (`resolveIsUnilateral`), side-data builder, and mid-workout conversion (`convertExerciseUnilateral`).
- `src/components/workout/rest-duration-picker.tsx` — Shared modal/popover duration picker (`Off`, `30s`–`5m` presets + custom minutes/seconds input) used by `ExerciseCard` and `RestBar`.
- `src/components/workout/set-options-sheet.tsx` — Shared accessible set-options modal/sheet (all 6 set types + optional Duplicate, Move Up/Down, Delete Set) used by `SetRow` and `RoutineEditorSheet`.
- `src/components/workout/exercise-reorder-sheet.tsx` — Shared compact single-line reorder modal/sheet (`motion/react` `Reorder.Group` + Up/Down buttons) used by `WorkoutStage` and `RoutineEditorSheet`.
- `src/lib/sessions/session-metrics.ts` — Pure feed analytics helpers: feed-wide per-set PR map (`buildSessionPrMaps`), comparable prior-session volume delta (`computeSessionVolumeDelta`), and preview row builder (`buildExercisePreviewRows`).
- `src/components/sessions/session-filters-bar.tsx` — Search, `All` / `PRs Only`, 21-muscle granular filter picker, and routine filter for `/sessions`.
- `src/components/sessions/session-feed-card.tsx` — Hevy-style preview card (header + delta pill, KPI strip, 21-muscle split bars + compact `BodyMap`, note, 3–4 exercise preview rows, footer actions).
- `src/app/sessions/page.tsx` — Dedicated `/sessions` feed page with 20-card pagination, `WorkoutDetailSheet`, historical `WorkoutRecapSheet`, `ExerciseDetailSheet`, and `ActiveSessionConflictDialog`.

### Modified Files
- `src/lib/workout/session-starters.ts` — Auto-apply unilateral in routine/selected/muscle starters, pass `target.type`, read `cfg?.restSec`.
- `src/lib/workout/session-engine.ts` — Add `reorderExercises`; extend `swapActiveExercise` with `isUnilateral`.
- `src/components/workout/workout-stage-helpers.ts` — Auto-apply unilateral & `cfg?.restSec` in `appendExerciseToDraft`; fallback `isUnilateral` in `appendSetToExercise`.
- `src/lib/settings/modules.ts` & `src/components/settings/modules-panel.tsx` — Default `modules.unilateral: true`, `audioRespectSilentSwitch: false`; remove obsolete UI toggles while keeping schema fields.
- `src/lib/pwa/timer-store.ts`, `src/components/workout/rest-bar.tsx`, `src/components/workout/pocket-lock.tsx`, `src/components/workout/live-session-pill.tsx`, `src/components/shell/app-shell.tsx` — Remove overtime everywhere, remove `LATE_END_MS` chime suppression, add `setTimerDuration`, wire `RestDurationPicker`, auto-dismiss on finish, add mobile header `Exercises` button.
- `src/components/workout/set-row.tsx`, `src/components/workout/exercise-card.tsx`, `src/components/workout/workout-stage.tsx`, `src/components/workout/workout-stage-bars.tsx` — Fix hitbox overlap, wire `SetOptionsSheet`, `RestDurationPicker`, `ExerciseReorderSheet`, and per-exercise `L/R` toggle.
- `src/types/workout.ts`, `src/lib/db/backup.ts`, `src/components/routines/routine-editor-sheet.tsx` — Add `RoutineSetTarget.type?: SetType`, clickable set-type badge, `ExerciseReorderSheet`, and `Replace Exercise` button.
- `src/components/share/streak-flame-badge.tsx`, `src/lib/analytics/workout-recap.ts`, `src/components/workout/workout-recap-sheet.tsx`, `src/lib/analytics/share-cards.ts` — Fix dark-mode flame badge & progress bar track; add historical recap mode.
- `src/lib/analytics/exercise-stats.ts`, `src/components/workout/workout-detail-sheet.tsx`, `src/app/stats/page.tsx` — Add `isPrVolume`, upgrade `WorkoutDetailSheet` to Hevy layout (21-muscle horizontal split bars, exercise art/notes, zebra set table with inline `@ RPE/RIR`, `Weight`/`Volume`/`1RM` medals, Superset pill, `Share Recap`), wire `Share Recap` in `/stats`.
- `src/components/shell/bottom-nav.tsx`, `src/components/shell/desktop-sidebar.tsx`, `src/lib/motion.ts`, `src/components/shell/command-palette.tsx`, `src/app/page.tsx` — Add `Sessions` nav & route order; remove Recent Sessions from Dashboard and rebalance bento.

---

### Task 1: Auto-Unilateral Engine, Exercise Reorder Helper & Settings Cleanup

**Files:**
- Create: `src/lib/training/unilateral.ts`
- Modify: `src/lib/workout/session-starters.ts:92-215,367-426`
- Modify: `src/app/page.tsx:191-206` (pass `catalogMap: catalogById` into `startWorkoutFromRoutine`)
- Modify: `src/app/routines/page.tsx:78-98` (pass `catalogMap` into `startWorkoutFromRoutine`)
- Modify: `src/components/workout/start-workout-sheet.tsx:125-145,510-525` (pass `catalogMap` and `exerciseConfigs` into `startWorkoutFromRoutine` / `startSelectedExercisesWorkout`)
- Modify: `src/lib/workout/session-engine.ts:188-285`
- Modify: `src/components/workout/workout-stage-helpers.ts:68-131`
- Modify: `src/lib/settings/modules.ts:1-145`
- Modify: `src/components/settings/modules-panel.tsx:15-24,304-317`
- Test: `src/lib/training/__tests__/unilateral.test.ts`
- Test: `src/lib/workout/__tests__/session-starters.test.ts`
- Test: `src/lib/workout/__tests__/session-engine.test.ts`
- Test: `src/lib/settings/__tests__/modules.test.ts`
- Test: `src/app/__tests__/settings-integration.test.tsx`

**Interfaces:**
- Produces:
  - `resolveIsUnilateral(catalogEx?: Pick<CatalogExercise, 'name' | 'eachSideDefault'> | null, config?: Pick<ExerciseConfig, 'eachSide'> | null): boolean`
  - `buildUnilateralSides(weightKg: number | null, reps: number | null, durationSec: number | null, origin: WeightOrigin): { L: SideSetData; R: SideSetData }`
  - `convertExerciseUnilateral(exercise: WorkoutExercise, enableUnilateral: boolean): WorkoutExercise`
  - `reorderExercises(draft: ActiveWorkoutDraft, orderedIds: string[], now?: number): ActiveWorkoutDraft`
  - Updated `startWorkoutFromRoutine(routine, opts?: { gymId?; prevHistory?; exerciseConfigs?; catalogMap?; now? })`
  - Updated `startSelectedExercisesWorkout(selectedExercises, muscles, history, opts?: { gymId?; exerciseConfigs?; now? })`
  - Updated `appendExerciseToDraft(draft, exercise, now?, config?)`
  - Updated `swapActiveExercise(draft, exIdx, replacement: { exerciseId; name; dbLoadSnapshot?; isUnilateral? }, now?)`

- [ ] **Step 1: Write failing tests for `unilateral.ts`, `reorderExercises`, and starters**

Create `src/lib/training/__tests__/unilateral.test.ts` asserting:
1. `resolveIsUnilateral` returns `true` for `{ name: 'Dumbbell Row', eachSideDefault: true }` with no config, returns `true` for `{ name: 'Single-Arm Cable Row' }` without `eachSideDefault`, returns `false` when `config: { eachSide: false }` overrides `eachSideDefault: true`, and returns `true` when `config: { eachSide: true }` overrides a bilateral lift (`Barbell Bench Press`).
2. `convertExerciseUnilateral` converts undone sets from bilateral (`weightKg: 20, reps: 10`) → unilateral (`sides: { L: { weightKg: 20, reps: 10, done: false }, R: { weightKg: 20, reps: 10, done: false } }`, top-level `weightKg: null, reps: null`) AND leaves already-`done` sets completely untouched *(Review Focus #1)*.
3. `convertExerciseUnilateral(..., false)` converts undone unilateral sets back to bilateral using `L` (fallback `R`) weight/reps and sets `sides: null`, while leaving already-`done` unilateral sets untouched *(Review Focus #1)*.

Add tests to `src/lib/workout/__tests__/session-starters.test.ts` and `session-engine.test.ts` asserting:
- `startWorkoutFromRoutine` with `catalogMap` containing `eachSideDefault: true` creates `sides: { L, R }` on working sets without needing `cfg.eachSide`.
- `startSelectedExercisesWorkout` and `appendExerciseToDraft` create `sides: { L, R }` for `eachSideDefault: true` exercises and apply `cfg.restSec` to `restSecOverride`.
- `swapActiveExercise` with `isUnilateral: true` converts undone sets to `sides: { L, R }`, and `reorderExercises(draft, ['wex-2', 'wex-1'])` reorders exercises cleanly while ignoring unknown/missing IDs safely.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/lib/training/__tests__/unilateral.test.ts src/lib/workout/__tests__/session-starters.test.ts src/lib/workout/__tests__/session-engine.test.ts`
Expected: FAIL (missing `unilateral.ts`, `reorderExercises`, and catalog fallback).

- [ ] **Step 3: Implement `src/lib/training/unilateral.ts` and update starters, engine, helpers, and Settings**

1. Create `src/lib/training/unilateral.ts` exporting `SINGLE_SIDE_NAME_RE` (matching `single[- ]?(arm|leg|hand|side)`, `one[- ]?(arm|leg|hand|side)`, `unilateral`, `bulgarian`, `split squat`, `lunge`, `step[- ]?up`, `side plank`, `suitcase`, `concentration curl`, `kickback`, `bayesian`, `pistol`, `shrimp`, `cossack`, `archer`, `meadows row`, `kroc row`), `resolveIsUnilateral`, `buildUnilateralSides`, and `convertExerciseUnilateral`.
2. Update `startWorkoutFromRoutine`, `startSelectedExercisesWorkout`, `startMuscleWorkout` in `src/lib/workout/session-starters.ts` to use `resolveIsUnilateral(catalogMap?.get(slot.exerciseId) ?? { name: slot.nameSnapshot }, cfg)` and `cfg?.restSec`. Update the 3 UI callers (`src/app/page.tsx`, `src/app/routines/page.tsx`, `src/components/workout/start-workout-sheet.tsx`) to pass `catalogMap` and `exerciseConfigs` so catalog `eachSideDefault` and per-exercise `restSec` apply everywhere.
3. Update `swapActiveExercise` and add `reorderExercises` in `src/lib/workout/session-engine.ts`.
4. Update `appendExerciseToDraft` and `appendSetToExercise` in `src/components/workout/workout-stage-helpers.ts` to accept optional `config` / `isUnilateral` and initialize `sides` + `restSecOverride`.
5. Update `src/lib/settings/modules.ts`: set default `modules.unilateral: true`, `modules.intensifiers: true`, `audioRespectSilentSwitch: false`, and update `GOAL_PRESETS` descriptions to reflect the 5 configurable modules. Remove `unilateral`, `intensifiers`, and `Respect Silent Switch` UI rows from `src/components/settings/modules-panel.tsx`. Update `src/lib/settings/__tests__/modules.test.ts` and `src/app/__tests__/settings-integration.test.tsx` to match.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/lib/training/__tests__/unilateral.test.ts src/lib/workout/__tests__/session-starters.test.ts src/lib/workout/__tests__/session-engine.test.ts src/lib/settings/__tests__/modules.test.ts src/app/__tests__/settings-integration.test.tsx`
Expected: PASS (0 failures).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/training/unilateral.ts src/lib/training/__tests__/unilateral.test.ts src/lib/workout/ src/components/workout/workout-stage-helpers.ts src/lib/settings/ src/components/settings/modules-panel.tsx src/app/__tests__/settings-integration.test.tsx
git commit -m "feat(workout): auto-apply unilateral sets, add reorderExercises, clean obsolete toggles"
```

---

### Task 2: Non-Overtime Audible Rest Timer & Shared `RestDurationPicker`

**Files:**
- Create: `src/components/workout/rest-duration-picker.tsx`
- Modify: `src/lib/pwa/timer-store.ts:1-168`
- Modify: `src/components/workout/rest-bar.tsx:1-201`
- Modify: `src/components/workout/pocket-lock.tsx:8,47-63`
- Modify: `src/components/workout/live-session-pill.tsx:12,53-61`
- Modify: `src/components/shell/app-shell.tsx:20,116-129`
- Test: `src/lib/pwa/__tests__/gauntlet.test.ts`
- Test: `src/components/workout/__tests__/rest-duration-picker.test.tsx`

**Interfaces:**
- Produces:
  - `useTimerStore`: adds `setTimerDuration: (sec: number, now?: number) => void`; `evaluateTick(now?)` returns `{ remainingMs, overtimeMs: 0, shouldChime, expired }` where `shouldChime` is `true` once for any `now >= endsAt` regardless of lag (no 2.5s cutoff) and `overtimeMs` is always `0`; `hydrateFromDraft(draft, now?)` skips already-expired `restEndsAt` / `holdEndsAt` (`<= now`).
  - `RestDurationPickerProps`: `{ open: boolean; title?: string; valueSec: number | null; allowOff?: boolean; zIndexClass?: string; onSelect: (nextSec: number) => void; onClose: () => void }`

- [ ] **Step 1: Write failing tests for non-overtime timer store, chime behavior, and `RestDurationPicker`**

Update `src/lib/pwa/__tests__/gauntlet.test.ts` asserting:
1. When `now` is 8000ms past `endsAt` (throttled tab), `evaluateTick(now)` STILL returns `{ remainingMs: 0, overtimeMs: 0, shouldChime: true, expired: true }`, and a second tick returns `shouldChime: false` *(Review Focus #2)*.
2. `hydrateFromDraft({ restEndsAt: now - 60_000, restTotalSec: 90, ... }, now)` leaves `mode: 'idle'` and `endsAt: null` instead of reviving an expired timer *(Review Focus #2)*.
3. `setTimerDuration(120, now)` updates `endsAt = now + 120_000`, `durationSec = 120`, and resets `chimeFiredForEndsAt = null`.
4. `playRestChime({ respectSilentSwitch: false })` sets `navigator.audioSession.type = 'transient'`.

Create `src/components/workout/__tests__/rest-duration-picker.test.tsx` asserting:
- Selecting a preset chip (`2m`) calls `onSelect(120)` and closes.
- Selecting `Off` (when `allowOff` is true) calls `onSelect(0)` and closes.
- Submitting custom `1` min `45` sec calls `onSelect(105)` and closes.
- `RestBar` renders `"Rest complete"` + `0:00` (never `+0:`) when expired, chimes with `{ respectSilentSwitch: false }`, and auto-calls `onClearTimer` after completion timeout; clicking the countdown opens `RestDurationPicker` and updates duration.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/lib/pwa/__tests__/gauntlet.test.ts src/components/workout/__tests__/rest-duration-picker.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement timer store updates, `RestDurationPicker`, `RestBar`, and remove overtime display across all surfaces**

1. Update `src/lib/pwa/timer-store.ts`:
   - In `evaluateTick`, remove the `overtimeMs <= LATE_END_MS` gate (`shouldChime = !alreadyHandled`), return `overtimeMs: 0`.
   - In `getTimerSnapshot`, return `overtimeMs: 0` when expired.
   - Add `setTimerDuration(sec, now = Date.now())` updating `endsAt`, `durationSec`, and resetting `chimeFiredForEndsAt: null`.
   - In `hydrateFromDraft(draft, now = Date.now())`, skip `holdEndsAt <= now` and `restEndsAt <= now` (resetting to idle if expired).
2. Create `src/components/workout/rest-duration-picker.tsx` using `useDialogA11y`, `OVERLAY_BACKDROP_VARIANTS`, `SHEET_PANEL_VARIANTS`, preset chips (`Off` when `allowOff`, `30s`, `45s`, `60s`, `90s`, `2m`, `3m`, `5m`), and custom minutes + seconds inputs with `Apply`.
3. Update `src/components/workout/rest-bar.tsx`:
   - Default `respectSilentSwitch = false`.
   - Remove overtime text (`+...`); when `tick.expired`, show emerald `"Rest complete"` + `0:00` and schedule an 1800ms auto-clear (`skipTimer(); onClearTimer?.()`) canceled cleanly if the user edits or skips first.
   - Make the countdown readout a `<button>` (with subtle edit cue) that opens `RestDurationPicker` (`allowOff={false}`), calling `unlockAudio()`, `setTimerDuration(nextSec)`, and `onAdjustTimer?.(nextEndsAt, nextSec)`.
4. Update `src/components/workout/pocket-lock.tsx`, `src/components/workout/live-session-pill.tsx`, and `src/components/shell/app-shell.tsx`: remove `formatOvertimeMs` imports/rendering; when `endsAt <= now`, `PocketLock` shows `'0:00'` (or `'Ready'` once cleared) and `LiveSessionPill` / `DesktopTopBar` fall back to elapsed session time.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/lib/pwa/__tests__/gauntlet.test.ts src/components/workout/__tests__/rest-duration-picker.test.tsx src/components/shell/__tests__/shell.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/pwa/timer-store.ts src/lib/pwa/__tests__/gauntlet.test.ts src/components/workout/rest-duration-picker.tsx src/components/workout/__tests__/rest-duration-picker.test.tsx src/components/workout/rest-bar.tsx src/components/workout/pocket-lock.tsx src/components/workout/live-session-pill.tsx src/components/shell/app-shell.tsx
git commit -m "feat(timer): audible non-overtime rest timer with editable duration picker"
```

---

### Task 3: Shared `SetOptionsSheet` and `ExerciseReorderSheet` Primitives

**Files:**
- Create: `src/components/workout/set-options-sheet.tsx`
- Create: `src/components/workout/exercise-reorder-sheet.tsx`
- Test: `src/components/workout/__tests__/set-options-sheet.test.tsx`
- Test: `src/components/workout/__tests__/exercise-reorder-sheet.test.tsx`

**Interfaces:**
- Produces:
  - `SetOptionsSheetProps`: `{ open: boolean; title: string; currentPhase: SetPhase; currentType: SetType; canMoveUp?: boolean; canMoveDown?: boolean; canDelete?: boolean; zIndexClass?: string; onSelectKind: (phase: SetPhase, type: SetType) => void; onDuplicate?: () => void; onMove?: (delta: -1 | 1) => void; onDelete?: () => void; onClose: () => void }`
  - `ReorderExerciseItem`: `{ id: string; name: string; artSlug?: string; photoDataUrl?: string; subtitle?: string; supersetGroupId?: string | null }`
  - `ExerciseReorderSheetProps`: `{ open: boolean; title?: string; items: ReorderExerciseItem[]; zIndexClass?: string; onSave: (orderedIds: string[]) => void; onClose: () => void }`

- [ ] **Step 1: Write failing tests for `SetOptionsSheet` and `ExerciseReorderSheet`**

Create `src/components/workout/__tests__/set-options-sheet.test.tsx` asserting:
- Renders all 6 set options unconditionally: `Normal`, `Warmup`, `Drop`, `Failure`, `Rest-Pause`, `Cluster` (with active indicator on current selection).
- Clicking `Failure` calls `onSelectKind('work', 'failure')` and closes; clicking `Warmup` calls `onSelectKind('warmup', 'normal')` and closes.
- Clicking `Delete Set` calls `onDelete()` and closes; when `canDelete={false}`, Delete button is disabled.
- Optional `Duplicate`, `Move Up`, `Move Down` render only when callbacks are provided and respect `canMoveUp` / `canMoveDown`.

Create `src/components/workout/__tests__/exercise-reorder-sheet.test.tsx` asserting:
- Renders all items in initial order with drag handle + Up/Down buttons.
- Clicking Move Down on item 0 moves it to index 1; clicking `Save Order` calls `onSave(['id-2', 'id-1', 'id-3'])` and closes.
- Clicking `Cancel` closes without calling `onSave`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/components/workout/__tests__/set-options-sheet.test.tsx src/components/workout/__tests__/exercise-reorder-sheet.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `SetOptionsSheet` and `ExerciseReorderSheet`**

1. Create `src/components/workout/set-options-sheet.tsx`:
   - Accessible dialog (`useDialogA11y`, default `z-50` overridable via `zIndexClass`) styled with `surface-elevated-sheet`.
   - 2-column grid of the 6 color-coded Set Type buttons (`Normal`, `Warmup (W)` amber, `Drop (D)` cobalt, `Failure (F)` coral, `Rest-Pause (RP)` violet, `Cluster (C)` violet), each with short 2–3 word cue and `aria-pressed`.
   - Action row below with optional Duplicate / Move Up / Move Down buttons and a clear full-width or prominent coral `Delete Set` button.
2. Create `src/components/workout/exercise-reorder-sheet.tsx`:
   - Accessible dialog (`useDialogA11y`, default `z-50` overridable via `zIndexClass`) with `Reorder.Group axis="y"` + `Reorder.Item` from `motion/react` (using `useDragControls` on a dedicated `GripVertical` handle so scrolling never fights drag) AND accessible `ArrowUp` / `ArrowDown` buttons on each compact row (`ExerciseArt` + name + subtitle).
   - Footer with `Cancel` and `Save Order` (`liquid-pill-primary`).

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/components/workout/__tests__/set-options-sheet.test.tsx src/components/workout/__tests__/exercise-reorder-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/set-options-sheet.tsx src/components/workout/exercise-reorder-sheet.tsx src/components/workout/__tests__/set-options-sheet.test.tsx src/components/workout/__tests__/exercise-reorder-sheet.test.tsx
git commit -m "feat(ui): add shared SetOptionsSheet and ExerciseReorderSheet primitives"
```

---

### Task 4: Active Workout Integration — Fixed Set Row, L/R Toggle, Editable Rest Chip & Reorder

**Files:**
- Modify: `src/components/workout/set-row.tsx:1-431`
- Modify: `src/components/workout/exercise-card.tsx:27-61,142-270,396-453,667-739`
- Modify: `src/components/workout/workout-stage.tsx:255-478,770-991`
- Modify: `src/components/workout/workout-stage-bars.tsx` (check/add compact `Reorder` trigger or place in `WorkoutStage` exercise toolbar)
- Test: `src/components/workout/__tests__/workout-stage.test.tsx`

**Interfaces:**
- Consumes: `resolveIsUnilateral`, `convertExerciseUnilateral`, `reorderExercises` (Task 1); `RestDurationPicker` (Task 2); `SetOptionsSheet`, `ExerciseReorderSheet` (Task 3).
- Produces: Active workout `SetRow` with reliable non-overlapping badge tap → `SetOptionsSheet`; `ExerciseCard` with `isUnilateral` / `onToggleUnilateral` + `onChangeRestTimerSec(nextSec)`; `WorkoutStage` with `Reorder` button opening `ExerciseReorderSheet` and `respectSilentSwitch={false}` on `RestBar`.

- [ ] **Step 1: Write failing tests in `src/components/workout/__tests__/workout-stage.test.tsx`**

Add tests asserting:
1. Tapping a set badge (`1`) opens `SetOptionsSheet` showing all 6 set types (even when `settings.modules.intensifiers === false`), changing to `Failure` updates the badge to `F`, and tapping `Delete Set` removes the set and shows Undo toast.
2. Tapping the `ExerciseCard` rest chip opens `RestDurationPicker`; selecting `2m` updates the chip to `2min` AND persists `restSec: 120` in `db.exerciseConfigs`; selecting `Off` updates the chip to `Off` without overwriting `db.exerciseConfigs.restSec` with `0`.
3. Tapping the `L/R` toggle on `ExerciseCard` converts undone sets to unilateral `L/R` buttons and persists `eachSide: true` in `db.exerciseConfigs`.
4. With 2+ exercises in the draft, clicking `Reorder` opens `ExerciseReorderSheet`, moving exercise 2 above exercise 1 and saving updates the draft exercise order in IndexedDB.
5. `RestBar` receives `respectSilentSwitch={false}` and never displays `+` overtime text.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/components/workout/__tests__/workout-stage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Wire `SetRow`, `ExerciseCard`, and `WorkoutStage`**

1. **`src/components/workout/set-row.tsx`:**
   - Remove the inline expanding `motion.div` menu and `showIntensifiers` gating; replace with `SetOptionsSheet` controlled by `menuOpen`.
   - Fix mobile grid column width & hitbox overlap: widen the SET badge column from `30px` to `36px` (`grid-cols-[36px_...]`) and remove `.touch-target` pseudo-element expansion on the tightly packed inline cells (`SET`, `PREV`, `WEIGHT`, `REPS`, `RIR`) so neighboring buttons' `44px` `::after` layers never steal taps (giving each button explicit `h-9` / `min-h-[36px]` clean hit area instead).
2. **`src/components/workout/exercise-card.tsx`:**
   - Match column header grid to `36px` first column.
   - Add `isUnilateral?: boolean` and `onToggleUnilateral?: () => void` props; render a compact `L/R` toggle button in the card action toolbar (`aria-pressed={isUnilateral}`).
   - Replace `onToggleRestTimer` with `onOpenRestPicker?: () => void` (or keep rest chip opening `RestDurationPicker` locally inside `ExerciseCard` via `onChangeRestTimerSec?: (nextSec: number) => void`).
3. **`src/components/workout/workout-stage.tsx`:**
   - Pass `configById.get(exercise.id)` into `appendExerciseToDraft` and `isUnilateral: resolveIsUnilateral(exercise, configById.get(exercise.id))` into `swapActiveExercise`, and pass `catalogMap: catalogById` where routines are started.
   - Add `onToggleUnilateral` handler calling `convertExerciseUnilateral` on the exercise in the draft and upserting `{ ...(exConfig ?? { id: ex.exerciseId }), id: ex.exerciseId, eachSide: nextVal, updatedAt }` to `db.exerciseConfigs`.
   - Replace `handleToggleExerciseRestTimer` with `handleChangeExerciseRestTimer(exIdx, nextSec)` updating working sets' `restSecOverride = nextSec` and, when `nextSec > 0`, persisting `restSec: nextSec` to `db.exerciseConfigs`.
   - Add a `Reorder` button (`ArrowUpDown`) above the exercise list when `draft.exercises.length >= 2`, opening `ExerciseReorderSheet` and applying `reorderExercises(cur, orderedIds)`.
   - Pass `respectSilentSwitch={false}` to `<RestBar />`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/components/workout/__tests__/workout-stage.test.tsx src/components/workout/__tests__/bodyweight-logging.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/set-row.tsx src/components/workout/exercise-card.tsx src/components/workout/workout-stage.tsx src/components/workout/workout-stage-bars.tsx src/components/workout/__tests__/workout-stage.test.tsx
git commit -m "feat(workout): reliable set options sheet, L/R toggle, rest picker, and exercise reorder"
```

---

### Task 5: Routine Editor — Set Types, Reorder Sheet & Replace Exercise

**Files:**
- Modify: `src/types/workout.ts:99-106`
- Modify: `src/lib/db/backup.ts:97-105`
- Modify: `src/lib/workout/session-starters.ts:120-160`
- Modify: `src/components/routines/routine-editor-sheet.tsx:45-100,273-348,550-935`
- Test: `src/components/routines/__tests__/routine-editor.test.tsx`
- Test: `src/lib/db/__tests__/backup.test.ts`
- Test: `src/lib/workout/__tests__/session-starters.test.ts`

**Interfaces:**
- Consumes: `SetOptionsSheet`, `ExerciseReorderSheet` (Task 3).
- Produces: `RoutineSetTarget` with optional `type?: SetType`; `RoutineSetTargetSchema` validating `type`; `RoutineEditorSheet` with clickable set-type badges, `Reorder` sheet trigger, and per-slot `Replace` (`ArrowLeftRight`) button.

- [ ] **Step 1: Write failing tests for routine set types, reorder sheet, replace exercise, and backup validation**

Add tests to `src/components/routines/__tests__/routine-editor.test.tsx` asserting:
1. Tapping a working set's badge (`1`) opens `SetOptionsSheet`; selecting `Drop` updates the badge to `D` and persists `setTargets[0].type === 'drop'` on Save Routine; selecting `Warmup` changes `phase: 'warmup', type: 'normal'`.
2. Clicking `Reorder` (when 2+ exercises exist) opens `ExerciseReorderSheet`; moving slot 2 above slot 1 and saving updates slot order cleanly.
3. Clicking `Replace <Exercise Name>` opens single-select `ExercisePickerSheet` pre-filtered to that exercise's primary muscle; picking a hold exercise (e.g., `Plank`) to replace a rep exercise (with `type: 'failure'` on set 3 and `targetWeightKg: 80`) preserves set count, set types (`failure`), `restSec`, and `supersetGroupId`, resets `targetWeightKg: null`, clears `repsMin`/`repsMax`, and sets `targetDurationSec: 30` *(Review Focus #3)*.
4. Replacing a hold exercise back with a rep exercise restores `repsMin: 8, repsMax: 12` and clears `targetDurationSec: null` *(Review Focus #3)*.

Add tests to `src/lib/workout/__tests__/session-starters.test.ts` and `src/lib/db/__tests__/backup.test.ts` asserting:
- `startWorkoutFromRoutine` propagates `target.type` (`'drop'`, `'failure'`, `'restPause'`, `'cluster'`) onto generated `WorkoutSet` rows (and defaults missing `type` to `'normal'`).
- Backup schema accepts routines with `setTargets[].type` AND legacy backups without `type`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/components/routines/__tests__/routine-editor.test.tsx src/lib/db/__tests__/backup.test.ts src/lib/workout/__tests__/session-starters.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement routine set types, reorder sheet, and replace exercise**

1. Add `type?: SetType` to `RoutineSetTarget` in `src/types/workout.ts` and `type: z.enum(['normal', 'drop', 'failure', 'restPause', 'cluster']).optional()` to `RoutineSetTargetSchema` in `src/lib/db/backup.ts`.
2. Update `startWorkoutFromRoutine` in `src/lib/workout/session-starters.ts` to set `type: target.phase === 'warmup' ? 'normal' : (target.type ?? 'normal')`.
3. Update `src/components/routines/routine-editor-sheet.tsx`:
   - Preserve `type` in `ensureSlotSetTargets`, `syncSlotFromTargets`, and `Add Set`.
   - Convert the set badge `<span>` into a clickable `<button>` displaying color-coded `W` / `D` / `F` / `RP` / `C` / numeric badge, opening `SetOptionsSheet` (`zIndexClass="z-[60]"`, suspending parent `useDialogA11y` while open) with Set Types + Duplicate + Delete.
   - Replace per-card Up/Down arrows with a `Reorder` button (`ArrowUpDown`) in the Exercises section header (visible when `slots.length >= 2`) opening `ExerciseReorderSheet` (`zIndexClass="z-[60]"`).
   - Add a `Replace` (`ArrowLeftRight`) button on each exercise card header opening `ExercisePickerSheet` in single-select mode (`multiSelect={false}`, `initialMuscleFilter={meta?.primaryMuscle ?? null}`), replacing `exerciseId` / `nameSnapshot` while preserving set count, `phase`, `type`, `restSec`, `supersetGroupId`, `supersetMode`, `note`, resetting `targetWeightKg: null`, and switching reps ↔ hold duration cleanly.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/components/routines/__tests__/routine-editor.test.tsx src/lib/db/__tests__/backup.test.ts src/lib/workout/__tests__/session-starters.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/types/workout.ts src/lib/db/backup.ts src/lib/workout/session-starters.ts src/components/routines/routine-editor-sheet.tsx src/components/routines/__tests__/routine-editor.test.tsx src/lib/db/__tests__/backup.test.ts src/lib/workout/__tests__/session-starters.test.ts
git commit -m "feat(routines): add per-set types, reorder sheet, and replace exercise"
```

---

### Task 6: Weekly Streak Flame Badge Visual Fix & Historical Recap Mode

**Files:**
- Modify: `src/components/share/streak-flame-badge.tsx:1-67`
- Modify: `src/lib/analytics/workout-recap.ts:250-590`
- Modify: `src/components/workout/workout-recap-sheet.tsx:34-80,396-437,515-566`
- Modify: `src/lib/analytics/share-cards.ts:506-557,1010-1055`
- Test: `src/components/share/__tests__/share-deck-shell.test.tsx`
- Test: `src/components/workout/__tests__/workout-recap-sheet.test.tsx`
- Test: `src/lib/analytics/__tests__/workout-recap.test.ts`

**Interfaces:**
- Produces:
  - `StreakFlameBadge` without SVG `drop-shadow` filter, with unique `useId()` `<linearGradient>` IDs, explicit `width={112} height={124}`, `shrink-0`, and crisp HTML numeric overlay.
  - `buildWorkoutRecap(session, allSessions, restDays, catalogById, weeklyGoalDays, unit, opts?: { historical?: boolean }): WorkoutRecapData`
  - `WorkoutRecapSheetProps` adding optional `isHistorical?: boolean` (renders `"Workout Recap"` heading and suppresses milestone bar).

- [ ] **Step 1: Write failing tests for `StreakFlameBadge` dark-mode fix and historical `buildWorkoutRecap`**

Add tests to `src/components/share/__tests__/share-deck-shell.test.tsx` asserting:
1. `StreakFlameBadge` renders an `<svg>` with explicit `width` and `height` and **no** `drop-shadow` class, renders the streak figure as crisp HTML text (not SVG `<text>` with `paintOrder`), and two simultaneously mounted badges produce distinct `<linearGradient>` IDs across `dark`, `light`, and `transparent` themes for `weeks = 0, 1, 12, 105` *(Review Focus #4)*.

Add tests to `src/lib/analytics/__tests__/workout-recap.test.ts` and `src/components/workout/__tests__/workout-recap-sheet.test.tsx` asserting:
2. `buildWorkoutRecap(olderSession, [olderSession, newer1, newer2], ..., { historical: true })` returns `workoutNumber === 1` (not `3`) and computes `streak` anchored to `olderSession.date`.
3. `WorkoutRecapSheet` with `isHistorical={true}` displays `"Workout Recap"` (not `"Nice work!"`), omits the milestone progress bar, and does not use `bg-current/10` on the streak slide progress bar track.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/components/share/__tests__/share-deck-shell.test.tsx src/components/workout/__tests__/workout-recap-sheet.test.tsx src/lib/analytics/__tests__/workout-recap.test.ts`
Expected: FAIL.

- [ ] **Step 3: Rebuild `StreakFlameBadge`, update `buildWorkoutRecap`, `WorkoutRecapSheet`, and canvas renderer**

1. Update `src/components/share/streak-flame-badge.tsx`:
   - Generate unique gradient IDs via `useId()`.
   - Remove `drop-shadow-[...]` from `<svg>` and `paintOrder` SVG `<text>`.
   - Give wrapper `shrink-0` and `<svg width={112} height={124} viewBox="0 0 120 132" className="block w-28 h-32 shrink-0">` with `<defs><linearGradient>` outer/inner sculpted flame paths.
   - Render `{weeks}` as an absolutely positioned HTML `<span>` centered over the lower flame belly (`font-extrabold tabular-nums` with crisp theme-aware `text-shadow` halo for dark/light/transparent legibility).
2. Update `src/lib/analytics/workout-recap.ts`:
   - Add optional `opts?: { historical?: boolean }` to `buildWorkoutRecap`; when `historical` is `true`, compute `workoutNumber` from sessions with `finishedAt <= session.finishedAt` (deterministic tie-break) and compute `streak` with `referenceDateIso = session.date`.
3. Update `src/components/workout/workout-recap-sheet.tsx` & `src/lib/analytics/share-cards.ts`:
   - Replace `bg-current/10` with explicit theme track (`cardTheme === 'light' ? 'bg-slate-900/10' : cardTheme === 'transparent' ? 'bg-white/15' : 'bg-white/10'`).
   - Support `isHistorical?: boolean` in `WorkoutRecapSheet` (heading `"Workout Recap"`, subtitle `${session.name} · ${session.date}`, hides milestone bar, forwards `isReopened: isReopened || isHistorical` to PNG export).
   - Keep `drawFlameBadgeOnCanvas` crisp and aligned with the updated dark/light/transparent flame palette.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/components/share/__tests__/share-deck-shell.test.tsx src/components/workout/__tests__/workout-recap-sheet.test.tsx src/lib/analytics/__tests__/workout-recap.test.ts src/lib/analytics/__tests__/share-cards.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/share/streak-flame-badge.tsx src/lib/analytics/workout-recap.ts src/components/workout/workout-recap-sheet.tsx src/lib/analytics/share-cards.ts src/components/share/__tests__/share-deck-shell.test.tsx src/components/workout/__tests__/workout-recap-sheet.test.tsx src/lib/analytics/__tests__/workout-recap.test.ts
git commit -m "fix(recap): rebuild StreakFlameBadge for dark mode and add historical recap mode"
```

---

### Task 7: Session Metrics Engine, Granular Volume PRs & Hevy-Style `WorkoutDetailSheet`

**Files:**
- Create: `src/lib/sessions/session-metrics.ts`
- Modify: `src/lib/analytics/exercise-stats.ts:80-95,605-695`
- Modify: `src/components/workout/workout-detail-sheet.tsx:1-424`
- Modify: `src/app/stats/page.tsx:30-45,350-420`
- Test: `src/lib/sessions/__tests__/session-metrics.test.ts`
- Test: `src/components/workout/__tests__/workout-detail-sheet.test.tsx`
- Test: `src/lib/analytics/__tests__/exercise-stats.test.ts`

**Interfaces:**
- Consumes: `buildWorkoutRecap` historical mode (Task 6), `ExerciseArt`, `computeMuscleSetDistribution`.
- Produces:
  - `ExerciseHistorySet.isPrVolume: boolean`
  - `SessionPrSummary`: `{ bySetId: Map<string, { weight: boolean; volume: boolean; e1rm: boolean }>; count: number; exerciseIdsWithPr: Set<string> }`
  - `buildSessionPrMaps(allSessions: WorkoutSession[]): Map<string, SessionPrSummary>`
  - `computeSessionVolumeDelta(session: WorkoutSession, allSessions: WorkoutSession[]): { pct: number; previousDate: string } | null`
  - `buildExercisePreviewRows(session: WorkoutSession, catalogById: Map<string, CatalogExercise>, unit: WeightUnit, prSummary?: SessionPrSummary): ExercisePreviewRow[]`
  - `WorkoutDetailSheetProps` adding optional `onShareRecap?: (session: WorkoutSession) => void`

- [ ] **Step 1: Write failing tests for `isPrVolume`, `session-metrics.ts`, and upgraded `WorkoutDetailSheet`**

Add test to `src/lib/analytics/__tests__/exercise-stats.test.ts` asserting `isPrVolume: true` fires on a set achieving a new all-time highest single-set volume (`effectiveWeight * reps`).

Create `src/lib/sessions/__tests__/session-metrics.test.ts` asserting:
1. `computeSessionVolumeDelta` compares against the most recent earlier session matching `routineId` (or normalized `name` when `routineId` is null), returns `{ pct: 10, previousDate }` for 1100 vs 1000 kg, and returns `null` when prior comparable volume is `0 kg` (no `Infinity`/`NaN`) *(Review Focus #5)*.
2. `buildSessionPrMaps` precomputes Weight, Volume, and 1RM PRs across all sessions in one pass per unique exercise.
3. `buildExercisePreviewRows` formats best set, working set count, `artSlug`, `supersetGroupId`, and `hasPr`.

Create `src/components/workout/__tests__/workout-detail-sheet.test.tsx` asserting:
- Renders **21 granular** horizontal Muscle Split bars (showing top 3 + `"Show N more"` button that expands the rest and toggles to `"Show less"`).
- Renders exercise thumbnail (`ExerciseArt`), exercise note directly underneath title, zebra-striped `SET / WEIGHT & REPS` rows with colored badges (`W`/`D`/`F`/`RP`/`C`), inline `@ RPE` / `@ RIR` readout, `Weight` / `Volume` / `1RM` PR medals, violet `Superset` badge on supersetted exercises, and `Share Recap` button when `onShareRecap` is passed.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/lib/analytics/__tests__/exercise-stats.test.ts src/lib/sessions/__tests__/session-metrics.test.ts src/components/workout/__tests__/workout-detail-sheet.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `isPrVolume`, `session-metrics.ts`, upgraded `WorkoutDetailSheet`, and `/stats` parity**

1. Update `src/lib/analytics/exercise-stats.ts`: track running peak set volume alongside peak weight and e1RM in `computeExerciseHistory` and stamp `isPrVolume: boolean` on `ExerciseHistorySet`.
2. Create `src/lib/sessions/session-metrics.ts` implementing `buildSessionPrMaps`, `computeSessionVolumeDelta`, and `buildExercisePreviewRows` (plus a shared `buildRoutineFromSession(session, defaultRestSec)` helper that preserves per-set `phase` & `type` in `setTargets` so `/sessions` and `/stats` share one implementation!).
3. Upgrade `src/components/workout/workout-detail-sheet.tsx` to match the Hevy screenshot with 21 granular muscles:
   - Horizontal Muscle Split bars (`dist.rows`) showing top 3 by default with `"Show N more"` / `"Show less"` button.
   - Each exercise card displays `ExerciseArt` (`size={36}`), clickable cobalt exercise title, exercise note underneath, zebra-striped `SET` / `WEIGHT & REPS` table with inline `@ 9 RPE` / `@ 1 RIR` and inline `Weight` / `Volume` / `1RM` PR medal pills, and a violet `Superset` / `Jump Set` pill when `ex.supersetGroupId` is present.
   - Add `Share Recap` button in the action bar when `onShareRecap` is provided.
4. Update `src/app/stats/page.tsx`: pass `onShareRecap` into `WorkoutDetailSheet` opening `WorkoutRecapSheet` with `isHistorical={true}` + `buildWorkoutRecap(..., { historical: true })`, and use `buildRoutineFromSession` for `Save as Routine`.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/lib/analytics/__tests__/exercise-stats.test.ts src/lib/sessions/__tests__/session-metrics.test.ts src/components/workout/__tests__/workout-detail-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/analytics/exercise-stats.ts src/lib/sessions/ src/components/workout/workout-detail-sheet.tsx src/components/workout/__tests__/workout-detail-sheet.test.tsx src/app/stats/page.tsx src/lib/analytics/__tests__/exercise-stats.test.ts
git commit -m "feat(sessions): add session metrics engine and upgrade WorkoutDetailSheet to Hevy layout"
```

---

### Task 8: Dashboard Cleanup, Navigation Update & `/sessions` Feed Page

**Files:**
- Create: `src/components/sessions/session-filters-bar.tsx`
- Create: `src/components/sessions/session-feed-card.tsx`
- Create: `src/app/sessions/page.tsx`
- Modify: `src/components/shell/bottom-nav.tsx:26-35`
- Modify: `src/components/shell/desktop-sidebar.tsx:26-35`
- Modify: `src/components/shell/app-shell.tsx:390-416`
- Modify: `src/lib/motion.ts:242-250`
- Modify: `src/components/shell/command-palette.tsx:85-115`
- Modify: `src/app/page.tsx:55-704`
- Test: `src/components/shell/__tests__/shell.test.tsx`
- Test: `src/app/sessions/__tests__/sessions-page.test.tsx`

**Interfaces:**
- Consumes: `buildSessionPrMaps`, `computeSessionVolumeDelta`, `buildExercisePreviewRows`, `buildRoutineFromSession` (Task 7); `WorkoutDetailSheet` (Task 7); `WorkoutRecapSheet` historical mode (Task 6); `BodyMap`, `ExerciseArt`, `ActiveSessionConflictDialog`, `ExerciseDetailSheet`.
- Produces: Complete `/sessions` route, updated navigation across mobile/desktop/command-palette, and cleaned Dashboard without Recent Sessions.

- [ ] **Step 1: Write failing tests for updated nav and `/sessions` page**

Update `src/components/shell/__tests__/shell.test.tsx` asserting:
- Mobile `BottomNav` renders `Home`, `Sessions`, `+` Quick Start, `Routines`, `Stats` (no `Exercises` tab in bottom nav).
- Mobile top header renders an `Exercises` link (`/exercises`) alongside `Settings`.
- `DesktopSidebar` renders `Home`, `Sessions`, `Routines`, `Exercises`, `Stats`, `Settings`.

Create `src/app/sessions/__tests__/sessions-page.test.tsx` asserting:
1. Renders reverse-chronological `SessionFeedCard` list with KPIs, 21-muscle split bars, mini `BodyMap`, exercise preview rows (`3–4` + `"See all N exercises"`), and vs-last-time volume delta pill.
2. Search filters by workout name / exercise name / note; `PRs Only` hides non-PR sessions; selecting a 21-muscle granular filter (e.g., `biceps`) matches a session where `biceps` is trained as a secondary muscle (`sets > 0`) *(Review Focus #5)*.
3. Tapping a feed card opens `WorkoutDetailSheet` in place; tapping `Share Recap` opens `WorkoutRecapSheet` in historical mode (`"Workout Recap"`).
4. `HomePage` (`src/app/page.tsx`) does NOT render a `"Recent Sessions"` section and includes a `"View Sessions"` link to `/sessions`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/components/shell/__tests__/shell.test.tsx src/app/sessions/__tests__/sessions-page.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement navigation updates, Dashboard cleanup, and `/sessions` feed**

1. Update navigation:
   - `src/components/shell/bottom-nav.tsx`: `NAV_ITEMS_LEFT = [Home, Sessions (/sessions)]`, `NAV_ITEMS_RIGHT = [Routines, Stats]`.
   - `src/components/shell/desktop-sidebar.tsx`: add `{ label: 'Sessions', href: '/sessions', icon: ScrollText }` after `Home`.
   - `src/components/shell/app-shell.tsx`: add `Exercises` (`Dumbbell`) `<Link href="/exercises">` button beside `Settings` in mobile top header.
   - `src/lib/motion.ts`: add `'/sessions'` to `ROUTE_ORDER` after `'/'`.
   - `src/components/shell/command-palette.tsx`: add `Sessions` route entry.
2. Clean up `src/app/page.tsx`:
   - Remove the `Recent Sessions` section, `WorkoutDetailSheet`, and session-only handlers from `HomePage`.
   - Rebalance the main bento (`xl:col-span-6` / `xl:col-span-6` or clean stacked/balanced grid) and add a subtle `"View Sessions ›"` link to `/sessions`.
3. Build `/sessions` feed:
   - Create `src/components/sessions/session-filters-bar.tsx`: search input, `All` / `PRs Only` segmented toggle, 21-muscle granular `<select>`/picker (listing all 21 `MUSCLES_21` with `MUSCLE_METADATA[slug].label`), and optional Routine filter.
   - Create `src/components/sessions/session-feed-card.tsx`: Hevy-style card with header + date/time + gym/deload tag + volume delta pill, 4-metric KPI strip, 21-muscle horizontal split bars (top 3 + `+N more`) beside compact `BodyMap`, 2-line clamped session note, first 4 exercise preview rows (`ExerciseArt`, name, set count, best set, Superset pill, PR star, `"See all N exercises ›"`), and footer buttons (`Repeat`, `Share Recap`, `Edit`, `Delete`).
   - Create `src/app/sessions/page.tsx`: live Dexie queries (`workouts`, `routines`, `restDays`, `customExercises`, `exerciseConfigs`, `gymProfiles`, `userSettings`), precomputed `prMaps` + per-session muscle distributions, 20-card incremental `"Load More"`, `WorkoutDetailSheet`, historical `WorkoutRecapSheet`, `ExerciseDetailSheet`, and `ActiveSessionConflictDialog` with Undo toast on Delete / Save as Routine.

- [ ] **Step 4: Run full verification suite (tests, lint, typecheck, production build, and visual check)**

Run batched verification:
```powershell
npm run lint; if ($LASTEXITCODE -eq 0) { npx tsc --noEmit }; if ($LASTEXITCODE -eq 0) { npm test }; if ($LASTEXITCODE -eq 0) { npm run build }
```
Expected: All 4 checks exit 0 with zero errors.
Also run a headless Playwright visual check across `/`, `/sessions`, `/workout`, `/routines`, and the post-workout `WorkoutRecapSheet` streak slide in **dark** and **light** mode at desktop + mobile (`390×844`) viewports confirming zero console errors, zero horizontal overflow, legible `StreakFlameBadge` in dark mode, and clean card layout.

- [ ] **Step 5: Commit**

```powershell
git add src/components/shell/ src/lib/motion.ts src/app/page.tsx src/components/sessions/ src/app/sessions/
git commit -m "feat(sessions): add Hevy-style Sessions feed, update nav, and streamline Dashboard"
```
