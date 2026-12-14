# Bodyweight Biomechanics Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a scientifically grounded, per-exercise biomechanical bodyweight load engine covering all 242 bodyweight/assisted exercises plus 14 unpowered bodyweight-apparatus exercises in the catalog, snapshot user bodyweight and load % into workouts, and wire effective load transparently through logging (`+KG`/`-KG` + `Adjust %`), volume, e1RM, Rep-Maxes, and PRs.

**Architecture:** Author an audited, citation-backed biomechanical classification module (`src/lib/training/bodyweight-biomechanics.ts`) and pure effective-load math (`src/lib/training/bodyweight-load.ts`); enrich `public/data/exercises-v1.json.gz` + `catalog-manifest.json` in place via `scripts/enrich-catalog-biomechanics.ts` (and hook `scripts/build-exercise-catalog.ts`); centralize snapshotting in `attachBodyweightSnapshots()`; integrate effective load into volume/e1RM/PR analytics; and surface transparent `+KG`/`-KG` headers, live effective-load subtitles, `Adjust %` (`0%–100%`), and signed-plus-effective history formatting.

**Tech Stack:** Next.js 16 (App Router, React 19), TypeScript, Node.js `zlib`/crypto (catalog enrichment), Dexie, Zod, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-bodyweight-biomechanics-engine-design.md`

## Global Constraints

- Work directly on `main`; never stage or commit `.openidea/`.
- Sequenced after Tracks 1–3; all workout starters (`startWorkoutFromRoutine`, `startFreestyleWorkout`, `startSelectedExercisesWorkout`, `copyWorkoutToDraft`, `WorkoutStage` add-exercise) invoke one shared `attachBodyweightSnapshots()` helper.
- Every single one of the **228** `equipment === 'bodyweight'` + **14** non-BW `assisted === true` + **14** allowlisted unpowered bodyweight-apparatus exercises must resolve through an explicit, citation-backed classification (zero unreviewed fallbacks); selectorized/plate-loaded `lever-*`, `smith-*`, `barbell-*`, and `dumbbell-*` variants must remain `bodyweightMode: 'none'`.
- Updating `public/data/exercises-v1.json.gz` MUST recalculate `public/data/catalog-manifest.json` (`catalogSha256` & byte counts) so `scripts/__tests__/catalog-etl.test.ts` stays green.
- Never invent a fake default bodyweight (e.g. `70 kg`) when the user has not logged one; use `0` BW contribution and display a quiet 1-tap `Log bodyweight` prompt.
- Pure timed isometric holds (`hold: true` with `reps == null`) display effective load held but NEVER generate fake rep-volume tonnage.

## Review Focus

1. **Misclassified stretches, mobility drills, and external-load entries** — `plate-front-raise`, `butterfly-stretch`, `cat-cow-stretch`, `childs-pose`, `assisted-lying-adductors-stretch`, `assisted-single-leg-press`, and `lever-assisted-leg-press` must resolve to `bodyweightLoadPct: 0, bodyweightMode: 'none'` and log `0` BW tonnage.
2. **Assisted exercises where counterweight exceeds `BW × loadPct`** — `computeEffectiveLoadKg(90, { bodyweightKg: 80, loadPct: 0.95, mode: 'assisted' })` must clamp cleanly at `0` (never negative volume or negative e1RM).
3. **Unilateral (`sides`) bodyweight exercises** — `Pistol Squat` (`0.88`) or `Archer Push-up` (`0.55`) with `L` and `R` sets must compute `computeEffectiveLoadKg()` per side independently without doubling via `dbLoadSnapshot === 'each'`.
4. **Mid-session bodyweight logging & `Adjust %` `0%` opt-out** — logging bodyweight from the inline card prompt must update `draft.bodyWeightKgSnapshot` live; setting `Adjust %` to `0%` must persist `bodyweightLoadPctOverride: 0`, normalize `bodyweightModeSnapshot: 'none'`, and still keep `Adjust %` reachable on `equipment === 'bodyweight'` exercises so the user can re-enable it.
5. **Legacy pre-`v0.6.0` workouts with `bodyWeightKgSnapshot: null`** — must stay backward-compatible (external weight only, no historical volume corruption, `BW × 12` rendered cleanly without `(~0 kg)`).

## File Structure

- Modify: `src/types/exercise.ts` — add `bodyweightLoadPct`, `bodyweightMode`, `biomechanicsNote` on `CatalogExercise`; `bodyweightLoadPctOverride` on `ExerciseConfig`.
- Modify: `src/types/workout.ts` — add `bodyweightLoadPctSnapshot`, `bodyweightModeSnapshot` on `WorkoutExercise`.
- Modify: `src/lib/db/backup.ts` — add new optional fields to `ExerciseConfigSchema` and `WorkoutExerciseSchema`.
- Create: `src/lib/training/bodyweight-biomechanics.ts` — scientifically cited classification map & rules covering all 256 catalog target exercises (`228 + 14 + 14`).
- Create: `src/lib/training/bodyweight-load.ts` — pure `computeEffectiveLoadKg()`, `resolveExerciseBodyweightMeta()`, and `formatBodyweightSetLabel()`.
- Test: `src/lib/training/__tests__/bodyweight-biomechanics.test.ts` — verifies 100% coverage of all catalog BW/assisted/allowlisted exercises, scientific values (push-up angles, dips, pull-ups, squats, stretches = 0, lever exclusions), assisted clamping, and unilateral math.
- Create: `scripts/enrich-catalog-biomechanics.ts` — in-place catalog enrichment rewriting `public/data/exercises-v1.json.gz` and `public/data/catalog-manifest.json`.
- Modify: `scripts/build-exercise-catalog.ts` — invoke `classifyCatalogBodyweight()` during full ETL builds.
- Modify: `src/lib/workout/training-days.ts`, `src/lib/training/effort.ts`, `src/lib/analytics/exercise-stats.ts`, `src/lib/analytics/live-prs.ts` — wire `computeEffectiveLoadKg()` into working volume, e1RM, Rep-Maxes, history, and live PRs.
- Test: `src/lib/training/__tests__/bodyweight-analytics.test.ts` — verifies volume, e1RM, PRs, hold exclusion, unilateral L+R, and legacy null-BW compatibility.
- Modify: `src/lib/workout/session-starters.ts` — add `attachBodyweightSnapshots()` and wire into all starters.
- Modify: `src/components/workout/exercise-card.tsx`, `src/components/workout/set-row.tsx`, `src/components/workout/workout-stage.tsx`, `src/components/workout/workout-detail-sheet.tsx`, `src/components/stats/exercise-detail-sheet.tsx` — `+KG`/`-KG` headers, live effective load + `Adjust %` (`0%–100%`), inline `Log bodyweight` prompt, signed+effective history labels, and `About` tab biomechanics note.
- Test: `src/components/workout/__tests__/bodyweight-logging.test.tsx` — UI tests for `+KG`/`-KG`, `Adjust %` (`0%` opt-out + re-enable), inline BW log, and Detail/History display.

---

### Task 1: Biomechanics Classification Table & Pure Effective-Load Engine

**Files:**
- Modify: `src/types/exercise.ts:45-64,109-128`
- Modify: `src/types/workout.ts:45-65`
- Modify: `src/lib/db/backup.ts:59-72,182-201`
- Create: `src/lib/training/bodyweight-biomechanics.ts`
- Create: `src/lib/training/bodyweight-load.ts`
- Test: `src/lib/training/__tests__/bodyweight-biomechanics.test.ts`

**Interfaces:**
- Consumes: `CatalogExercise`, `ExerciseConfig`, `WorkoutExercise`
- Produces:
  - `export type BodyweightMode = 'bodyweight' | 'assisted' | 'none'`
  - `export interface BodyweightBiomechanics { bodyweightLoadPct: number; bodyweightMode: BodyweightMode; biomechanicsNote: string }`
  - `export function classifyCatalogBodyweight(exercise: Pick<CatalogExercise, 'id' | 'name' | 'equipment' | 'assisted' | 'hold'>): BodyweightBiomechanics`
  - `export function computeEffectiveLoadKg(externalWeightKg: number | null | undefined, opts: { bodyweightKg?: number | null; loadPct?: number | null; mode?: BodyweightMode }): number`
  - `export function resolveExerciseBodyweightMeta(exercise: CatalogExercise | undefined, config?: ExerciseConfig | null): { loadPct: number; mode: BodyweightMode }`
  - `export function formatBodyweightSetLabel(opts: { externalWeightKg: number | null; effectiveWeightKg: number; mode: BodyweightMode; hasBodyweightSnapshot: boolean; unit: WeightUnit; compact?: boolean }): string`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/training/__tests__/bodyweight-biomechanics.test.ts` loading `public/data/exercises-v1.json.gz` directly and asserting:
1. Every single `equipment === 'bodyweight'` (228) and `assisted === true` (14) exercise resolves via an explicit rule/entry with a non-empty `biomechanicsNote` (no silent catch-all).
2. Scientific spot checks: `wall-push-up` (`0.30`), `incline-push-up` (`0.45`), `knee-push-up` (`0.49`), `push-up` (`0.64`), `pike-push-up` (`0.70`), `decline-push-up` (`0.74`), `feet-elevated-pike-push-up` (`0.82`), `handstand-push-up` (`0.92`), `pull-up` (`0.95`), `chest-dip` (`0.95`), `bench-dip-knees-bent` (`0.62`), `bodyweight-squat` (`0.72`), `pistol-squat` (`0.88`), `assisted-pull-up` (`0.95`, `'assisted'`).
3. Stretches & misclassifications (`plate-front-raise`, `butterfly-stretch`, `cat-cow-stretch`, `assisted-lying-adductors-stretch`, `assisted-single-leg-press`, `lever-back-extension`, `barbell-zercher-back-extension`) all resolve to `0.00, 'none'`.
4. All 14 allowlisted unpowered apparatus IDs (`back-extension`, `banded-nordic-curl`, `glute-ham-developer-hip-extension`, `stability-ball-hamstring-curl`, etc.) resolve to `'bodyweight'` with `0.50–0.75`.
5. `computeEffectiveLoadKg` math: `80 kg` BW Push-up = `51.2`, Pull-up `+10` = `86`, Assisted Pull-up `20` = `56`, Assisted Pull-up `90` = `0` (clamped).
6. `resolveExerciseBodyweightMeta` respects `config.assisted === true` and `config.bodyweightLoadPctOverride === 0` (`mode: 'none'`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/training/__tests__/bodyweight-biomechanics.test.ts`
Expected: FAIL with missing modules.

- [ ] **Step 3: Extend types/schemas and implement `bodyweight-biomechanics.ts` & `bodyweight-load.ts`**

Author the complete, audited classification table in `src/lib/training/bodyweight-biomechanics.ts` grounded in Suprak et al. (2011), Ebben et al. (2011), de Leva (1996), and Winter (2009), covering all 228 + 14 + 14 catalog IDs explicitly. Implement `computeEffectiveLoadKg`, `resolveExerciseBodyweightMeta`, and `formatBodyweightSetLabel` (`BW (~51.2 kg)`, `+10 kg (~86 kg)`, `-20 kg (~56 kg)`, and compact `BW` / `+10 kg` / `-20 kg` mode for `SetRow` `PREV`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/training/__tests__/bodyweight-biomechanics.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/types/exercise.ts src/types/workout.ts src/lib/db/backup.ts src/lib/training/bodyweight-biomechanics.ts src/lib/training/bodyweight-load.ts src/lib/training/__tests__/bodyweight-biomechanics.test.ts
git commit -m "feat(biomechanics): add scientifically audited 256-exercise bodyweight classification and load engine"
```

---

### Task 2: In-Place Catalog Enrichment & Manifest SHA-256 Sync

**Files:**
- Create: `scripts/enrich-catalog-biomechanics.ts`
- Modify: `scripts/build-exercise-catalog.ts`
- Modify: `public/data/exercises-v1.json.gz` (regenerated)
- Modify: `public/data/catalog-manifest.json` (regenerated)

**Interfaces:**
- Consumes: `classifyCatalogBodyweight`
- Produces: Enriched `public/data/exercises-v1.json.gz` containing `bodyweightLoadPct`, `bodyweightMode`, and `biomechanicsNote` on all 900 exercises, with matching `catalog-manifest.json`.

- [ ] **Step 1: Write the failing catalog assertion**

Add a test in `src/lib/training/__tests__/bodyweight-biomechanics.test.ts`:
```ts
it('public/data/exercises-v1.json.gz ships baked bodyweightLoadPct and bodyweightMode on all bodyweight lifts', () => {
  const pushup = catalog.find((e) => e.id === 'push-up');
  expect(pushup?.bodyweightLoadPct).toBe(0.64);
  expect(pushup?.bodyweightMode).toBe('bodyweight');
  expect(pushup?.biomechanicsNote).toMatch(/Suprak/i);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/training/__tests__/bodyweight-biomechanics.test.ts`
Expected: FAIL because `exercises-v1.json.gz` has `undefined` for `bodyweightLoadPct`.

- [ ] **Step 3: Implement `scripts/enrich-catalog-biomechanics.ts`, wire `build-exercise-catalog.ts`, and run enrichment**

Create `scripts/enrich-catalog-biomechanics.ts` that gunzips `public/data/exercises-v1.json.gz`, attaches `classifyCatalogBodyweight(ex)` fields to every record, re-gzips deterministically, and updates `public/data/catalog-manifest.json` (`catalogSha256`, `compressedBytes`, `uncompressedBytes`). Wire `classifyCatalogBodyweight` into `scripts/build-exercise-catalog.ts` too. Run `npx tsx scripts/enrich-catalog-biomechanics.ts`.

- [ ] **Step 4: Run tests including `catalog-etl.test.ts`**

Run: `npm test -- src/lib/training/__tests__/bodyweight-biomechanics.test.ts scripts/__tests__/catalog-etl.test.ts`
Expected: PASS (manifest SHA-256 and baked fields both verified).

- [ ] **Step 5: Commit**

```powershell
git add scripts/enrich-catalog-biomechanics.ts scripts/build-exercise-catalog.ts public/data/exercises-v1.json.gz public/data/catalog-manifest.json src/lib/training/__tests__/bodyweight-biomechanics.test.ts
git commit -m "feat(catalog): bake biomechanical bodyweight load percentages into exercises-v1 catalog"
```

---

### Task 3: Wire Effective Load into Volume, e1RM, History, Live PRs & Starters

**Files:**
- Modify: `src/lib/workout/training-days.ts:26-74`
- Modify: `src/lib/training/effort.ts:97-142`
- Modify: `src/lib/analytics/exercise-stats.ts`
- Modify: `src/lib/analytics/live-prs.ts`
- Modify: `src/lib/workout/session-starters.ts`
- Test: `src/lib/training/__tests__/bodyweight-analytics.test.ts`

**Interfaces:**
- Consumes: `computeEffectiveLoadKg`, `resolveExerciseBodyweightMeta`
- Produces:
  - `attachBodyweightSnapshots(draft: ActiveWorkoutDraft, bodyweightKg: number | null, catalogMap: Map<string, CatalogExercise>, configs?: Map<string, ExerciseConfig>): ActiveWorkoutDraft`
  - Updated `computeWorkingVolumeKg(session: Pick<WorkoutSession, 'exercises' | 'bodyWeightKgSnapshot'>)`
  - Updated `effectiveSetWeightAndReps(set, exercise?, bodyweightKg?)`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/training/__tests__/bodyweight-analytics.test.ts` asserting:
1. 3×10 Push-ups at `80 kg` BW (`0.64`) computes `computeWorkingVolumeKg = 1536 kg` (`51.2 × 30`) and valid e1RM (`~68.27 kg`).
2. Weighted Pull-ups (`0.95`, `+10 kg`) × 8 at `80 kg` BW computes `86 × 8 = 688 kg`; Assisted Pull-ups (`0.95`, `20 kg` assist) × 8 computes `56 × 8 = 448 kg`.
3. Unilateral `Pistol Squat` (`0.88`, `L: 6`, `R: 6`) at `80 kg` BW computes `70.4 × 12 = 844.8 kg` without double-multiplying.
4. Timed hold (`Plank`, `0.64`, `durationSec: 60`, `reps: null`) computes `0 kg` rep tonnage (never NaN or fake volume).
5. Legacy session (`bodyWeightKgSnapshot: null`) keeps external weight volume only (`0 kg` for unweighted sets).
6. `detectLiveSetPrs` fires PRs for unweighted push-ups / pull-ups when beating prior effective load or reps.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/training/__tests__/bodyweight-analytics.test.ts`
Expected: FAIL because `computeWorkingVolumeKg` returns `0` for unweighted sets.

- [ ] **Step 3: Wire `computeEffectiveLoadKg` and `attachBodyweightSnapshots`**

Update `setWorkingVolumeKg` / `computeWorkingVolumeKg`, `effectiveSetWeightAndReps`, `computeExerciseSummary`, `computeExerciseHistory`, and `detectLiveSetPrs` to resolve effective load via `session.bodyWeightKgSnapshot` and `exercise.bodyweightLoadPctSnapshot` / `bodyweightModeSnapshot` (keeping all new params optional for full backward compatibility). Add `attachBodyweightSnapshots()` in `src/lib/workout/session-starters.ts` and call it across all starter flows.

- [ ] **Step 4: Run tests**

Run: `npm test -- src/lib/training/__tests__/bodyweight-analytics.test.ts src/lib/analytics/__tests__/workout-recap.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/lib/workout/training-days.ts src/lib/training/effort.ts src/lib/analytics/exercise-stats.ts src/lib/analytics/live-prs.ts src/lib/workout/session-starters.ts src/lib/training/__tests__/bodyweight-analytics.test.ts
git commit -m "feat(analytics,workout): integrate snapshotted bodyweight effective load into volume, e1RM, and PRs"
```

---

### Task 4: Transparent Logging UI (`+KG`/`-KG`, `Adjust %`, Inline BW Log & Detail Views)

**Files:**
- Modify: `src/components/workout/exercise-card.tsx`
- Modify: `src/components/workout/set-row.tsx`
- Modify: `src/components/workout/workout-stage.tsx`
- Modify: `src/components/workout/workout-detail-sheet.tsx`
- Modify: `src/components/stats/exercise-detail-sheet.tsx`
- Test: `src/components/workout/__tests__/bodyweight-logging.test.tsx`

**Interfaces:**
- Consumes: `computeEffectiveLoadKg`, `formatBodyweightSetLabel`, `attachBodyweightSnapshots`
- Produces: Active workout `+KG` / `-KG` columns, `Effective load: ~51.2 kg (64% of 80 kg BW)` + `Adjust %` (`0%–100%`) popover, inline `Log bodyweight` prompt, signed+effective history rows, and `About` tab `Bodyweight Load Factor` + `biomechanicsNote`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/workout/__tests__/bodyweight-logging.test.tsx` asserting:
1. Bodyweight exercise card renders `+KG` header, `BW` weight placeholder, and `Effective load: ~51.2 kg (64% of 80 kg BW)`.
2. Assisted exercise card renders `-KG` header and `~56 kg (95% of 80 kg − 20 kg assist)`.
3. Clicking `Adjust %` and changing to `45%` persists `bodyweightLoadPctOverride: 0.45` and updates the live card to `~36 kg`; setting `0%` disables BW load while keeping `Adjust %` accessible to re-enable.
4. When `bodyWeightKgSnapshot` is `null`, renders `Log bodyweight to calculate BW load`, and submitting `80` writes `db.bodyMetrics` + updates `draft.bodyWeightKgSnapshot` live.
5. `WorkoutDetailSheet` & `ExerciseDetailSheet` display `BW (~51.2 kg) × 12`, `+10 kg (~86 kg) × 8`, `-20 kg (~56 kg) × 8`, and `About` tab renders `biomechanicsNote`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/workout/__tests__/bodyweight-logging.test.tsx`
Expected: FAIL because `+KG` / `Adjust %` / inline BW prompt do not exist yet.

- [ ] **Step 3: Implement UI updates across `ExerciseCard`, `SetRow`, `WorkoutStage`, `WorkoutDetailSheet`, and `ExerciseDetailSheet`**

Pass `bodyWeightKgSnapshot` and `onLogBodyweight` / `onChangeLoadPct` from `WorkoutStage` (which also populates `bodyWeightKgSnapshot` from latest `db.bodyMetrics` when starting or adding exercises). Update `SetRow` `PREV` to use compact signed notation (`BW × 12`, `+10 kg × 8`, `-20 kg × 8`). Update `WorkoutDetailSheet` and `ExerciseDetailSheet` to render full signed+effective notation and `biomechanicsNote`.

- [ ] **Step 4: Run tests**

Run: `npm test -- src/components/workout/__tests__/bodyweight-logging.test.tsx src/components/workout/__tests__/workout-stage.test.tsx src/components/stats/__tests__/exercise-detail-sheet.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/components/workout/exercise-card.tsx src/components/workout/set-row.tsx src/components/workout/workout-stage.tsx src/components/workout/workout-detail-sheet.tsx src/components/stats/exercise-detail-sheet.tsx src/components/workout/__tests__/bodyweight-logging.test.tsx
git commit -m "feat(workout,stats): add transparent +KG/-KG bodyweight logging, Adjust %, and biomechanics notes"
```
