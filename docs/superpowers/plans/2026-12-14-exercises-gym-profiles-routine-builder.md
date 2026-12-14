# Custom Exercises, Equipment-First Gym Profiles & Routine Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a guided Custom Exercise modal & dedicated tab with compressed photo uploads and edit/delete (`#8`), overhaul Gym Profiles around real gym equipment with Onboarding + Exercises integration and transparent filtering (`#9`), and upgrade Routine Builder with multi-select exercise picking and workout-style per-set cards (`#10`).

**Architecture:** Extend `CustomExercise`, `GymProfile`, `RoutineSlot`, and Zod backup schemas; add client-side photo compression (`<= 320px`, `<= 45 KB`), equipment presets, and gym-availability filtering utilities; build `CustomExerciseSheet` and a dedicated `Custom` tab on `/exercises`; redesign `GymProfileSheet` + Onboarding Step 4 + Exercises header filter banner; and add `multiSelect` mode to `ExercisePickerSheet` paired with workout-style per-set cards in `RoutineEditorSheet`.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript, Tailwind CSS v4 (Obsidian Precision matte tokens), Dexie, Zod, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-exercises-gym-profiles-routine-builder-design.md`

## Global Constraints

- Work directly on `main`; never stage or commit `.openidea/`.
- Follow `v0.5.0` **Obsidian Precision** matte styling across Dark & Light themes and `360px`–`1440px` viewports.
- Custom photo compression must run purely client-side via `<canvas>` (`<= 320px` longest edge, WebP/JPEG, hard cap `<= 45 KB` data URL), validated in `CustomExerciseSchema` (`^data:image/(webp|jpeg);base64,`).
- Never silently hide exercises behind a gym profile without an explicit `"Filtered by <Gym> · Show all"` banner and 1-tap override; legacy profiles without `availableEquipment` show all exercises.
- Keep `RoutineSlot` summary fields (`sets`, `warmupSets`, `repsMin`, `repsMax`, `targetWeightKg`, `targetDurationSec`) synced with `setTargets` and preserve history-first weight precedence in `startWorkoutFromRoutine()`.

## Review Focus

1. **Oversized or non-image custom photo upload / backup import** — `compressExercisePhoto` must reject unreadable files cleanly with an inline error, and `CustomExerciseSchema` must reject `photoDataUrl` payloads exceeding `45 KB` or non-`webp`/`jpeg` data URIs (protecting Vercel's 4.5 MB `/api/db/sync` cap).
2. **Deleting a custom exercise referenced by past workouts** — deleting removes `db.customExercises` cleanly without throwing or deleting past `WorkoutSession` rows (`nameSnapshot` remains intact).
3. **Legacy `GymProfile` without `availableEquipment` & `hasPlates: false`** — `isExerciseAvailableInGym()` returns `true` for legacy profiles so nothing disappears unexpectedly; setting `hasPlates: false` hides plate-math UI without hiding explicitly enabled `barbell` exercises.
4. **Starting a routine with `setTargets` when lifting history already exists** — `startWorkoutFromRoutine()` must still prefer historical weights (`prev.weightKg`) over static `target.targetWeightKg` so progressed lifters aren't reset backward, while using `setTargets` for set count, phases, reps, and initial weights on brand-new exercises.
5. **Re-running Onboarding (`isRerun: true`) with an existing active gym profile** — Step 4 must default to `"Keep current gym profile (<Name>)"` instead of silently creating duplicate profiles or wiping the active gym.

## File Structure

- Modify: `src/types/exercise.ts` — extend `CustomExercise` (`photoDataUrl`, `bodyweightLoadPct`, `bodyweightMode`) and `GymProfile` (`hasPlates`, `cableAttachments`).
- Modify: `src/types/workout.ts` — add `RoutineSetTarget` and optional `RoutineSlot.setTargets`.
- Modify: `src/lib/db/backup.ts` — update `CustomExerciseSchema`, `GymProfileSchema`, `RoutineSlotSchema` with strict photo data-URL validation.
- Create: `src/lib/equipment/gym-presets.ts` & `src/lib/equipment/gym-filter.ts` — 4 gym equipment presets + `isExerciseAvailableInGym()` + equipment summary helpers.
- Test: `src/lib/equipment/__tests__/gym-filter.test.ts` — test presets, legacy profiles, `bodyweight` default, `hasPlates`, and Zod schema rejection of oversized/bad photos.
- Create: `src/lib/exercises/photo-compress.ts` — client-side `compressExercisePhoto(file: File): Promise<string>` (`<= 320px`, `<= 45 KB`).
- Modify: `src/components/exercises/exercise-art.tsx` — render `photoDataUrl` cleanly when provided.
- Create: `src/components/exercises/custom-exercise-sheet.tsx` — guided Create/Edit modal with photo upload/camera, secondary muscles, movement toggles, BW%, and form cues.
- Modify: `src/app/exercises/page.tsx` & `src/components/stats/exercise-detail-sheet.tsx` — dedicated `Custom` tab, Edit/Delete actions, `Gym` button in header, and transparent `"Filtered by <Gym> · Show all"` banner.
- Test: `src/components/exercises/__tests__/custom-exercise-sheet.test.tsx` — test create/edit/delete, BW%/assisted rules, photo preview/error, and dedicated `Custom` tab separation.
- Modify: `src/components/settings/gym-profile-sheet.tsx` — equipment-first checklist + presets + Edit/Clear + collapsed `"Barbell & Plate Math (Advanced)"` gated by `hasPlates`.
- Modify: `src/components/onboarding/onboarding-steps.tsx` & `src/components/onboarding/onboarding-wizard.tsx` — add Step 4 (`Gym Equipment`, shifting Starter Split to Step 5) with `isRerun` preservation and `"Matches your gym"` hint.
- Test: `src/components/settings/__tests__/gym-profile-sheet.test.tsx` & `src/components/onboarding/__tests__/onboarding-wizard.test.tsx`.
- Modify: `src/components/exercises/exercise-picker-sheet.tsx` — add `multiSelect`, `alreadyAddedIds`, `onSelectMany`, pinned `My Custom Exercises` group, and active gym filter banner with 1-tap `Show all`.
- Modify: `src/lib/workout/session-starters.ts` & `src/lib/routines/divergence.ts` — consume `RoutineSlot.setTargets` with history-first weight precedence and refresh `setTargets` on `"Update Routine"`.
- Modify: `src/components/routines/routine-editor-sheet.tsx` — upgrade to workout-style per-set exercise cards + multi-select picker wiring.
- Test: `src/components/routines/__tests__/routine-editor.test.tsx` — test multi-select batch add, per-set target rows (`+ Add Set` / `+ Warm-up`), derived summary sync, and history-first precedence.

---

### Task 1: Schema Extensions, Gym Equipment Filter & Presets

**Files:**
- Modify: `src/types/exercise.ts:65-72,129-146`
- Modify: `src/types/workout.ts:90-130`
- Modify: `src/lib/db/backup.ts:92-153,202-215`
- Create: `src/lib/equipment/gym-presets.ts`
- Create: `src/lib/equipment/gym-filter.ts`
- Test: `src/lib/equipment/__tests__/gym-filter.test.ts`

**Interfaces:**
- Consumes: `EquipmentKind`, `CatalogExercise`, `GymProfile`, `CustomExercise`, `RoutineSlot`
- Produces:
  - `GYM_EQUIPMENT_PRESETS: Record<'commercial' | 'home-garage' | 'dumbbells-only' | 'bodyweight-only', { label: string; description: string; availableEquipment: Partial<Record<EquipmentKind, boolean>>; hasPlates: boolean; cableAttachments: string[] }>`
  - `isExerciseAvailableInGym(exercise: Pick<CatalogExercise, 'equipment'>, gym: GymProfile | null | undefined): boolean`
  - `summarizeGymEquipment(gym: GymProfile): string`
  - `RoutineSetTarget` type & `RoutineSlot.setTargets?: RoutineSetTarget[]`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/equipment/__tests__/gym-filter.test.ts` asserting:
1. `isExerciseAvailableInGym(barbellBench, null)` and legacy profile without `availableEquipment` both return `true`.
2. `dumbbells-only` preset allows `dumbbell`, `bodyweight`, `band`, and excludes `barbell`, `cable`, `machine`.
3. `hasPlates: false` with `barbell: true` still returns `true` for `barbell` exercises.
4. `CustomExerciseSchema.safeParse` accepts valid `data:image/webp;base64,...` `<= 45 KB` and rejects `> 45 KB` or `data:image/svg+xml` payloads.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/equipment/__tests__/gym-filter.test.ts`
Expected: FAIL with missing modules / schema fields.

- [ ] **Step 3: Update types, Zod schemas, and implement `gym-presets.ts` & `gym-filter.ts`**

Add optional fields to `CustomExercise`, `GymProfile`, `RoutineSlot`, and their Zod schemas in `src/lib/db/backup.ts` (`photoDataUrl` capped at `62_000` base64 chars ≈ `45 KB` binary with `^data:image/(webp|jpeg);base64,`). Implement the 4 presets and `isExerciseAvailableInGym` / `summarizeGymEquipment`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/equipment/__tests__/gym-filter.test.ts src/lib/db/__tests__/backup.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/types/exercise.ts src/types/workout.ts src/lib/db/backup.ts src/lib/equipment/gym-presets.ts src/lib/equipment/gym-filter.ts src/lib/equipment/__tests__/gym-filter.test.ts
git commit -m "feat(equipment,schema): add gym presets, equipment filtering, custom photo schema, and RoutineSetTarget"
```

---

### Task 2: Custom Exercise Modal (`CustomExerciseSheet`), Photo Compression & Dedicated `Custom` Tab

**Files:**
- Create: `src/lib/exercises/photo-compress.ts`
- Modify: `src/components/exercises/exercise-art.tsx:7-80`
- Create: `src/components/exercises/custom-exercise-sheet.tsx`
- Modify: `src/app/exercises/page.tsx:47-295`
- Modify: `src/components/stats/exercise-detail-sheet.tsx` (add Edit/Delete triggers for custom exercises)
- Test: `src/components/exercises/__tests__/custom-exercise-sheet.test.tsx`

**Interfaces:**
- Consumes: `CustomExercise`, `MUSCLES_21`, `MUSCLE_METADATA`, `formatEquipment`, `useDialogA11y`
- Produces:
  - `compressExercisePhoto(file: File): Promise<string>` (`<= 320px`, WebP/JPEG, `<= 45 KB`)
  - `CustomExerciseSheet({ open, initialExercise, onSaved, onClose })`
  - `ExerciseArt` extended with `photoDataUrl?: string | null`

- [ ] **Step 1: Write the failing tests**

Create `src/components/exercises/__tests__/custom-exercise-sheet.test.tsx` asserting:
1. Create mode guides fields with helper captions, allows picking secondary muscles, toggles (`Hold`, `Assisted`, `Unilateral`), shows `Bodyweight Load %` when `equipment === 'bodyweight'` (default `65%`) OR `Assisted` ON (default `95%`), sets `bodyweightMode: 'none'` when `0%`, and persists to `db.customExercises`.
2. Edit mode pre-populates all fields and updates the existing record cleanly.
3. Deleting a custom exercise removes it from `db.customExercises` while leaving seeded `db.workouts` rows intact.
4. `ExercisesPage` shows built-in catalog on `Library` tab and isolates custom exercises under the dedicated `Custom` tab.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/exercises/__tests__/custom-exercise-sheet.test.tsx`
Expected: FAIL with missing `CustomExerciseSheet`.

- [ ] **Step 3: Implement photo compression, `ExerciseArt` photo support, `CustomExerciseSheet`, and `/exercises` `Custom` tab**

Implement `compressExercisePhoto` with iterative quality step-down until `<= 45 KB` (throwing a clean user-facing error on invalid/unreadable files). Add `photoDataUrl` rendering to `ExerciseArt`. Build `CustomExerciseSheet` using `surface-elevated-sheet`, camera (`capture="environment"`) + file upload buttons, and full field guidance. Update `src/app/exercises/page.tsx` to replace the inline form with `CustomExerciseSheet`, split `Custom (N)` into its own tab (`Library | Custom | Favorites | Progressions`), and expose Edit/Delete actions on custom rows and in `ExerciseDetailSheet`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/components/exercises/__tests__/custom-exercise-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/exercises/photo-compress.ts src/components/exercises/exercise-art.tsx src/components/exercises/custom-exercise-sheet.tsx src/app/exercises/page.tsx src/components/stats/exercise-detail-sheet.tsx src/components/exercises/__tests__/custom-exercise-sheet.test.tsx
git commit -m "feat(exercises): add CustomExerciseSheet with photo upload, edit/delete, and dedicated Custom tab"
```

---

### Task 3: Equipment-First `GymProfileSheet`, Onboarding Step 4 & Exercises Gym Filter

**Files:**
- Modify: `src/components/settings/gym-profile-sheet.tsx`
- Modify: `src/components/onboarding/onboarding-steps.tsx`
- Modify: `src/components/onboarding/onboarding-wizard.tsx`
- Modify: `src/app/exercises/page.tsx` (add `Gym` header button + `"Filtered by <Gym> · Show all"` banner)
- Modify: `src/components/workout/start-workout-sheet.tsx` (wire active gym equipment filter + `"Show all"` toggle into `muscle-exercises` step)
- Modify: `src/components/workout/keypad-sheet.tsx` (respect `activeGym.hasPlates === false`)
- Test: `src/components/settings/__tests__/gym-profile-sheet.test.tsx`
- Test: `src/components/onboarding/__tests__/onboarding-wizard.test.tsx`

**Interfaces:**
- Consumes: `GYM_EQUIPMENT_PRESETS`, `isExerciseAvailableInGym`, `summarizeGymEquipment`
- Produces: Redesigned `GymProfileSheet` (Create/Edit/Switch/Clear + Equipment checklist + collapsed Plate Math), 5-step `OnboardingWizard` (Step 4 = Gym Equipment), and Exercises header Gym button + transparent filter banner.

- [ ] **Step 1: Write the failing tests**

Add tests in `src/components/settings/__tests__/gym-profile-sheet.test.tsx` and update `src/components/onboarding/__tests__/onboarding-wizard.test.tsx` asserting:
1. `GymProfileSheet` creates and edits profiles with preset buttons + equipment toggles + `All Equipment (No Filter)` option, keeps plate counts collapsed until expanded, and hides plate math when `hasPlates` is toggled off.
2. `ExercisesPage` shows `Filtered by "Home Garage" · Showing X of Y exercises` with a working `Show all` toggle when a gym profile is active, and shows all exercises with no filter banner when no gym profile is active.
3. `OnboardingWizard` includes Step 4 (`Gym Equipment`) before Step 5 (`Starter Split`), lets users pick a preset or skip, tags `Calisthenics Levels 1–5` with `Matches your gym` when `Bodyweight Only` is picked, and defaults to `"Keep current gym profile"` on `isRerun: true`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/components/settings/__tests__/gym-profile-sheet.test.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx`
Expected: FAIL on missing equipment checklist / Step 4.

- [ ] **Step 3: Implement Equipment-First `GymProfileSheet`, Onboarding Step 4, and Exercises filter banner**

Refactor `GymProfileSheet` to lead with presets + equipment grid + cable attachment tags + Edit/Delete + `All Equipment` clear button, collapsing barbell/plate counts behind `"Barbell & Plate Math (Advanced)"` (hidden when `hasPlates === false`). Add Step 4 to `OnboardingWizard` / `onboarding-steps.tsx`. Add the `Gym` trigger button and transparent `Filtered by "<Name>" · Show all` banner to `/exercises` (and hide plate chips in `KeypadSheet` when `activeGym?.hasPlates === false`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/components/settings/__tests__/gym-profile-sheet.test.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/settings/gym-profile-sheet.tsx src/components/onboarding/onboarding-steps.tsx src/components/onboarding/onboarding-wizard.tsx src/app/exercises/page.tsx src/components/workout/keypad-sheet.tsx src/components/settings/__tests__/gym-profile-sheet.test.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx
git commit -m "feat(gym,onboarding,exercises): build equipment-first Gym Profiles with Onboarding step and transparent filtering"
```

---

### Task 4: Multi-Select `ExercisePickerSheet` & Workout-Style `RoutineEditorSheet` Cards

**Files:**
- Modify: `src/components/exercises/exercise-picker-sheet.tsx`
- Modify: `src/lib/workout/session-starters.ts:79-135`
- Modify: `src/lib/routines/divergence.ts:57-125`
- Modify: `src/components/routines/routine-editor-sheet.tsx`
- Test: `src/components/routines/__tests__/routine-editor.test.tsx`

**Interfaces:**
- Consumes: `isExerciseAvailableInGym`, `RoutineSetTarget`, `ExerciseArt`, `CustomExerciseSheet`
- Produces:
  - `ExercisePickerSheet` supporting `multiSelect?: boolean`, `alreadyAddedIds?: ReadonlySet<string>`, `onSelectMany?: (exercises: CatalogExercise[]) => void`, pinned `My Custom Exercises` section, and transparent gym filter toggle.
  - `deriveSlotSummaryFromTargets(setTargets: RoutineSetTarget[])` keeping `sets`, `warmupSets`, `repsMin`, `repsMax`, `targetWeightKg` in sync.
  - Workout-style per-set cards in `RoutineEditorSheet`.

- [ ] **Step 1: Write the failing tests**

Update `src/components/routines/__tests__/routine-editor.test.tsx` asserting:
1. Opening `Add Exercise` in `RoutineEditorSheet` allows selecting 3 exercises across different search queries without closing, then adds all 3 on `Add 3 Exercises`.
2. Each added exercise renders a workout-style card with `ExerciseArt`, visible Rest Timer & Notes controls, per-set rows (`1`, `2`, `3`), `+ Add Set`, and `+ Warm-up` (no collapsed sliders menu).
3. Saving a routine with pyramid targets (`60 kg × 12`, `70 kg × 10`, `80 kg × 6`) persists `setTargets` and syncs `sets: 3`, `repsMin: 6`, `repsMax: 12`, `targetWeightKg: 80`.
4. `startWorkoutFromRoutine()` uses `prev.weightKg` over `target.targetWeightKg` when history exists, and uses `target.targetWeightKg` when no history exists.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/routines/__tests__/routine-editor.test.tsx`
Expected: FAIL because picker closes on 1 click and cards lack per-set rows.

- [ ] **Step 3: Implement multi-select picker, `setTargets` sync, and workout-style routine cards**

Upgrade `ExercisePickerSheet` with `multiSelect` state (`Map<string, CatalogExercise>`), sticky `Add N Exercises` footer bar, active gym filter banner + `Show all` toggle, and pinned `My Custom Exercises` section. Wire `startWorkoutFromRoutine()` and `buildUpdatedRoutineFromDraft()` to read/update `setTargets` while preserving history-first weight precedence. Upgrade `RoutineEditorSheet` exercise items into airy workout-style cards with art, inline Rest & Notes, per-set rows (`W`, `1`, `2`, `3`), `+ Add Set`, and `+ Warm-up`.

- [ ] **Step 4: Run tests**

Run: `npm test -- src/components/routines/__tests__/routine-editor.test.tsx src/lib/workout/__tests__/session-starters.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/exercises/exercise-picker-sheet.tsx src/lib/workout/session-starters.ts src/lib/routines/divergence.ts src/components/routines/routine-editor-sheet.tsx src/components/routines/__tests__/routine-editor.test.tsx
git commit -m "feat(routines): add multi-select exercise picker and workout-style per-set routine cards"
```
