# openLift — Architecture & Product Design Specification

**Date:** 2026-12-11  
**Status:** Draft (pending Builder Check & user approval)  
**License:** GNU AGPL v3.0-or-later (source & merged exercise text); CC BY-SA 4.0 (vector exercise art); MIT (anatomical body diagram paths & ExerciseDB v1 base text)  
**Sibling App:** [openCalory](https://github.com/NathanP278/openCalory) (MIT)  
**Upstream Credits:** [openGym](https://github.com/DuarteSantos8/openGym) by `DuarteSantos8` (AGPL-3.0) and [GymMane](https://github.com/InlitX/GymMane) by `InlitX` (GPL-3.0)

---

## 1. Intent & The Why

Build **openLift**, an open-source, offline-first gym tracker **PWA** designed as a true sibling to **openCalory**.

Existing workout apps force bad trade-offs:
- **Hevy** nails clean list-first logging and motivating Monthly Reports, but paywalls basic features (4 routines, 7 custom exercises, 3-month stats cap, no historical monthly reports), lacks auto-progression, machine weight stacks, multi-gym profiles, collapsible exercises, true unilateral tracking, and local-first ownership.
- **openGym** has brilliant domain math (stateless progression, bounded-knapsack DP plate solver, 21-muscle ACWR fatigue), but suffers from single-blob `localStorage` serialization (5 MB ceiling), an eager 1.19 MB exercise JS bundle, 50+ global toggles, massive monolith files, and proprietary Gym Visual media that third parties cannot legally reuse.
- **GymMane** has killer gym-floor ergonomics (mid-exercise swap continuity, unilateral L/R tracking, Gym Places, 473 CC BY-SA 4.0 vector animations), but stores the entire app in one `SharedPreferences` JSON string without sync tombstones, splits UX across incompatible Cards/List views, and bloats into nutrition/fasting/sauna/stickers.

**openLift** combines the best engineering from `openGym`, `GymMane`, and `Hevy` on top of `openCalory`'s proven **Next.js 16 + Dexie v4 + Turso/libSQL + Liquid Glass PWA** foundation—keeping nutrition strictly out of `openLift` while letting `openCalory` and `openLift` exchange bodyweight and training-day context cleanly across separate deployments.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Universal usability via progressive disclosure:** A Day-1 beginner sees a calm, dead-simple Hevy-style logger; hypertrophy, powerlifting, calisthenics, and general-fitness lifters unlock deep tools cleanly via opt-in **Modules** and per-exercise drawers.
2. **Effortless mid-set gym-floor UX:** Sub-second offline cold start (`<150ms` from IndexedDB, zero network boot gate), one-handed thumb ergonomics, music-safe Web Audio chimes, Screen Wake Lock + OLED Pocket Lock, and auto-collapsing finished exercises.
3. **Best-in-class training intelligence:** Stateless progression with auditable `why[]` explanations, bounded-knapsack DP plate deltas (`2×20 + 10`), machine pin stacks, multi-gym profiles, unilateral `L`/`R` tracking, mid-exercise swap continuity, 21-muscle ACWR fatigue/recovery, and weekly hard-set landmarks.
4. **Hevy-grade analytics without paywalls:** Unlimited routines, unlimited custom exercises, full Rep-Max ladders per exercise, and **Monthly Reports for every historical month** (+ Quarterly/Year-in-Review + swipeable PNG share cards).
5. **True sibling to `openCalory`:** Shared Volumetric Neutral Liquid Glass visual DNA, identical deployment model (Vercel, self-hosted Docker standalone, Local-Only Mode), and a clean bidirectional **openSuite Bridge** (shared Turso DB, cross-domain REST bridge, and zero-backend file/URL handoff).
6. **100% clean licensing & zero proprietary media:** Prominent credit to `DuarteSantos8`, `InlitX`, Bryl Lim (`Workout Guide`), `Everkinetic`, `Open Exercise Art`, `MuscleMap`, and `ExerciseDB v1`. Zero files from `openGym/catalogue/media/`.

### Non-Goals (Explicitly Out of Scope)
- **No nutrition, calories, macros, fasting, water, or supplements** (lives strictly in `openCalory`).
- **No social feed, followers, comments, or hosted multi-tenant SaaS accounts** (single-user / self-hosted passphrase model matching `openCalory`).
- **No native Capacitor/Flutter/watch apps in v1** (pure PWA first; Web Push & Wake Lock bridge the gap).
- **No AI Coach, trainer portals, seasonal holiday themes, NFC tags, sauna/cold-plunge timers, or gamified sticker/badge bloat.**

### Anti-Goals (Failure Even If It Works)
- Turning the active workout screen into a cluttered cockpit with 3 competing layouts or 50 upfront toggles.
- Serializing entire user history into `localStorage` or shipping >1 MB of eager exercise JS/media in the main bundle.
- Blocking gym-floor launch behind a network auth check or pausing the user's Spotify/Apple Music when a rest timer chimes.
- Counting warm-up sets in working-set volume, muscle heatmaps, or 1RM/progression calculations.
- Introducing "eat back burned workout calories" into the `openCalory` bridge.

---

## 3. Global Constraints & Licensing Rules

1. **Runtime & Toolchain Parity with `openCalory`:**
   - Next.js `16.4.6` (App Router + Turbopack), React `19.3.0`, TypeScript `^5` (`strict: true`, `@/* -> ./src/*`), Tailwind CSS `4.3.3` + `@tailwindcss/turbopack@4.3.3`, shadcn `^4.23.0` (`base-nova`, `neutral`, `cssVariables: true`), `@base-ui/react@^1.9.0`, `lucide-react@^1.73.0`, `motion@^14.14.0`, `zod@^4.6.7`, `dexie@^4.4.7`, `dexie-react-hooks@^4.4.0`, `zustand@^5.1.0`, `@libsql/client@^0.18.0`, `vitest@^5.1.0` + `fake-indexeddb@^6.2.8` + `fast-check@^4.11.0`, Node `22-alpine`.
   - Fonts: `Geist` (`--font-geist-sans`) & `Geist_Mono` (`--font-geist-mono`) via `next/font/google`, `.tabular-nums` on all numeric counters/weights/timers/dates.
   - Zero-dependency vanilla `public/sw.js` (no Workbox).
2. **Strict 2-Tier Liquid Glass Performance Rule (Unit-Tested):**
   - Tier 1 live `backdrop-filter` is ONLY allowed on `.surface-elevated-sheet` and `.surface-floating-bar`, and disabled when `html.keyboard-open`.
   - Tier 2 scrolling cards (`.bg-card`, `.surface-glass-card`, `.liquid-pill-glass`, `.liquid-input-well`) MUST use zero `backdrop-filter`. Modal scrims MUST NOT use `backdrop-blur`.
3. **Strict License & Asset Compliance:**
   - Root `LICENSE`: GNU AGPL v3.0-or-later.
   - Root `NOTICE.md` & `CREDITS.md`: verbatim attributions and licenses for `openGym` (`DuarteSantos8`, AGPL-3.0), `GymMane` (`InlitX`, GPL-3.0), `Workout Guide` / `Everkinetic` / `Open Exercise Art` (CC BY-SA 4.0), `MuscleMap` (MIT), and `ExerciseDB v1` / `hasaneyldrm/exercises-dataset` (MIT).
   - **Hard prohibition:** NEVER copy, reference, hotlink, or process any `.mp4` or `.webp` from `openGym/catalogue/media/` (proprietary Gym Visual assets).
4. **Canonical Shared Data Primitives (`openCalory` parity):**
   - Local calendar dates: `YYYY-MM-DD` (`getTodayIsoDate()`).
   - Timestamps: `createdAt: number`, `updatedAt: number` (epoch ms), `recordedAt: string` (ISO-8601 UTC).
   - Canonical mass storage: `kg` (rounded to 2 decimal places; `KG_TO_LB = 2.2046226218`). Per-exercise display unit override (`kg | lb`) never mutates stored canonical `kg` except explicit unit-native bar defaults.
   - `WeightLogEntry` compatibility: When writing to a shared Turso `weight_logs` table or exporting to `openCalory` v0.3.2, `source` defaults to `'manual'` unless `openCalory` companion PR (`'openlift'` enum value) is enabled—preventing Zod parse failures on older `openCalory` instances.
5. **Adherence-Neutral UI Copy & Color Discipline:**
   - No punitive reds or broken-streak guilt language. Semantic palette: Cobalt `#6c8eff` / `#4f6fe6` (active/PRs), Emerald `#4caf79` / `#2e965e` (recovered/target hit), Coral `#e56b4e` / `#d45338` (high fatigue/failure sets), Amber `#e8c547` / `#c59610` (warmups/deloads), Violet `#9f85ff` / `#7c5ce6` (bodyweight/e1RM trend).

---

## 4. Approaches Considered & Selected Architecture

| Approach | Summary | Trade-off | Verdict |
| :--- | :--- | :--- | :--- |
| **A — Modular Progressive-Core PWA + Decoupled openSuite Bridge** | Independent Next.js/Dexie/Turso repo; single collapsible Hevy-style workout UI with opt-in Modules; ~900-exercise ~200 KB gzip JSON catalog + 473 lazy-cached CC BY-SA vector animations; 3-tier `openCalory` bridge (shared Turso, REST bridge, local file/URL). | Requires disciplined module gating and a tiny additive companion PR in `openCalory` for live cross-domain sync. | **Selected** — clean MIT/AGPL boundary, fast `<150ms` cold start, scales cleanly from beginner to powerlifter. |
| **B — Shared Monorepo (`@opensuite/core`) + OPFS SQLite 5.6k Catalog** | Extract shared package & single unified Turso DB + OPFS SQLite FTS5 for all 5,632 `openGym` exercises. | Entangles MIT (`openCalory`) & AGPL-3.0 (`openLift`), couples release cycles, adds heavy WASM overhead for 5k mostly redundant exercises. | Rejected |
| **C — Lean Hevy-Clone v1, Power Modules Deferred to v2** | Basic logger + Monthly Reports first; bolt on progression, unilateral sets, gym profiles, and live bridge later. | Risks feeling like a lesser Hevy clone and causes invasive Dexie schema migrations later. | Rejected |

---

## 5. System Architecture

### 5.1 Navigation Shell & Routes
Mirrors `openCalory`'s `AppShell` (`DesktopSidebar` `228px` on `lg:`, floating `BottomNav` capsule `h-[62px]` with 2+2 tabs & center `+` FAB on `<lg`, Settings in header):
- `/` — **Home / Today**: "Next Up" routine card (weekly or rotating queue) with mini muscle map, 1-tap Start Workout, Freestyle / Tap-a-Muscle Quick Start, weekly consistency pill, recovery readiness summary (when Recovery module enabled), and latest bodyweight pill (synced with `openCalory`).
- `/routines` — **Routines & Splits**: Collapsible folders, Starter Programs (Full Body, PPL, Upper/Lower, 5×5, 5/3/1 Wave, Calisthenics Levels), Schedule Switcher (Flexible Rotation `A→B→C` vs. Weekly Calendar), and Routine Editor ("exercises first, settings behind a tap" + fold-out live 21-muscle heatmap).
- `/workout` — **Active Workout**: Dedicated distraction-free stage (hides `BottomNav` during active lift, renders sticky bottom Action/Rest Bar; if navigated away while a workout is active, a floating **Live Session Pill** docks above `BottomNav` for 1-tap return).
- `/stats` — **Progress & Monthly Reports**: Monthly Report hero (browsable across **all historical months** + Quarterly + Year in Review + swipeable PNG share cards), 21-muscle Volume/Recovery/Untrained BodyMap, Per-Exercise Analytics (e1RM, volume curves, Rep-Max Set Records), and Bodyweight/Measurements log.
- `/exercises` — **Exercise Library**: Fast offline search, composable Favourites/Used/Muscle/Equipment filters, interactive BodyMap muscle filter, custom exercise creator, exercise merge tool, and vector animation viewer.
- `/settings` — **Settings**: Opt-in **Modules & Goal Presets**, Gym Profiles (plates, dumbbells, bars), Units & Defaults, Sync & Local-Only Mode, **openSuite Link (`openCalory`)**, Offline Art Pack manager, WebDAV auto-backup, and Importers/Exporters.

### 5.2 Progressive Disclosure — Opt-In Modules & Goal Presets
Stored on `UserSettings.modules` (all cleanly toggleable anytime; zero hidden data loss when toggled off):

```ts
export interface FeatureModules {
  progression: boolean;     // Auto-progression rules, %TM waves, "why" strip, deload triggers
  effort: boolean;          // RIR or RPE column + effort-capped progression + RPE e1RM
  equipmentMath: boolean;   // Gym profiles, DP plate deltas, machine pin stacks, dumbbell racks
  unilateral: boolean;      // L/R split sets, switch-sides timer, paired-dumbbell 2x toggle
  intensifiers: boolean;    // Dropsets, rest-pause/myo-reps, clusters, tempo, 0-rep fail sets
  recovery: boolean;        // 21-muscle ACWR fatigue decay, readiness %, weekly hard-set targets
  calisthenics: boolean;    // Timed holds clock, assisted exercises, 31-exercise progression ladders
}
```

**15-second Onboarding Goal Presets** (skippable with 1 tap → defaults to *General Fitness*):
- **Just Starting / General Fitness:** All modules OFF except `calisthenics` (timed holds) — pure Hevy-simple logging, Monthly Reports, and live routine muscle map.
- **Hypertrophy / Bodybuilding:** Enables `progression` (Double), `effort` (RIR), `equipmentMath` (machine stacks), `unilateral`, `intensifiers`, `recovery`.
- **Strength / Powerlifting:** Enables `progression` (Linear / %TM Waves), `effort` (RPE), `equipmentMath` (barbell DP plate deltas), `recovery`.
- **Calisthenics / Bodyweight:** Enables `calisthenics`, `progression` (Reps/Ladders), `unilateral`, `recovery`.
- **Power User (All On):** Enables all 7 modules.

Every per-exercise knob (machine pin stack, bar weight, per-exercise `kg`/`lb` toggle, unilateral mode, progression rule, custom rest) is edited **at the point of use** inside that exercise's drawer—never buried in global settings.

---

## 6. Data Model, IndexedDB (`openLiftDB`) & Sync Architecture

### 6.1 Dexie v4 Schema (`src/lib/db/openlift-db.ts`)
Database name: `openLiftDB` (v1), registered with `createCentralSyncMiddleware(() => this)`:

| Dexie Table | Indexes | Purpose & Merge Strategy |
| :--- | :--- | :--- |
| `workouts` | `'id, date, startedAt, routineId, updatedAt'` | Completed workout sessions (`updatedAt` LWW) |
| `activeWorkout` | `'id'` (singleton `'current'`, local-only draft — not pushed mid-set; persisted on every tap for crash recovery) | Active in-progress workout + live rest/hold timer timestamps |
| `routines` | `'id, folderId, order, updatedAt'` | Reusable workout templates (`updatedAt` LWW) |
| `routineFolders` | `'id, order, updatedAt'` | Collapsible routine folders (`updatedAt` LWW) |
| `customExercises` | `'id, name, primaryMuscle, updatedAt'` | User-created exercises + custom overrides (`updatedAt` LWW) |
| `exerciseConfigs` | `'id, updatedAt'` (keyed by `exerciseId`) | Per-exercise overrides: unit (`kg\|lb`), barKg, machine `stackWeights[]`, `dbLoad`, `eachSide`, `assisted`, progression rule, `trainingMaxKg`, custom rest, favourite, mergedInto, pinned note (`updatedAt` LWW) |
| `gymProfiles` | `'id, name, updatedAt'` | Multi-gym inventories: owned plate pairs (`Map<kg, pairs>`), custom bar defaults, dumbbell rack weights, available equipment flags, per-gym machine stack overrides (`updatedAt` LWW) |
| `weightLogs` | `'id, date, createdAt, updatedAt'` | **100% schema-compatible with `openCalory` `WeightLogEntry`** (`updatedAt` LWW) |
| `bodyMeasurements` | `'id, date, updatedAt'` | Daily body circumference & body-fat entries (canonical `cm` / `%`, `updatedAt` LWW) |
| `userSettings` | `'id, updatedAt'` (singleton `'active'`) | Units, modules, active gymId, schedule mode (`rotation\|weekly`), rotation queue, weekly calendar, muscle weekly set goals, audio/wake-lock prefs, openSuite link config (`updatedAt` LWW) |
| `trainingDays` | `'date, updatedAt'` | Lightweight materialized daily summary (`{ id: date, date, sessionCount, durationSec, workingSets, volumeKg, primaryMuscles[], sessionNames[], updatedAt }`) for instant calendar/Monthly Report queries AND direct `openCalory` sharing (`updatedAt` LWW) |
| `tombstones` | `'id, tableName, deletedAt'` (`id = "${tableName}:${recordId}"`) | 90-day delete tombstones (`TOMBSTONE_RETENTION_MS = 90 * 86_400_000`) preventing zombie resurrection |

*Note on local caches (excluded from cloud sync):* `catalogMeta` & `exerciseArtCache` live in a separate local-only Dexie DB (`openLiftCacheDB`) so clearing/refreshing the offline art pack never triggers sync mutations or touches user training history.

### 6.2 Core TypeScript Interfaces (`src/types/workout.ts`)
- **`WorkoutSet`**:
  ```ts
  export type SetPhase = 'warmup' | 'work';
  export type SetType = 'normal' | 'drop' | 'failure' | 'restPause' | 'cluster';

  export interface SideSetData {
    weightKg?: number | null;
    reps?: number | null;        // 0 allowed for failed PR / skill attempt!
    durationSec?: number | null;
    done: boolean;
    rir?: number | null;         // canonical internal effort: 0..5 (RPE = 10 - RIR)
    weightOrigin?: 'plan' | 'last' | 'manual';
  }

  export interface WorkoutSet {
    id: string;
    phase: SetPhase;
    type: SetType;
    weightKg?: number | null;
    reps?: number | null;        // 0 is valid when done=true (failed attempt)
    partialReps?: number | null; // lengthened/integrated partials (logged as "10 + 3")
    durationSec?: number | null;
    distanceM?: number | null;
    done: boolean;
    completedAt?: number | null;
    rir?: number | null;         // canonical effort (RPE UI displays 10 - rir)
    sides?: { L: SideSetData; R: SideSetData } | null;
    halfDone?: boolean;          // side 1 complete, waiting on switch-sides timer
    drops?: Array<{ weightKg: number; reps: number }>;
    clusters?: Array<{ reps: number; restSec: number }>;
    restSecOverride?: number | null;
    tempo?: string | null;       // e.g. "3-1-1-0"
    note?: string | null;
    weightOrigin?: 'plan' | 'last' | 'manual'; // stripped on finish
  }
  ```
- **`WorkoutExercise`**: `{ id, exerciseId, nameSnapshot, supersetGroupId?: string | null, supersetMode?: 'superset' | 'jump' | null, swappedFrom?: string | null, dbLoadSnapshot?: 'each' | 'total' | 'as', unitSnapshot?: 'kg' | 'lb', gymIdSnapshot?: string | null, note?: string | null, sets: WorkoutSet[] }`
- **`WorkoutSession`**: `{ id, date: 'YYYY-MM-DD', startedAt: number, finishedAt: number, durationSec: number, pausedSec: number, name: string, routineId?: string | null, gymId?: string | null, bodyWeightKgSnapshot?: number | null, isDeload?: boolean, note?: string | null, rating?: number | null, exercises: WorkoutExercise[], createdAt: number, updatedAt: number }`

### 6.3 Server Turso/libSQL Schema & Sync (`/api/db/sync`)
Identical architecture to `openCalory`'s `src/lib/db/server-db.ts` + `src/lib/auth/sync-auth.ts`:
- Supports `turso-cloud` (`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`), `local-sqlite` (`file:./openlift.db` or Docker `file:/app/data/openlift.db`), `vercel-ephemeral` (local IndexedDB authoritative), and **Local-Only Mode** (`LOCAL_ONLY=1` / user toggle).
- **Zero-collision shared-DB DDL (verbatim parity with `openCalory` v0.3.2 for shared tables):**
  ```sql
  -- Shared with openCalory (exact column parity with openCalory v0.3.2)
  CREATE TABLE IF NOT EXISTS weight_logs (id TEXT PRIMARY KEY, date TEXT NOT NULL, recorded_at TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_weight_logs_date_recorded ON weight_logs(date DESC, recorded_at DESC, created_at DESC);
  CREATE TABLE IF NOT EXISTS tombstones (id TEXT PRIMARY KEY, table_name TEXT NOT NULL, record_id TEXT NOT NULL, deleted_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_tombstones_table_record ON tombstones(table_name, record_id);
  CREATE INDEX IF NOT EXISTS idx_tombstones_deleted_at ON tombstones(deleted_at);
  -- Shared openSuite summary table (written by openLift, optionally read by openCalory companion PR)
  CREATE TABLE IF NOT EXISTS training_days (id TEXT PRIMARY KEY, date TEXT NOT NULL, session_count INTEGER NOT NULL, duration_sec INTEGER NOT NULL, working_sets INTEGER NOT NULL, volume_kg REAL NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_training_days_date ON training_days(date DESC);
  -- openLift-exclusive tables (ol_ prefix guarantees zero collision with openCalory)
  CREATE TABLE IF NOT EXISTS ol_workouts (id TEXT PRIMARY KEY, date TEXT NOT NULL, started_at INTEGER NOT NULL, routine_id TEXT, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_ol_workouts_date ON ol_workouts(date DESC, started_at DESC);
  CREATE TABLE IF NOT EXISTS ol_routines (id TEXT PRIMARY KEY, folder_id TEXT, sort_order INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_routine_folders (id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_custom_exercises (id TEXT PRIMARY KEY, name TEXT NOT NULL, primary_muscle TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_exercise_configs (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_gym_profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_body_measurements (id TEXT PRIMARY KEY, date TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_user_settings (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_push_subscriptions (device_id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, updated_at INTEGER NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS ol_server_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
  ```
- **Shared-DB `weight_logs.source` safety guard (builder call):** When writing `weightLogs` to `weight_logs` in Tier 1 shared DB mode, `openLift` writes `source: 'manual'` by default so an un-upgraded `openCalory` v0.3.2 instance never hits a Zod enum error. Once `openCalory`'s companion PR runs, it writes `server_metadata` key `opensuite_weight_source_openlift = '1'` (or user sets `OPENSUITE_WEIGHT_SOURCE_OPENLIFT=1`), allowing `openLift` to persist `source: 'openlift'`.
- Single-passphrase `SYNC_ACCESS_KEY` issuing HMAC-SHA256 `HttpOnly; SameSite=Lax` cookie (`openlift_sync_session`, 30-day TTL) + CSRF origin validation (`OPENLIFT_PUBLIC_ORIGIN`).
- **Zero-block boot**: Unlike `openCalory`'s 560ms splash gate, `openLift` ALWAYS renders immediately from Dexie IndexedDB and runs background sync reconciliation asynchronously on mount/focus/online.

---

## 7. Exercise Catalog, Vector Art Pipeline & 21-Muscle BodyMap

### 7.1 Curated Exercise Catalog (`scripts/build-exercise-catalog.ts`)
- **Offline Maintainer ETL & Committed Artifacts (builder call, matching `openCalory`'s `food-db:build` pattern):** Both `scripts/build-exercise-catalog.ts` and `scripts/build-exercise-art.ts` are reproducible maintainer CLI scripts (`npm run exercise-db:build`, `npm run exercise-art:build`) reading local/env-specified upstream checkouts (`GYMMANE_DIR`, `OPENGYM_DIR`). Their compact outputs (`public/data/exercises-v1.json.gz`, `public/data/catalog-manifest.json`, `public/art/*.json`, and `public/data/exercise-art-pack.json.gz`, ~9 MB total) are **committed directly to git** (no LFS, no external fetch during `next build`, Vercel, or Docker builds).
- **Canonical `exerciseId` Slug Scheme:** Permanent lowercase `kebab-case` movement slug (e.g. `barbell-bench-press`, `bayesian-cable-curl`), never reused or deleted. Each record also carries optional `gymManeId?: string`, `openGymId?: string`, and `aliases: string[]` so importers resolve IDs deterministically without fragile string heuristics.
- **Deterministic Curation Rule (~900 exercises total):**
  1. Include all **515 exercises** from `GymMane` (GPL-3.0, including the 31 calisthenics progression exercises & modern lifts like Bayesian Cable Curl).
  2. From `openGym`'s 5,632 text entries (MIT ExerciseDB v1 + AGPL-3.0 refinements), deterministically select **~350–400 non-duplicate movements** that: (a) have normalized name/alias not already in the GymMane base set, (b) belong to core gym equipment (`barbell`, `dumbbell`, `cable`, `machine`, `smith`, `kettlebell`, `ez-bar`, `trap-bar`, `band`, `bodyweight`, `sled`, `cardio`), and (c) prioritize exercises with curated `muscleMap`, `machineKind`, `hold`, or underrepresented 21-muscle coverage (`rear-delts`, `side-delts`, `front-delts`, `lats`, `upper-back`, `adductors`, `hip-flexors`, `tibialis`, `serratus`, `lower-back`).
  3. Map every exercise to **21 canonical muscles** (`chest`, `front-delts`, `side-delts`, `rear-delts`, `lats`, `upper-back`, `trapezius`, `lower-back`, `biceps`, `triceps`, `forearm`, `abs`, `obliques`, `serratus`, `quadriceps`, `hamstring`, `gluteal`, `adductors`, `calves`, `hip-flexors`, `tibialis`) with primary (`1.0`) and secondary (`0.4`–`0.5`) weights, equipment tags, `hold`, `assisted`, `eachSideDefault`, `dbLoadDefault`, `artSlug`, instructions, and aliases.
- **Output:** `public/data/exercises-v1.json.gz` (~180–250 KB gzipped) + `public/data/catalog-manifest.json`. Loaded lazily into memory/IndexedDB on idle (or immediately when opening Exercises/Routines), keeping the initial JS bundle lean.

### 7.2 Vector Exercise Animations (`scripts/build-exercise-art.ts`)
- Source: All **473 CC BY-SA 4.0** 2–3 frame SVG path files from `GymMane/assets/art/*.txt`.
- Build pipeline rounds SVG path coordinates to `0.5` precision and strips redundant whitespace, outputting:
  1. Individual compressed files `public/art/<slug>.json` (~8–15 KB gzipped each) for on-demand lazy fetch.
  2. Combined opt-in offline pack `public/data/exercise-art-pack.json.gz` (~5–6 MB total) for Settings → *"Download Full Offline Art Pack"*.
- **3-Tier PWA Caching:**
  - Tier 0 (Install): `0 MB` of exercise art in initial bundle.
  - Tier 1 (Auto-cache on routine save/start): Automatically caches only the `artSlug`s used by the user's routines (~250–400 KB total) in `openLiftCacheDB`.
  - Tier 2 (Opt-in full pack): Streams `exercise-art-pack.json.gz` via `DecompressionStream('gzip')` after checking `navigator.storage.estimate()` and requesting `navigator.storage.persist()`.
- Rendered via an inline `<svg viewBox="0 0 512 512">` component using `fill="currentColor"` (auto-tinted to Liquid Glass dark/light palette, smooth 2–3 frame crossfade, paused automatically when `prefers-reduced-motion: reduce`).

### 7.3 21-Muscle Anatomical `BodyMap`
- Ported directly from `openGym/frontend/src/lib/body-paths.js` (**MIT**, `melihcolpan/MuscleMap`, **40.2 KB gzip**) + `body-geometry.js` (splitting delts into front/side/rear and back into lats/upper-back).
- Supports male/female views, front/back toggle, 3 visualization modes (**Volume Heatmap**, **ACWR Recovery Readiness**, **Untrained Days**), and interactive tap-to-filter / tap-to-start-muscle-workout.

---

## 8. Active Workout UX & PWA Gym-Floor Gauntlet

### 8.1 Collapsible Hevy-Style Active Workout Screen
- **Header:** Live elapsed timer (tappable to pause/edit start time), live working-set count & volume, **Pocket Lock** button, and **Finish** CTA.
- **Exercise Cards (Collapsible List):**
  - **Active exercise** is expanded with:
    - Exercise title + small live vector animation thumbnail (tappable for instructions/history) + `⋯` drawer (Swap, Add Note, Configure Stack/Bar/Unit/Unilateral/Progression, Superset/Jump Set).
    - **1-Line Context Strip** (zero modal taps): shows progression target + 4-word `why` (`"Target 82.5×8 · hit 3×10"` or `"Hold 80 · last RPE 9.5"`) + live **Plate Delta** (`"Strip 1×10 · Add 1×15 / side"`) or **Pin #8 (54 kg)**.
    - **Set Table (`SET | PREV | WEIGHT | REPS | [RIR] | ✓`)**:
      - Tap `SET` badge → quick popover for `Normal / Warmup (W) / Drop (D) / Failure (F) / Rest-Pause (RP) / Cluster (C)` + Duplicate / Reorder / Delete.
      - Tap `PREV` cell → copies previous set's weight & reps in 1 tap.
      - Tap `WEIGHT` or `REPS` → opens compact thumb-zone **Keypad/Stepper Sheet** with `−`/`+` buttons snapped to the exercise's actual **machine pin stack**, **dumbbell rack**, or **plate step** (plus inline `kg`/`lb` toggle & optional plate-count shorthand `"2p/side"`), avoiding the OS keyboard 90% of the time.
      - Editing weight/reps cascades down to subsequent unchecked sets of the same `phase` unless `weightOrigin === 'manual'`.
      - Unilateral (`eachSide`): renders compact `L` / `R` split pills; tapping `✓` after Side 1 sets `halfDone = true` and starts optional `switchSides` timer.
      - Allows `0` reps on a completed set (failed 1RM / calisthenics skill attempt).
  - **Completed exercises** auto-collapse into sleek 1-line summary pills (`"Bench Press · 4×8 @ 80 kg ✓"`, tap to expand).
- **Mid-Exercise Swap Continuity:** Swapping an untouched exercise replaces it in place. Swapping an exercise with ≥1 completed set preserves completed sets on the original lift, strips remaining unchecked sets, and inserts the substitute immediately below with the remaining set count (offering to save swaps back to the routine on Finish).
- **Post-Workout Finish Sheet:** Summary (duration, working sets, volume, PRs hit), forgotten-end-time trimmer if `idle > 30 min`, 1-tap **"Update Routine Template"** diff prompt (if exercises/sets/weights changed), and **"Continue Workout"** available later from the saved workout detail view.

### 8.2 PWA Gym-Floor Gauntlet Engine (`src/lib/pwa/`)
1. **Timestamp-Anchored Timers (`useRestTimer`):** Store `restEndsAt` and `holdEndsAt` as epoch ms in Zustand + `activeWorkout` Dexie record. Recompute on `requestAnimationFrame` / 250ms tick and immediately on `visibilitychange`/`focus`. If expired `>2.5s` while hidden (`LATE_END_MS = 2500`), show clean overtime (`+0:14`) without a startling late chime.
2. **Music-Safe Web Audio Synthesizer (`src/lib/pwa/sound.ts`):**
   - Pure Web Audio `AudioContext` harmonic chimes (never `<audio>`/`HTMLMediaElement`, which pauses Spotify/Apple Music).
   - Unlocked on first workout tap; auto-suspends 1s after tone.
   - On Safari/iOS (`'audioSession' in navigator`), sets `navigator.audioSession.type = 'transient'` right before chime (ducks/mixes over music without pausing), with a user toggle for `'ambient'` (obeys silent switch).
   - Pairs with `navigator.vibrate([120, 60, 120])` on Android.
3. **Screen Wake Lock + OLED Pocket Lock (`src/lib/pwa/wakelock.ts`):**
   - Reference-counted `navigator.wakeLock.request('screen')` during active workouts (works on Android Chrome and iOS 18.4+ Home Screen PWAs), automatically re-acquired on `visibilitychange`.
   - 1-tap **OLED Pocket Lock**: near-pure-black `#000` full-screen overlay displaying only huge tabular rest countdown + next set summary + press-and-hold unlock pill—minimizing battery drain, preventing sweaty-pocket taps, and keeping offline Web Audio timers 100% live in zero-signal basements.
4. **Optional Online Web Push Fallback (`/api/push/rest-timer`, `/api/push/subscribe`, `/api/push/status`) (builder call):** Scoped strictly to **long-lived self-hosted Node/Docker instances** (`VERCEL !== '1'` with `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` + `VAPID_SUBJECT` configured). Uses `ol_push_subscriptions` SQLite table + an in-process `Map<deviceId, NodeJS.Timeout>` timer manager (auto-cancelling on `DELETE` or superseding `POST`). On Vercel serverless or Local-Only Mode, `GET /api/push/status` returns `{ supported: false }` and the Settings toggle stays cleanly hidden (zero external queue dependency; Wake Lock + OLED Pocket Lock + Web Audio handle rest cues).
5. **Storage Persistence & Eviction Guard:** Calls `navigator.storage.persist()` on first workout save; gently nudges iOS Safari *tab* users (non-standalone) to Add to Home Screen so WebKit exempts their DB from the 7-day ITP cap.

---

## 9. Progression, Equipment Math, Recovery & Monthly Reports

### 9.1 Stateless Progression & Wave Engine (`src/lib/training/progression.ts`)
Ported and streamlined from `openGym/frontend/src/lib/progression.js` + `GymMane` effort caps:
- Pure function `nextPrescription(history, config, routineSlot, gymProfile) -> PrescriptionResult` returning `{ weightKg, reps, sets, isDeload, why: string, nextStepLabel: string }`.
- **5 Policies:** `off`, `linear` (all sets hit target → `+step`), `greyskull` (AMRAP final set: `≥2×` target jumps `2× step`, stall after 1 fail → `-10%` deload), `double` (climb `repsMin..repsMax` across all working sets, then `+step` & reset to `repsMin`), `volume` (climb reps, then sets `setsMin..setsMax`, then `+step`), and `wave` (% of `trainingMaxKg` across configurable multi-week blocks, e.g., 5/3/1 `65/75/85 → 70/80/90 → 75/85/95 → Deload`, auto-bumping TM on cycle completion).
- **Effort Autoregulation:** Optional `maxRpe` / `minRir` cap—if any working set exceeded effort cap, suppresses load bump (`"Hold · hit RPE cap"`).
- **Assisted & Bodyweight:** Assisted exercises progress *down* in assistance weight; bodyweight/calisthenics progress in reps or suggest the next rung on the 31-exercise calisthenics ladder.
- **Equipment Snapping:** Every recommended weight, warmup ramp, and deload snaps cleanly to the active gym's **machine pin stack**, **dumbbell rack**, or **available plate grid**.

### 9.2 Gym Profiles & Bounded-Knapsack DP Plate Solver (`src/lib/training/plates.ts`)
- Ported directly from `openGym/frontend/src/lib/plates.js`: bounded-knapsack DP over quarter-unit grid finds the **heaviest reachable load ≤ target using fewest plates** from the active `GymProfile`'s owned plate pairs (supporting custom micro-plates `0.25/0.5/1.25 kg` etc.).
- Computes `plateDelta(prevKg, nextKg, barKg, inventory)` and formats condensed readouts (`2×20 + 10`, `"Strip 1×10 · Add 1×15"` per side).
- Supports per-exercise bar weights (including `0 kg` for Smith/sleds), `loadKind: 'pairs' | 'single' | 'none'`, machine pin stack quick-fill presets (From/To/Step or paste list), and plate-count shorthand input (`2p` = 2 standard plates/side + bar).

### 9.3 21-Muscle ACWR Recovery & Weekly Hard-Set Landmarks (`src/lib/training/recovery.ts`)
- Ported from `openGym/frontend/src/lib/recovery.js`:
  - **Warm-up sets strictly excluded** from volume, heatmaps, and fatigue.
  - Primary muscle = `1.0` set credit, secondary = `0.4` (configurable to `0.5`).
  - RIR-weighted effective sets (`rirWeightFor`, floor `0.3`; unrated sets estimated via 90-day rolling e1RM anchor using Tuchscherer 31-entry RPE table + Epley fallback).
  - 7d:28d ACWR modulation (`[0.5, 2.0]`) + muscle-specific exponential half-lives (`24h` arms/delts/core, `30h` chest/lats/upper-back/traps, `48h` quads/hams/glutes/lower-back/calves).
  - Unified with per-muscle weekly set landmarks (default 10–12 hard sets/wk, customizable per muscle) surfaced directly in **Home**, **Routine Editor**, and **Stats**.

### 9.4 Hevy-Grade Monthly Reports & Exercise Analytics (`src/lib/analytics/monthly-report.ts`)
- **All Historical Months + Quarterly + Year-in-Review** computed locally from `workouts` + `trainingDays`:
  1. **6-Month Comparison Bar Chart** (toggleable: Workouts, Duration, Volume, Working Sets; selected month highlighted in Cobalt).
  2. **4-Stat Hero Grid** (Workouts, Total Duration, Total Volume + relatable weight comparison, Total Working Sets) + **Month Calendar & Weekly Consistency Streak** (adherence-neutral, optional weekly goal).
  3. **Monthly PRs List** (new 1RM, Rep-Max, or Session Volume records hit that month—tap to jump straight to the workout).
  4. **Muscle Distribution Comparison** (current month in Cobalt overlaid on previous month in muted slate, plus 21-muscle BodyMap).
  5. **Main Muscle Groups Trained** (ranked hard sets) + **Top 5 Most-Logged Exercises**.
  6. **Swipeable PNG Share Cards** (client-side `<canvas>` renderer in Liquid Glass styling — 4 exportable slides: Overview, Muscle Map, Monthly PRs, Consistency Calendar — zero server needed).
- **Per-Exercise Analytics:** Heaviest weight, Best e1RM (Tuchscherer/Epley, capped ≤12 reps), Best Set Volume, Best Session Volume, Most Reps, and **Rep-Max Set Records Ladder** (`1RM, 3RM, 5RM, 8RM, 10RM, 12RM`, Pareto-front filtered) with clickable jump-to-workout links.

---

## 10. Importers, Exports & The `openSuite` (`openCalory` ↔ `openLift`) Bridge

### 10.1 Importers & Exporters (`src/lib/import/`, `src/lib/export/`)
- **Pure-client Importers** (preview + interactive exercise-mapping review before commit, remembered mappings, day-level deduplication, unmatched exercises saved as `customExercises`):
  - **Hevy CSV** + **Hevy clipboard text paste**
  - **Strong CSV**
  - **FitNotes CSV** + **binary `.fitnotes`/`.db` SQLite** (pure-TS SQLite3 B-tree reader ported from `GymMane/lib/services/sqlite_reader.dart` — zero WASM needed!)
  - **openGym JSON backup & CSV**
  - **GymMane JSON / ZIP backup**
  - **Generic CSV** (column mapper fallback)
- **Exporters & Backups:**
  - Zod-validated `openLift-backup-YYYY-MM-DD.json` (`version: 1`, `merge | replace` modes matching `openCalory`).
  - RFC-4180 formula-injection-hardened CSVs (Workouts, Weigh-ins, Body Measurements).
  - Optional **WebDAV automated daily backup** (builder call, matching `openGym/frontend/src/lib/webdav.js`): **Client-direct** from the browser (`GET/PUT/DELETE/MKCOL`), triggered opportunistically on app open or workout finish when `>20h` since last upload, retaining 14 dated backups + `openlift-backups.json` index. Credentials live in device-local storage only (never synced to Turso), preserving full Local-Only Mode parity with zero server SSRF surface; Settings includes a 1-click connection test and concise CORS setup note for Nextcloud/Synology/Caddy.
  - **Garmin `.fit` binary workout export** (pure-TS zero-dep encoder ported from `openGym/frontend/src/lib/fit-export.js`).

### 10.2 The `openSuite` Bridge (`openCalory` ↔ `openLift`)
Designed for **separate deployments and separate domains** while staying 100% optional (users of either app alone experience zero overhead):

1. **Tier 1 — Shared Turso/libSQL Mode (Zero-Latency, Zero Extra HTTP):**
   - Users self-hosting both apps (or using one Turso DB) simply set the same `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` on both deployments.
   - Both apps read/write the identical `weight_logs` table (and `tombstones` for `table_name = 'weightLogs'`), while `openLift` writes `training_days` (`date, session_count, duration_sec, working_sets, volume_kg, primary_muscles, updated_at, data`) that `openCalory` reads optionally.
2. **Tier 2 — Cross-Domain openSuite REST Bridge (Separate Deployments & Separate DBs) (builder call):**
   - **Secret & SSRF boundary:** Sibling connection secrets live strictly in **server environment variables** (`OPENCALORY_URL` + `OPENCALORY_BRIDGE_KEY`, never stored in client IndexedDB or exposed to client JS). By default `openLift` enforces public `https://` URLs and rejects RFC-1918/loopback/link-local hosts to prevent SSRF; self-hosted Docker Compose users connecting over a private LAN/Docker network (`http://opencalory:3000`) explicitly opt in via `OPENCALORY_ALLOW_PRIVATE_URL=1`.
   - Client `userSettings.suiteBridge` stores only non-secret user toggles (`enabled`, `syncWeight`, `pushTrainingDays`, `lastSyncedAt`). `GET /api/suite/status` reports `{ configured, mode: 'shared-db' | 'rest-bridge' | 'file-only', peerHost? }`.
   - `POST /api/suite/sync` proxies server-to-server to `openCalory`:
     - **Immediate compatibility with `openCalory` v0.3.2:** Reads `GET /api/weight/latest?includeImported=1` and pushes new `openLift` weigh-ins via `POST /api/weight/import`.
     - **Full bidirectional sync with the Companion PR to `openCalory` (`GET/POST /api/suite/bridge`):** Exchanges delta `weightLogs` (since `sinceUpdatedAt`) bidirectionally using LWW + tombstones, AND pushes `openLift`'s `trainingDays` summaries to `openCalory` so `openCalory` can display a subtle training-day indicator on the Diary/Trends and optionally apply a user-configured training-day vs. rest-day macro target—strictly without adding "burned workout calories."
3. **Tier 3 — Local-Only Portable Bridge (Zero Backend):**
   - `openLift` imports `tables.weightLogs` directly from `opencalory-backup-*.json` and `opencalory-weigh-ins-*.csv`.
   - `openLift` exports `opensuite-weight-handoff.json` formatted as an **exact `openCalory` v2 backup envelope** (`{ version: 2, exportedAt, tables: { foodLogs: [], foodsCache: [], customRecipes: [], userGoals: [], weightLogs: [...], pinnedFoods: [] } }` with `source: 'manual'` by default) so `openCalory` v0.3.2's existing **Merge** import ingests it cleanly today with zero changes to `openCalory`.
   - Optional deep-link handoff URL (`<openCaloryOrigin>/?suiteImport=weight&weightKg=78.4&date=2026-12-11`) supported once the Companion PR lands.

### 10.3 Companion PR Specification for `openCalory` (Non-Breaking, MIT)
Documented inside `docs/opensuite-opencalory-pr.md` in the `openLift` repo so it can be applied cleanly to `openCalory`:
1. Extend `WeightLogEntry.source` in `openCalory` from `'manual' | 'apple_health'` to `'manual' | 'apple_health' | 'openlift'` (backwards-compatible) and write `server_metadata` key `opensuite_weight_source_openlift = '1'` on schema init.
2. Add optional `training_days` table (`CREATE TABLE IF NOT EXISTS training_days (...)` matching Section 6.3 verbatim) in `openCalory/src/lib/db/server-db.ts` + `trainingDays` Dexie v3 table (read-only cache in `openCalory`).
3. Add `/api/suite/bridge` (`GET` & `POST`, authenticated by `SUITE_BRIDGE_KEY` or `SHORTCUT_API_KEY`) returning `weightLogs` delta + accepting `trainingDays` upsert.
4. Support `/?suiteImport=weight&weightKg=...&date=YYYY-MM-DD` query params to prefill `WeighInDrawer` for Tier 3 Local-Only users.
5. Surface a subtle optional training-day pill on `openCalory`'s Dashboard/Diary (`"Trained · Push Day"` — zero burned-calorie adjustment) and optional training-day macro preset selector in `UserGoals`.

---

## 11. What's Left to the Builder

The builder/implementer has full freedom within the constraints above on:
- Exact internal component decompositions (provided no file exceeds ~400–500 LOC and no monolithic god-screens like `openGym`'s 3,056-LOC `Workout.jsx` or `GymMane`'s 3,920-LOC `session_screen.dart` are created).
- Exact copy for empty states, onboarding subtitles, and fun Monthly Report volume comparisons (e.g., elephants, grand pianos, cars), following `openCalory`'s calm, adherence-neutral voice.
- Exact chart library vs. lightweight hand-rolled SVG charts (prefer zero-dep responsive SVG charts matching `openCalory`'s Trends charts to keep bundle size tiny).
- Exact visual spacing tweaks as long as `openCalory`'s CSS tokens, concentric radii, 44px touch targets, and 2-tier glass performance tests pass.
