# Custom Exercises, Equipment-First Gym Profiles & Routine Builder Design

**Date:** 2026-12-14
**Tracks / Feedback Items:** Track 3 (`#8`, `#9`, `#10`)
**Status:** Draft (Pending Builder Check & User Approval)

---

## Intent & Why

Three tightly linked workflows in openLyft currently feel unfinished or cramped:
1. **Custom Exercises (`#8`):** Creating one uses a bare 3-field inline form with no guidance, no photo support, no edit/delete controls, and drops custom entries anonymously into the 900-exercise library.
2. **Gym Profiles (`#9`):** `GymProfileSheet` only asks about barbell plate pairs (even though `GymProfile` already declares `availableEquipment`), isn't in Onboarding, can't be edited, and isn't connected to the Exercise Library or pickers.
3. **Routine Builder (`#10`):** Adding exercises closes the picker after every single tap, and each added exercise renders as a cramped collapsed `- 3 + [sliders]` row instead of an airy workout-style exercise card.

This design unifies all three into clean, guided, Obsidian Precision flows: a dedicated Custom Exercise modal + tab with compressed photo uploads and edit/delete; an equipment-first Gym Profile system in Onboarding and Exercises with transparent filtering and 1-tap override; and a multi-select Exercise Picker paired with workout-style per-set Routine Editor cards.

## Goals, Non-Goals & Anti-Goals

### Goals
- **Custom Exercises (`#8`):**
  - Replace the inline creation form with a guided `CustomExerciseSheet` modal (create & edit modes) featuring clear field labels, helper text, **photo upload / mobile camera capture**, Primary + optional Secondary Muscles, Equipment, Tracking Options (`Hold`, `Assisted`, `Unilateral`, and optional custom `Bodyweight %` when `equipment === 'bodyweight'`), and Form Cues/Notes.
  - Add **Edit** and **Delete** actions on custom exercises (deleting preserves historical workout snapshots cleanly).
  - Add a dedicated **`Custom` tab** on `/exercises` (`Library | Custom | Favorites | Progressions`) so custom exercises have their own clear section, while remaining searchable in pickers with a `Custom` pill.
- **Equipment-First Gym Profiles (`#9`):**
  - Redesign `GymProfileSheet` around a clean **Available Equipment** checklist + 1-tap presets (`Commercial Gym`, `Home Garage`, `Dumbbells & Bench`, `Bodyweight Only`), covering Barbell, EZ-Bar, Trap Bar, Smith Machine, Plates, Dumbbells, Kettlebells, Cable Machine (+ optional Cable Attachments tags), Machines, Bands, Sled, Cardio, and Bodyweight.
  - Collapse barbell weight & plate-pair counts under an optional **"Barbell & Plate Math (Advanced)"** disclosure.
  - Support **Create, Edit, Switch, and Clear (`All Equipment`)** on Gym Profiles.
  - Add a fast, skippable **Gym Equipment** step to **Onboarding** and place a `Gym Profile` button in the **Exercises** header (while keeping a link in Settings; already removed from Stats).
  - When a gym profile is active, filter `/exercises` and `ExercisePickerSheet` by its available equipment AND display an explicit, calm status banner (`Filtered by "Home Garage" (312 exercises) · [Show all]`) so users always know what's hidden and can override in 1 tap. When no gym profile is set, show all exercises.
- **Routine Builder & Multi-Select (`#10`):**
  - Add `multiSelect?: boolean` mode to `ExercisePickerSheet` so users can check off multiple exercises across searches/filters and tap `Add N Exercises`.
  - Upgrade `RoutineEditorSheet`'s exercise rows into full **workout-style cards** with exercise art, visible Rest Timer & Notes controls, per-set target rows (`W` / `1` / `2` / `3` with target weight & reps/range or hold duration), `+ Add Set`, `+ Warm-up`, and reorder/remove controls.

### Non-Goals
- External cloud blob storage (S3/R2) for custom exercise photos — everything stays local-first in Dexie and compatible with existing JSON/Turso/WebDAV sync.
- Enforcing strict cable-attachment-level filtering against catalog entries that don't have attachment metadata (cable attachments serve as clear gym metadata/notes; exercise filtering operates on `EquipmentKind`).

### Anti-Goals
- Never silently hide exercises behind a gym profile without clearly telling the user and providing a 1-tap `"Show all"` override.
- Never allow raw multi-megabyte camera photos into IndexedDB or Turso sync payloads.
- Never break existing routines that don't have per-set target rows (`RoutineSlot.setTargets` must be optional and backward-compatible).

## Constraints
- Follow `v0.5.0` **Obsidian Precision** surfaces (`surface-elevated-sheet`, `surface-glass-card`, `liquid-input-well`, `modal-viewport-overlay z-50`), Dark/Light themes, and `360px`–`1440px` layouts.
- Preserve backup/restore validation in `src/lib/db/backup.ts` and sync serialization when extending `CustomExercise`, `GymProfile`, and `RoutineSlot`.
- Photo compression must run purely client-side via `<canvas>` (max `320px` longest edge, WebP with JPEG fallback at ~`0.72` quality, strict hard cap `<= 45 KB` data URL, validated by `CustomExerciseSchema` in `src/lib/db/backup.ts` against `^data:image/(webp|jpeg);base64,` + length cap so even 80+ custom photos stay well within Vercel's 4.5 MB monolithic `/api/db/sync` body limit *(call)*).
- Existing `RoutineSlot` fields (`sets`, `warmupSets`, `repsMin`, `repsMax`, `targetWeightKg`, `targetDurationSec`) must stay populated and in sync with per-set rows so `startWorkoutFromRoutine`, divergence detection, Hevy text export, and progression rules continue working seamlessly.

## Approaches Considered

### Approach A — Full Workout-Style Per-Set Routine Cards + Synced Compressed Photos *(Selected)*
- `RoutineEditorSheet` renders workout-style exercise cards with visible per-set rows (`W`, `1`, `2`, …) synced with `RoutineSlot.setTargets?: RoutineSetTarget[]` (falling back smoothly to `sets` / `warmupSets` / `repsMin–repsMax` for older routines), plus inline Rest, Notes, Reorder, Remove, and multi-select `ExercisePickerSheet`.
- `GymProfile` equipment filtering applies consistently across `/exercises` and `ExercisePickerSheet` with the explicit `Filtered by "<Gym>" · Show all` banner.
- Custom exercise photos are compressed client-side (`<= 320px`, ~20–35 KB, hard cap `<= 45 KB`) and stored in `CustomExercise.photoDataUrl` so they work offline, appear in backups, and sync across devices within Vercel's payload limit.
- **Trade-offs:** Routine editor is taller/scrollable (matching the user's explicit request for a non-compact workout-like experience), and custom photos add ~40–70 KB per photo to Dexie/sync.

### Approach B — Expanded Single-Block Routine Cards + Device-Local Photos
- Routine cards show art + always-visible Sets/Reps/Rest/Notes inputs without per-set rows; custom photos are excluded from sync.
- **Trade-offs:** Simpler slot schema and smaller sync size, but routines cannot show per-set rows like active workouts and custom photos wouldn't transfer across devices.

**Why Approach A was chosen:** Directly matches the user's request for non-compact workout-style routine cards, full custom exercise photo persistence, and unified gym-profile equipment filtering.

## Decisions Made

### 1. Custom Exercise Schema, Modal & Dedicated Tab (`#8`)
- Extend `CustomExercise` (`src/types/exercise.ts`):
  - `photoDataUrl?: string | null` (compressed data URL `data:image/webp;base64,...` or `data:image/jpeg;base64,...`)
  - `bodyweightLoadPct?: number | null` (optional 0–1 override when `equipment === 'bodyweight'`, integrating with Track 4)
- Update `ExerciseArt` (`src/components/exercises/exercise-art.tsx`) to accept optional `photoDataUrl?: string | null` and render a clean cropped `<img>` (`object-cover rounded-lg`) when present, falling back to built-in SVG art or equipment icon.
- **`CustomExerciseSheet` (`src/components/exercises/custom-exercise-sheet.tsx`):**
  - Supports both **Create** and **Edit** (`initialExercise?: CustomExercise | null`).
  - **Photo picker:** Displays thumbnail preview + `Upload Photo` and `Take Photo` (`capture="environment"`) triggers + `Remove Photo`. Client-side utility `compressExercisePhoto(file: File): Promise<string>` resizes to max 320px and encodes WebP/JPEG (`<= 45 KB`), showing a clear inline error if an unreadable file is picked.
  - **Guided fields with helper descriptions:**
    - Exercise Name *(required)*
    - Primary Muscle *(required — "Gets 1.0× volume credit on your muscle heatmap")*
    - Secondary Muscles *(optional multi-select chips — "Gets 0.5× volume credit")*
    - Equipment *(required selector covering all `EquipmentKind` values)*
    - Movement Options *(3 clean switches with 1-line captions: Timed Hold / Isometric, Assisted / Counterweight, Unilateral / Track L & R separately)*
    - Bodyweight Load % *(shown whenever `equipment === 'bodyweight'` OR `Assisted` is toggled ON *(call)* — defaults to `65%` for bodyweight and `95%` for assisted, editable `0%–100%`; `0%` sets `bodyweightMode: 'none'`, otherwise `'assisted'` when assisted is ON or `'bodyweight'` when equipment is bodyweight)*
    - Form Cues / Instructions *(optional multi-line textarea, split by newline into `instructions: string[]`)*
- **Dedicated `Custom` tab on `/exercises`:**
  - Tabs become: `Library | Custom (N) | Favorites | Progressions` (when calisthenics enabled).
  - `Library` shows the 900 built-in catalog exercises (keeping custom exercises cleanly separated on the `Custom` tab so they aren't mixed in!). When typing a search query on `Library`, optionally show a subtle match count pill or keep `Custom` one tap away; inside `ExercisePickerSheet`, show a `"My Custom Exercises"` pinned group above built-in matches when custom exercises exist, tagged with a `Custom` badge.
  - Every custom exercise row (and `ExerciseDetailSheet` when viewing a custom exercise) exposes **Edit** and **Delete** buttons. Deleting asks for confirmation (noting `"Past workout logs keep the exercise name and history safely"`) and removes the record from `db.customExercises`.

### 2. Equipment-First Gym Profiles (`#9`)
- Extend `GymProfile` (`src/types/exercise.ts`):
  - Keep existing `availableEquipment?: Partial<Record<EquipmentKind, boolean>>`, `barDefaultsKg`, `plateUnit`, `platePairs`.
  - Add `hasPlates?: boolean` (explicit toggle for free-weight plates — when `false`, disables/hides barbell plate-math calculator in `GymProfileSheet` and plate-load pills in `KeypadSheet` without silently hiding barbell exercises if `barbell` is checked *(call)*) and `cableAttachments?: string[]` (optional descriptive tags like `Rope`, `Lat Bar`, `V-Bar`, `Single Handle`, `Straight Bar`).
- **Equipment presets (`src/lib/equipment/gym-presets.ts`):**
  - `commercial`: All standard gym equipment enabled (`barbell`, `ez-bar`, `trap-bar`, `smith`, `dumbbell`, `kettlebell`, `cable`, `machine`, `band`, `sled`, `cardio`, `bodyweight`, `other`, `hasPlates: true`).
  - `home-garage`: `barbell`, `dumbbell`, `kettlebell`, `band`, `bodyweight`, `hasPlates: true`.
  - `dumbbells-only`: `dumbbell`, `bodyweight`, `band`.
  - `bodyweight-only`: `bodyweight`, `band`.
- **Gym Profile filtering helper (`src/lib/equipment/gym-filter.ts`):**
  - `isExerciseAvailableInGym(exercise: CatalogExercise, gym: GymProfile | null | undefined): boolean`
  - If `!gym` or `!gym.availableEquipment` (legacy plates-only profiles created before this update): returns `true` so nothing is unexpectedly hidden!
  - Otherwise returns `gym.availableEquipment[exercise.equipment] !== false` (with `'bodyweight'` defaulting to `true` unless explicitly turned off).
- **`GymProfileSheet` redesign:**
  - Profile list shows active badge, equipment summary (e.g., `8 equipment types · kg`), **Edit**, and **Delete**, plus a top-level **`All Equipment (No Gym Filter)`** option to clear `activeGymId` to `null`.
  - Create / Edit form leads with: Name → 1-tap Preset chips → **Available Equipment** toggle grid (all barbell types, plates, dumbbells, kettlebells, cables + attachments chips, machines, bands, sled, cardio, bodyweight) → collapsed **"Barbell & Plate Calculator (Advanced)"** disclosure containing `plateUnit`, bar weights (`barbell`, `ezBar`, `trapBar`, `smith`), and `platePairs`.
- **Onboarding integration:**
  - Add a fast **Gym Equipment** step (Step 4, shifting Starter Split to Step 5) letting new users tap a preset (`Commercial Gym`, `Home Garage`, `Dumbbells Only`, `Bodyweight Only`, or `All Equipment / Skip`) and toggle individual equipment pieces before finishing setup. Creating a profile sets `activeGymId`.
  - **Re-run & Starter Split behavior *(call)*:** When re-running the Setup Wizard from Settings (`isRerun === true`) with an existing active gym profile, default Step 4 to `"Keep current gym profile (<Name>)"` alongside options to switch/update equipment. Step 5 (`Starter Split`) keeps all starter splits available unchanged, adding a quiet `"Matches your gym"` tag on `Calisthenics Levels 1–5` when `Bodyweight Only` is picked.
- **Exercises & Picker integration:**
  - Add a crisp `Gym` button in `/exercises` header (`Gym: Home Garage` when active, `Gym Profile` when unset) opening `GymProfileSheet`.
  - When a gym profile with `availableEquipment` is active and gym filtering is on, render a subtle matte banner:
    `Filtered by "Home Garage" · Showing 312 of 900 exercises` with a 1-tap **`Show all`** toggle (which switches to `Showing all 900 exercises · [Filter by Home Garage]`).
  - Apply the exact same transparent indicator + 1-tap toggle inside `ExercisePickerSheet` (and Track 1's Tap-a-Muscle picker).

### 3. Multi-Select Picker & Workout-Style Routine Cards (`#10`)
- **`ExercisePickerSheet` multi-select upgrade:**
  - Add optional props `multiSelect?: boolean`, `alreadyAddedIds?: ReadonlySet<string>`, and `onSelectMany?: (exercises: CatalogExercise[]) => void`.
  - In `multiSelect` mode:
    - Tapping a row toggles a clear checkbox (`bg-cobalt` check) instead of closing the modal.
    - Already-in-routine exercises show a quiet `"In routine"` pill (still addable if desired or clearly marked).
    - Selections persist across search queries and muscle/equipment filter changes.
    - Sticky bottom bar shows selected count and primary CTA `Add N Exercises` (plus `Clear`).
- **`RoutineSlot` per-set target support (`src/types/workout.ts`):**
  - Add optional `setTargets?: Array<{ phase: 'warmup' | 'work'; targetWeightKg?: number | null; repsMin?: number | null; repsMax?: number | null; targetDurationSec?: number | null }>`.
  - Keep `sets`, `warmupSets`, `repsMin`, `repsMax`, `targetWeightKg`, `targetDurationSec` deterministically derived from `setTargets` working rows (`min(repsMin)`, `max(repsMax)`, max `targetWeightKg`) on save so `routine-coach.ts`, Hevy text export, and every existing routine consumer stay 100% compatible *(call)*.
  - **History precedence & divergence *(call)*:** In `startWorkoutFromRoutine()`, preserve progression-safe precedence — past workout history still overrides static routine `targetWeightKg` (`prev.weightKg ?? target.targetWeightKg ?? slot.targetWeightKg`), while `setTargets` provides the exact set count, phases, rep targets, and initial weights when no history exists. In `src/lib/routines/divergence.ts`, keep structural divergence detection (exercises or set counts changed) and update `buildUpdatedRoutineFromDraft()` to refresh `setTargets` from the workout's actual sets when the user clicks `"Update Routine"`.
- **`RoutineEditorSheet` workout-style cards:**
  - Replace the compact `- 3 + [sliders]` row with an airy, workout-style card per exercise:
    - Header: `ExerciseArt` (40px, supporting custom photos) + clickable Exercise Name (`>` to inspect) + Move Up / Move Down / Remove icon buttons.
    - Inline toolbar row: Rest Timer chip (`Rest: 90s`, clickable to cycle/edit) + Notes toggle/input + Progression cue badge if available.
    - Visible per-set table (`SET | TARGET KG | REPS` or `HOLD (s)` for timed holds): each row shows badge (`W` or `1, 2, 3`), numeric target weight input, reps/range input, and row remove `×`.
    - Card footer: `+ Add Set` and `+ Warm-up` buttons (matching Active Workout's `ExerciseCard` layout).
  - Live 21-muscle volume map remains below the exercise cards and updates instantaneously as sets are added/removed.

## What's Left to the Builder
- Exact responsive breakpoint styling of the equipment toggle grid inside `GymProfileSheet` and Onboarding.
- Exact image compression error copy and MIME fallback order (`image/webp` → `image/jpeg`).
- Whether `RoutineEditorSheet`'s per-set rep field allows typing `"8-12"` directly or uses clean `min` / `max` inputs (either is fine as long as it's uncluttered on `360px` mobile).
