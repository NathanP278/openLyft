# Design: Cross-App Import & Two-Way Export Compatibility

**Date:** 2026-12-12  
**Status:** Approved  
**Scope:** Project 3 of 4 (Per-exercise history, Body heatmap upgrade, Cross-app import compatibility, Hevy parity overhaul)

## Intent & Why

Lifters migrating from Hevy or switching between gym trackers should be able to bring their full training history into OpenLyft without losing data—and export their workouts and routines back out in formats Hevy and other major gym apps can import cleanly.

Today, OpenLyft already has a solid import foundation (`src/lib/import/commit-import.ts`, `src/components/settings/import-wizard-sheet.tsx`) supporting Hevy (CSV & copied text), Strong CSV, FitNotes (CSV & `.fitnotes` SQLite), openGym JSON, and GymMane JSON, plus OpenLyft's own CSV/JSON/FIT exports (`src/lib/export/csv-export.ts`, `src/components/settings/backup-panel.tsx`). However, several gaps block true cross-app compatibility:
- **Hevy import edge cases (`src/lib/import/hevy.ts`):** `parseHevyCsv` ignores `set_index` ordering and merges an exercise if it appears in two separate blocks of the same workout; `parseHevyText` misses timed/distance sets and multi-workout pastes.
- **Brittle fallback for other apps:** `parseGenericCsv` only matches literal `date`/`exercise`/`weight`/`rep` headers, collapses all workouts on the same date into a single `Imported Workout`, drops workout names, set types, RPE/RIR, duration/distance, notes, and per-row unit columns, and provides no column-mapping UI.
- **Missing popular gym apps:** Exports from JEFIT, RepCount, Alpha Progression, StrengthLog, and Lyfta are not natively recognized.
- **One-way export only:** OpenLyft cannot export workouts in Hevy, Strong, or FitNotes CSV schemas, nor export/import portable routines/templates.

## Goals, Non-Goals, and Anti-Goals

### Goals
- **Harden existing importers:** Fix Hevy CSV and copied-text edge cases and tighten Strong, FitNotes, openGym, and GymMane parsing.
- **Native adapters for popular gym apps:** Auto-detect and parse exports from **JEFIT**, **RepCount**, **Alpha Progression**, **StrengthLog**, and **Lyfta** with zero manual setup.
- **Universal CSV/TSV Column Mapper:** Whenever an uploaded or pasted tabular file isn't auto-recognized, open an interactive column-mapping step in `ImportWizardSheet` with smart auto-guessed defaults, sample-row preview, unit selection, and optional saved presets so *any* gym app with a CSV/TSV export works out of the box.
- **Smarter exercise auto-matching:** Upgrade `src/lib/import/exercise-matcher.ts` to handle naming inversions like `Bench Press (Barbell)` ↔ `Barbell Bench Press`, parenthetical equipment tags, and common synonyms so users need far fewer manual overrides.
- **Two-way workout export presets:** Export OpenLyft workout history in **Hevy CSV**, **Strong CSV**, and **FitNotes CSV** formats (alongside OpenLyft's own CSV, JSON backup, and Garmin `.FIT`) from `BackupPanel`, with guaranteed clean round-tripping and duplicate-free re-import.
- **Routine / template export & import:** Export routines as **Hevy-style shareable text** (copy to clipboard or `.txt` download) and **portable OpenLyft Routines JSON** (single routine from the Routines UI or bulk from `BackupPanel`), and import routines from both formats.

### Non-Goals
- Live cloud API or OAuth integrations with third-party servers (Hevy API, Strong cloud, Apple Health, etc.).
- Reverse-engineering additional proprietary binary database formats beyond the existing `.fitnotes` SQLite reader.
- Changing OpenLyft's core `WorkoutSession` or `Routine` IndexedDB schema.

### Anti-Goals
- Silently dropping workout names, set types, RPE/RIR, notes, or duration/distance during import.
- Creating duplicate workouts when an exported Hevy/Strong/FitNotes CSV is re-imported into OpenLyft.
- Introducing CSV formula-injection vulnerabilities (every CSV exporter must continue using `escapeCsvField` / `neutralizeFormulaCell`).
- Forcing users through a manual column mapper for major supported apps.

## Constraints
- 100% client-side execution (offline-capable PWA; no backend parsing).
- Preserve the existing review-before-commit flow in `ImportWizardSheet`—nothing writes to IndexedDB until the user reviews and confirms exercise mappings.
- Respect the user's configured `weightUnit` (`kg`/`lb`) as the default export unit, with an option to toggle `kg` vs. `lb` before exporting.
- Keep all parsers pure and unit-testable with fixture files.

## Approaches

1. **Approach A — Dedicated Adapters for Major Apps + Interactive Column Mapper + Format-Matched Two-Way Exporters (Chosen)**
   - Harden Hevy/Strong/FitNotes/openGym/GymMane parsers, add native auto-detected adapters for JEFIT, RepCount, Alpha Progression, StrengthLog, and Lyfta, add an interactive CSV/TSV Column Mapper step for unrecognized exports, and build two-way workout + routine exporters.
   - *Trade-offs:* Zero-friction imports for major apps, universal coverage for any niche gym app without waiting for code updates, and full two-way portability. Adds one conditional step to `ImportWizardSheet` for unrecognized CSV/TSV files.

2. **Approach B — Dedicated Adapters + Smarter Heuristics Only (Rejected)**
   - Add the same native adapters and two-way exporters with a smarter automatic generic CSV parser, but no interactive column-mapping UI.
   - *Trade-offs:* Slightly simpler wizard UI, but any unfamiliar export header still fails or drops fields until a new adapter is coded.

3. **Approach C — Minimal Built-In Parsers + Manual Column Mapper for Everything Else (Rejected)**
   - Keep only Hevy, Strong, and FitNotes built in and route all other apps through manual column mapping.
   - *Trade-offs:* Less parser code, but creates unnecessary friction for widely used apps.

**Decision:** Approach A.

## Detailed Design

### 1. Hardening Hevy & Existing Importers (`src/lib/import/hevy.ts`, `strong.ts`, `fitnotes.ts`, `types.ts`)
- **Hevy CSV (`parseHevyCsv`):**
  - Preserve exercise block ordering and split non-contiguous repeats of the same exercise within one workout (tracking contiguous exercise runs or `set_index` resets instead of collapsing into a single `exMap` key).
  - Sort sets within each exercise block by numeric `set_index` when present.
  - Preserve `superset_id` cleanly across adjacent exercises and handle localized decimal commas (`82,5`) and both `weight_kg` / `weight_lbs` and `distance_km` / `distance_miles` columns.
- **Hevy Copied Text (`parseHevyText`):**
  - Support multi-workout pastes (splitting when a new workout header + date block appears).
  - Parse timed sets (`45s`, `1m 30s`, `01:30`), distance sets (`2.5 km`, `1.2 mi`, `500 m`), bodyweight + added weight (`BW + 15 kg × 8`), and `[Warmup]` / `[Drop]` / `[Failure]` markers.
- **Strong & FitNotes:**
  - Support Strong's newer CSV variants (including `Weight Unit` / `Distance Unit` columns, `W`/`D`/`F` set order codes, and `RPE` column) and FitNotes' optional `Comment` / `Distance` / `Time` columns without dropping metadata.

### 2. New Native App Adapters (`src/lib/import/adapters/`)
Add clean, pure auto-detected parsers wired into `detectAndParseImport` in `src/lib/import/commit-import.ts`:
- **JEFIT CSV (`jefit.ts`):** Detects JEFIT export headers (`ename`, `logs` / `mydate` / `starttime` or tabular set rows), expands packed `weightxreps` set strings where applicable, and extracts workout date, exercise name, and set weights/reps.
- **RepCount CSV (`repcount.ts`):** Detects RepCount headers (`Date`, `Workout`, `Exercise`, `Category`, `Weight`, `Reps`, `RPE`, `Set Type`, `Notes`, `Duration`), respecting unit headers and `Warmup`/`Drop` set types.
- **Alpha Progression CSV (`alpha-progression.ts`):** Detects semicolon- or comma-delimited Alpha Progression exports (`Workout`, `Date`, `Exercise`, `Set`, `Weight`, `Reps`, `RIR`/`RPE`, `Unit`), mapping `RIR` directly without lossy conversion.
- **StrengthLog CSV (`strengthlog.ts`):** Detects StrengthLog exports (`Date`, `Workout`, `Exercise`, `Set`, `Weight`, `Reps`, `RPE`, `Comment`, `Unit`), preserving comments and multi-session days.
- **Lyfta CSV (`lyfta.ts`):** Detects Lyfta workout CSVs (close to Hevy/Strong structure with Lyfta-specific header names for exercise, set index, weight, reps, RPE, and notes).
- **OpenLyft CSV (`openlyft-csv.ts`):** Detects OpenLyft's own exported CSV headers (`isOpenLyftCsv`) and reconstructs full-fidelity sets including unilateral `sides`, `partialReps`, `drops[]`, and `RIR` directly without falling back to the column mapper.

### 3. Interactive CSV/TSV Column Mapper (`src/lib/import/column-mapper.ts` + `ImportWizardSheet`)
- **When it triggers:** If an uploaded/pasted CSV or TSV file does not match any native format detector, `detectAndParseImport` returns a `needsColumnMapping` state (with detected delimiter, headers, first 5 sample rows, and auto-guessed `ColumnMapping`) instead of throwing or silently losing columns.
- **Mappable fields:**
  - *Required:* `date`, `exercise`, and at least one of `weight`, `reps`, `duration`, or `distance`.
  - *Optional:* `workoutName`, `startTime` / `endTime`, `setOrder`, `setType` (warmup/drop/failure), `weightUnit` (per-row column OR global `kg`/`lb` fallback selector), `rpe`, `rir`, `duration`, `distance`, `notes`, `supersetId`, `category` (for muscle-group hints when creating custom exercises).
- **UI & Saved Presets:**
  - `ImportWizardSheet` renders a compact **Map Columns** step showing each logical field with a header dropdown, a live 3-row preview table of how rows will be parsed, and a `Save mapping preset` option (stored in `localStorage` under a versioned key) so repeat imports from the same app auto-apply by matching header signatures.
  - Clicking **Continue to Exercise Mapping** parses the file using the confirmed `ColumnMapping` and flows into the existing exercise-matching review step.

### 4. Smarter Exercise Matcher (`src/lib/import/exercise-matcher.ts`)
- Normalize parenthetical equipment suffixes (`Bench Press (Barbell)` → `barbell bench press`, `Lat Pulldown (Cable)` → `cable lat pulldown`, `Bicep Curl (Dumbbell)` → `dumbbell bicep curl`) and common abbreviations (`DB` → `dumbbell`, `BB` → `barbell`, `KB` → `kettlebell`, `OHP` → `overhead press`, `RDL` → `romanian deadlift`).
- Keep remembered user overrides (`loadRememberedMappings`) at highest priority, followed by exact normalized match, equipment-inverted match, and token-overlap fuzzy match with confidence tags (`remembered`, `exact`, `fuzzy`, `unmatched`).

### 5. Two-Way Workout Export Presets (`src/lib/export/app-exporters.ts` & `csv-export.ts`)
Extend the export layer with formula-safe RFC-4180 CSV generators:
- **Hevy CSV (`exportHevyCsv(sessions, unit)`):**
  - Exact Hevy columns: `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg` (or `weight_lbs`), `reps,distance_km` (or `distance_miles`), `duration_seconds,rpe`.
  - Formats timestamps in Hevy's `DD MMM YYYY, HH:mm` format, maps `phase === 'warmup'` → `warmup`, `type === 'drop'` → `dropset`, `type === 'failure'` → `failure`, else `normal`, converts `rir` → `10 - rir` for `rpe`, expands unilateral `L`/`R` sides and `drops[]` cleanly into sequential `set_index` rows, and preserves `supersetGroupId` as compact numeric IDs.
- **Strong CSV (`exportStrongCsv(sessions, unit)`):**
  - Exact Strong columns: `Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE` with `W`/`D`/`F` set-order codes where appropriate and unit-consistent weights.
- **FitNotes CSV (`exportFitNotesCsv(sessions, unit, catalogById)`):**
  - Exact FitNotes columns: `Date,Exercise,Category,Weight (kgs)` (or `Weight (lbs)`), `Reps,Distance,Distance Unit,Time,Comment`, deriving `Category` from `catalogById` primary muscle.
- **Round-Trip Deduplication:**
  - Upgrade `existingSessionFingerprint` in `src/lib/import/commit-import.ts` to expand unilateral `sides` and `drops[]` into flat normalized set tuples and compare weights with a `0.05 kg` rounding tolerance so `kg` ↔ `lb` round-trips never create duplicates.
  - For FitNotes CSV/SQLite re-imports (which lack workout timestamps and collapse same-day workouts), perform a day-level set-coverage check against existing sessions on that date so re-importing an exported FitNotes CSV skips already-logged sets cleanly.
  - Verify that exporting any OpenLyft `WorkoutSession[]` via `exportHevyCsv`, `exportStrongCsv`, `exportFitNotesCsv`, or `exportWorkoutsCsv` and re-importing through `detectAndParseImport` + `commitImportPreview` creates 0 duplicate sessions while preserving weights within `0.05 kg`.

### 6. Routine / Template Export & Import (`src/lib/export/routine-export.ts` & `src/lib/import/routine-import.ts`)
- **Export formats:**
  1. **Hevy-style Shareable Text (`exportRoutineAsHevyText`):** Human-readable template text (`Routine Name`, followed by each exercise, target sets × rep range, target weight/RIR, rest timer, and warmup/superset annotations) that can be copied to clipboard or downloaded as `.txt` and pasted into Hevy notes or back into OpenLyft.
  2. **Portable Routines JSON (`exportRoutinesJson`):** Versioned JSON bundle (`{ format: 'openlyft-routines', version: 1, folders, routines }`) preserving full fidelity (folders, slots, `sets`, `warmupSets`, `repsMin`/`repsMax`, `targetWeightKg`, `targetDurationSec`, `targetRir`, `restSec`, `supersetGroupId`, `supersetMode`, `note`).
- **Import support:**
  - `detectAndParseImport` recognizes `openlyft-routines` JSON and routine-template text (distinguishing templates without dates/completed sets from logged workouts), allowing users to preview and map routine exercises before saving into `db.routines` and `db.routineFolders`.
  - **Conflict policy:** Merge incoming folders by case-insensitive name with existing `db.routineFolders`, and always insert imported routines as new copies with fresh IDs—appending ` (Imported)` if a routine with the same name already exists in the target folder so existing routines are never silently overwritten.
- **UI entry points:**
  - **`BackupPanel` (`src/components/settings/backup-panel.tsx`):** Replace the single `Workouts CSV` button with a clean **Export Workouts** selector (`Hevy CSV`, `Strong CSV`, `FitNotes CSV`, `OpenLyft CSV`, `JSON Backup`, `Garmin .FIT (Latest)`) plus a `kg`/`lb` toggle (disabled when `JSON Backup` is selected, since `JSON Backup` exports the full database in canonical `kg`; `Garmin .FIT (Latest)` stays latest-workout only; `Weigh-Ins CSV` remains a separate button) and an **Export Routines** action (`JSON` / `Shareable Text`).
  - **`RoutineList` / `RoutineEditorSheet` (`src/components/routines/`):** Add a compact **Export / Share** action on each routine to copy Hevy-style text or download routine JSON, and an **Import Routine** button that opens `ImportWizardSheet`.

## What's Left to the Builder
- Exact header alias lists and fixture samples for JEFIT, RepCount, Alpha Progression, StrengthLog, and Lyfta.
- Exact `localStorage` key and schema for saved column-mapper presets.
- Unit tests covering all new/hardened importers, column-mapper auto-guess and parsing, upgraded `exercise-matcher.ts` normalization, all 3 target-app CSV exporters, routine text/JSON export & import, and full export → re-import round-trip deduplication tests.
