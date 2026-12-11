# openLift Plan 04 — Multi-App Importers, WebDAV/FIT Exports, Settings & openSuite (`openCalory`) Bridge

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver zero-lock-in data portability (pure-client importers for Hevy, Strong, FitNotes CSV & binary `.fitnotes` SQLite, `openGym`, and `GymMane`; RFC-4180 CSV, Garmin `.fit`, and client-direct WebDAV daily backup), complete the `/settings` experience, and ship all 3 tiers of the **`openSuite` (`openCalory` ↔ `openLift`) Bridge** alongside the exact non-breaking companion PR specification for `openCalory`.

**Architecture:** All importers run 100% client-side through a unified `ImportPreview` pipeline (with interactive exercise-mapping confirmation and remembered mappings) before touching Dexie. The cross-domain REST bridge proxies strictly server-to-server using env vars (`OPENCALORY_URL`, `OPENCALORY_BRIDGE_KEY`) with strict SSRF guards (`OPENCALORY_ALLOW_PRIVATE_URL=1` opt-in for Docker LAN), while Local-Only users get instant `openCalory` v2-compatible JSON/CSV handoff.

**Tech Stack:** TypeScript `^5`, Next.js `16.4.6` App Router API routes, `zod`, `dexie`, `vitest`, pure-TS SQLite3 B-tree binary reader + pure-TS Garmin FIT binary encoder (zero native/WASM deps).

**Spec:** `docs/superpowers/specs/2026-12-11-openlift-design.md`

## Global Constraints

- Importers MUST preview matched/unmatched counts and let users map exercises before writing a single record; unmatched exercises become `customExercises` and duplicate workouts on the same day/timestamp are deduplicated safely.
- CSV exports MUST be RFC-4180 compliant and neutralize spreadsheet formula injection (prefixing leading `=`, `+`, `-`, `@` with `'`).
- `openSuite` Tier 2 secrets (`OPENCALORY_BRIDGE_KEY`) live STRICTLY in server env vars—NEVER stored in client IndexedDB or returned to browser JS.
- SSRF guard: `OPENCALORY_URL` MUST reject non-HTTPS and RFC-1918/loopback/link-local/metadata IP ranges unless `OPENCALORY_ALLOW_PRIVATE_URL=1`.
- WebDAV backup MUST run client-direct from the browser (`GET/PUT/DELETE/MKCOL`), storing credentials in device-only `localStorage` (never synced to Turso) so it works identically in Local-Only Mode.
- Tier 3 handoff JSON (`opensuite-weight-handoff.json`) MUST pass `openCalory` v0.3.2's `OpenCaloryBackupSchema` (`version: 2`, `source: 'manual'` default) unmodified.

## Review Focus

1. **SSRF & credential leakage in Tier 2 `openSuite` Bridge**: pointing `OPENCALORY_URL` at `http://169.254.169.254` or `http://127.0.0.1` without `OPENCALORY_ALLOW_PRIVATE_URL=1` must reject with `400`, and `/api/suite/status` must never leak `OPENCALORY_BRIDGE_KEY` (pinned in Task 4).
2. **CSV formula injection & localized comma/decimal exports**: exercise notes starting with `=cmd|' /C calc'!A0` must be safely escaped in CSV export, and Hevy/Strong CSVs with quoted commas or lb units must import accurately into canonical `kg` (pinned in Task 2 & Task 3).
3. **Corrupt or unsupported binary `.fitnotes` SQLite file**: feeding a non-SQLite file or truncated header to `readSqliteTables` must throw a typed descriptive error rather than looping infinitely or crashing the tab (pinned in Task 1).
4. **Tier 3 `openCalory` v0.3.2 Merge safety**: importing `opensuite-weight-handoff.json` into `openCalory` v0.3.2 via `merge` must preserve all existing `foodLogs` and pass `WeightLogEntrySchema` (`source: 'manual'`) without error (pinned in Task 4).
5. **WebDAV credential isolation**: configuring WebDAV backup must never write the WebDAV password into Dexie `userSettings` or include it in `exportBackupJson()` or `/api/db/sync` payloads (pinned in Task 3).

---

## File Structure

- Importers: `src/lib/import/sqlite-reader.ts`, `src/lib/import/types.ts`, `src/lib/import/exercise-matcher.ts`, `src/lib/import/hevy.ts`, `src/lib/import/strong.ts`, `src/lib/import/fitnotes.ts`, `src/lib/import/opengym.ts`, `src/lib/import/gymmane.ts`, `src/lib/import/commit-import.ts`
- Exporters & WebDAV: `src/lib/export/csv-export.ts`, `src/lib/export/fit-export.ts`, `src/lib/backup/webdav.ts`
- openSuite Bridge: `src/lib/suite/url-guard.ts`, `src/lib/suite/handoff.ts`, `src/app/api/suite/status/route.ts`, `src/app/api/suite/sync/route.ts`, `docs/opensuite-opencalory-pr.md`
- Settings & Import UI: `src/app/settings/page.tsx`, `src/components/settings/{modules-panel,sync-panel,suite-bridge-panel,offline-art-panel,webdav-panel,import-wizard-sheet,backup-panel}.tsx`

---

### Task 1: Pure-TS SQLite3 B-Tree Binary Reader (for FitNotes `.fitnotes`/`.db` Import)

**Files:**
- Create: `src/lib/import/sqlite-reader.ts`
- Test: `src/lib/import/__tests__/sqlite-reader.test.ts`

**Interfaces:**
- Produces (`src/lib/import/sqlite-reader.ts`):
  - `readSqliteTables(bytes: Uint8Array): Record<string, Array<Record<string, string | number | null>>>`

- [ ] **Step 1: Write failing tests using a real SQLite binary buffer (created via `@libsql/client` or test fixture) and malformed bytes (Review Focus #3)**

```ts
// src/lib/import/__tests__/sqlite-reader.test.ts
import { describe, it, expect } from 'vitest';
import { readSqliteTables } from '@/lib/import/sqlite-reader';

describe('pure-TS SQLite3 B-tree reader', () => {
  it('rejects non-SQLite or truncated buffers cleanly (Review Focus #3)', () => {
    expect(() => readSqliteTables(new Uint8Array([1, 2, 3, 4]))).toThrow(/sqlite/i);
    expect(() => readSqliteTables(new TextEncoder().encode('not a database file at all'))).toThrow(/sqlite/i);
  });

  it('parses sqlite_master schema and leaf/interior table B-tree pages from a valid SQLite file', async () => {
    const { createClient } = await import('@libsql/client');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const tmp = path.join(os.tmpdir(), `fitnotes-test-${Date.now()}.db`);
    const c = createClient({ url: `file:${tmp}` });
    await c.executeMultiple('CREATE TABLE exercise (_id INTEGER PRIMARY KEY, name TEXT); INSERT INTO exercise VALUES (1, "Barbell Bench Press");');
    c.close();
    const tables = readSqliteTables(new Uint8Array(fs.readFileSync(tmp)));
    fs.unlinkSync(tmp);
    expect(tables.exercise).toEqual([{ _id: 1, name: 'Barbell Bench Press' }]);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/import/__tests__/sqlite-reader.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/import/sqlite-reader.ts`**

Port `GymMane/lib/services/sqlite_reader.dart` (~260 LOC): validate 16-byte `"SQLite format 3\0"` magic header, read page size, decode varints, traverse `0x05` interior & `0x0D` leaf table B-tree pages (including overflow payloads), parse `CREATE TABLE` column names from `sqlite_master`, and return typed row maps.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/import/__tests__/sqlite-reader.test.ts`
Expected: PASS.
Commit: `feat(import): add pure-TS SQLite3 B-tree binary reader for offline FitNotes imports`

---

### Task 2: Multi-App Importers (Hevy, Strong, FitNotes, openGym, GymMane) & Interactive Commit Pipeline

**Files:**
- Create: `src/lib/import/types.ts`, `src/lib/import/exercise-matcher.ts`, `src/lib/import/hevy.ts`, `src/lib/import/strong.ts`, `src/lib/import/fitnotes.ts`, `src/lib/import/opengym.ts`, `src/lib/import/gymmane.ts`, `src/lib/import/commit-import.ts`
- Test: `src/lib/import/__tests__/importers.test.ts`

**Interfaces:**
- Consumes: `db`, `CatalogExercise`, `readSqliteTables`, `materializeTrainingDay`, `lbToKg`
- Produces:
  - `detectAndParseImport(input: { fileName: string; text?: string; bytes?: Uint8Array }, catalog: CatalogExercise[]): ImportPreview`
  - `commitImportPreview(preview: ImportPreview, userMappings: Record<string, string | 'custom'>): Promise<{ importedWorkouts: number; skippedDuplicates: number; createdCustomExercises: number }>`

- [ ] **Step 1: Write failing tests for Hevy CSV/paste (lb->kg, quoted commas, W/D/F), Strong CSV, FitNotes CSV, openGym JSON, GymMane JSON, and dedup (Review Focus #2)**

```ts
// src/lib/import/__tests__/importers.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { db } from '@/lib/db/openlift-db';
import { detectAndParseImport, commitImportPreview } from '@/lib/import/commit-import';

describe('multi-app workout importers', () => {
  beforeEach(async () => { await db.delete(); await db.open(); });

  it('parses Hevy CSV with quoted commas, warmup/drop types, and lb->kg conversion (Review Focus #2)', () => {
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_km,duration_seconds,rpe',
      '"Push, Heavy",10 Dec 2026 09:00,10 Dec 2026 10:00,"Felt strong","Bench Press (Barbell)",,"Pause, 1s",0,warmup,135,5,,,',
      '"Push, Heavy",10 Dec 2026 09:00,10 Dec 2026 10:00,"Felt strong","Bench Press (Barbell)",,"Pause, 1s",1,normal,225,5,,,8.5',
    ].join('\n');
    const preview = detectAndParseImport({ fileName: 'hevy.csv', text: csv }, [{ id: 'barbell-bench-press', name: 'Barbell Bench Press', aliases: ['Bench Press (Barbell)'] }] as any);
    expect(preview.format).toBe('hevy-csv');
    expect(preview.workouts).toHaveLength(1);
    expect(preview.workouts[0].exercises[0].sets[0].phase).toBe('warmup');
    expect(preview.workouts[0].exercises[0].sets[1].weightKg).toBeCloseTo(102.06, 1);
    expect(preview.workouts[0].exercises[0].sets[1].rir).toBeCloseTo(1.5, 1);
  });

  it('deduplicates re-imported sessions cleanly on commit', async () => {
    const csv = 'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe\n"Pull",10 Dec 2026 09:00,10 Dec 2026 09:45,,"Barbell Row",,,0,normal,70,8,,,8';
    const preview = detectAndParseImport({ fileName: 'hevy.csv', text: csv }, [{ id: 'barbell-row', name: 'Barbell Row', aliases: [] }] as any);
    const first = await commitImportPreview(preview, {});
    const second = await commitImportPreview(preview, {});
    expect(first.importedWorkouts).toBe(1);
    expect(second.importedWorkouts).toBe(0);
    expect(second.skippedDuplicates).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/import/__tests__/importers.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement all parsers, `exercise-matcher.ts` (using `gymManeId`/`openGymId`/alias exact + fuzzy normalization), and `commit-import.ts`**

Persist user exercise-mapping choices locally so repeat imports remember them; call `materializeTrainingDay` for every affected date after commit.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/import/__tests__/importers.test.ts`
Expected: PASS.
Commit: `feat(import): add Hevy, Strong, FitNotes, openGym, and GymMane importers with mapping preview`

---

### Task 3: RFC-4180 CSV Export, Garmin `.fit` Encoder & Client-Direct WebDAV Backup

**Files:**
- Create: `src/lib/export/csv-export.ts`, `src/lib/export/fit-export.ts`, `src/lib/backup/webdav.ts`
- Test: `src/lib/export/__tests__/export-webdav.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/export/csv-export.ts`: `exportWorkoutsCsv(sessions, unit): string`, `exportWeighInsCsv(weightLogs): string` (matches `openCalory`'s exact `date,recordedAt,id,weightKg,weightLb,source,note` columns!)
  - `src/lib/export/fit-export.ts`: `encodeWorkoutFit(session: WorkoutSession): Uint8Array` (CRC-16/ARC binary FIT file)
  - `src/lib/backup/webdav.ts`: `saveWebdavConfigLocal(cfg)`, `loadWebdavConfigLocal()`, `testWebdavConnection(cfg)`, `runWebdavBackup(cfg)`, `maybeRunDailyWebdavBackup()`

- [ ] **Step 1: Write failing tests for CSV formula-injection neutralization (Review Focus #2), FIT header/CRC validity, and WebDAV secret isolation (Review Focus #5)**

```ts
// src/lib/export/__tests__/export-webdav.test.ts
import { describe, it, expect } from 'vitest';
import { exportWorkoutsCsv, exportWeighInsCsv } from '@/lib/export/csv-export';
import { encodeWorkoutFit } from '@/lib/export/fit-export';
import { saveWebdavConfigLocal } from '@/lib/backup/webdav';
import { exportBackupJson } from '@/lib/db/backup';

describe('CSV export, Garmin FIT & WebDAV backup', () => {
  it('neutralizes CSV formula injection in notes and matches openCalory weigh-in headers (Review Focus #2)', () => {
    const csv = exportWorkoutsCsv([{ id: 'w1', date: '2026-12-11', name: '=SUM(A1)', exercises: [{ exerciseId: 'squat', nameSnapshot: 'Squat', sets: [{ phase: 'work', type: 'normal', done: true, weightKg: 100, reps: 5, note: '+1+1' }] }] }] as any, 'kg');
    expect(csv).toContain("'=SUM(A1)");
    expect(csv).toContain("'+1+1");
    const wCsv = exportWeighInsCsv([]);
    expect(wCsv.split('\n')[0]).toContain('date,recordedAt,id,weightKg,weightLb,source,note');
  });

  it('produces a valid .FIT header and never leaks WebDAV credentials into backup JSON (Review Focus #5)', async () => {
    const fit = encodeWorkoutFit({ id: 'w1', date: '2026-12-11', startedAt: 1700000000000, finishedAt: 1700003600000, durationSec: 3600, name: 'Test', exercises: [] } as any);
    expect(new TextDecoder().decode(fit.slice(8, 12))).toBe('.FIT');
    saveWebdavConfigLocal({ url: 'https://dav.example.com/openlift/', username: 'u', password: 'SUPER_SECRET_PASSWORD', enabled: true });
    const backup = await exportBackupJson();
    expect(backup).not.toContain('SUPER_SECRET_PASSWORD');
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/export/__tests__/export-webdav.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `csv-export.ts`, `fit-export.ts` (ported from `openGym/frontend/src/lib/fit-export.js`), and `webdav.ts`**

Keep WebDAV config exclusively in `localStorage['openlift_webdav_v1']` (never in Dexie `userSettings`). Retain 14 dated backups + `openlift-backups.json` using only `GET/PUT/DELETE/MKCOL`.

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/export/__tests__/export-webdav.test.ts`
Expected: PASS.
Commit: `feat(export): add formula-safe CSV export, Garmin FIT encoder, and client-direct WebDAV backup`

---

### Task 4: The `openSuite` (`openCalory` ↔ `openLift`) Bridge & Companion PR Spec

**Files:**
- Create: `src/lib/suite/url-guard.ts`, `src/lib/suite/handoff.ts`, `src/app/api/suite/status/route.ts`, `src/app/api/suite/sync/route.ts`, `docs/opensuite-opencalory-pr.md`
- Test: `src/lib/suite/__tests__/opensuite-bridge.test.ts`

**Interfaces:**
- Consumes: `db`, `server-db.ts`, `WeightLogEntry`, `TrainingDaySummary`, `requireSyncAuth`
- Produces:
  - `src/lib/suite/url-guard.ts`: `validatePeerUrl(rawUrl: string, allowPrivate?: boolean): { ok: true; url: URL } | { ok: false; reason: string }`
  - `src/lib/suite/handoff.ts`: `importOpenCaloryWeights(rawJsonOrCsv: string): Promise<{ imported: number; updated: number }>`, `exportOpenCaloryWeightHandoff(weightLogs: WeightLogEntry[], allowOpenLiftSource?: boolean): string`, `buildWeightDeepLink(openCaloryOrigin: string, entry: { weightKg: number; date: string }): string`
  - API Routes:
    - `GET /api/suite/status` -> `{ configured: boolean; mode: 'shared-db' | 'rest-bridge' | 'file-only'; peerHost?: string }` (NEVER exposes `OPENCALORY_BRIDGE_KEY`)
    - `POST /api/suite/sync` -> server-to-server delta sync with `openCalory` (tries `/api/suite/bridge`, falls back cleanly to `openCalory` v0.3.2 `/api/weight/latest?includeImported=1` + `/api/weight/import`)

- [ ] **Step 1: Write failing tests covering Review Focus #1 (SSRF & secret redaction) and #4 (Tier 3 `openCalory` v0.3.2 Merge compatibility)**

```ts
// src/lib/suite/__tests__/opensuite-bridge.test.ts
import { describe, it, expect } from 'vitest';
import { validatePeerUrl } from '@/lib/suite/url-guard';
import { exportOpenCaloryWeightHandoff } from '@/lib/suite/handoff';

describe('openSuite bridge security & openCalory v0.3.2 compatibility', () => {
  it('blocks private/loopback/metadata SSRF targets unless explicitly allowed (Review Focus #1)', () => {
    expect(validatePeerUrl('http://169.254.169.254/latest/meta-data', false).ok).toBe(false);
    expect(validatePeerUrl('http://127.0.0.1:3000', false).ok).toBe(false);
    expect(validatePeerUrl('http://opencalory:3000', false).ok).toBe(false);
    expect(validatePeerUrl('http://opencalory:3000', true).ok).toBe(true);
    expect(validatePeerUrl('https://opencalory.example.com', false).ok).toBe(true);
  });

  it('emits an exact openCalory v2 backup envelope with source=manual for v0.3.2 merge safety (Review Focus #4)', () => {
    const raw = exportOpenCaloryWeightHandoff([{
      id: 'w_1', date: '2026-12-11', weightKg: 78.2, source: 'openlift',
      recordedAt: '2026-12-11T07:00:00.000Z', createdAt: 1000, updatedAt: 1000,
    }]);
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(2);
    expect(parsed.tables.foodLogs).toEqual([]);
    expect(parsed.tables.weightLogs[0].source).toBe('manual');
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/lib/suite/__tests__/opensuite-bridge.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `url-guard.ts`, `handoff.ts`, `/api/suite/{status,sync}/route.ts`, and write `docs/opensuite-opencalory-pr.md`**

In `docs/opensuite-opencalory-pr.md`, document the exact, copy-paste-ready non-breaking MIT companion PR for `openCalory` (exact `WeightLogEntry.source` union update, `training_days` DDL, `server_metadata` capability flag, `/api/suite/bridge`, `/?suiteImport=weight` prefill, and subtle training-day Diary badge + optional training-day macro preset toggle).

- [ ] **Step 4: Run test to verify pass and commit**

Run: `npx vitest run src/lib/suite/__tests__/opensuite-bridge.test.ts`
Expected: PASS.
Commit: `feat(suite): implement 3-tier openSuite bridge with SSRF guard and openCalory companion PR spec`

---

### Task 5: Complete `/settings` Page & End-to-End Verification

**Files:**
- Create: `src/app/settings/page.tsx`, `src/components/settings/{modules-panel,sync-panel,suite-bridge-panel,offline-art-panel,webdav-panel,import-wizard-sheet,backup-panel}.tsx`
- Test: `src/app/__tests__/settings-integration.test.tsx`

**Interfaces:**
- Consumes: `GOAL_PRESETS`, `applyGoalPreset`, `GymProfileSheet`, `syncWithServer`, `isLocalOnlyMode`, `setLocalOnlyMode`, `downloadFullArtPack`, `detectAndParseImport`, `commitImportPreview`, `exportBackupJson`, `importBackupJson`, `exportWorkoutsCsv`, `exportOpenCaloryWeightHandoff`, `importOpenCaloryWeights`, `runWebdavBackup`, `/api/suite/{status,sync}`, `/api/push/status`
- Produces: Complete `/settings` route organized cleanly into focused Liquid Glass cards (Modules & Goal Presets, Gym Profiles, Units & Audio/Wake Lock, Sync & Local-Only Mode, **openSuite Link (`openCalory`)**, Offline Art Pack, WebDAV Auto-Backup, and Import/Export Wizard).

- [ ] **Step 1: Write failing integration test for `/settings` panels**

Assert that toggling a Module updates `userSettings.modules` immediately in Dexie, switching Local-Only Mode disables sync requests, and the openSuite panel displays status without exposing any secret field.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run src/app/__tests__/settings-integration.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `/settings` and its focused panel components (`<=350 LOC` each)**

Keep Web Push rest timer toggle strictly hidden when `/api/push/status` returns `{ supported: false }`.

- [ ] **Step 4: Run full project verification suite (Vitest + TypeScript + ESLint + Next.js build) and commit**

Run: `npx vitest run; npx tsc --noEmit; npm run lint; npm run build`
Expected: 0 errors, all unit/property/integration/guardrail tests PASS, clean production Next.js build.
Commit: `feat(settings): complete Settings UI, import wizard, WebDAV, and openSuite bridge controls`
