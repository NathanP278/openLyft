# Cross-App Import & Two-Way Export Compatibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden existing gym-app importers, add native auto-detected adapters for 6 additional formats (JEFIT, RepCount, Alpha Progression, StrengthLog, Lyfta, OpenLyft CSV) plus an interactive CSV/TSV Column Mapper, and add two-way workout & routine exporters with duplicate-free round-trip re-import.

**Architecture:** Keep all parsers, mappers, and exporters as pure TypeScript modules under `src/lib/import/` and `src/lib/export/` wired through `detectAndParseImport` and `commitImportPreview` in `src/lib/import/commit-import.ts`. Extend `ImportWizardSheet` with a conditional **Map Columns** step (backed by `localStorage` presets) and routine preview/commit support, and upgrade `BackupPanel`, `RoutineList`, and `RoutineEditorSheet` with format-matched export/share actions.

**Tech Stack:** Next.js (App Router, React 19, TypeScript), Dexie (`openlyft-db`), Tailwind CSS, Lucide icons, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-cross-app-import-export-design.md`

## Global Constraints

- 100% client-side execution (offline-capable PWA; no backend parsing or third-party cloud APIs/OAuth).
- Do not change OpenLyft's core `WorkoutSession` or `Routine` IndexedDB schema.
- Preserve the existing review-before-commit flow in `ImportWizardSheet` — nothing writes to IndexedDB until the user reviews and confirms exercise mappings.
- Every CSV exporter must use `escapeCsvField` / `neutralizeFormulaCell` to prevent CSV formula injection.
- Respect the user's configured `weightUnit` (`kg`/`lb`) as the default export unit, with an option to toggle `kg` vs. `lb` before exporting (disabled when `JSON Backup` is selected, which always exports full-DB canonical `kg`).
- `Garmin .FIT (Latest)` stays latest-workout only; `Weigh-Ins CSV` remains a separate button in `BackupPanel`.
- Exporting workouts via `exportHevyCsv`, `exportStrongCsv`, `exportFitNotesCsv`, or `exportWorkoutsCsv` and re-importing must create 0 duplicate sessions (with `0.05 kg` rounding tolerance and FitNotes day-level set-coverage checks).
- Routine imports merge folders by case-insensitive name and always insert routines as new copies with fresh IDs, deduplicating colliding names incrementally (` (Imported)`, ` (Imported 2)`, ` (Imported 3)`).
- **Next.js 16 Docs Gate (`AGENTS.md` + `context7-mcp`):** Check `node_modules/next/dist/docs/` before editing Next.js components/routes.
- **UI/UX Craft Gate (`impeccable` + `modern-web-guidance`):** Use `impeccable` for progressive disclosure of optional fields in the **Map Columns** step and clean `BackupPanel` controls; load `modern-web-guidance` for accessible `<select>`/`<fieldset>` forms, Clipboard API fallback, and `URL.revokeObjectURL` after Blob downloads; run `impeccable-finish-reviewer` at the end of UI tasks.
- **Milestone & Plan Exit Gate (`codebase-scout` + `requesting-code-review` + `verification-before-completion`):** Inspect `commit-import.ts` and `importers.test.ts` call sites first, run `requesting-code-review`, and end Plan 3 with `npm run lint; npx tsc --noEmit; npm test; npm run build`.

## Review Focus

- Re-importing a Hevy, Strong, or OpenLyft CSV exported in `lb` (converted from `kg` and rounded) must match existing sessions within `0.05 kg` tolerance and skip 100% of duplicates, including workouts with unilateral `sides` and `drops[]` (tested in Task 4).
- Re-importing a FitNotes CSV when two separate OpenLyft workouts occurred on the same date must skip all already-logged sets via day-level set-coverage check without creating a merged duplicate session (tested in Task 4).
- An unrecognized semicolon-delimited or TSV file with localized decimal commas (`82,5`) must trigger `needsColumnMapping` with the correct detected delimiter, auto-guessed columns, and clean numeric parsing (tested in Task 3).
- Importing a CSV cell starting with `=`, `+`, `-`, or `@` (e.g., `=HYPERLINK(...)` in workout notes or exercise title) must be neutralized in every new exporter (`Hevy`, `Strong`, `FitNotes`) (tested in Task 4).
- Importing a routine bundle containing a folder matching an existing folder with different casing (`"push / pull"` vs `"Push / Pull"`) and a colliding routine name must reuse the existing folder ID and insert the routine with a fresh ID and ` (Imported)` suffix (tested in Task 5).

---

## File Structure

- **Modify:** `src/lib/import/types.ts` — Extend `ImportFormat` with `'jefit-csv' | 'repcount-csv' | 'alpha-progression-csv' | 'strengthlog-csv' | 'lyfta-csv' | 'openlyft-csv' | 'mapped-csv' | 'openlyft-routines' | 'hevy-routine-text'`; add `ColumnMapping`, `ColumnMappingRequest`, `ImportedRoutine`, `ImportedRoutineFolder`, and `ParseOrMapResult`.
- **Modify:** `src/lib/import/hevy.ts`, `src/lib/import/strong.ts`, `src/lib/import/fitnotes.ts` — Harden CSV/text parsers.
- **Modify:** `src/lib/import/exercise-matcher.ts` — Add parenthetical equipment inversion, abbreviation expansion (`DB`, `BB`, `KB`, `OHP`, `RDL`), and confidence tags (`remembered`, `exact`, `fuzzy`, `unmatched`).
- **Create:** `src/lib/import/adapters/jefit.ts`, `repcount.ts`, `alpha-progression.ts`, `strengthlog.ts`, `lyfta.ts`, `openlyft-csv.ts` — Native auto-detected format adapters.
- **Create:** `src/lib/import/column-mapper.ts` — Delimiter detection, auto-guess mapping, `parseWithColumnMapping`, and `localStorage` preset persistence (`openlyft_csv_column_presets_v1`).
- **Create:** `src/lib/export/app-exporters.ts` — `exportHevyCsv`, `exportStrongCsv`, `exportFitNotesCsv`.
- **Create:** `src/lib/export/routine-export.ts` — `exportRoutineAsHevyText`, `exportRoutinesJson`.
- **Create:** `src/lib/import/routine-import.ts` — `isOpenLyftRoutinesJson`, `parseOpenLyftRoutinesJson`, `isRoutineTemplateText`, `parseRoutineTemplateText`, `commitRoutineImport`.
- **Modify:** `src/lib/import/commit-import.ts` — Wire all new adapters, `needsColumnMapping` return branch, routine detection, and tolerant round-trip deduplication (flattened `sides`/`drops[]`, `0.05 kg` tolerance, FitNotes day-level set-coverage).
- **Modify:** `src/components/settings/import-wizard-sheet.tsx` — Add conditional **Map Columns** step (with 3-row live preview & saved presets) and routine import preview/commit mode.
- **Modify:** `src/components/settings/backup-panel.tsx` — Upgrade to **Export Workouts** selector + `kg`/`lb` toggle + **Export Routines** actions.
- **Modify:** `src/components/routines/routine-list.tsx` & `src/components/routines/routine-editor-sheet.tsx` — Add per-routine **Export / Share** and **Import Routine** entry points.
- **Create / Modify Tests:** `src/lib/import/__tests__/importers.test.ts`, `src/lib/import/__tests__/adapters.test.ts`, `src/lib/import/__tests__/column-mapper.test.ts`, `src/lib/import/__tests__/exercise-matcher.test.ts`, `src/lib/export/__tests__/app-exporters.test.ts`, `src/lib/import/__tests__/routine-import-export.test.ts`, `src/app/__tests__/settings-integration.test.tsx`.

---

### Task 1: Harden Hevy, Strong, & FitNotes Importers and Upgrade `exercise-matcher.ts`

**Files:**
- Modify: `src/lib/import/hevy.ts`
- Modify: `src/lib/import/strong.ts`
- Modify: `src/lib/import/fitnotes.ts`
- Modify: `src/lib/import/exercise-matcher.ts`
- Modify: `src/lib/import/__tests__/importers.test.ts`
- Create: `src/lib/import/__tests__/exercise-matcher.test.ts`

**Interfaces:**
- Consumes: `parseCsvRows`, `parseCsvNumber`, `parseFlexibleDate`, `parseDurationSeconds`, `rpeToRir`, `LB_TO_KG_FACTOR` from `@/lib/import/types`.
- Produces:
  - Hardened `parseHevyCsv`, `parseHevyText`, `parseStrongCsv`, `parseFitNotesCsv` preserving `RawImportParseResult`.
  - `normalizeExerciseKey(raw: string): string` and `invertEquipmentName(raw: string): string` in `src/lib/import/exercise-matcher.ts`.
  - `ExerciseMatchCandidate.confidence`: `'remembered' | 'exact' | 'fuzzy' | 'unmatched'`.

- [ ] **Step 1: Write failing tests in `src/lib/import/__tests__/importers.test.ts` and `src/lib/import/__tests__/exercise-matcher.test.ts`**

- In `importers.test.ts`:
  - `parseHevyCsv`: splits non-contiguous repeats of the same exercise into two separate exercise blocks in order; sorts sets by numeric `set_index`; handles localized decimal commas (`"82,5"`), `weight_lbs`, `distance_miles`, and `superset_id`.
  - `parseHevyText`: splits a 2-workout paste into 2 `ImportedWorkout` records; parses `45s`, `1m 30s`, `01:30`, `2.5 km`, `BW + 15 kg x 8`, and `[Warmup]` / `[Drop]` / `[Failure]` markers.
  - `parseStrongCsv`: reads `Weight Unit` (`lbs`/`kg`), `Distance Unit`, `W`/`D`/`F` set order codes, and `RPE`.
  - `parseFitNotesCsv`: preserves `Comment`, `Distance`, and `Time` columns.
- In `exercise-matcher.test.ts`:
  - Matches `Bench Press (Barbell)` -> `Barbell Bench Press` (`exact`), `Lat Pulldown (Cable)` -> `Cable Lat Pulldown`, `DB Bicep Curl` -> `Dumbbell Bicep Curl`, `OHP` -> `Overhead Press`, `RDL` -> `Romanian Deadlift`.
  - Prioritizes `loadRememberedMappings()` (`confidence: 'remembered'`) above exact/fuzzy matches.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/import/__tests__/importers.test.ts src/lib/import/__tests__/exercise-matcher.test.ts`
Expected: FAIL on non-contiguous Hevy blocks, multi-workout Hevy text, and equipment inversion/abbreviation matching.

- [ ] **Step 3: Implement parser hardening and matcher upgrades**

- `src/lib/import/hevy.ts` & `src/lib/import/types.ts` *(Skill: `test-driven-development`)*: Strip leading UTF-8 BOM (`\uFEFF`) and route tabular parsing through a single RFC-4180 state-machine `parseDelimitedRows(text, delimiter)` supporting multiline quoted notes. Pin `parseCsvNumber` to handle EU thousands+decimal (`1.250,5` -> `1250.5`), decimal comma (`82,5` / `2,25` -> `82.5` / `2.25`), and US thousands (`1,250` -> `1250`) cleanly with unit tests for all three. Track contiguous exercise runs in `parseHevyCsv` (splitting whenever the exercise title changes or `set_index` resets to `0`/`1` below the previous index), sort each block's sets by numeric `set_index`, support `weight_kg`/`weight_lbs` and `distance_km`/`distance_miles`, and upgrade `parseHevyText` to split on workout header + date blocks and parse timed/distance/BW+load/tag markers.
- `src/lib/import/strong.ts` & `src/lib/import/fitnotes.ts`: Respect `Weight Unit` / `Distance Unit`, `W`/`D`/`F` set order codes, `RPE`, and FitNotes `Comment`/`Distance`/`Time`.
- `src/lib/import/exercise-matcher.ts`: Expand abbreviations (`db` -> `dumbbell`, `bb` -> `barbell`, `kb` -> `kettlebell`, `ohp` -> `overhead press`, `rdl` -> `romanian deadlift`), invert parenthetical suffixes (`Name (Equipment)` -> `Equipment Name`), and rank `remembered` > `exact` > `fuzzy` > `unmatched`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/import/__tests__/importers.test.ts src/lib/import/__tests__/exercise-matcher.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/import/hevy.ts src/lib/import/strong.ts src/lib/import/fitnotes.ts src/lib/import/exercise-matcher.ts src/lib/import/__tests__/importers.test.ts src/lib/import/__tests__/exercise-matcher.test.ts; git commit -m "feat(import): harden Hevy/Strong/FitNotes parsers and upgrade exercise matcher"
```

---

### Task 2: Native Auto-Detected Adapters (JEFIT, RepCount, Alpha Progression, StrengthLog, Lyfta, OpenLyft CSV)

**Files:**
- Modify: `src/lib/import/types.ts`
- Create: `src/lib/import/adapters/jefit.ts`
- Create: `src/lib/import/adapters/repcount.ts`
- Create: `src/lib/import/adapters/alpha-progression.ts`
- Create: `src/lib/import/adapters/strengthlog.ts`
- Create: `src/lib/import/adapters/lyfta.ts`
- Create: `src/lib/import/adapters/openlyft-csv.ts`
- Modify: `src/lib/import/commit-import.ts`
- Create: `src/lib/import/__tests__/adapters.test.ts`

**Interfaces:**
- Consumes: `RawImportParseResult`, `ImportedWorkout`, `ImportedSet`, `parseCsvRows`, `parseCsvNumber`, `parseFlexibleDate`, `rpeToRir` from `@/lib/import/types`.
- Produces:
  - Each adapter exports `is<App>Csv(headers: string[]): boolean` and `parse<App>Csv(text: string): RawImportParseResult`.
  - `openlyft-csv.ts` exports `isOpenLyftCsv(headers: string[]): boolean` and `parseOpenLyftCsv(text: string): RawImportParseResult`, reconstructing `sides`, `partialReps`, `drops[]`, and `rir`.

- [ ] **Step 1: Write failing fixture tests in `src/lib/import/__tests__/adapters.test.ts`**

Include realistic CSV fixtures for each of the 6 formats:
- JEFIT: packed `logs` string (`135x10,135x8`) and tabular rows.
- RepCount: `Date,Workout,Exercise,Category,Weight,Reps,RPE,Set Type,Notes,Duration` with `Warmup`/`Drop`.
- Alpha Progression: semicolon-delimited `Workout;Date;Exercise;Set;Weight;Reps;RIR;Unit` verifying direct `RIR` preservation (no lossy RPE round-trip).
- StrengthLog: `Date,Workout,Exercise,Set,Weight,Reps,RPE,Comment,Unit` with two sessions on the same date.
- Lyfta: Lyfta CSV headers with exercise, set index, weight, reps, RPE, notes.
- OpenLyft CSV: exported via `exportWorkoutsCsv` with unilateral `L`/`R` sides, `partialReps`, `drops[]`, and `rir`, asserting full-fidelity reconstruction via `detectAndParseImport`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/import/__tests__/adapters.test.ts`
Expected: FAIL — adapter files do not exist yet.

- [ ] **Step 3: Implement all 6 adapters and wire auto-detection into `detectAndParseImport`**

Implement each detector with mutually exclusive header signatures (locking explicit precedence: `isOpenLyftCsv`, `isHevyCsv`, `isStrongCsv`, `isAlphaProgressionCsv`, `isRepCountCsv`, `isStrengthLogCsv`, `isLyftaCsv`, `isJefitCsv`, `isFitNotesCsv` so overlapping headers like RepCount vs. FitNotes or Alpha Progression vs. StrengthLog never collide) and add a **9x9 cross-detection matrix test** in `adapters.test.ts` proving every app fixture resolves to its exact `ImportFormat`. Use `parseDelimitedRows` (with BOM stripping and `,` / `;` / `\t` delimiter support) across all adapters.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/import/__tests__/adapters.test.ts src/lib/import/__tests__/importers.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/import/types.ts src/lib/import/adapters src/lib/import/commit-import.ts src/lib/import/__tests__/adapters.test.ts; git commit -m "feat(import): add native adapters for JEFIT, RepCount, Alpha Progression, StrengthLog, Lyfta, and OpenLyft CSV"
```

---

### Task 3: Interactive CSV/TSV Column Mapper & Saved Presets

**Files:**
- Create: `src/lib/import/column-mapper.ts`
- Modify: `src/lib/import/types.ts`
- Modify: `src/lib/import/commit-import.ts`
- Modify: `src/components/settings/import-wizard-sheet.tsx`
- Create: `src/lib/import/__tests__/column-mapper.test.ts`

**Interfaces:**
- Consumes: `parseCsvNumber`, `parseFlexibleDate`, `parseDurationSeconds`, `rpeToRir`, `RawImportParseResult` from `@/lib/import/types`.
- Produces:
  - `export const COLUMN_PRESETS_KEY = 'openlyft_csv_column_presets_v1';`
  - `export interface ColumnMapping { date: string; exercise: string; weight?: string; reps?: string; duration?: string; distance?: string; workoutName?: string; startTime?: string; endTime?: string; setOrder?: string; setType?: string; weightUnit?: string; defaultWeightUnit: 'kg' | 'lb'; rpe?: string; rir?: string; notes?: string; supersetId?: string; category?: string; }`
  - `export interface ColumnMappingRequest { kind: 'needs-column-mapping'; fileName: string; rawText: string; delimiter: ',' | ';' | '\t'; headers: string[]; sampleRows: string[][]; suggestedMapping: Partial<ColumnMapping>; matchedPresetName?: string; }`
  - `export function detectDelimiter(text: string): ',' | ';' | '\t'`
  - `export function autoGuessColumnMapping(headers: string[]): Partial<ColumnMapping>`
  - `export function parseWithColumnMapping(text: string, delimiter: ',' | ';' | '\t', mapping: ColumnMapping): RawImportParseResult`
  - `export function saveColumnPreset(name: string, headers: string[], mapping: ColumnMapping): void` and `findMatchingColumnPreset(headers: string[]): { name: string; mapping: ColumnMapping } | null`.
  - Keep `detectAndParseImport` backwards-compatible returning `ImportPreview` for workout imports (so existing callers and `importers.test.ts` never break), and add `export function inspectImportInput(input: { fileName: string; text?: string; bytes?: Uint8Array }, catalog: CatalogExercise[], customExercises?: CustomExercise[], columnMapping?: ColumnMapping): { kind: 'workout'; preview: ImportPreview } | { kind: 'needs-column-mapping'; request: ColumnMappingRequest } | { kind: 'routine'; preview: RoutineImportPreview }`.

- [ ] **Step 1: Write failing tests in `src/lib/import/__tests__/column-mapper.test.ts`**

- Test `detectDelimiter` on comma, semicolon, and tab-delimited samples.
- Test `autoGuessColumnMapping` on non-standard headers (`Session Date`, `Lift`, `Load`, `Repetitions`, `Effort`).
- Test `parseWithColumnMapping` with semicolon delimiter + localized decimal commas (`82,5`), per-row unit column vs. `defaultWeightUnit: 'lb'`, and required-field validation (date + exercise + at least one of weight/reps/duration/distance).
- Test `saveColumnPreset` + `findMatchingColumnPreset` round-trip by normalized header signature.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/import/__tests__/column-mapper.test.ts`
Expected: FAIL — `column-mapper.ts` does not exist yet.

- [ ] **Step 3: Implement `column-mapper.ts`, wire `needs-column-mapping` in `commit-import.ts`, and add the Map Columns step to `ImportWizardSheet`**

*(Skills: `impeccable`, `modern-web-guidance`)* Ensure `detectDelimiter` counts `,` / `;` / `\t` strictly **outside** quoted fields and strips leading `\uFEFF`. In `ImportWizardSheet`: call `inspectImportInput(...)`; when it returns `kind: 'needs-column-mapping'`, show the **Map Columns** step with accessible `<fieldset>`/`<select>` dropdowns (required fields upfront, optional fields under a progressive-disclosure toggle for clean mobile layout), a global `kg`/`lb` fallback toggle, a live 3-row parsed preview table, an optional `Save mapping preset` checkbox + preset name input, and a **Continue to Exercise Mapping** button that calls `parseWithColumnMapping` and advances to the existing exercise-matching review step. If a saved preset matches the incoming header signature, pre-populate it and display a banner noting which preset matched.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/import/__tests__/column-mapper.test.ts src/lib/import/__tests__/importers.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/import/column-mapper.ts src/lib/import/types.ts src/lib/import/commit-import.ts src/components/settings/import-wizard-sheet.tsx src/lib/import/__tests__/column-mapper.test.ts; git commit -m "feat(import): add interactive CSV/TSV column mapper with saved presets"
```

---

### Task 4: Two-Way Workout Export Presets & Tolerant Round-Trip Deduplication

**Files:**
- Create: `src/lib/export/app-exporters.ts`
- Modify: `src/lib/import/commit-import.ts`
- Create: `src/lib/export/__tests__/app-exporters.test.ts`

**Interfaces:**
- Consumes: `escapeCsvField`, `neutralizeFormulaCell`, `exportWorkoutsCsv` from `@/lib/export/csv-export`; `WorkoutSession` from `@/types/workout`; `CatalogExercise` from `@/types/exercise`; `WeightUnit`, `kgToLb` from `@/lib/units`.
- Produces:
  - `export function exportHevyCsv(sessions: WorkoutSession[], unit?: WeightUnit): string`
  - `export function exportStrongCsv(sessions: WorkoutSession[], unit?: WeightUnit): string`
  - `export function exportFitNotesCsv(sessions: WorkoutSession[], unit: WeightUnit, catalogById: Map<string, CatalogExercise>): string`
  - Tolerant round-trip dedup helper `isDuplicateImportedWorkout(incoming: ImportedWorkout, existingSessions: WorkoutSession[], format: ImportFormat): boolean` in `src/lib/import/commit-import.ts`.

- [ ] **Step 1: Write failing tests in `src/lib/export/__tests__/app-exporters.test.ts`**

- Verify exact header rows for Hevy (`title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe` and `weight_lbs`/`distance_miles` in `lb` mode), Strong (`Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE`), and FitNotes (`Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment` and `Weight (lbs)`).
- Verify CSV formula neutralization on notes/titles starting with `=`, `+`, `-`, `@`.
- Verify full round-trip deduplication: export a complex workout (unilateral `sides`, `drops[]`, `rir`, `partialReps`, warmup + working sets) in `kg` AND `lb` via `exportHevyCsv`, `exportStrongCsv`, `exportFitNotesCsv`, and `exportWorkoutsCsv`, re-import through `detectAndParseImport` + `commitImportPreview`, and assert `importedCount === 0` and `skippedDuplicates >= 1` (including two same-day workouts exported via FitNotes).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/export/__tests__/app-exporters.test.ts`
Expected: FAIL — `app-exporters.ts` does not exist yet.

- [ ] **Step 3: Implement `src/lib/export/app-exporters.ts` and tolerant round-trip dedup in `src/lib/import/commit-import.ts`**

- In `app-exporters.ts`: implement `exportHevyCsv` (`DD MMM YYYY, HH:mm` timestamps, `warmup`/`dropset`/`failure`/`normal`, `10 - rir` for `rpe`, expanding `sides` and `drops[]` into sequential `set_index` rows, compact numeric `superset_id`), `exportStrongCsv` (`W`/`D`/`F` set orders), and `exportFitNotesCsv` (deriving `Category` from `catalogById.get(ex.exerciseId)?.primaryMuscle`), all through `escapeCsvField`.
- In `commit-import.ts`: run round-trip deduplication **after** applying `userMappings` so matching uses `(date, resolvedExerciseId, reps, weightKg ± 0.05, durationSec ± 1)` rather than raw CSV exercise titles; expand `sides` and `drops[]` into flat normalized set tuples, normalize `null`/`0` weight identically, and handle `dbLoadSnapshot === 'each'` consistently on export and re-import; for `fitnotes-csv` / `fitnotes-sqlite`, check whether every imported set on `incoming.date` is covered by the multiset of existing sets across all sessions on that date.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/export/__tests__/app-exporters.test.ts src/lib/export/__tests__/export-webdav.test.ts src/lib/import/__tests__/importers.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/export/app-exporters.ts src/lib/import/commit-import.ts src/lib/export/__tests__/app-exporters.test.ts; git commit -m "feat(export): add Hevy, Strong, and FitNotes CSV exporters with tolerant round-trip dedup"
```

---

### Task 5: Routine / Template Export & Import (`openlyft-routines` JSON & Hevy-Style Text)

**Files:**
- Create: `src/lib/export/routine-export.ts`
- Create: `src/lib/import/routine-import.ts`
- Modify: `src/lib/import/commit-import.ts`
- Create: `src/lib/import/__tests__/routine-import-export.test.ts`

**Interfaces:**
- Consumes: `Routine`, `RoutineFolder`, `RoutineSlot` from `@/types/workout`; `CatalogExercise` from `@/types/exercise`; `formatWeight`, `type WeightUnit` from `@/lib/units`; `db` from `@/lib/db/openlyft-db`.
- Produces:
  - `export function exportRoutineAsHevyText(routine: Routine, catalogById: Map<string, CatalogExercise>, unit?: WeightUnit): string`
  - `export function exportRoutinesJson(routines: Routine[], folders: RoutineFolder[]): string`
  - `export interface RoutineImportPreview { kind: 'routine-import'; format: 'openlyft-routines' | 'hevy-routine-text'; folders: ImportedRoutineFolder[]; routines: ImportedRoutine[]; exerciseMatches: ExerciseMatchCandidate[]; }`
  - `export function isOpenLyftRoutinesJson(text: string): boolean`
  - `export function isRoutineTemplateText(text: string): boolean`
  - `export function parseOpenLyftRoutinesJson(text: string): { folders: ImportedRoutineFolder[]; routines: ImportedRoutine[] }`
  - `export function parseRoutineTemplateText(text: string): { folders: ImportedRoutineFolder[]; routines: ImportedRoutine[] }`
  - `export async function commitRoutineImport(preview: RoutineImportPreview, userMappings: Record<string, string | 'custom'>): Promise<{ importedRoutines: number; mergedFolders: number; createdFolders: number }>`

- [ ] **Step 1: Write failing tests in `src/lib/import/__tests__/routine-import-export.test.ts`**

- Round-trip a routine with folder, `sets`, `warmupSets`, `repsMin`/`repsMax`, `targetWeightKg`, `targetRir`, `restSec`, `supersetGroupId`, and `note` via `exportRoutinesJson` -> `parseOpenLyftRoutinesJson`.
- Round-trip via `exportRoutineAsHevyText` -> `parseRoutineTemplateText` and verify `isRoutineTemplateText` does NOT match dated logged Hevy workouts (`isHevyText`).
- Verify `commitRoutineImport` conflict policy: merges folder by case-insensitive name (`"push / pull"` reuses existing `"Push / Pull"` folder ID), always assigns fresh routine IDs, and appends ` (Imported)` when a routine with the same name already exists in the target folder.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/import/__tests__/routine-import-export.test.ts`
Expected: FAIL — `routine-export.ts` and `routine-import.ts` do not exist yet.

- [ ] **Step 3: Implement `routine-export.ts`, `routine-import.ts`, and wire detection into `commit-import.ts`**

- `exportRoutinesJson`: emits `{ format: 'openlyft-routines', version: 1, folders, routines }`.
- `exportRoutineAsHevyText`: formats routine title + exercise blocks with target sets × rep range, target weight/RIR, rest timer, warmup count, and superset group labels.
- `commitRoutineImport`: builds case-insensitive lookup over existing `db.routineFolders`, creates missing folders with fresh UUIDs, inserts every routine with a fresh UUID and remapped `folderId` + `exerciseId`, deduplicating colliding names incrementally in that folder (` (Imported)`, ` (Imported 2)`, ` (Imported 3)`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/import/__tests__/routine-import-export.test.ts`
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/lib/export/routine-export.ts src/lib/import/routine-import.ts src/lib/import/commit-import.ts src/lib/import/__tests__/routine-import-export.test.ts; git commit -m "feat(routines): add portable JSON and Hevy-style text routine export/import"
```

---

### Task 6: UI Entry Points (`BackupPanel`, `ImportWizardSheet`, `RoutineList`, `RoutineEditorSheet`)

**Files:**
- Modify: `src/components/settings/backup-panel.tsx`
- Modify: `src/components/settings/import-wizard-sheet.tsx`
- Modify: `src/components/routines/routine-list.tsx`
- Modify: `src/components/routines/routine-editor-sheet.tsx`
- Modify: `src/app/__tests__/settings-integration.test.tsx`
- Modify: `src/components/routines/__tests__/routine-editor.test.tsx`

**Interfaces:**
- Consumes: `exportHevyCsv`, `exportStrongCsv`, `exportFitNotesCsv` from `@/lib/export/app-exporters`; `exportWorkoutsCsv`, `exportWeighInsCsv` from `@/lib/export/csv-export`; `exportRoutineAsHevyText`, `exportRoutinesJson` from `@/lib/export/routine-export`; `commitRoutineImport` from `@/lib/import/routine-import`.
- Produces: Upgraded `BackupPanel` export controls, routine import support in `ImportWizardSheet`, and routine share/export + import triggers in `RoutineList` / `RoutineEditorSheet`.

- [ ] **Step 1: Write failing UI tests in `src/app/__tests__/settings-integration.test.tsx` and `src/components/routines/__tests__/routine-editor.test.tsx`**

- In `settings-integration.test.tsx`: verify `BackupPanel` renders the **Export Workouts** format selector (`Hevy CSV`, `Strong CSV`, `FitNotes CSV`, `OpenLyft CSV`, `JSON Backup`, `Garmin .FIT (Latest)`), disables the `kg`/`lb` toggle when `JSON Backup` is selected, keeps `Weigh-Ins CSV` as a separate button, and renders **Export Routines** (`JSON` / `Shareable Text`).
- In `routine-editor.test.tsx`: verify per-routine **Export / Share** action copies Hevy-style text or downloads routine JSON.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/app/__tests__/settings-integration.test.tsx src/components/routines/__tests__/routine-editor.test.tsx`
Expected: FAIL — new `BackupPanel` selector and routine share buttons do not exist yet.

- [ ] **Step 3: Wire UI controls in `BackupPanel`, `ImportWizardSheet`, `RoutineList`, and `RoutineEditorSheet`**

- `BackupPanel`: Replace single `Workouts CSV` button with **Export Workouts** selector + `kg`/`lb` toggle (defaulting to `weightUnit`, disabled when `JSON Backup` is selected) + download button, keep `Weigh-Ins CSV` separate, and add **Export Routines** (`JSON` and `Shareable Text`).
- `ImportWizardSheet`: Handle `kind: 'routine-import'` previews by showing routine/folder counts + exercise mapping table and committing via `commitRoutineImport`.
- `RoutineList` & `RoutineEditorSheet`: Add a compact **Export / Share** menu/action (Copy Hevy-style text / Download JSON) per routine and an **Import Routine** button that opens `ImportWizardSheet`.

- [ ] **Step 4: Run tests to verify they pass**

Run (`verification-before-completion` + `requesting-code-review` + `impeccable-finish-reviewer`): `npm run lint; npx tsc --noEmit; npm test; npm run build` (plus targeted `npx vitest run src/app/__tests__/settings-integration.test.tsx src/components/routines/__tests__/routine-editor.test.tsx src/lib/import/__tests__/routine-import-export.test.ts`; verify `URL.revokeObjectURL` cleanup and Clipboard API fallback in UI exports).
Expected: PASS (all green).

- [ ] **Step 5: Commit**

```powershell
git add src/components/settings/backup-panel.tsx src/components/settings/import-wizard-sheet.tsx src/components/routines/routine-list.tsx src/components/routines/routine-editor-sheet.tsx src/app/__tests__/settings-integration.test.tsx src/components/routines/__tests__/routine-editor.test.tsx; git commit -m "feat(ui): wire two-way workout/routine export and universal import controls"
```
