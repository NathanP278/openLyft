# Shared Turso DB, Boot Sync Gate, Seamless openSuite & Multi-Step Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make openLyft share a single Turso database cleanly with unpatched openCalory deployments, add an openCalory-parity boot sync/passphrase/Local-Only gate, make openSuite Tier 1 & Tier 2 sync seamless and automatic, and replace the single-card onboarding gate with a sync-gated 4-step `<dialog>` onboarding wizard plus `.env.example`.

**Architecture:** Isolate openLyft's 9 private tables' tombstones in a new `ol_tombstones` SQL table while leaving shared `weightLogs` tombstones in `tombstones`; hydrate server `LOCAL_ONLY` via `RuntimeConfigProvider` + `useSyncExternalStore`; gate initial viewport reveal behind a one-shot `AppBootGate` checking `/api/auth/sync-session`; run automatic background cloud + openSuite bridge sync in `AppShell`; and gate the 4-step native `<dialog>` `OnboardingWizard` on `initialSyncDone`.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5, Tailwind CSS v4, Dexie v4, `@libsql/client`, Zod v4, `motion/react`, Vitest 5 + Testing Library + `fake-indexeddb`.

**Spec:** `docs/superpowers/specs/2026-12-12-shared-turso-boot-onboarding-opensuite-design.md`

## Global Constraints

- **Zero edits to `openCalory`:** Shared Turso compatibility must work against existing unpatched openCalory deployments (`SyncTableNameSchema` strictly allows `['foodLogs', 'foodsCache', 'customRecipes', 'userGoals', 'weightLogs', 'pinnedFoods']`; `WeightLogEntrySchema` strictly allows `source: z.enum(['manual', 'apple_health'])`).
- **2-tier Liquid Glass CSS contract (`src/app/__tests__/glass-performance.test.ts`):** `src/app/globals.css` MUST remain `<= 450` lines (currently 439 lines — place all new boot-splash keyframes/rules in `src/app/boot-splash.css` imported from `src/app/layout.tsx`). Live `backdrop-filter` is allowed ONLY on `.surface-elevated-sheet` and `.surface-floating-bar`; `dialog.onboarding-dialog::backdrop` MUST NOT apply `backdrop-filter`.
- **Design tokens:** Use openLyft's exact CSS variables from `src/app/globals.css` (`--accent-cobalt`, `--accent-emerald`, `--accent-amber`, `--canvas-ambient`, `--surface-elevated`).
- **Native `<dialog>` semantics (Modern Web Guidance):** Open with `dialog.showModal()` (jsdom fallback: `dialog.setAttribute('open', '')` when `showModal` is unavailable). Do NOT add `role="dialog"`, `aria-modal`, or body `overflow: hidden` locks; scope flex display to `open:flex`; name via `aria-labelledby` pointing at a level-1 heading; intercept `cancel` for `Escape`.
- **Storage key continuity:** Preserve existing `openlyft_local_only_v1` key.
- **Test-environment safety:** `AppBootGate` and `OnboardingWizardGate` bypass auto-gating in Vitest/jsdom (`isTestEnvironment()`) unless explicitly opted in via `forceGate` / `forceAutoOpen`.

## Review Focus

1. **Malformed or out-of-range openCalory `user_goals` row during shared-DB sync:** `readOpenSuiteHints()` must never fail `GET`/`POST /api/db/sync` when `user_goals` contains malformed JSON, missing `profile`, or out-of-range `profile.weightKg` (`< 20`, `> 400`, `NaN`, or non-number); it returns `{ sharedOpenCalory: true }` with invalid fields omitted (and `undefined` when standalone). *(Pinned in Task 1)*
2. **Untouched legacy `suiteBridge` row vs. explicit user opt-out:** `ensureDefaultSettings()` must upgrade `{ enabled: false, syncWeight: false, pushTrainingDays: false, lastSyncedAt: null }` once to `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }`, while preserving any row where `lastSyncedAt !== null` or the user enabled the bridge and explicitly turned off `syncWeight` or `pushTrainingDays`. *(Pinned in Task 3)*
3. **Hanging network during boot auth check or initial cloud sync:** A stalled `GET /api/auth/sync-session` must abort after timeout and reveal the app in `"Offline · Local Mode"`, and a stalled initial `syncWithServer()` in `AppShell` must settle `initialSyncDone = true` via its safety timeout so neither splash nor onboarding ever deadlocks. *(Pinned in Task 4 & Task 5)*
4. **Local-Only → Standard transition inside Onboarding Step 1 for a passphrase-locked returning user:** Switching to Standard checks `/api/auth/sync-session`, reveals inline `SyncUnlockCard` inside Step 1 without remounting `AppBootGate`, and upon unlock + sync of returning data (`workouts > 0`, `routines > 0`, or `onboardingCompleted: true`) auto-closes without overwriting cloud `userSettings`. *(Pinned in Task 5)*
5. **Reopening Setup Wizard from Settings with customized modules and existing routines:** Keeping the same `goalPreset` preserves custom `modules` and `effortScale` on Save; Step 4 defaults to `"Keep my current routines"`; and clicking `"Skip for now"` or pressing `Escape` preserves existing `goalPreset`, `modules`, and `effortScale` while persisting Step 1 unit/Local-Only preferences. *(Pinned in Task 5)*

---

## File Map

| File | Action | Responsibility |
| :--- | :--- | :--- |
| `src/types/suite.ts` | Modify | Add `OpenSuiteHints` interface |
| `src/lib/db/server-db.ts` | Modify | Add `ol_tombstones` table + migration, route tombstones by ownership, export `detectSharedOpenCaloryDb()` & `readOpenSuiteHints()` |
| `src/app/api/db/sync/route.ts` | Modify | Attach `suiteHints` to `GET` & `POST (action: 'sync')` responses |
| `src/app/api/suite/status/route.ts` | Modify | Reuse `detectSharedOpenCaloryDb()` (`food_logs` OR `user_goals`) |
| `src/lib/db/cloud-sync.ts` | Modify | Delegate Local-Only helpers to `src/lib/config/local-only.ts`; export `setSyncAuthLocked`, `useSyncAuthLocked`, `getLastOpenSuiteHints`, `subscribeOpenSuiteHints`, `getLastCloudSyncedAt` |
| `src/lib/config/local-only.ts` | Create | Reactive `useSyncExternalStore` Local-Only store + server env hydration |
| `src/lib/config/local-only-client.ts` | Create | `disableLocalOnlyWithSessionCheck()` session probe + unlock/sync trigger |
| `src/components/config/runtime-config-provider.tsx` | Create | Client boundary hydrating `serverLocalOnly` from `RootLayout` |
| `src/lib/settings/modules.ts` | Modify | Default `suiteBridge` enabled + one-time untouched-legacy upgrade |
| `src/app/api/suite/sync/route.ts` | Modify | Deduplicated v0.3 fallback (1 GET + max 1 POST, `lastSyncedAt` filter, `recordedAt` recency) |
| `src/lib/suite/auto-sync.ts` | Create | Session-cached status + debounced/cooldown automatic Tier 2 sync orchestrator |
| `src/components/settings/suite-bridge-panel.tsx` | Modify | Subscribe to `useLocalOnlyConfig()`, Tier 1 live status + Sync Now, Tier 2 `lastSyncedAt` + auto badge |
| `src/components/stats/body-metrics-panel.tsx` | Modify | Trigger `maybeAutoSyncSuite('weight')` after saving a weigh-in |
| `src/lib/workout/session-lifecycle.ts` | Modify | Trigger `maybeAutoSyncSuite('workout')` after `finishActiveWorkout()` |
| `src/components/auth/sync-unlock-card.tsx` | Create | Reusable passphrase unlock form (`POST /api/auth/sync-session`) |
| `src/app/boot-splash.css` | Create | Boot splash keyframes & reduced-motion rules (keeps `globals.css <= 450 LOC`) |
| `src/components/shell/boot-splash-overlay.tsx` | Create | Liquid Glass Cobalt boot splash + inline locked passphrase / Local-Only card |
| `src/components/shell/app-boot-gate.tsx` | Create | One-shot boot gate checking `/api/auth/sync-session` with Local-Only & offline paths |
| `src/components/settings/sync-panel.tsx` | Modify | Use `useLocalOnlyConfig()`, `useSyncAuthLocked()`, `disableLocalOnlyWithSessionCheck()`, and `SyncUnlockCard` |
| `src/app/layout.tsx` | Modify | Import `./boot-splash.css`, wrap with `RuntimeConfigProvider` and `AppBootGate` |
| `.env.example` | Create | Document shared Turso DB, security, openSuite bridge, Web Push, and Docker vars |
| `src/lib/onboarding/onboarding.ts` | Create | `shouldAutoOpenOnboarding`, `hasReturningUserData`, draft storage, `openOnboardingWizard` pub-sub, `completeOnboarding`, `skipOnboarding` |
| `src/components/onboarding/onboarding-steps.tsx` | Create | Step 1–4 UI views (Welcome/Mode + inline unlock, Focus, Weekly Goal & Bodyweight, Starter Split & Summary) |
| `src/components/onboarding/onboarding-wizard.tsx` | Create | Native `<dialog>` 4-step modal shell with progress bar, Escape/Skip handling, draft persistence |
| `src/components/onboarding/onboarding-wizard-gate.tsx` | Create | Sync-gated auto-opener + Settings manual-trigger listener |
| `src/components/onboarding/onboarding-gate.tsx` | Delete | Replaced by `OnboardingWizardGate` |
| `src/components/shell/app-shell.tsx` | Modify | Track `initialSyncDone`, wire `maybeAutoSyncSuite`, render `OnboardingWizardGate` |
| `src/app/settings/page.tsx` | Modify | Add "Run Setup Wizard" action button calling `openOnboardingWizard()` |

---

### Task 1: Shared Turso DB Isolation (`ol_tombstones`), Shared Detection & `suiteHints`

**Files:**
- Modify: `src/types/suite.ts:33-37`
- Modify: `src/lib/db/server-db.ts:14-79, 127-136, 207-283, 307-447`
- Modify: `src/app/api/db/sync/route.ts:3-9, 60-67, 124-134`
- Modify: `src/app/api/suite/status/route.ts:8, 14-27`
- Modify: `src/lib/db/cloud-sync.ts:31-51, 384-431`
- Test: `src/lib/db/__tests__/server-sync.test.ts`

**Interfaces:**
- Consumes: `SYNC_TABLE_NAMES` from `src/lib/db/openlyft-db.ts`; existing Zod schemas in `src/lib/db/backup.ts`.
- Produces:
  - `OpenSuiteHints` in `src/types/suite.ts`: `{ sharedOpenCalory: boolean; weightUnit?: 'kg' | 'lb'; unitSystem?: 'metric' | 'imperial'; profileWeightKg?: number }`
  - `OPENLYFT_PRIVATE_TABLES` (readonly tuple of the 9 non-`weightLogs` sync tables), `detectSharedOpenCaloryDb(): Promise<boolean>`, `readOpenSuiteHints(): Promise<OpenSuiteHints | undefined>`, and `resetSchemaCacheForTests(): void` in `src/lib/db/server-db.ts`
  - `getLastOpenSuiteHints(): OpenSuiteHints | null`, `subscribeOpenSuiteHints(listener: () => void): () => void`, `setLastOpenSuiteHintsForTests(hints: OpenSuiteHints | null): void`, and `getLastCloudSyncedAt(): number | null` in `src/lib/db/cloud-sync.ts`

- [ ] **Step 1: Write failing tests in `src/lib/db/__tests__/server-sync.test.ts`**

Add tests inside the existing `describe('server-db tombstoned sync & openCalory shared-DB compatibility', ...)` suite:
1. Expect `'ol_tombstones'` in the `expectedTables` list.
2. `isolates openLyft-private tombstones into ol_tombstones while keeping only weightLogs tombstones in shared tombstones (openCalory Zod contract)`:
   - Define openCalory's exact `OpenCaloryTombstoneSchema` (`tableName: z.enum(['foodLogs', 'foodsCache', 'customRecipes', 'userGoals', 'weightLogs', 'pinnedFoods'])`) and `OpenCaloryWeightLogSchema` (`source: z.enum(['manual', 'apple_health'])`).
   - Seed an openCalory `foodLogs` tombstone directly in `tombstones`, then write/delete/merge/replace records across `workouts`, `routines`, `routineFolders`, `userSettings`, `trainingDays`, and `weightLogs` (with `source: 'openlyft'`).
   - Query `SELECT id, table_name, record_id, deleted_at FROM tombstones` directly (unfiltered, matching openCalory) and assert every row parses under `OpenCaloryTombstoneSchema`, that `foodLogs` survives both `merge` and `replace`, and that `ol_tombstones` holds all private-table tombstones while `readAllCentralTables().tables.tombstones` returns the union of `weightLogs` + private tombstones.
   - Query `SELECT data FROM weight_logs` and assert every row parses under `OpenCaloryWeightLogSchema`.
3. `migrates legacy openLyft-private rows out of shared tombstones into ol_tombstones during ensureServerSchema()`:
   - Insert legacy `workouts:w_legacy` directly into `tombstones` alongside `foodLogs:f_1` and `weightLogs:w_1`, call `resetSchemaCacheForTests()`, call `ensureServerSchema()`, and assert `workouts:w_legacy` is now in `ol_tombstones` and removed from `tombstones`, while `foodLogs:f_1` and `weightLogs:w_1` stay in `tombstones`.
4. `detects shared openCalory DB from user_goals alone and returns sanitized suiteHints on GET/POST /api/db/sync (Review Focus #1)`:
   - Create `user_goals (id TEXT PRIMARY KEY, updated_at INTEGER, data TEXT)` with NO `food_logs` table.
   - Insert `id = 'active'` with `{ weightUnit: 'lb', unitSystem: 'imperial', profile: { weightKg: 82.5 } }`.
   - Assert `await detectSharedOpenCaloryDb()` is `true`; assert both `syncGet()` and `syncPost` (`action: 'sync'`) return `suiteHints: { sharedOpenCalory: true, weightUnit: 'lb', unitSystem: 'imperial', profileWeightKg: 82.5 }`.
   - Update `user_goals` row to malformed JSON (`"{bad json"`) → assert `syncGet()` still returns HTTP `200` with `suiteHints: { sharedOpenCalory: true }`.
   - Update `user_goals` row to `{ weightUnit: 'stone', profile: { weightKg: 999 } }` → assert `syncGet()` returns HTTP `200` with `suiteHints: { sharedOpenCalory: true }` (invalid unit and out-of-range weight omitted).
   - Drop `user_goals` → assert `await readOpenSuiteHints()` returns `undefined`.

- [ ] **Step 2: Run the new tests to confirm they fail**

Run: `npx vitest run src/lib/db/__tests__/server-sync.test.ts`
Expected: FAIL — `ol_tombstones` missing, `detectSharedOpenCaloryDb`/`readOpenSuiteHints` not exported, private tombstones still written into `tombstones`.

- [ ] **Step 3: Add `OpenSuiteHints` to `src/types/suite.ts` and implement `ol_tombstones` + `detectSharedOpenCaloryDb` + `readOpenSuiteHints` in `src/lib/db/server-db.ts`**

- In `src/types/suite.ts`, export `OpenSuiteHints`.
- In `src/lib/db/server-db.ts`:
  - Export `OPENLYFT_PRIVATE_TABLES` (the 9 tables excluding `'weightLogs'`) and private helper `tombstoneSqlTable(table: CentralTableName): 'tombstones' | 'ol_tombstones'`.
  - Add `ol_tombstones` + `idx_ol_tombstones_table_record` + `idx_ol_tombstones_deleted_at` to `SCHEMA_SQL`.
  - Export `resetSchemaCacheForTests(): void` clearing `schemaReadyPromise = null` without closing the active client.
  - In `ensureServerSchema()`, after `client.executeMultiple(SCHEMA_SQL)`, execute the idempotent 2-statement migration batch moving any legacy rows in `tombstones` whose `table_name` is in `OPENLYFT_PRIVATE_TABLES` into `ol_tombstones` (`INSERT OR IGNORE`) and deleting them from `tombstones`.
  - Route `buildTombstoneUpsertStatement`, `fetchActiveTombstones`, `applyCentralMutation` (`clear`, `delete`, `put`), `readAllCentralTables` (query `tombstones WHERE deleted_at >= ? AND table_name = 'weightLogs'` AND `ol_tombstones WHERE deleted_at >= ? AND table_name IN (...)`), and `syncCentralTables` (`replace` & `merge`: clear only `DELETE FROM tombstones WHERE table_name = 'weightLogs'` and `DELETE FROM ol_tombstones`).
  - Export `detectSharedOpenCaloryDb(): Promise<boolean>` checking `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('food_logs', 'user_goals') LIMIT 1`.
  - Export `readOpenSuiteHints(): Promise<OpenSuiteHints | undefined>`: returns `undefined` if `!await detectSharedOpenCaloryDb()`; otherwise queries `SELECT data FROM user_goals WHERE id = 'active' LIMIT 1` inside `try/catch`, parses JSON safely, and picks valid `weightUnit` (`'kg' | 'lb'`), `unitSystem` (`'metric' | 'imperial'`), and `profile?.weightKg` (finite number in `[20, 400]`).

- [ ] **Step 4: Wire `suiteHints` into `src/app/api/db/sync/route.ts`, `src/lib/db/cloud-sync.ts`, and reuse `detectSharedOpenCaloryDb()` in `src/app/api/suite/status/route.ts`**

- `src/app/api/db/sync/route.ts`: call `await readOpenSuiteHints()` in `GET` and `POST (action: 'sync')` and include `...(suiteHints ? { suiteHints } : {})` in the JSON response.
- `src/app/api/suite/status/route.ts`: import `detectSharedOpenCaloryDb` from `@/lib/db/server-db` and remove the duplicated local function.
- `src/lib/db/cloud-sync.ts`: add `suiteHints?: OpenSuiteHints` to `SyncApiResponse`, capture `lastOpenSuiteHints` (notifying subscribers on update) and `lastCloudSyncedAt` on successful sync, and export `getLastOpenSuiteHints()`, `subscribeOpenSuiteHints()`, `setLastOpenSuiteHintsForTests()`, and `getLastCloudSyncedAt()`.

- [ ] **Step 5: Run tests and verify pass**

Run: `npx vitest run src/lib/db/__tests__/server-sync.test.ts src/lib/suite/__tests__/opensuite-bridge.test.ts`
Expected: PASS (all existing + new tests green).

- [ ] **Step 6: Commit**

```bash
git add src/types/suite.ts src/lib/db/server-db.ts src/app/api/db/sync/route.ts src/app/api/suite/status/route.ts src/lib/db/cloud-sync.ts src/lib/db/__tests__/server-sync.test.ts
git commit -m "feat(db): isolate openLyft tombstones in ol_tombstones and read openCalory suite hints"
```

---

### Task 2: Reactive Local-Only Store & Runtime Config Hydration

**Files:**
- Create: `src/lib/config/local-only.ts`
- Create: `src/lib/config/local-only-client.ts`
- Create: `src/components/config/runtime-config-provider.tsx`
- Modify: `src/lib/db/cloud-sync.ts:25-83`
- Modify: `src/app/layout.tsx:1-75`
- Test: `src/lib/config/__tests__/local-only.test.tsx`

**Interfaces:**
- Consumes: `syncWithServer`, `isSyncAuthLocked`, `subscribeSyncAuthLocked`, `setSyncAuthLocked` from `src/lib/db/cloud-sync.ts`.
- Produces:
  - `src/lib/config/local-only.ts`:
    - `LOCAL_ONLY_STORAGE_KEY = 'openlyft_local_only_v1'`
    - `isServerLocalOnlyEnv(): boolean`
    - `setServerLocalOnlyFlag(enabled: boolean): void`
    - `isServerLocalOnlyLocked(): boolean`
    - `getUserLocalOnlyPreference(): boolean`
    - `setUserLocalOnly(enabled: boolean): void`
    - `isLocalOnlyMode(): boolean`
    - `subscribeLocalOnly(listener: () => void): () => void`
    - `useLocalOnlyConfig(): { isLocalOnly: boolean; isLockedByServer: boolean; setLocalOnly: (enabled: boolean) => void }`
    - `resetLocalOnlyStateForTests(): void`
  - `src/lib/config/local-only-client.ts`:
    - `export interface DisableLocalOnlyResult { status: 'unlocked' | 'auth-locked' | 'offline'; synced?: boolean; }`
    - `export async function disableLocalOnlyWithSessionCheck(opts?: { awaitSync?: boolean }): Promise<DisableLocalOnlyResult>`
  - `src/components/config/runtime-config-provider.tsx`:
    - `export function RuntimeConfigProvider({ serverLocalOnly, children }: { serverLocalOnly: boolean; children: React.ReactNode }): React.ReactElement`
  - `src/lib/db/cloud-sync.ts`:
    - Export `setSyncAuthLocked(locked: boolean): void` and `useSyncAuthLocked(): boolean` (via `useSyncExternalStore`).

- [ ] **Step 1: Write failing tests in `src/lib/config/__tests__/local-only.test.tsx`**

Test:
1. `useLocalOnlyConfig()` updates reactively across sibling components when `setUserLocalOnly(true)` is called, writes `openlyft_local_only_v1 = '1'`, and reacts to cross-tab `StorageEvent` for `openlyft_local_only_v1`.
2. `RuntimeConfigProvider` with `serverLocalOnly={true}` forces `isLocalOnly: true` and `isLockedByServer: true`, and calling `setLocalOnly(false)` leaves `isLocalOnly: true` even when client `process.env.LOCAL_ONLY` is unset.
3. `disableLocalOnlyWithSessionCheck()`:
   - Clears `openlyft_local_only_v1`, fetches `GET /api/auth/sync-session`, sets `isSyncAuthLocked() === true` and returns `{ status: 'auth-locked' }` when `{ authRequired: true, authenticated: false }`.
   - Clears `isSyncAuthLocked()`, triggers `syncWithServer()`, and returns `{ status: 'unlocked', synced: true }` when `{ authRequired: false, authenticated: true }` with `{ awaitSync: true }`.
   - Returns `{ status: 'offline' }` without throwing when `fetch` rejects.
4. `useSyncAuthLocked()` re-renders immediately on `setSyncAuthLocked(true)` / `setSyncAuthLocked(false)`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/config/__tests__/local-only.test.tsx`
Expected: FAIL — modules do not exist yet.

- [ ] **Step 3: Implement `src/lib/config/local-only.ts`, `src/lib/config/local-only-client.ts`, and `src/components/config/runtime-config-provider.tsx`**

- In `src/lib/config/local-only.ts`:
  - Cache the 4 snapshot objects (`(isLocalOnly, isLockedByServer)`) in a module-level lookup so `useSyncExternalStore` always returns a referentially stable object when values are unchanged.
  - Subscribe to both the in-memory listener set and `window.addEventListener('storage', ...)` filtered to `event.key === LOCAL_ONLY_STORAGE_KEY || event.key === null`.
  - Ignore `setLocalOnly(false)` while `isServerLocalOnlyLocked()` is `true`.
- In `src/lib/config/local-only-client.ts`:
  - Call `setUserLocalOnly(false)`.
  - If `typeof navigator !== 'undefined' && navigator.onLine === false`, clear `setSyncAuthLocked(false)` and return `{ status: 'offline' }`.
  - Fetch `GET /api/auth/sync-session` with `{ cache: 'no-store' }` and a 3s `AbortController` timeout.
  - On `{ authRequired: true, authenticated: false }`, call `setSyncAuthLocked(true)` and return `{ status: 'auth-locked' }`.
  - On non-OK or network error, clear `setSyncAuthLocked(false)` and return `{ status: 'offline' }`.
  - Otherwise clear `setSyncAuthLocked(false)`: if `opts?.awaitSync`, await `syncWithServer()` in `try/catch` and return `{ status: 'unlocked', synced }`; else fire `void syncWithServer().catch(() => {})` and return `{ status: 'unlocked' }`.
- In `src/components/config/runtime-config-provider.tsx`:
  - Synchronously hydrate `setServerLocalOnlyFlag(serverLocalOnly)` when the flag differs, and keep synced in `useEffect`.

- [ ] **Step 4: Wire `src/lib/db/cloud-sync.ts` and `src/app/layout.tsx`**

- In `src/lib/db/cloud-sync.ts`:
  - Re-export `LOCAL_ONLY_STORAGE_KEY`, `isServerLocalOnlyEnv`, `isLocalOnlyMode` from `@/lib/config/local-only`, and delegate `setLocalOnlyMode` to `setUserLocalOnly`.
  - Export `setSyncAuthLocked` and add `useSyncAuthLocked()` backed by `useSyncExternalStore(subscribeSyncAuthLocked, isSyncAuthLocked, () => false)`.
- In `src/app/layout.tsx`:
  - Compute `const serverLocalOnly = isServerLocalOnlyEnv();` in `RootLayout` and wrap `<PwaRegister />`, `<VisualViewportSync />`, and `<AppShell>` inside `<RuntimeConfigProvider serverLocalOnly={serverLocalOnly}>`.

- [ ] **Step 5: Run tests to verify pass**

Run: `npx vitest run src/lib/config/__tests__/local-only.test.tsx src/lib/db/__tests__/server-sync.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/config/local-only.ts src/lib/config/local-only-client.ts src/components/config/runtime-config-provider.tsx src/lib/db/cloud-sync.ts src/app/layout.tsx src/lib/config/__tests__/local-only.test.tsx
git commit -m "feat(config): add reactive Local-Only store and RuntimeConfigProvider hydration"
```

---

### Task 3: Seamless openSuite Sync (Defaults, Tier 2 Deduplication, Auto-Sync & Reactive Settings)

**Files:**
- Modify: `src/lib/settings/modules.ts:110-150`
- Modify: `src/app/api/suite/sync/route.ts:13-24, 160-243`
- Create: `src/lib/suite/auto-sync.ts`
- Modify: `src/components/settings/suite-bridge-panel.tsx:1-291`
- Modify: `src/components/stats/body-metrics-panel.tsx:15-28`
- Modify: `src/lib/workout/session-lifecycle.ts:273-281`
- Test: `src/lib/settings/__tests__/modules.test.ts`
- Test: `src/lib/suite/__tests__/opensuite-bridge.test.ts`
- Create Test: `src/lib/suite/__tests__/auto-sync.test.ts`
- Test: `src/app/__tests__/settings-integration.test.tsx`

**Interfaces:**
- Consumes: `useLocalOnlyConfig`, `isLocalOnlyMode`, `subscribeLocalOnly` from `src/lib/config/local-only.ts`; `isSyncAuthLocked`, `subscribeSyncAuthLocked`, `syncWithServer`, `getLastCloudSyncedAt` from `src/lib/db/cloud-sync.ts`; `ensureDefaultSettings` from `src/lib/settings/modules.ts`.
- Produces:
  - `src/lib/suite/auto-sync.ts`:
    - `export type SuiteAutoSyncTrigger = 'boot' | 'focus' | 'online' | 'weight' | 'workout';`
    - `export interface SuiteBridgeSyncOutcome { ok: boolean; skipped?: boolean; mergedWeights: number; pushedWeights: number; pushedTrainingDays: number; syncedAt?: number; error?: string; }`
    - `export async function getSuiteStatus(forceRefresh?: boolean): Promise<SuiteBridgeStatus>`
    - `export function invalidateSuiteStatusCache(): void`
    - `export async function runSuiteBridgeSync(opts?: { force?: boolean }): Promise<SuiteBridgeSyncOutcome>`
    - `export function maybeAutoSyncSuite(trigger: SuiteAutoSyncTrigger): Promise<SuiteBridgeSyncOutcome | null>`
    - `export function resetSuiteAutoSyncForTests(): void`

- [ ] **Step 1: Write failing tests across `modules.test.ts`, `opensuite-bridge.test.ts`, `auto-sync.test.ts`, and `settings-integration.test.tsx`**

1. In `src/lib/settings/__tests__/modules.test.ts` (Review Focus #2):
   - Assert `createDefaultUserSettings().suiteBridge` equals `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }`.
   - Seed an untouched legacy row (`{ enabled: false, syncWeight: false, pushTrainingDays: false, lastSyncedAt: null }`) → `ensureDefaultSettings()` upgrades it once to `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }` and persists it.
   - Seed an explicit opt-out row (`{ enabled: true, syncWeight: false, pushTrainingDays: true, lastSyncedAt: null }`) and a previously synced row (`{ enabled: false, syncWeight: false, pushTrainingDays: false, lastSyncedAt: 1700000000000 }`) → `ensureDefaultSettings()` leaves both unchanged.
2. In `src/lib/suite/__tests__/opensuite-bridge.test.ts`:
   - In v0.3 fallback, when `localWeights` matches `pulled` by `id` OR same `date` with `Math.abs(weightKg - pulled.weightKg) < 0.01`, assert `POST /api/weight/import` is NOT called (`pushedWeights === 0`).
   - When `localWeights` has a same-date entry with older/equal `recordedAt` (`2026-12-11T06:00:00.000Z` vs pulled `2026-12-11T06:30:00.000Z`), assert `POST /api/weight/import` is NOT called (`pushedWeights === 0`).
   - When `lastSyncedAt` is provided and all local entries have `updatedAt <= lastSyncedAt`, assert `POST /api/weight/import` is NOT called (`pushedWeights === 0`).
   - When `localWeights` has multiple qualifying entries, assert at most **1** `POST /api/weight/import` is issued for the single newest entry (ordered by `Date.parse(recordedAt) || updatedAt`).
3. Create `src/lib/suite/__tests__/auto-sync.test.ts`:
   - `getSuiteStatus()` caches `GET /api/suite/status` and invalidates when `setUserLocalOnly` changes or `setSyncAuthLocked(false)` fires.
   - `maybeAutoSyncSuite('boot')` in `rest-bridge` mode calls `POST /api/suite/sync` (with `lastSyncedAt`), merges `pulledWeights` into Dexie via LWW, updates `userSettings.suiteBridge.lastSyncedAt`, and enforces the 60s cooldown on subsequent `'focus'` calls.
   - `maybeAutoSyncSuite('weight')` and `'workout'` debounce rapid calls (2s via fake timers) into a single `POST /api/suite/sync`.
   - `maybeAutoSyncSuite` is a no-op in `shared-db`, `file-only`, Local-Only, auth-locked, or when both `syncWeight` & `pushTrainingDays` are `false`.
4. In `src/app/__tests__/settings-integration.test.tsx`:
   - Assert toggling Local-Only ON immediately switches `SuiteBridgePanel` to `Tier 3 · Local File Handoff`, and toggling Local-Only OFF re-fetches `/api/suite/status` and restores `Tier 2 · REST Bridge (calory.example.com)`.
   - Assert `shared-db` mode renders live synced weigh-in & training-day counts and a **"Sync Now"** button wired to `syncWithServer()`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/settings/__tests__/modules.test.ts src/lib/suite/__tests__/opensuite-bridge.test.ts src/lib/suite/__tests__/auto-sync.test.ts src/app/__tests__/settings-integration.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Update `src/lib/settings/modules.ts` and `src/app/api/suite/sync/route.ts`**

- In `src/lib/settings/modules.ts`:
  - Set `createDefaultUserSettings().suiteBridge` to `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }`.
  - In `ensureDefaultSettings()`, upgrade untouched legacy rows matching `enabled === false && syncWeight === false && pushTrainingDays === false && lastSyncedAt == null` to `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }` (preserving `updatedAt: 0` if it was synthetic `0`, else setting `updatedAt: Date.now()`).
- In `src/app/api/suite/sync/route.ts`:
  - Add `lastSyncedAt?: number | null;` to `SuiteSyncRequestBody`.
  - In the v0.3 fallback block (`if (syncWeight)`):
    - Let `pulled = pulledWeights[0] ?? null`.
    - Filter `localWeights` to exclude entries where `pulled && (w.id === pulled.id || (w.date === pulled.date && Math.abs(w.weightKg - pulled.weightKg) < 0.01))`, and when `typeof body.lastSyncedAt === 'number' && Number.isFinite(body.lastSyncedAt) && body.lastSyncedAt > 0`, exclude entries with `w.updatedAt <= body.lastSyncedAt`.
    - Order remaining candidates descending by `Date.parse(w.recordedAt) || w.updatedAt`, select `[0]` (`newestLocal`).
    - Skip pushing if `newestLocal` and `pulled` exist AND `newestLocal.date <= pulled.date` AND `(Date.parse(newestLocal.recordedAt) || 0) <= (Date.parse(pulled.recordedAt) || 0)`.
    - Otherwise POST only `newestLocal` to `${peerOrigin}/api/weight/import`.

- [ ] **Step 4: Implement `src/lib/suite/auto-sync.ts`, wire weight/workout triggers, and upgrade `SuiteBridgePanel`**

- Create `src/lib/suite/auto-sync.ts`:
  - Register module-level listeners on `subscribeLocalOnly` and `subscribeSyncAuthLocked` (invalidating cached status on change/unlock).
  - Implement `getSuiteStatus`, `invalidateSuiteStatusCache`, `runSuiteBridgeSync` (in-flight coalescing, passes `lastSyncedAt`, LWW merges `pulledWeights`, persists `lastSyncedAt`), `maybeAutoSyncSuite` (60s cooldown for `'boot' | 'focus' | 'online'`; 2s debounce for `'weight' | 'workout'`), and `resetSuiteAutoSyncForTests`.
- Wire `void maybeAutoSyncSuite('weight')` at the end of `saveWeighIn()` in `src/components/stats/body-metrics-panel.tsx`, and `void maybeAutoSyncSuite('workout')` after `materializeTrainingDay(session.date)` in `src/lib/workout/session-lifecycle.ts`.
- Update `src/components/settings/suite-bridge-panel.tsx`:
  - Use `useLocalOnlyConfig()` and `useLiveQuery` for `weightLogs.count()` + `trainingDays.count()`.
  - Re-fetch `getSuiteStatus(true)` whenever `isLocalOnly` transitions to `false`.
  - In Tier 1 (`shared-db`): show shared openCalory DB badge, synced weigh-ins & training-days counts, last synced time (`getLastCloudSyncedAt()`), and a **"Sync Now"** button calling `syncWithServer()`.
  - In Tier 2 (`rest-bridge`): show peer host, `"Auto-sync active"` badge, formatted `lastSyncedAt`, `Sync bodyweight` & `Push training days` switches, and **"Sync openSuite Now"** calling `runSuiteBridgeSync({ force: true })`.

- [ ] **Step 5: Run tests to verify pass**

Run: `npx vitest run src/lib/settings/__tests__/modules.test.ts src/lib/suite/__tests__/opensuite-bridge.test.ts src/lib/suite/__tests__/auto-sync.test.ts src/app/__tests__/settings-integration.test.tsx src/lib/workout/__tests__/session-engine.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/settings/modules.ts src/app/api/suite/sync/route.ts src/lib/suite/auto-sync.ts src/components/settings/suite-bridge-panel.tsx src/components/stats/body-metrics-panel.tsx src/lib/workout/session-lifecycle.ts src/lib/settings/__tests__/modules.test.ts src/lib/suite/__tests__/opensuite-bridge.test.ts src/lib/suite/__tests__/auto-sync.test.ts src/app/__tests__/settings-integration.test.tsx
git commit -m "feat(suite): enable seamless automatic openSuite sync and reactive status panel"
```

---

### Task 4: Boot Loading Screen (`AppBootGate` + `BootSplashOverlay`), `SyncUnlockCard`, `SyncPanel` & `.env.example`

**Files:**
- Create: `src/components/auth/sync-unlock-card.tsx`
- Create: `src/app/boot-splash.css`
- Create: `src/components/shell/boot-splash-overlay.tsx`
- Create: `src/components/shell/app-boot-gate.tsx`
- Modify: `src/components/settings/sync-panel.tsx:1-147`
- Modify: `src/app/layout.tsx:1-75`
- Create: `.env.example`
- Create Test: `src/components/shell/__tests__/boot-gate.test.tsx`

**Interfaces:**
- Consumes: `useLocalOnlyConfig`, `isLocalOnlyMode`, `setUserLocalOnly` from `src/lib/config/local-only.ts`; `disableLocalOnlyWithSessionCheck` from `src/lib/config/local-only-client.ts`; `setSyncAuthLocked`, `useSyncAuthLocked`, `syncWithServer`, `SyncAuthError` from `src/lib/db/cloud-sync.ts`.
- Produces:
  - `src/components/auth/sync-unlock-card.tsx`:
    - `export interface SyncUnlockCardProps { onUnlocked: () => void | Promise<void>; compact?: boolean; }`
    - `export function SyncUnlockCard(props: SyncUnlockCardProps): React.ReactElement`
  - `src/components/shell/boot-splash-overlay.tsx`:
    - `export interface BootSplashOverlayProps { mode: 'checking' | 'locked' | 'confirmed' | 'exiting'; statusLabel: string; onUnlocked?: () => void; onContinueLocalOnly?: () => void; }`
    - `export function BootSplashOverlay(props: BootSplashOverlayProps): React.ReactElement`
  - `src/components/shell/app-boot-gate.tsx`:
    - `export interface AppBootGateProps { children: React.ReactNode; forceGate?: boolean; }`
    - `export function AppBootGate(props: AppBootGateProps): React.ReactElement`

- [ ] **Step 1: Write failing tests in `src/components/shell/__tests__/boot-gate.test.tsx`**

Test (with `forceGate={true}` and deterministic reduced-motion `matchMedia` mock where helpful):
1. Bypass in test env by default (`forceGate` omitted): mounts `{children}` immediately with no splash overlay.
2. When `isLocalOnlyMode()` is `true`: skips `GET /api/auth/sync-session`, shows `"Local-Only Mode"`, and reveals `{children}`.
3. When `GET /api/auth/sync-session` returns `{ authRequired: true, authenticated: false }`:
   - Holds in `'locked'` state showing `"Passphrase Required"` and does **not** mount `{children}`.
   - Submitting invalid passphrase shows inline error and remains locked.
   - Submitting valid passphrase (`POST /api/auth/sync-session` → 200) clears `isSyncAuthLocked()`, triggers `syncWithServer()`, and reveals `{children}` with `"Cloud Sync Verified"`.
4. Clicking **"Continue in Local-Only Mode"** on the locked boot gate calls `setUserLocalOnly(true)`, clears `isSyncAuthLocked()`, and reveals `{children}` without issuing `/api/db/sync`.
5. When `GET /api/auth/sync-session` hangs past the 3s abort timeout or rejects (Review Focus #3): aborts cleanly, displays `"Offline · Local Mode"`, and reveals `{children}`.
6. One-shot guarantee: once `'ready'`, toggling `setUserLocalOnly(false)` later does NOT re-mount the boot splash overlay.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/shell/__tests__/boot-gate.test.tsx`
Expected: FAIL — modules do not exist yet.

- [ ] **Step 3: Implement `SyncUnlockCard`, `boot-splash.css`, `BootSplashOverlay`, and `AppBootGate`**

- `src/components/auth/sync-unlock-card.tsx`:
  - Accessible password `<input type="password" aria-label="Sync access passphrase">` + submit button posting `{ passphrase }` to `/api/auth/sync-session`.
  - Inline error state on 401 or network error; clears passphrase and invokes `onUnlocked()` on 200 OK.
- `src/app/boot-splash.css`:
  - Define `@keyframes` and classes (`boot-splash-enter`, `boot-splash-exit`, `boot-page-reveal`, `boot-emblem-enter`, `boot-arc-sweep`, `boot-glass-sheen`, `boot-dot`, `boot-pulse-dot`, `boot-copy-enter`, `animate-check-pop`) with `@media (prefers-reduced-motion: reduce)` overrides.
  - Zero `backdrop-filter` declarations (rely on `.surface-elevated-sheet` class from `globals.css` so `glass-performance.test.ts` remains 100% green).
- `src/components/shell/boot-splash-overlay.tsx`:
  - Full-screen `fixed inset-0 z-[90] bg-background` overlay with ambient radial glow (`--canvas-ambient`), smoked-glass emblem (`w-24 h-24 rounded-[28px] surface-elevated-sheet`) with specular sheen and 240° calibrating SVG arc (`var(--accent-cobalt)` checking, `var(--accent-emerald)` confirmed, `var(--accent-amber)` locked), center indicator (3 pulsing dots / Check / Lock), `openLyft` wordmark, and glass status pill.
  - When `mode === 'locked'`, renders `boot-sync-gate-card` (`surface-elevated-sheet rounded-3xl`) containing `<SyncUnlockCard onUnlocked={...} />`, divider, and **"Continue in Local-Only Mode"** pill button with brief privacy note.
- `src/components/shell/app-boot-gate.tsx`:
  - One-shot phase machine (`'checking' | 'locked' | 'confirmed' | 'revealing' | 'ready'`).
  - Timings: `MIN_HOLD_MS = 560` (`100` reduced motion), `CONFIRM_MS = 240` (`60` reduced motion), `EXIT_MS = 440` (`130` reduced motion), `FETCH_TIMEOUT_MS = 3000`.
  - Uses `AbortController` + `setTimeout(..., FETCH_TIMEOUT_MS)` so hanging requests abort cleanly into `"Offline · Local Mode"`.
  - Mounts `{children}` only once `phase` leaves `'checking'` and `'locked'`.

- [ ] **Step 4: Update `src/components/settings/sync-panel.tsx`, `src/app/layout.tsx`, and create `.env.example`**

- `src/components/settings/sync-panel.tsx`:
  - Use `useLocalOnlyConfig()` and `useSyncAuthLocked()` (removing local `useState` copies).
  - Toggling Local-Only OFF invokes `disableLocalOnlyWithSessionCheck()`, immediately showing `<SyncUnlockCard compact onUnlocked={handleSyncNow} />` if passphrase-locked.
- `src/app/layout.tsx`:
  - Import `./boot-splash.css` alongside `./globals.css`.
  - Wrap `<AppShell>{children}</AppShell>` inside `<AppBootGate>`.
- `.env.example`:
  - Document all 5 groups from Part E of the spec (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `SYNC_ACCESS_KEY`, `OPENLYFT_PUBLIC_ORIGIN`, `LOCAL_ONLY`, `NEXT_PUBLIC_LOCAL_ONLY`, `OPENCALORY_URL`, `OPENCALORY_BRIDGE_KEY`, `OPENCALORY_ALLOW_PRIVATE_URL`, `OPENSUITE_WEIGHT_SOURCE_OPENLYFT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_ALLOWED_HOSTS`, `PORT`).

- [ ] **Step 5: Run tests (including glass-performance contract) and verify pass**

Run: `npx vitest run src/components/shell/__tests__/boot-gate.test.tsx src/app/__tests__/glass-performance.test.ts src/app/__tests__/settings-integration.test.tsx`
Expected: PASS (`globals.css <= 450 LOC` and all boot-gate & settings tests green).

- [ ] **Step 6: Commit**

```bash
git add src/components/auth/sync-unlock-card.tsx src/app/boot-splash.css src/components/shell/boot-splash-overlay.tsx src/components/shell/app-boot-gate.tsx src/components/settings/sync-panel.tsx src/app/layout.tsx .env.example src/components/shell/__tests__/boot-gate.test.tsx
git commit -m "feat(boot): add openCalory-parity boot sync gate, unlock card, and .env.example"
```

---

### Task 5: 4-Step Native `<dialog>` Onboarding Wizard, Sync-Gated `AppShell` & Settings Re-entry

**Files:**
- Create: `src/lib/onboarding/onboarding.ts`
- Create: `src/components/onboarding/onboarding-steps.tsx`
- Create: `src/components/onboarding/onboarding-wizard.tsx`
- Create: `src/components/onboarding/onboarding-wizard-gate.tsx`
- Delete: `src/components/onboarding/onboarding-gate.tsx`
- Modify: `src/components/shell/app-shell.tsx:1-204`
- Modify: `src/app/settings/page.tsx:1-104`
- Create Test: `src/components/onboarding/__tests__/onboarding-wizard.test.tsx`
- Modify Test: `src/components/shell/__tests__/shell.test.tsx:1-100`

**Interfaces:**
- Consumes: `useLocalOnlyConfig`, `isLocalOnlyMode`, `setUserLocalOnly` from `src/lib/config/local-only.ts`; `disableLocalOnlyWithSessionCheck` from `src/lib/config/local-only-client.ts`; `SyncUnlockCard` from `src/components/auth/sync-unlock-card.tsx`; `getLastOpenSuiteHints`, `subscribeOpenSuiteHints`, `isSyncAuthLocked`, `useSyncAuthLocked`, `syncWithServer` from `src/lib/db/cloud-sync.ts`; `GOAL_PRESETS`, `GOAL_PRESET_ORDER`, `ensureDefaultSettings`, `createDefaultUserSettings` from `src/lib/settings/modules.ts`; `STARTER_PROGRAMS`, `installStarterProgram` from `src/lib/routines/starters.ts`; `maybeAutoSyncSuite` from `src/lib/suite/auto-sync.ts`.
- Produces:
  - `src/lib/onboarding/onboarding.ts`:
    - `ONBOARDING_DISMISSED_KEY = 'openlyft_onboarding_dismissed_v1'`
    - `ONBOARDING_DRAFT_KEY = 'openlyft_onboarding_draft_v1'`
    - `OnboardingDraft` interface
    - `hasReturningUserData(dbInstance?: OpenLyftDB): Promise<boolean>`
    - `shouldAutoOpenOnboarding(dbInstance?: OpenLyftDB): Promise<boolean>`
    - `openOnboardingWizard(): void`
    - `subscribeOpenOnboardingWizard(listener: () => void): () => void`
    - `completeOnboarding(input: CompleteOnboardingInput): Promise<UserSettings>`
    - `skipOnboarding(input: { unitSystem: UnitSystem; weightUnit: WeightUnit }): Promise<UserSettings>`
  - `src/components/onboarding/onboarding-wizard-gate.tsx`:
    - `export interface OnboardingWizardGateProps { initialSyncDone: boolean; forceAutoOpen?: boolean; }`
    - `export function OnboardingWizardGate(props: OnboardingWizardGateProps): React.ReactElement | null`

- [ ] **Step 1: Write failing tests in `src/components/onboarding/__tests__/onboarding-wizard.test.tsx` and update `src/components/shell/__tests__/shell.test.tsx`**

In `src/components/onboarding/__tests__/onboarding-wizard.test.tsx`:
1. `shouldAutoOpenOnboarding(db)`:
   - Returns `true` on empty DB with no dismissal flag.
   - Returns `false` when `workouts` or `routines` has `>= 1` row (and auto-marks `onboardingCompleted: true` on `userSettings`).
   - Returns `false` when `openlyft_onboarding_dismissed_v1 === '1'`.
2. `OnboardingWizardGate` stays closed while `initialSyncDone={false}`, then opens once `initialSyncDone={true}` on a fresh DB (`forceAutoOpen={true}`).
3. Full 4-step walkthrough:
   - Step 1 prefills Imperial (`lb`) from `setLastOpenSuiteHintsForTests({ sharedOpenCalory: true, weightUnit: 'lb', unitSystem: 'imperial', profileWeightKg: 80 })`; user switches to Metric (`kg`) + Standard → Continue.
   - Step 2 selects `Strength / Powerlifting` → Continue.
   - Step 3 displays `"Prefilled from openCalory"` hint pill and prefilled bodyweight, user picks `5` days/week and enters `81.5` → Continue.
   - Step 4 selects `Full Body 3-Day`, clicks **"Start Lifting"** → asserts `db.userSettings` (`onboardingCompleted: true`, `goalPreset: 'powerlifting'`, `weeklyWorkoutGoal: 5`, `weightUnit: 'kg'`), `db.weightLogs` contains `81.5 kg`, and `db.routines` contains the installed starter routines.
4. Step 1 Local-Only → Standard transition for a passphrase-locked returning user (Review Focus #4):
   - Start in Local-Only Mode (`setUserLocalOnly(true)`). Click **Standard Mode** in Step 1.
   - Mock `GET /api/auth/sync-session` → `{ authRequired: true, authenticated: false }` → assert inline `SyncUnlockCard` renders inside Step 1.
   - Submit valid passphrase (`POST /api/auth/sync-session` → 200) and mock `syncWithServer` populating cloud `userSettings` (`goalPreset: 'hypertrophy'`, `onboardingCompleted: true`) + a cloud workout → assert wizard auto-closes without overwriting `goalPreset: 'hypertrophy'`.
5. Settings re-run safety (Review Focus #5):
   - Seed `userSettings` with `onboardingCompleted: true`, `goalPreset: 'powerlifting'`, customized `modules: { ...GOAL_PRESETS.powerlifting.modules, calisthenics: true }`, and 1 existing routine.
   - Trigger `openOnboardingWizard()` → assert Step 4 defaults to **"Keep my current routines"**, leave `powerlifting` selected, click **"Start Lifting"** → assert custom `modules.calisthenics === true` and existing routine are preserved.
   - Trigger `openOnboardingWizard()` again, switch Step 1 to Imperial (`lb`), then click **"Skip for now"** (and verify native `cancel`/Escape path too) → assert `weightUnit === 'lb'` persisted while `goalPreset === 'powerlifting'` and custom `modules.calisthenics === true` remain intact.
6. `AppShell` initial sync safety timeout (Review Focus #3):
   - Export `INITIAL_SYNC_TIMEOUT_MS` (or helper `awaitInitialSyncWithTimeout(syncFn, timeoutMs)`) and verify a never-resolving sync promise still settles after `timeoutMs` so `initialSyncDone` flips to `true`.

In `src/components/shell/__tests__/shell.test.tsx`:
- Update the onboarding test to render `<OnboardingWizardGate initialSyncDone forceAutoOpen />`, click **"Skip for now"**, and verify `saved?.onboardingCompleted === true` and `localStorage.getItem('openlyft_onboarding_dismissed_v1') === '1'`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/onboarding/__tests__/onboarding-wizard.test.tsx src/components/shell/__tests__/shell.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/onboarding/onboarding.ts`, `onboarding-steps.tsx`, `onboarding-wizard.tsx`, and `onboarding-wizard-gate.tsx`**

- `src/lib/onboarding/onboarding.ts`:
  - Implement draft storage (`openlyft_onboarding_draft_v1`), dismissal flag (`openlyft_onboarding_dismissed_v1`), `hasReturningUserData`, `shouldAutoOpenOnboarding`, `openOnboardingWizard` / `subscribeOpenOnboardingWizard`, `completeOnboarding` (preserving custom `modules` & `effortScale` on re-run when `goalPreset` is unchanged; writing `WeightLogEntry` only when valid & changed by `>= 0.01 kg`; calling `installStarterProgram` when chosen; triggering non-blocking `syncWithServer()` + `maybeAutoSyncSuite('weight')`), and `skipOnboarding` (persisting Step 1 units + `onboardingCompleted: true` without clobbering `goalPreset`/`modules`).
- `src/components/onboarding/onboarding-steps.tsx`:
  - Step 1: Metric (`kg · cm`) vs Imperial (`lb · ft·in`) + Standard Mode vs Local-Only Mode (or server-locked banner). Switching Local-Only → Standard runs `disableLocalOnlyWithSessionCheck({ awaitSync: true })`, renders inline `<SyncUnlockCard compact />` if `'auth-locked'`, and calls `onReturningUserSynced()` if `await hasReturningUserData()` is `true` after sync.
  - Step 2: 5 `GOAL_PRESETS` cards with module count pill and description.
  - Step 3: `2`–`7` days/week pill buttons + optional bodyweight numeric input in chosen unit with `"Prefilled from openCalory"` hint pill when sourced from `suiteHints.profileWeightKg`.
  - Step 4: `STARTER_PROGRAMS` cards (plainly noting selecting a program installs it as the active rotation) + `"Start blank — build my own"` (labeled `"Keep my current routines"` and default when `hasExistingRoutines` is `true`) + compact summary card.
- `src/components/onboarding/onboarding-wizard.tsx`:
  - Native `<dialog ref={dialogRef} aria-labelledby={titleId} className="onboarding-dialog open:flex flex-col surface-elevated-sheet rounded-3xl w-[min(36rem,calc(100vw-1.5rem))] max-h-[92dvh] m-auto p-0 overflow-hidden text-foreground">`.
  - No `role="dialog"`, no `aria-modal`, no body `overflow: hidden` mutation.
  - Calls `dialog.showModal()` when `open` (jsdom fallback `dialog.setAttribute('open', '')`); intercepts native `cancel` event (`e.preventDefault(); void handleSkip();`).
  - Header with 4-segment Cobalt progress bar (`Step X of 4`), `<h1 id={titleId}>`, and **"Skip for now"** button; `AnimatePresence` step transitions; sticky footer (`Back` / `Continue` / `Start Lifting`).
- `src/components/onboarding/onboarding-wizard-gate.tsx`:
  - Waits until `initialSyncDone === true`, runs `shouldAutoOpenOnboarding()` once (bypassed in `isTestEnvironment()` unless `forceAutoOpen`), and listens to `subscribeOpenOnboardingWizard()` for Settings re-entry (`isRerun={true}`).

- [ ] **Step 4: Update `src/components/shell/app-shell.tsx`, `src/app/settings/page.tsx`, and delete `src/components/onboarding/onboarding-gate.tsx`**

- `src/components/shell/app-shell.tsx`:
  - Export `awaitInitialSyncWithTimeout(syncFn, timeoutMs = 8000)` helper.
  - Track `initialSyncDone` state (immediately `true` in `isTestEnvironment()`, Local-Only, offline, or auth-locked; otherwise set `true` in `finally` after initial `awaitInitialSyncWithTimeout(syncWithServer)`), then kick off `void maybeAutoSyncSuite('boot')`.
  - Wire `void maybeAutoSyncSuite('focus' | 'online')` into existing focus/visibility/online handlers.
  - Replace `<OnboardingGate />` with `<OnboardingWizardGate initialSyncDone={initialSyncDone} />`.
- `src/app/settings/page.tsx`:
  - Add a **"Run Setup Wizard"** button calling `openOnboardingWizard()`.
- Delete `src/components/onboarding/onboarding-gate.tsx`.

- [ ] **Step 5: Run full test suite, linter, and production build**

Run: `npm test; if ($LASTEXITCODE -eq 0) { npm run lint }; if ($LASTEXITCODE -eq 0) { npm run build }`
Expected:
- All Vitest suites PASS (0 failures).
- ESLint PASS (0 errors).
- `next build` PASS (0 TypeScript or build errors).

- [ ] **Step 6: Commit**

```bash
git add src/lib/onboarding/onboarding.ts src/components/onboarding/onboarding-steps.tsx src/components/onboarding/onboarding-wizard.tsx src/components/onboarding/onboarding-wizard-gate.tsx src/components/shell/app-shell.tsx src/app/settings/page.tsx src/components/onboarding/__tests__/onboarding-wizard.test.tsx src/components/shell/__tests__/shell.test.tsx
git rm src/components/onboarding/onboarding-gate.tsx
git commit -m "feat(onboarding): replace single-card gate with sync-gated 4-step dialog wizard"
```

---

## Final Verification Checklist (After All Tasks Complete)

- [ ] `npm test` — every Vitest suite passes.
- [ ] `npm run lint` — clean lint pass.
- [ ] `npm run build` — clean production build.
- [ ] Live visual check at desktop (`1280×800`) and mobile (`390×844`) viewports verifying:
  - Boot splash checking animation → smooth reveal.
  - Locked `SYNC_ACCESS_KEY` boot screen with passphrase form + **"Continue in Local-Only Mode"** escape hatch.
  - 4-step `<dialog>` Onboarding Wizard across all 4 steps + backdrop + Settings **"Run Setup Wizard"** re-entry.
  - Settings `SyncPanel` & `SuiteBridgePanel` reactive Local-Only toggle and Tier 1/Tier 2 status displays.
