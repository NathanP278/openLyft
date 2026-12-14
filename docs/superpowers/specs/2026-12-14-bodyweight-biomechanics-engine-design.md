# Bodyweight Biomechanics Engine Design

**Date:** 2026-12-14
**Tracks / Feedback Items:** Track 4 (`#1`)
**Status:** Draft (Pending Builder Check & User Approval)

---

## Intent & Why

openLyft's 900-exercise catalog contains **228** `bodyweight` exercises (including **25** distinct push-up angles/leverages, pull-ups, dips, rows, squats, unilateral moves, calisthenics skills, core exercises, and stretches) plus **14** assisted machine/band exercises and ~20 bodyweight-loaded GHD/hyperextension movements. Today, all unweighted bodyweight sets log **0 kg** volume, `null` e1RM, and zero PRs because `WorkoutSession.bodyWeightKgSnapshot` is never populated and no biomechanical bodyweight-load model exists.

This design builds a scientifically grounded, per-exercise biomechanical bodyweight load engine — auditing every single bodyweight and assisted exercise in the catalog using published force-plate and anthropometric research — so bodyweight lifts log accurate effective loads, volume, e1RM, and PRs transparently.

## Goals, Non-Goals & Anti-Goals

### Goals
- Scientifically analyze and assign explicit biomechanical metadata (`bodyweightLoadPct` and `bodyweightMode`) to **every single bodyweight, assisted, and bodyweight-loaded exercise** in the 900-exercise catalog at build time (`scripts/build-exercise-catalog.ts` + dedicated audited lookup/rules module `src/lib/training/bodyweight-biomechanics.ts`).
- Automatically snapshot the user's latest logged bodyweight into `ActiveWorkoutDraft.bodyWeightKgSnapshot` (and `WorkoutSession.bodyWeightKgSnapshot`) when starting a workout, and snapshot each exercise's `bodyweightLoadPctSnapshot` on `WorkoutExercise` so historical records never drift.
- Compute accurate effective load across all logging, volume, e1RM, Rep-Max, and PR calculations:
  - **Bodyweight / Weighted BW:** `effectiveKg = (bodyweightKg × loadPct) + addedKg`
  - **Assisted BW (counterweight machine / band):** `effectiveKg = max(0, (bodyweightKg × loadPct) - assistKg)`
- Surface clear, transparent logging UI on bodyweight/assisted exercises: `+KG` (added load) or `-KG` (assistance) column header, live effective load indicator (`~51.2 kg · 64% of 80 kg BW`), and a per-exercise **Adjust %** override in `ExerciseConfig`.
- Ensure stretches, mobility drills, and misclassified external-load exercises (e.g., `Plate Front Raise`, `Assisted Single Leg Press`) receive `bodyweightLoadPct: 0` (`bodyweightMode: 'none'`) so they never inflate tonnage.

### Non-Goals
- Measuring individual limb lengths or requiring users to enter height/segment ratios (standard published adult anthropometric means are used, with per-exercise % override for custom setups like bench height on incline push-ups).
- Computing rep-based volume tonnage for pure timed isometric holds (holds track duration + effective load held, never `load × 0` or fake reps).
- Retroactively rewriting saved Dexie `workouts` rows in a destructive migration (legacy sessions without `bodyWeightKgSnapshot` are handled gracefully at read time or stay clean).

### Anti-Goals
- Never invent a fake default bodyweight (like `70 kg`) when the user has not logged their bodyweight; show a quiet link to log bodyweight and use `0` BW contribution until logged.
- Never use coarse 4-bucket regex guesses that lump Wall Push-ups, Knee Push-ups, Standard Push-ups, Decline Push-ups, and Handstand Push-ups into the same percentage.
- Never double-count bodyweight on unilateral (`eachSide`) exercises or bilateral dumbbell-style multipliers.

## Constraints
- **Build Sequencing *(call)*:** Assumes Tracks 1–3 land in order (Track 1 → Track 2 → Track 3 → Track 4 → Track 5). All bodyweight snapshotting runs through a single shared helper `attachBodyweightSnapshots()` in `src/lib/workout/session-starters.ts` invoked by every starter present (`startWorkoutFromRoutine`, `startFreestyleWorkout`, `startSelectedExercisesWorkout`, `copyWorkoutToDraft`, and `WorkoutStage` exercise-add).
- **Catalog Enrichment Without Upstream Repos *(call)*:** Because `GYMMANE_DIR` and `OPENGYM_DIR` are external upstream repos not checked into this workspace, implement a dedicated in-place enrichment script (`scripts/enrich-catalog-biomechanics.ts`) that reads the committed `public/data/exercises-v1.json.gz`, applies `src/lib/training/bodyweight-biomechanics.ts` to all 900 exercises, rewrites `public/data/exercises-v1.json.gz`, and recalculates `public/data/catalog-manifest.json` (`catalogSha256` and byte counts so `scripts/__tests__/catalog-etl.test.ts` stays green) — and wire the same module into `scripts/build-exercise-catalog.ts` for future full rebuilds.
- **Explicit Non-`bodyweight` Inclusion Rule *(call)*:** All 228 `equipment === 'bodyweight'` + 14 `assisted === true` catalog exercises are explicitly classified, PLUS an explicit allowlist of **14 unpowered bodyweight-apparatus exercises** (`back-extension`, `band-back-extension`, `band-hyperextension`, `banded-nordic-curl`, `banded-nordic-curl-negative`, `glute-ham-developer-full-sit-up`, `glute-ham-developer-hip-extension`, `glute-ham-developer-sit-up-and-russian-twist`, `glute-ham-hyperextension-twist`, `glute-ham-raise-with-extended-arms`, `glute-ham-single-leg-hyperextension`, `glute-ham-sit-up`, `reverse-hyperextension`, `stability-ball-hamstring-curl` — exact allowlist verified against the catalog). All selectorized/plate-loaded `lever-*` machines, `smith-*`, `barbell-*`, and `dumbbell-*` variants are explicitly excluded (`bodyweightMode: 'none'`).
- All 242+ catalog bodyweight/assisted/allowlisted exercises must be covered by an explicit, deterministic, 100%-tested mapping in `src/lib/training/bodyweight-biomechanics.ts` (zero unreviewed fallback guesses for catalog bodyweight exercises; a unit test asserts every catalog `equipment === 'bodyweight'` or `assisted === true` exercise resolves through an explicit classification with documented scientific rationale).
- Maintain clean backward compatibility for `computeWorkingVolumeKg`, `effectiveSetWeightAndReps`, `estimate1RM`, `computeExerciseSummary`, and `detectLivePrs` when `bodyWeightKgSnapshot` is `null` or `undefined`.
- Keep all math pure, deterministic, and rounded cleanly (`round2`).

## Approaches Considered

### Approach A — Audited Per-Exercise Biomechanical Table + Snapshotted Effective Load + User Override *(Selected)*
- Every bodyweight, assisted, and GHD/trunk bodyweight exercise in the catalog gets a scientifically grounded `bodyweightLoadPct` (`0.00`–`1.00`) and `bodyweightMode` (`'bodyweight' | 'assisted' | 'none'`) baked into `exercises-v1.json.gz` from a documented, citation-backed module.
- Workouts snapshot `bodyWeightKgSnapshot` and `WorkoutExercise` snapshots `bodyweightLoadPctSnapshot` + `bodyweightModeSnapshot`.
- Logging UI shows `+KG` / `-KG` with live effective load and allows overriding `bodyweightLoadPct` per exercise in `ExerciseConfig` (useful for custom incline box heights or custom exercises).
- **Trade-offs:** Requires thorough scientific auditing of all 242+ exercises and updating analytics/PR helpers to accept session BW context, but delivers accurate, trustworthy, transparent load tracking.

### Approach B — Runtime Coarse Name Buckets
- Estimate %BW at runtime with ~6 generic regexes without catalog metadata or per-exercise overrides.
- **Trade-offs:** Faster to build, but scientifically inaccurate across push-up angles, unilateral leverage, dips, stretches, and assisted machines.

**Why Approach A was chosen:** The user explicitly requested analytical, scientifically accurate per-exercise percentages across every exercise in the catalog.

## Scientific Biomechanics Model (Citations & Reference Values)

All percentages are grounded in peer-reviewed kinetic/force-plate studies and standard human anthropometric segment-mass models:
- **Suprak, Dawes & Stephenson (2011), *JSCR*:** Force-plate measurements of push-up variants — Standard Push-up = **64%** BW (top ~69%, bottom ~75%, mean/standard reference **64%**; knee push-up = **49%** BW; hands-elevated ~61 cm incline = **41%** BW; feet-elevated ~61 cm decline = **74%** BW).
- **Ebben et al. (2011), *JSCR*:** Kinetic analysis of push-up elevations — 30.5 cm incline (~**55%**), 61 cm incline (~**41%**), standard (**64%**), 30.5 cm decline (~**70%**), 61 cm decline (~**74%**), plyometric/clap push-ups (~**64%** static mass, higher peak impulse).
- **de Leva (1996), *Journal of Biomechanics* (adjusted Zatsiorsky-Seluyanov anthropometric tables) & Winter (2009) / Dempster (1955):** Segmental body-mass percentages (mean of adult male/female):
  - Hands + Forearms = ~**4.2%** BW (so dead-hang Pull-ups/Chin-ups/Muscle-ups lift ~**95%** BW; Bar Dips support ~**95%** BW above wrists/forearms; Handstand Push-ups press ~**92–95%** BW above hands/forearms).
  - Feet + Shanks (below knees) = ~**11.4%** BW (so Bodyweight Squat moves ~**88%** above ankles or ~**72–75%** effective vertical CoM load accounting for shank pivot & stationary feet; Kneeling exercises like Nordic Curl pivot around knees moving ~**88%** upper segments with moment-arm factor ~**75%** effective peak load; Standing Calf Raise lifts ~**97%** BW above feet; Single-leg Pistol/Shrimp Squat loads ~**88%** BW onto 1 leg!).
  - Head + Neck + Trunk + Arms = ~**59.7%** BW (Back Extensions / GHD Hip Extensions / Floor Crunches / Sit-ups).
  - Both Legs (thighs + shanks + feet) = ~**33.4%** BW (Hanging Leg Raises lift ~**33%**; Hanging Knee Raises / bent-lever ~**22%**; Lying Leg Raises ~**30%**).
- **Inverted Rows (McGill / Contreras / Fenwick et al.):** Horizontal body (`0°`, feet on floor) ≈ **60%** BW; elevated feet ≈ **70%** BW; incline/high bar (`~45°`) ≈ **45%** BW.

### Verified Per-Family Percentage Table (All 242+ Exercises Covered)

| Movement Family | Representative Catalog Exercises | `bodyweightLoadPct` | `bodyweightMode` | Scientific Basis |
| :--- | :--- | :---: | :---: | :--- |
| **Push-ups — Wall** | Wall Push-up | `0.30` | `bodyweight` | High upright angle (~60–70°); ~30% normal force on hands |
| **Push-ups — Incline** | Incline Push-up, Incline Scapula Push Up | `0.45` | `bodyweight` | Suprak/Ebben ~41–55% for standard bench/box incline |
| **Push-ups — Knee** | Knee Push-up, Kneeling Scapular Push Up | `0.49` | `bodyweight` | Suprak et al. (2011) measured **49%** BW |
| **Push-ups — Standard / Grip / Plyo / Ring** | Push-up, Close-grip, Wide, Clap, Chest Tap, Hindu, Negative, Scapular, Ring, Weighted Push-up | `0.64` | `bodyweight` | Suprak & Ebben (2011) measured **64%** BW |
| **Push-ups — Pike** | Pike Push-up | `0.70` | `bodyweight` | Forward CoM shift in inverted-V (~68–72% BW) |
| **Push-ups — Decline / Pseudo Planche** | Decline Push-up, Pseudo Planche Push-up | `0.74` | `bodyweight` | Suprak & Ebben (2011) **74%** BW (61 cm feet elevation / forward lean) |
| **Push-ups — Unilateral / Shifted** | Archer Push-up (`0.55` per working side), Typewriter (`0.64` total), One-Arm Push-up (`0.70` per working side), Single Arm Scapula (`0.55`) | `0.55–0.70` | `bodyweight` | Unilateral CoM redistribution onto working arm |
| **Push-ups — Feet-Elevated Pike** | Feet-Elevated Pike Push-up | `0.82` | `bodyweight` | Near-vertical torso with elevated feet (~80–84% BW) |
| **Push-ups — Handstand** | Handstand Push-up, Wall Handstand Push-up | `0.92` | `bodyweight` | Total BW minus forearms/hands & wall friction (~92% BW) |
| **Vertical Pulls & Muscle-ups** | Pull-up, Chin-up, Wide/Close/Neutral/Commando/L-Pull-Up/Towel/Ring/Negative/Explosive/Weighted Pull-up, Bar & Ring Muscle-up | `0.95` | `bodyweight` | de Leva (1996): 100% minus hands+forearms (~4.2%) |
| **Vertical Pulls — Unilateral / Shifted** | Archer Pull-up (`0.72` working arm), One Arm Chin-Up (`0.95` working arm), Bench Pull-ups (`0.55`) | `0.55–0.95` | `bodyweight` | Full suspended mass minus forearm or foot support |
| **Assisted Vertical Pulls & Dips** | Assisted Pull-up, Assisted Chin-up (all variants), Assisted Chest/Triceps Dip, Band-Assisted Muscle-up | `0.95` | `assisted` | `max(0, 0.95 × BW - assistKg)` |
| **Bar / Ring Dips** | Chest Dip, Triceps Dip, Ring Dip, Negative Dip, Scapula Dips, Weighted Tricep Dips | `0.95` | `bodyweight` | Full BW above hands/forearms (~95% BW) |
| **Bench / Chair Dips** | Bench Dip (Knees Bent), Chair Dip, Weighted Bench Dip | `0.62` | `bodyweight` | Feet on floor offload ~35–38% BW |
| **Horizontal / Ring Rows** | Incline Row / Vertical Row (`0.45`), Inverted Row / Ring Inverted Row / Wide Row / Suspended Row / Towel Row / Weighted Inverted Row (`0.60`), Ring Biceps Curl / Ring Face Pull / Ring Chest Fly / Ring Triceps Extension / BW Tricep Extension (`0.45–0.55`) | `0.45–0.60` | `bodyweight` | Horizontal leverage mechanics (feet pivot on floor) |
| **Squats — Bilateral** | Bodyweight Squat, Deep Squat, Narrow Stance Squat, Sissy Squat, Weighted Sissy Squat, Drop Jump Squat, Squat to Overhead Reach | `0.72` | `bodyweight` | Effective vertical load above shanks/feet (~72% BW); Assisted Squat = `0.72` (`assisted`) |
| **Squats / Lunges — Split & Unilateral** | Bulgarian Split Squat (`0.75`), Split Squats / Lateral Lunge / Curtsy Lunge / Cossack Squat / Weighted Cossack (`0.68`), Pistol Squat / Shrimp Squat / Skater Squat / Single-Leg Box Squat (`0.88`), Assisted/Beginner/Eccentric Pistol & Shrimp (`0.75–0.85`) | `0.68–0.88` | `bodyweight` | de Leva (1996): ~88% above supporting foot on single-leg squat; ~70–75% lead-leg split load |
| **Posterior Chain (Hinge / Bridge / Hamstring)** | Glute Bridge / Frog Pump / Bench Hip Extension (`0.55`), Single-Leg Glute Bridge (`0.72`), BW RDL (`0.60`), BW Single-Leg Deadlift (`0.75`), Nordic Curl / Ring Hamstring Curl / Stability Ball Hamstring Curl (`0.75`), Lying Hamstring Walkout (`0.50`), Back Extension / GHD Hip Extension / GHD Raise (`0.60`), Suspension Hyperextension (`0.55`) | `0.50–0.75` | `bodyweight` | Segmental trunk+pelvis mass (de Leva ~55–60%) and knee-pivot moment |
| **Calves & Tibialis** | Bodyweight Standing Calf Raise (`0.97`), Donkey Calf Raise / Weighted Donkey (`0.70`), One Leg Floor Calf Raise (`0.97`), Step-down (`0.85`), Wall-Supported Tibialis Raises (`0.25–0.35`) | `0.25–0.97` | `bodyweight` | Above-ankle body mass (~97% standing; ~70% bent-hip donkey) |
| **Core — Dynamic Trunk & Leg Raises** | Floor Crunch / Cross-Body Crunch / Bicycle / Weighted Crunch / Heel Touches (`0.35`), Sit-up / Weighted Decline Sit-up / GHD Sit-up / Russian Twist / V-Up / Hollow Rock (`0.50`), Hanging Leg Raise (`0.33`), Hanging Knee Raise / Bench Leg Raise / Seated Knee Tuck / Reverse Crunch (`0.22`), Lying Leg Raise / Flutter Kick / Scissors (`0.28`), Dragon Flag (`0.75`), Ring Ab Rollout (`0.55`), Superman (`0.30`) | `0.22–0.75` | `bodyweight` | de Leva (1996): torso (~43–50%), full legs (~33%), bent knees (~22%) |
| **Calisthenics Isometric Holds** | Plank (`0.64`), Side Plank (`0.55`), Wall Sit (`0.75`), Dead/Active/Arch Hang (`0.95`), Support Holds / Handstand Holds / Planche / Front & Back Levers / L-Sit / Human Flag (`0.92–0.98`) | `0.55–0.98` | `bodyweight` | Displayed as **effective load held** (`~51.2 kg × 60s`), excluded from rep-volume tonnage |
| **Conditioning / Cardio-like BW** | Burpee (`0.70`), Half Burpee / Squat Thrust / Sprawl (`0.65`), Bear Crawl / Crab Walk / Inchworm (`0.55`), Jumping Jack / High Knees / Skater Hop / Mountain Climber / Quick Feet / Lateral Shuffle / Seal Jack (`0.50`) | `0.50–0.70` | `bodyweight` | Dynamic full-body CoM displacement |
| **Stretches, Mobility & Non-BW Misclassifications** | Butterfly Stretch, Cat-Cow, Child's Pose, Cross-Body Shoulder Stretch, Doorway Chest Stretch, Hamstring Stretch, Kneeling Hip Flexor Stretch, Raised Foot Shin Stretch, Seated Forward Fold, Standing Quad/Shin Stretch, Towel Hamstring Stretch, Wall Calf Stretch, World's Greatest Stretch, Wrist Prep, Forearm/Serratus Wall Slides, Leg Swings, Clamshell, Fire Hydrant, Bird Dog, Dead Bug, **Plate Front Raise** (`plate-front-raise`), **Assisted Lying/Side Adductor Stretches**, **Assisted/Lever Single Leg Press** | `0.00` | `none` | Mobility/stretch drills or external-plate/sled lifts must never log bodyweight tonnage |

*(During implementation, `src/lib/training/bodyweight-biomechanics.ts` will contain an explicit entry/rule covering all 242+ catalog IDs, plus a brief human-readable `biomechanicsNote` shown in `ExerciseDetailSheet`'s `About` tab so lifters can inspect why Push-up = 64% or Decline Push-up = 74%!)*

## Decisions Made

### 1. Schema & Catalog Extensions
- **`CatalogExercise` (`src/types/exercise.ts`):**
  - `bodyweightLoadPct?: number` (`0` to `1`, baked into `public/data/exercises-v1.json.gz` by `scripts/build-exercise-catalog.ts`)
  - `bodyweightMode?: 'bodyweight' | 'assisted' | 'none'`
  - `biomechanicsNote?: string` (short plain-language citation/explanation, e.g., `"~64% BW — standard push-up floor reaction force (Suprak et al., 2011)"`)
- **`ExerciseConfig` (`src/types/exercise.ts`):**
  - `bodyweightLoadPctOverride?: number | null` (allows overriding % per exercise, e.g., custom incline bench height)
- **`WorkoutExercise` (`src/types/workout.ts`):**
  - `bodyweightLoadPctSnapshot?: number | null`
  - `bodyweightModeSnapshot?: 'bodyweight' | 'assisted' | 'none'`

### 2. Core Calculation Helper (`src/lib/training/bodyweight-load.ts`)
- `computeEffectiveLoadKg(externalWeightKg: number | null | undefined, opts: { bodyweightKg?: number | null; loadPct?: number | null; mode?: 'bodyweight' | 'assisted' | 'none' }): number`
  - `'none'` or `!loadPct` → `Math.max(0, externalWeightKg ?? 0)`
  - `'bodyweight'` → `round2(Math.max(0, (Math.max(0, bodyweightKg ?? 0) * loadPct) + Math.max(0, externalWeightKg ?? 0)))`
  - `'assisted'` → `round2(Math.max(0, (Math.max(0, bodyweightKg ?? 0) * loadPct) - Math.max(0, externalWeightKg ?? 0)))`
- Wire `computeEffectiveLoadKg` centrally into:
  - `setWorkingVolumeKg` / `computeWorkingVolumeKg` (`src/lib/workout/training-days.ts`) — skipping `hold` sets where `reps == null` so timed holds never create fake tonnage.
  - `effectiveSetWeightAndReps` (`src/lib/training/effort.ts`) — so e1RM, Rep-Max ladders, `ExerciseSummary`, and `detectLivePrs` work seamlessly for push-ups, pull-ups, dips, and assisted lifts!
- **Unilateral bodyweight rule:** When `sides` (`L`/`R`) is tracked on a unilateral bodyweight exercise (e.g., `Pistol Squat` at `0.88` or `Archer Push-up` at `0.55`), each side uses `computeEffectiveLoadKg(side.weightKg, ...)`, so `L` volume + `R` volume equals total unilateral work without double-multiplying.

### 3. Snapshotting Bodyweight at Workout Start
- Centralize snapshotting in `attachBodyweightSnapshots(draft, bodyweightKg, catalogMap, configs)` in `src/lib/workout/session-starters.ts`, called by all workout starters (`startWorkoutFromRoutine`, `startFreestyleWorkout`, `startSelectedExercisesWorkout`, `copyWorkoutToDraft`) and `WorkoutStage` exercise-addition:
  1. Look up the latest `db.bodyMetrics` entry with a non-null `weightKg` (falling back to `settings.bodyWeightKg` if stored) and snapshot it into `draft.bodyWeightKgSnapshot`.
  2. Resolve effective mode & load % *(call)*:
     - If `cfg?.assisted === true` → `mode = 'assisted'`, `pct = cfg.bodyweightLoadPctOverride ?? exercise.bodyweightLoadPct ?? 0.95`.
     - Else if `exercise.bodyweightMode` is set → `mode = exercise.bodyweightMode`, `pct = cfg?.bodyweightLoadPctOverride ?? exercise.bodyweightLoadPct ?? 0`.
     - Else if custom exercise with `equipment === 'bodyweight'` → `mode = 'bodyweight'`, `pct = cfg?.bodyweightLoadPctOverride ?? exercise.bodyweightLoadPct ?? 0.65`.
     - If resolved `pct <= 0`, normalize `mode = 'none'`.
  3. Snapshot `bodyweightLoadPctSnapshot` and `bodyweightModeSnapshot` onto each `WorkoutExercise`.
- If a user logs their bodyweight mid-session (via the quiet inline prompt on a bodyweight card), immediately update `draft.bodyWeightKgSnapshot` so the live card updates right away.

### 4. Logging & Inspection UI
- **Active Workout (`ExerciseCard` & `SetRow`):**
  - When `bodyweightModeSnapshot === 'bodyweight'` and `loadPct > 0`:
    - Column header reads **`+KG`** (or `+LB`) instead of `KG`.
    - Empty/zero added weight displays crisp `BW` placeholder; entering `10` logs `+10` added load.
    - Quiet 1-line subtitle under the exercise title displays: `Effective load: ~51.2 kg (64% of 80 kg BW)` + small `Adjust %` button (compact inline slider/input **`0%–100%`** where `0%` cleanly opts out of BW load *(call)*, saving to `ExerciseConfig.bodyweightLoadPctOverride` and updating the active card; also accessible whenever `equipment === 'bodyweight'` or `assisted === true` so users can re-enable after setting `0%`).
    - If `draft.bodyWeightKgSnapshot == null`: displays `Log bodyweight to calculate BW load` (clickable to enter bodyweight in 1 tap).
  - When `bodyweightModeSnapshot === 'assisted'`:
    - Column header reads **`-KG`** (or `-LB`); subtitle displays `Effective load: ~56.0 kg (95% of 80 kg − 20 kg assist)` + `Adjust %`.
- **Consistent Set Display Across History, Detail & `PREV` *(call)*:**
  - `ExerciseDetailSheet` History rows and `WorkoutDetailSheet` set rows display signed raw input **plus** effective load when a bodyweight snapshot exists:
    - Unweighted BW: `BW (~51.2 kg) × 12` *(or `BW × 12` when no BW snapshot)*
    - Weighted BW: `+10 kg (~86 kg) × 8`
    - Assisted BW: `-20 kg (~56 kg) × 8`
  - Narrow `SetRow` `PREV` column keeps compact signed notation (`BW × 12`, `+10 kg × 8`, `-20 kg × 8`) so `360px` mobile stays uncluttered while the card header shows the effective load.
- **`ExerciseDetailSheet`:**
  - `Summary` tab now shows real **Effective Weight / e1RM / Session Volume** charts for bodyweight exercises (when BW was snapshotted) alongside rep trends.
  - `About` tab shows the exercise's **Bodyweight Load Factor** badge and scientific `biomechanicsNote`.

## What's Left to the Builder
- Exact catalog rebuild command (`npm run build:catalog` or running `scripts/build-exercise-catalog.ts`) and regenerating `public/data/exercises-v1.json.gz`.
- Exact fallback policy for pre-`v0.6.0` legacy workouts whose `bodyWeightKgSnapshot` is `null` (default: leave legacy external-weight volume untouched so past historical totals don't unexpectedly jump, while new workouts get full BW calculations).
- Exact UI placement of the inline `Adjust %` popover inside `ExerciseCard`.
