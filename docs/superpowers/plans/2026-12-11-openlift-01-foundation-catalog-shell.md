# openLift Plan 01 — Foundation, Storage/Sync, Exercise Catalog & Liquid Glass Shell

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `openLift` Next.js 16 PWA repository with AGPL-3.0/CC BY-SA/MIT compliance, `openCalory`-parity Liquid Glass UI shell, Dexie v4 + Turso/libSQL tombstoned sync (zero-block boot), reproducible ~900-exercise catalog & 473 quantized vector art assets, MIT 21-muscle `BodyMap`, and opt-in Goal/Module onboarding.

**Architecture:** Mirrors `openCalory`'s exact Next.js 16 App Router + Turbopack + Tailwind v4 + Dexie v4 + `@libsql/client` + vanilla `public/sw.js` architecture with zero-collision `ol_*` SQL tables alongside shared `weight_logs`, `training_days`, and `tombstones`. Exercise metadata (~200 KB gzip) and CC BY-SA vector animations (~12 KB/exercise) load lazily into a separate `openLiftCacheDB` so cold start stays `<150ms` offline.

**Tech Stack:** Next.js `16.4.6`, React `19.3.0`, TypeScript `^5` (`strict: true`), Tailwind CSS `4.3.3`, shadcn `^4.23.0` (`base-nova`), `@base-ui/react`, `lucide-react`, `motion`, `zod@^4.6.7`, `dexie@^4.4.7`, `dexie-react-hooks`, `zustand@^5.1.0`, `@libsql/client`, `vitest@^5.1.0`, `fake-indexeddb`, `fast-check`.

**Spec:** `docs/superpowers/specs/2026-12-11-openlift-design.md`

## Global Constraints

- License: GNU AGPL v3.0-or-later (`LICENSE`); `NOTICE.md` and `CREDITS.md` must credit `DuarteSantos8/openGym` (AGPL-3.0), `InlitX/GymMane` (GPL-3.0), `Workout Guide` / `Everkinetic` / `Open Exercise Art` (CC BY-SA 4.0), `MuscleMap` (MIT), and `ExerciseDB v1` (MIT). NEVER include any file from `openGym/catalogue/media/`.
- Zero nutrition, calorie, macro, social feed, or watch code in `openLift`.
- Strict 2-tier Liquid Glass performance (unit-tested): live `backdrop-filter` ONLY on `.surface-elevated-sheet` and `.surface-floating-bar`, disabled when `html.keyboard-open`; zero `backdrop-filter` on scrolling cards or modal scrims.
- Canonical data primitives: local `YYYY-MM-DD` date strings, epoch-ms `createdAt`/`updatedAt`, ISO-8601 `recordedAt`, canonical metric `kg` (`KG_TO_LB = 2.2046226218`).
- Shared-DB `weight_logs.source` defaults to `'manual'` unless `server_metadata` key `opensuite_weight_source_openlift = '1'` or `OPENSUITE_WEIGHT_SOURCE_OPENLIFT=1`.
- Zero network boot gate: UI renders immediately from Dexie IndexedDB; sync runs asynchronously in the background.
- Keep source modules focused (`<=450 LOC`).

## Review Focus

1. **Corrupted or partial `openCalory` v2 / `openLift` v1 backup JSON**: malformed rows or unknown fields must fail Zod validation cleanly without wiping existing IndexedDB tables (pinned in Task 3).
2. **Zombie delete resurrection across offline devices**: deleting a routine or weigh-in offline while another device has an older copy must keep it deleted via 90-day tombstones, while a *newer* edit after `deletedAt` must resurrect it cleanly (pinned in Task 4).
3. **Shared Turso DB with un-upgraded `openCalory` v0.3.2**: writing a weigh-in in `openLift` must persist `source: 'manual'` (never `'openlift'`) when the capability flag is absent so `openCalory` v0.3.2 Zod parsing never throws (pinned in Task 4).
4. **Offline art fetch / low-quota storage failure**: when network is offline and an exercise's art is uncached, or `navigator.storage.estimate()` reports insufficient quota for the full offline pack, the UI must render a clean fallback silhouette without crashing or throwing unhandled rejections (pinned in Task 6).
5. **Glass performance & Service Worker cache poisoning**: CSS edits adding `backdrop-filter` to `.surface-glass-card` or SW caching `/api/*` or `.json.gz` archives must fail automated guardrail tests (pinned in Task 2 & Task 8).

---

## File Structure

- Root config & legal: `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vitest.setup.ts`, `eslint.config.mjs`, `components.json`, `Dockerfile`, `docker-compose.yml`, `LICENSE`, `NOTICE.md`, `CREDITS.md`
- Core types & units: `src/types/workout.ts`, `src/types/exercise.ts`, `src/types/settings.ts`, `src/types/suite.ts`, `src/lib/units.ts`
- Storage & sync: `src/lib/db/openlift-db.ts`, `src/lib/db/backup.ts`, `src/lib/db/server-db.ts`, `src/lib/db/cloud-sync.ts`, `src/lib/auth/sync-auth.ts`, `src/lib/auth/request-origin.ts`, `src/app/api/db/sync/route.ts`, `src/app/api/auth/sync-session/route.ts`
- Catalog & art pipeline: `scripts/build-exercise-catalog.ts`, `scripts/build-exercise-art.ts`, `public/data/exercises-v1.json.gz`, `public/data/catalog-manifest.json`, `public/art/*.json`, `public/data/exercise-art-pack.json.gz`, `src/lib/exercises/catalog-client.ts`, `src/components/exercises/exercise-art.tsx`
- 21-muscle anatomy: `src/lib/muscles/muscles.ts`, `src/lib/muscles/body-paths.ts`, `src/components/muscles/body-map.tsx`
- PWA & Liquid Glass shell: `public/sw.js`, `src/app/manifest.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `src/lib/motion.ts`, `src/lib/settings/modules.ts`, `src/stores/ui-store.ts`, `src/components/theme/theme-provider.tsx`, `src/components/shell/{app-shell,bottom-nav,desktop-sidebar,pwa-register,visual-viewport-sync,undo-toast}.tsx`, `src/components/onboarding/onboarding-gate.tsx`

---

### Task 1: Repository Scaffold, License Notices & Test Harness

**Files:**
- Create: `package.json`, `next.config.ts`, `tsconfig.json`, `vitest.config.ts`, `vitest.setup.ts`, `eslint.config.mjs`, `components.json`, `Dockerfile`, `docker-compose.yml`, `LICENSE`, `NOTICE.md`, `CREDITS.md`, `src/lib/units.ts`
- Test: `src/lib/__tests__/units.test.ts`, `src/lib/__tests__/license-hygiene.test.ts`

**Interfaces:**
- Produces (`src/lib/units.ts`):
  - `KG_TO_LB = 2.2046226218`
  - `round2(n: number): number`
  - `kgToLb(kg: number): number`
  - `lbToKg(lb: number): number`
  - `formatWeight(kg: number, unit: 'kg' | 'lb'): string`
  - `getTodayIsoDate(now?: Date): string`

- [ ] **Step 1: Initialize git repo, package.json, Next/TS/Vitest/Docker configs, and verbatim `LICENSE` (AGPL-3.0), `NOTICE.md`, `CREDITS.md`**

Pin dependency versions verbatim from Spec Section 3 (`next@16.4.6`, `react@19.3.0`, `tailwindcss@4.3.3`, `dexie@4.4.7`, `zustand@5.1.0`, `zod@4.6.7`, `@libsql/client@0.18.0`, `vitest@5.1.0`, `fake-indexeddb@6.2.8`, `fast-check@4.11.0`). Configure `next.config.ts` with `output: process.env.DOCKER_BUILD === '1' ? 'standalone' : undefined`. Run `npm install`.

- [ ] **Step 2: Write the failing unit & license hygiene tests**

```ts
// src/lib/__tests__/units.test.ts
import { describe, it, expect } from 'vitest';
import { KG_TO_LB, kgToLb, lbToKg, round2, formatWeight, getTodayIsoDate } from '@/lib/units';

describe('units', () => {
  it('matches openCalory KG_TO_LB constant and round-trips within 0.01', () => {
    expect(KG_TO_LB).toBe(2.2046226218);
    expect(round2(lbToKg(kgToLb(100)))).toBe(100);
    expect(formatWeight(80, 'kg')).toBe('80 kg');
    expect(formatWeight(60, 'lb')).toBe('132.28 lb');
  });
  it('formats local calendar YYYY-MM-DD', () => {
    expect(getTodayIsoDate(new Date(2026, 11, 11, 23, 30))).toBe('2026-12-11');
  });
});

// src/lib/__tests__/license-hygiene.test.ts
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('license & asset compliance', () => {
  it('ships AGPL-3.0 LICENSE and upstream credits without proprietary Gym Visual media', () => {
    expect(fs.readFileSync('LICENSE', 'utf8')).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
    const notice = fs.readFileSync('NOTICE.md', 'utf8');
    expect(notice).toContain('DuarteSantos8');
    expect(notice).toContain('InlitX');
    expect(notice).toContain('MuscleMap');
    expect(fs.readFileSync('CREDITS.md', 'utf8')).toContain('CC BY-SA 4.0');
    expect(fs.existsSync('public/exercise-media')).toBe(false);
  });
});
```

- [ ] **Step 3: Run tests to verify failure**

Run: `npx vitest run src/lib/__tests__/units.test.ts src/lib/__tests__/license-hygiene.test.ts`
Expected: FAIL because `src/lib/units.ts` does not exist yet.

- [ ] **Step 4: Implement `src/lib/units.ts`**

Implement `KG_TO_LB`, `round2`, `kgToLb`, `lbToKg`, `formatWeight`, and `getTodayIsoDate` using local calendar year/month/day (never UTC `.toISOString().slice(0, 10)`).

- [ ] **Step 5: Run tests to verify pass and commit**

Run: `npx vitest run src/lib/__tests__/units.test.ts src/lib/__tests__/license-hygiene.test.ts`
Expected: PASS.
Commit: `chore: scaffold openLift Next.js 16 repo, AGPL-3.0 notices, and unit utilities`

---

### Task 2: Domain Types, Liquid Glass Design Tokens & Guardrail Tests

**Files:**
- Create: `src/types/workout.ts`, `src/types/exercise.ts`, `src/types/settings.ts`, `src/types/suite.ts`, `src/app/globals.css`, `src/lib/motion.ts`
- Test: `src/app/__tests__/glass-performance.test.ts`

**Interfaces:**
- Produces:
  - `src/types/workout.ts`: `SetPhase`, `SetType`, `SideSetData`, `WorkoutSet`, `WorkoutExercise`, `WorkoutSession`, `ActiveWorkoutDraft`, `RoutineSlot`, `Routine`, `RoutineFolder`, `TrainingDaySummary`
  - `src/types/exercise.ts`: `MuscleSlug`, `EquipmentKind`, `CatalogExercise`, `CustomExercise`, `ExerciseConfig`, `ProgressionPolicy`, `ProgressionRule`, `WaveBlockConfig`, `GymProfile`
  - `src/types/settings.ts`: `FeatureModules`, `GoalPresetId`, `ScheduleMode`, `UserSettings`, `BodyMeasurementEntry`
  - `src/types/suite.ts`: `WeightLogEntry`, `SyncTableName`, `SyncTombstone`, `SuiteBridgeStatus`

- [ ] **Step 1: Write the failing glass-performance guardrail test (matching `openCalory`)**

```ts
// src/app/__tests__/glass-performance.test.ts
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('2-tier Liquid Glass performance contract', () => {
  it('restricts backdrop-filter strictly to Tier 1 floating surfaces and disables under keyboard-open', () => {
    const css = fs.readFileSync('src/app/globals.css', 'utf8');
    expect(css).toContain('--surface-canvas: #1e2229');
    expect(css).toContain('.surface-elevated-sheet');
    expect(css).toContain('.surface-floating-bar');
    expect(css).toContain('html.keyboard-open');
    const cardBlock = css.match(/\.surface-glass-card\s*\{[^}]*\}/)?.[0] ?? '';
    expect(cardBlock).not.toContain('backdrop-filter');
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/app/__tests__/glass-performance.test.ts`
Expected: FAIL because `src/app/globals.css` does not exist yet.

- [ ] **Step 3: Implement `src/types/*.ts`, `src/app/globals.css`, and `src/lib/motion.ts`**

Copy `openCalory`'s exact Volumetric Neutral Liquid Glass CSS variables (`:root` dark `#1e2229`, `.light` `#f2f4f8`, specular bevels, concentric radii, `.touch-target::after` 44px, `16px` input zoom guard, `standalone` overscroll guard, semantic Cobalt/Emerald/Coral/Amber/Violet data palette) and spring constants (`SPRING_EXPRESSIVE`, `SPRING_SNAPPY`, `SPRING_PILL`, `SPRING_SHEET`, `triggerHaptic`). Define all TypeScript types matching Spec Sections 5.2 and 6.2 verbatim (allowing `reps: 0` on completed sets and `partialReps`).

- [ ] **Step 4: Run test & typecheck to verify pass, then commit**

Run: `npx vitest run src/app/__tests__/glass-performance.test.ts; npx tsc --noEmit`
Expected: PASS, 0 TypeScript errors.
Commit: `feat: add core domain types and openCalory-parity Liquid Glass tokens`

---

### Task 3: Dexie v4 `openLiftDB`, `openLiftCacheDB` & Zod Backup Engine

**Files:**
- Create: `src/lib/db/openlift-db.ts`, `src/lib/db/backup.ts`
- Test: `src/lib/db/__tests__/backup.test.ts`

**Interfaces:**
- Produces (`src/lib/db/openlift-db.ts`):
  - `class OpenLiftDB extends Dexie` (tables: `workouts`, `activeWorkout`, `routines`, `routineFolders`, `customExercises`, `exerciseConfigs`, `gymProfiles`, `weightLogs`, `bodyMeasurements`, `userSettings`, `trainingDays`, `tombstones`)
  - `db: OpenLiftDB`, `cacheDb: OpenLiftCacheDB`, `generateId(prefix?: string): string`
- Produces (`src/lib/db/backup.ts`):
  - `OpenLiftBackupSchema`, `WeightLogEntrySchema`, `TrainingDaySchema`, `WorkoutSessionSchema`, `CentralTablesSyncSchema`
  - `exportBackupJson(): Promise<string>`
  - `importBackupJson(rawJson: string, mode: 'merge' | 'replace'): Promise<{ counts: Record<string, number> }>`

- [ ] **Step 1: Write the failing Dexie & Backup tests (including Review Focus #1: malformed JSON safety)**

```ts
// src/lib/db/__tests__/backup.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db/openlift-db';
import { exportBackupJson, importBackupJson } from '@/lib/db/backup';

describe('openLiftDB & backup envelope', () => {
  beforeEach(async () => { await db.delete(); await db.open(); });

  it('round-trips workouts, routines, gymProfiles, and weightLogs via merge & replace', async () => {
    await db.weightLogs.put({
      id: 'w_1', date: '2026-12-11', weightKg: 78.5, source: 'manual',
      recordedAt: '2026-12-11T07:00:00.000Z', createdAt: 1000, updatedAt: 1000,
    });
    const raw = await exportBackupJson();
    await db.weightLogs.clear();
    const res = await importBackupJson(raw, 'merge');
    expect(res.counts.weightLogs).toBe(1);
    expect((await db.weightLogs.get('w_1'))?.weightKg).toBe(78.5);
  });

  it('rejects malformed backup JSON without wiping existing records (Review Focus #1)', async () => {
    await db.weightLogs.put({
      id: 'w_keep', date: '2026-12-11', weightKg: 80, source: 'manual',
      recordedAt: '2026-12-11T07:00:00.000Z', createdAt: 1000, updatedAt: 1000,
    });
    await expect(importBackupJson('{"version":1,"tables":{"weightLogs":[{"bad":true}]}}', 'replace')).rejects.toThrow();
    expect(await db.weightLogs.get('w_keep')).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/db/__tests__/backup.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/db/openlift-db.ts` and `src/lib/db/backup.ts`**

Validate full backup payload with Zod *before* opening a Dexie write transaction so invalid inputs never partially wipe data. Enforce LWW by `updatedAt` on `merge`. Keep `activeWorkout` excluded from cloud sync tables (local crash-recovery draft).

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/db/__tests__/backup.test.ts`
Expected: PASS.
Commit: `feat(db): implement Dexie v4 openLiftDB, openLiftCacheDB, and Zod backup engine`

---

### Task 4: Server Turso/libSQL Engine, Tombstoned Sync Middleware & Passphrase Auth

**Files:**
- Create: `src/lib/db/server-db.ts`, `src/lib/db/cloud-sync.ts`, `src/lib/auth/sync-auth.ts`, `src/lib/auth/request-origin.ts`, `src/app/api/db/sync/route.ts`, `src/app/api/auth/sync-session/route.ts`
- Modify: `src/lib/db/openlift-db.ts` (register `createCentralSyncMiddleware`)
- Test: `src/lib/db/__tests__/server-sync.test.ts`, `src/lib/auth/__tests__/sync-auth.test.ts`

**Interfaces:**
- Consumes: `db`, `CentralTablesSyncSchema`, `WeightLogEntrySchema`
- Produces:
  - `src/lib/db/server-db.ts`: `TOMBSTONE_RETENTION_MS`, `ensureServerSchema()`, `getServerDbStatus()`, `applyCentralMutation(input)`, `syncCentralTables(payload, mode)`, `readAllCentralTables()`, `resetServerDbForTests()`
  - `src/lib/db/cloud-sync.ts`: `createCentralSyncMiddleware(getDb)`, `syncWithServer(mode?)`, `isLocalOnlyMode()`, `setLocalOnlyMode(enabled)`
  - `src/lib/auth/sync-auth.ts`: `requireSyncAuth(req)`, `createSessionCookie()`, `verifySessionCookie(cookie)`

- [ ] **Step 1: Write failing tests covering Review Focus #2 (tombstones) and #3 (shared Turso `weight_logs.source` guard)**

```ts
// src/lib/db/__tests__/server-sync.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { ensureServerSchema, syncCentralTables, readAllCentralTables, resetServerDbForTests, getLibsqlClient } from '@/lib/db/server-db';

describe('server-db tombstoned sync & openCalory shared-DB compatibility', () => {
  beforeEach(async () => { resetServerDbForTests(); await ensureServerSchema(); });

  it('prevents zombie deletes via 90-day tombstones and allows newer writes to resurrect (Review Focus #2)', async () => {
    const base = { id: 'w_1', date: '2026-12-11', weightKg: 78, source: 'manual' as const, recordedAt: '2026-12-11T07:00:00.000Z', createdAt: 1000, updatedAt: 1000 };
    await syncCentralTables({ weightLogs: [base], tombstones: [] }, 'merge');
    await syncCentralTables({ weightLogs: [], tombstones: [{ id: 'weightLogs:w_1', tableName: 'weightLogs', recordId: 'w_1', deletedAt: 2000 }] }, 'merge');
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(0);
    // Stale client pushes old record (updatedAt 1500 < deletedAt 2000) -> stays deleted
    await syncCentralTables({ weightLogs: [{ ...base, updatedAt: 1500 }], tombstones: [] }, 'merge');
    expect((await readAllCentralTables()).tables.weightLogs).toHaveLength(0);
    // Newer write (updatedAt 3000 > deletedAt 2000) -> resurrects
    await syncCentralTables({ weightLogs: [{ ...base, weightKg: 79, updatedAt: 3000 }], tombstones: [] }, 'merge');
    expect((await readAllCentralTables()).tables.weightLogs[0].weightKg).toBe(79);
  });

  it('coerces weight_logs.source to manual when openCalory capability flag is absent (Review Focus #3)', async () => {
    const entry = { id: 'w_ol', date: '2026-12-11', weightKg: 77, source: 'openlift' as const, recordedAt: '2026-12-11T07:00:00.000Z', createdAt: 1000, updatedAt: 1000 };
    await syncCentralTables({ weightLogs: [entry], tombstones: [] }, 'merge');
    const row = await getLibsqlClient().execute({ sql: 'SELECT data FROM weight_logs WHERE id = ?', args: ['w_ol'] });
    expect(JSON.parse(String(row.rows[0].data)).source).toBe('manual');
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/lib/db/__tests__/server-sync.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `server-db.ts`, `cloud-sync.ts`, `sync-auth.ts`, `request-origin.ts`, and API routes**

Use exact DDL from Spec Section 6.3 (`weight_logs`, `tombstones`, `training_days`, `ol_*`, `ol_server_metadata`). Check optional `server_metadata` key `opensuite_weight_source_openlift = '1'` (ignoring if `server_metadata` table does not exist) before persisting `source: 'openlift'`. Guard against re-entrant echo in `cloud-sync.ts` via `isHydratingFromServer` flag. Implement HMAC-SHA256 `openlift_sync_session` cookie and CSRF origin check matching `openCalory`.

- [ ] **Step 4: Run tests to verify pass and commit**

Run: `npx vitest run src/lib/db/__tests__/server-sync.test.ts src/lib/auth/__tests__/sync-auth.test.ts`
Expected: PASS.
Commit: `feat(sync): add Turso/libSQL server-db, 90-day tombstone sync, and passphrase auth`

---

### Task 5: Reproducible Exercise Catalog & Quantized Vector Art ETL Scripts

**Files:**
- Create: `scripts/build-exercise-catalog.ts`, `scripts/build-exercise-art.ts`
- Generate (committed): `public/data/exercises-v1.json.gz`, `public/data/catalog-manifest.json`, `public/art/*.json`, `public/data/exercise-art-pack.json.gz`
- Test: `scripts/__tests__/catalog-etl.test.ts`

**Interfaces:**
- Produces:
  - `public/data/exercises-v1.json.gz`: gzipped JSON array of `CatalogExercise[]` (850–1,000 deduplicated exercises, permanent kebab-case `id`, `gymManeId?`, `openGymId?`, 21-muscle `primaryMuscle` + `secondaryMuscles`, `artSlug?`)
  - `public/art/<slug>.json`: `{ slug: string, viewBox: "0 0 512 512", frames: string[] }` (SVG path coords quantized to `0.5`)
  - `public/data/exercise-art-pack.json.gz`: gzipped map `{ [slug]: string[] }`

- [ ] **Step 1: Write failing ETL validation test**

```ts
// scripts/__tests__/catalog-etl.test.ts
import fs from 'node:fs';
import zlib from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { MUSCLES_21 } from '@/lib/muscles/muscles';

describe('exercise catalog & vector art artifacts', () => {
  it('builds 850-1050 deduplicated exercises under 350KB gzip covering all 21 muscles', () => {
    const gz = fs.readFileSync('public/data/exercises-v1.json.gz');
    expect(gz.byteLength).toBeLessThan(350_000);
    const items = JSON.parse(zlib.gunzipSync(gz).toString('utf8'));
    expect(items.length).toBeGreaterThanOrEqual(850);
    expect(items.length).toBeLessThanOrEqual(1050);
    const ids = new Set(items.map((e: { id: string }) => e.id));
    expect(ids.size).toBe(items.length);
    const covered = new Set(items.map((e: { primaryMuscle: string }) => e.primaryMuscle));
    for (const m of MUSCLES_21) expect(covered.has(m)).toBe(true);
    expect(items.some((e: { id: string }) => e.id === 'bayesian-cable-curl')).toBe(true);
  });

  it('quantizes 473 CC BY-SA art files into valid per-slug JSON and offline pack under 9MB gzip', () => {
    const packGz = fs.readFileSync('public/data/exercise-art-pack.json.gz');
    expect(packGz.byteLength).toBeLessThan(9_000_000);
    const pack = JSON.parse(zlib.gunzipSync(packGz).toString('utf8'));
    expect(Object.keys(pack).length).toBeGreaterThanOrEqual(470);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run scripts/__tests__/catalog-etl.test.ts`
Expected: FAIL because artifacts and `MUSCLES_21` do not exist yet.

- [ ] **Step 3: Implement `src/lib/muscles/muscles.ts`, `scripts/build-exercise-catalog.ts`, and `scripts/build-exercise-art.ts`, then run the ETL**

Add npm scripts `"exercise-db:build"` and `"exercise-art:build"`. Parse all 515 exercises from `GYMMANE_DIR/lib/catalog/exercise_catalog.dart` + deterministic ~385 curated additions from `OPENGYM_DIR/catalogue/exercises/*.json` per Spec Section 7.1 (zero files touched from `openGym/catalogue/media/`). Quantize `GYMMANE_DIR/assets/art/*.txt` SVG coordinates to `0.5` precision and emit `public/art/*.json` + `public/data/exercise-art-pack.json.gz`.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run scripts/__tests__/catalog-etl.test.ts`
Expected: PASS.
Commit: `feat(catalog): build curated ~900-exercise catalog and quantized CC BY-SA vector art pack`

---

### Task 6: Lazy Client Catalog, 3-Tier Offline Art Cache & `ExerciseArt` Renderer

**Files:**
- Create: `src/lib/exercises/catalog-client.ts`, `src/components/exercises/exercise-art.tsx`
- Test: `src/lib/exercises/__tests__/catalog-client.test.ts`

**Interfaces:**
- Consumes: `cacheDb` (`openLiftCacheDB`), `CatalogExercise`
- Produces (`src/lib/exercises/catalog-client.ts`):
  - `loadExerciseCatalog(): Promise<CatalogExercise[]>`
  - `searchExercises(query: string, filters?: { muscle?: MuscleSlug; equipment?: EquipmentKind; favouritesOnly?: boolean; usedIds?: Set<string>; favIds?: Set<string> }): Promise<CatalogExercise[]>`
  - `loadExerciseArt(slug: string): Promise<string[] | null>`
  - `prefetchRoutineArt(slugs: string[]): Promise<{ cached: number; failed: number }>`
  - `downloadFullArtPack(onProgress?: (pct: number) => void): Promise<{ ok: boolean; reason?: 'insufficient_quota' | 'offline' }>`
- Produces (`src/components/exercises/exercise-art.tsx`):
  - `<ExerciseArt slug?: string size?: number animate?: boolean className?: string />`

- [ ] **Step 1: Write failing tests covering Review Focus #4 (offline fallback & quota refusal)**

```ts
// src/lib/exercises/__tests__/catalog-client.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cacheDb } from '@/lib/db/openlift-db';
import { loadExerciseArt, downloadFullArtPack } from '@/lib/exercises/catalog-client';

describe('catalog-client 3-tier art cache', () => {
  beforeEach(async () => { await cacheDb.delete(); await cacheDb.open(); });

  it('returns null cleanly when offline and art is uncached (Review Focus #4)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const frames = await loadExerciseArt('ab-wheel');
    expect(frames).toBeNull();
  });

  it('refuses full offline art pack download when storage quota is insufficient (Review Focus #4)', async () => {
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 10_000_000, usage: 9_000_000 }), persist: async () => false } });
    const res = await downloadFullArtPack();
    expect(res).toEqual({ ok: false, reason: 'insufficient_quota' });
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/exercises/__tests__/catalog-client.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `catalog-client.ts` and `exercise-art.tsx`**

Use native `DecompressionStream('gzip')` (with safe fallback) to unpack `exercises-v1.json.gz` and `exercise-art-pack.json.gz` into `cacheDb`. Require `availableBytes >= packRawBytes * 2` before downloading the full pack, and request `navigator.storage.persist()`. Render `<ExerciseArt />` as a theme-tinted `<svg viewBox="0 0 512 512">` with `fill="currentColor"`, smooth 1500ms frame crossfade paused under `prefers-reduced-motion: reduce`, and a clean Lucide `Dumbbell` fallback when `frames === null`.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/exercises/__tests__/catalog-client.test.ts`
Expected: PASS.
Commit: `feat(media): add lazy exercise catalog loader, 3-tier offline art cache, and vector ExerciseArt`

---

### Task 7: 21-Muscle MIT `BodyMap` Component

**Files:**
- Create: `src/lib/muscles/body-paths.ts`, `src/components/muscles/body-map.tsx`
- Test: `src/lib/muscles/__tests__/muscles.test.ts`

**Interfaces:**
- Consumes: `MUSCLES_21`, `MuscleSlug`
- Produces:
  - `src/lib/muscles/body-paths.ts`: dynamically imported `BODY_PATHS` (male/female × front/back converted from MIT `MuscleMap` via `openGym/frontend/src/lib/body-paths.js` + `body-geometry.js` split delts/lats)
  - `src/components/muscles/body-map.tsx`: `<BodyMap mode="volume" | "recovery" | "untrained" values={Partial<Record<MuscleSlug, number>>} sex="male" | "female" view="both" | "front" | "back" selected?: MuscleSlug[] onSelectMuscle?: (slug: MuscleSlug) => void />`

- [ ] **Step 1: Write failing muscle-geometry test**

```ts
// src/lib/muscles/__tests__/muscles.test.ts
import { describe, it, expect } from 'vitest';
import { MUSCLES_21, splitBodyPaths } from '@/lib/muscles/muscles';

describe('21-muscle geometry mapping', () => {
  it('resolves non-empty SVG paths for all 21 muscles across male and female views', async () => {
    const geom = await splitBodyPaths();
    for (const sex of ['male', 'female'] as const) {
      const present = new Set([...Object.keys(geom[sex].front.p), ...Object.keys(geom[sex].back.p)]);
      for (const slug of MUSCLES_21) expect(present.has(slug)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/muscles/__tests__/muscles.test.ts`
Expected: FAIL because `splitBodyPaths` is not implemented yet.

- [ ] **Step 3: Port MIT `body-paths.ts` + split-delt/lat geometry and build interactive `<BodyMap />`**

Dynamically import `body-paths.ts` (`import('./body-paths')`) so the ~40 KB gzip payload never blocks initial route paint. Shade heat intensities (`0..1`) via CSS custom properties matching the Liquid Glass semantic palette.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/muscles/__tests__/muscles.test.ts`
Expected: PASS.
Commit: `feat(anatomy): add MIT 21-muscle BodyMap with volume, recovery, and untrained modes`

---

### Task 8: Vanilla Service Worker, PWA Manifest, Liquid Glass AppShell & Module Onboarding

**Files:**
- Create: `public/sw.js`, `src/app/manifest.ts`, `src/app/layout.tsx`, `src/lib/settings/modules.ts`, `src/stores/ui-store.ts`, `src/components/theme/theme-provider.tsx`, `src/components/shell/{app-shell,bottom-nav,desktop-sidebar,pwa-register,visual-viewport-sync,undo-toast}.tsx`, `src/components/onboarding/onboarding-gate.tsx`, `src/app/page.tsx` (placeholder shell)
- Test: `src/app/__tests__/service-worker.test.ts`, `src/lib/settings/__tests__/modules.test.ts`

**Interfaces:**
- Produces (`src/lib/settings/modules.ts`):
  - `DEFAULT_MODULES: FeatureModules`
  - `GOAL_PRESETS: Record<GoalPresetId, { label: string; description: string; modules: FeatureModules }>`
  - `applyGoalPreset(preset: GoalPresetId): Promise<UserSettings>`
- Produces (`src/stores/ui-store.ts`):
  - `useUiStore` (`activeSheet`, `undoToast`, `isCommandPaletteOpen`, `showUndoToast`, `dismissUndoToast`)

- [ ] **Step 1: Write failing tests for Service Worker caching rules (Review Focus #5) and Goal Presets**

```ts
// src/app/__tests__/service-worker.test.ts
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

describe('vanilla Service Worker contract (Review Focus #5)', () => {
  it('keeps /api/* and .json.gz archives network-only and uses network-first for HTML navigations', () => {
    const sw = fs.readFileSync('public/sw.js', 'utf8');
    expect(sw).toContain("pathname.startsWith('/api/')");
    expect(sw).toContain(".endsWith('.json.gz')");
    expect(sw).toContain("request.mode === 'navigate'");
  });
});

// src/lib/settings/__tests__/modules.test.ts
import { describe, it, expect } from 'vitest';
import { GOAL_PRESETS } from '@/lib/settings/modules';

describe('progressive disclosure goal presets', () => {
  it('keeps General Fitness calm by default while enabling powerlifting and hypertrophy modules accurately', () => {
    expect(GOAL_PRESETS.general.modules.progression).toBe(false);
    expect(GOAL_PRESETS.general.modules.intensifiers).toBe(false);
    expect(GOAL_PRESETS.hypertrophy.modules.unilateral).toBe(true);
    expect(GOAL_PRESETS.powerlifting.modules.equipmentMath).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run src/app/__tests__/service-worker.test.ts src/lib/settings/__tests__/modules.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `public/sw.js`, `manifest.ts`, `layout.tsx`, `AppShell`, `VisualViewportSync`, `UndoToast`, `modules.ts`, and `OnboardingGate`**

`AppShell` mounts immediately from Dexie with **zero network boot gate** (sync kicks off asynchronously via `useEffect`). Include iOS non-standalone Safari tab gentle "Add to Home Screen for 7-day storage protection" banner in `PwaRegister`. Mobile `BottomNav` has 4 tabs (`Home`, `Routines` | center `+` Quick Start FAB | `Stats`, `Exercises`) and hides cleanly on `/workout` or `html.keyboard-open`.

- [ ] **Step 4: Run full test suite & Next.js production build, then commit**

Run: `npx vitest run; npm run build`
Expected: All tests PASS and `next build` exits 0.
Commit: `feat(shell): add vanilla SW, Liquid Glass AppShell, VisualViewportSync, and Goal Module onboarding`
