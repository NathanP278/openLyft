# Shared Turso DB, Boot Sync Gate, Seamless openSuite & Multi-Step Onboarding Design

**Date:** 2026-12-12
**Status:** Approved

---

## 1. Intent & Why

Users running both **openCalory** and **openLyft** should be able to point both apps at a **single Turso database** and have bodyweight, training days, and user preferences stay seamlessly in sync with zero schema or tombstone collisions.

At the same time, openLyft's first-launch and cloud-sync experience should match openCalory's architecture:
- A full-screen boot loading screen (`AppBootGate` + `BootSplashOverlay`) that checks Cloud Sync access before mounting the app, prompts for `SYNC_ACCESS_KEY` if locked, and offers **"Continue in Local-Only Mode"** right on the boot gate.
- A guided multi-step onboarding `<dialog>` wizard that waits for initial cloud sync to settle (so returning Turso users aren't prompted on a new device) and covers units, Standard vs. Local-Only Mode, training focus, weekly goal / bodyweight snapshot, and an optional starter split.
- Truly seamless **openSuite** synchronization across Tier 1 (Shared Turso DB) and Tier 2 (REST Bridge), fixing current sync gaps (tombstone collisions, manual-only REST bridge sync, disabled-by-default bridge flags, duplicate fallback weight pushes, and non-reactive Local-Only state in Settings).

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Zero-conflict shared Turso DB** compatible with existing, unpatched openCalory deployments.
- **Seamless openSuite sync** for both Tier 1 (Shared Turso DB) and Tier 2 (REST Bridge) with automatic background sync, live status, and deduplication.
- **openCalory-parity Boot Gate** with runtime `LOCAL_ONLY` hydration, `/api/auth/sync-session` check, inline passphrase unlock, and Local-Only escape hatch.
- **4-step `<dialog>` Onboarding Wizard** (matching openCalory's centered elevated glass modal presentation) gated behind `initialSyncDone`, with Settings re-entry ("Run Setup Wizard") and shared-DB auto-prefill.
- **`.env.example`** documenting shared Turso setup, `SYNC_ACCESS_KEY`, `LOCAL_ONLY`, openSuite bridge, and Web Push variables.

### Non-Goals
- Modifying the `openCalory` repository (all shared-DB compatibility must work with existing openCalory deployments out of the box).
- Blocking the boot splash screen on full database table downloads (only `/api/auth/sync-session` gates the boot splash; table sync runs in `AppShell` while gating only onboarding).
- Replacing openLyft's Liquid Glass Cobalt visual identity or adding openCalory nutrition/macro features into openLyft.

### Anti-Goals
- **Breaking an existing openCalory instance** sharing the same Turso DB (e.g., writing non-openCalory `table_name` values into openCalory's `tombstones` table or writing `source: 'openlyft'` into `weight_logs` without opt-in).
- **Prompting returning users with onboarding** on a new device before their Turso data finishes downloading.
- **Flashing dashboard UI behind a locked sync gate** when `SYNC_ACCESS_KEY` is configured.
- **Looping duplicate weigh-in pushes** to openCalory's `/api/weight/import` endpoint during automatic Tier 2 sync.

---

## 3. Constraints

- **Next.js App Router + React 19 + Tailwind CSS v4 + Dexie v4 + `@libsql/client` + `motion/react`**.
- **openCalory compatibility contract** (verified against `openCalory/src/lib/db/server-db.ts` and `backup.ts`):
  - openCalory's `SyncTableNameSchema` strictly allows `['foodLogs', 'foodsCache', 'customRecipes', 'userGoals', 'weightLogs', 'pinnedFoods']`.
  - openCalory's `getAllCentralTables()` queries `SELECT ... FROM tombstones WHERE deleted_at >= ?` with **no `table_name` filter** and parses every row with `SyncTombstoneSchema.parse`.
  - openCalory's `syncCentralTables()` executes an unfiltered `DELETE FROM tombstones` on merge/replace.
  - openCalory's `WeightLogEntrySchema` strictly allows `source: z.enum(['manual', 'apple_health'])`.
- **Tests & CI:** All existing Vitest suites must stay green (`AppBootGate` and `OnboardingWizardGate` bypass auto-opening in jsdom/test environments unless explicitly opted in via `forceGate` / `forceAutoOpen`).
- **Accessibility & Motion:** Native `<dialog>` with focus management, Escape handling, `prefers-reduced-motion` support, and existing `DESIGN.md` tokens/surfaces.

---

## 4. Approaches Considered & Picked

### Approach 1 — Exact openCalory Parity + Backward-Compatible Shared Turso *(Picked)*
- Isolate openLyft's 9 private tables' tombstones into a new `ol_tombstones` SQL table while keeping shared `weightLogs` tombstones in `tombstones`.
- Gate `BootSplashOverlay` on `/api/auth/sync-session` (with Local-Only and offline fast paths), reveal `AppShell` immediately, run initial `syncWithServer()` in `AppShell`, and hold `OnboardingWizardGate` until `initialSyncDone === true`.
- Make openSuite Tier 2 sync automatically in the background with deduplication and reactive `useLocalOnlyConfig()`.
- **Why picked:** Matches openCalory's fast local-first boot rhythm, requires zero changes to deployed openCalory instances, and keeps cold opens snappy even on slow/offline gym Wi-Fi.

### Approach 2 — Gate Boot Splash on Full DB Sync + Patch Both Repos *(Rejected)*
- Keep the boot splash up through the full `GET/POST /api/db/sync` round-trip and modify openCalory's `server-db.ts` to filter `tombstones`.
- **Why rejected:** Penalizes every cold launch on slow networks, diverges from openCalory's boot behavior, and breaks users who haven't simultaneously upgraded openCalory.

---

## 5. Detailed Design

### Part A — Shared Turso Database (`src/lib/db/server-db.ts`, `src/app/api/db/sync/route.ts`)

1. **Dedicated `ol_tombstones` Table + Self-Healing Migration**
   - Add to `SCHEMA_SQL`:
     ```sql
     CREATE TABLE IF NOT EXISTS ol_tombstones (
       id TEXT PRIMARY KEY,
       table_name TEXT NOT NULL,
       record_id TEXT NOT NULL,
       deleted_at INTEGER NOT NULL
     );
     CREATE INDEX IF NOT EXISTS idx_ol_tombstones_table_record ON ol_tombstones(table_name, record_id);
     CREATE INDEX IF NOT EXISTS idx_ol_tombstones_deleted_at ON ol_tombstones(deleted_at);
     ```
   - Split synced table tombstones by ownership:
     - **Shared table (`weightLogs`):** reads, upserts, and deletes tombstones in `tombstones` (`WHERE table_name = 'weightLogs'`).
     - **openLyft-private tables (the other 9 tables: `workouts`, `routines`, `routineFolders`, `customExercises`, `exerciseConfigs`, `gymProfiles`, `bodyMeasurements`, `userSettings`, `trainingDays`):** reads, upserts, and deletes tombstones strictly in `ol_tombstones`.
   - **Self-healing migration in `ensureServerSchema()`:** Once per schema initialization, move any legacy openLyft-private rows already sitting in `tombstones` into `ol_tombstones` and remove them from `tombstones`:
     ```sql
     INSERT OR IGNORE INTO ol_tombstones (id, table_name, record_id, deleted_at)
     SELECT id, table_name, record_id, deleted_at FROM tombstones
     WHERE table_name IN ('workouts','routines','routineFolders','customExercises','exerciseConfigs','gymProfiles','bodyMeasurements','userSettings','trainingDays');
     DELETE FROM tombstones
     WHERE table_name IN ('workouts','routines','routineFolders','customExercises','exerciseConfigs','gymProfiles','bodyMeasurements','userSettings','trainingDays');
     ```
   - **`applyCentralMutation` and `syncCentralTables` (`merge` & `replace`):**
     - `clear` / `delete` / `put` route tombstone operations to `tombstones` if `table === 'weightLogs'`, otherwise `ol_tombstones`.
     - `syncCentralTables` reads active tombstones from both `ol_tombstones` (9 private tables) and `tombstones` (`table_name = 'weightLogs'`), and when rewriting tombstones only deletes `WHERE table_name = 'weightLogs'` from `tombstones` and `DELETE FROM ol_tombstones` from `ol_tombstones` — never touching openCalory's tombstones (`foodLogs`, `foodsCache`, `customRecipes`, `userGoals`, `pinnedFoods`).

2. **Shared-DB Detection & Read-Only `suiteHints`**
   - Update `detectSharedOpenCaloryDb()` in `src/app/api/suite/status/route.ts` (and share a helper in `server-db.ts`) to detect openCalory when `sqlite_master` contains `food_logs` **or** `user_goals` (handles freshly initialized openCalory DBs before the first meal is logged).
   - Add a read-only `readOpenSuiteHints()` helper in `server-db.ts` (wrapped in `try/catch` so standalone DBs with no `user_goals` table simply return `undefined`):
     - Checks if `food_logs` or `user_goals` exists (`sharedOpenCalory: boolean`).
     - If `user_goals` exists, queries `SELECT data FROM user_goals WHERE id = 'active' LIMIT 1`.
     - Verified openCalory `UserGoalsSchema` input shape (from `openCalory/src/lib/db/backup.ts`):
       - Row key: `id = 'active'`
       - Top-level `weightUnit?: 'kg' | 'lb'`
       - Top-level `unitSystem?: 'metric' | 'imperial'`
       - Nested `profile?: { weightKg?: number, ... }`
     - Extracts `{ sharedOpenCalory, weightUnit?, unitSystem?, profileWeightKg?: profile?.weightKg }` after safe type/range guards (`profileWeightKg` finite and `20..400`).
   - Include `suiteHints` on `GET /api/db/sync` and `POST /api/db/sync` (`action: 'sync'`) responses. Client stores the latest `suiteHints` in memory (e.g., via `cloud-sync.ts`) for onboarding prefill.

3. **`weight_logs` Source Compatibility**
   - Keep existing `canPersistOpenLyftWeightSource` behavior: writes normalize `source: 'openlyft'` to `'manual'` unless `OPENSUITE_WEIGHT_SOURCE_OPENLYFT=1` (or `server_metadata` opt-in).
   - Add automated integration tests verifying that after openLyft writes, deletes, merges, and replaces data across all 10 tables, every row in `tombstones` and `weight_logs` passes openCalory's exact Zod schemas (`SyncTombstoneSchema` and `WeightLogEntrySchema`).

---

### Part B — Seamless openSuite Sync

1. **Sensible Defaults & Legacy Upgrade (`src/lib/settings/modules.ts`)**
   - Change `createDefaultUserSettings().suiteBridge` defaults from `{ enabled: false, syncWeight: false, pushTrainingDays: false }` to `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }` so newly configured Tier 1 / Tier 2 bridges work out of the box without manual toggle hunting.
   - *(Designer call)* **One-time upgrade for untouched legacy rows:** Because the current UI never mutates `suiteBridge.enabled`, any persisted `userSettings` row with `suiteBridge.enabled === false && suiteBridge.syncWeight === false && suiteBridge.pushTrainingDays === false && suiteBridge.lastSyncedAt == null` represents an untouched legacy default. Upgrade that exact signature once (inside `ensureDefaultSettings()` / settings normalization) to `{ enabled: true, syncWeight: true, pushTrainingDays: true, lastSyncedAt: null }`. Any user who explicitly toggled off `syncWeight`/`pushTrainingDays` after enabling or syncing keeps their explicit opt-out.
   - Users can still turn off `syncWeight` or `pushTrainingDays` in Settings at any time.

2. **Deduplicated Tier 2 Fallback Sync (`src/app/api/suite/sync/route.ts`)**
   - *(Designer call)* In the openCalory v0.3 fallback path (`/api/weight/latest` + `/api/weight/import`), keep HTTP work bounded to **1 GET + at most 1 POST** (single newest qualifying local entry):
     - Pull the latest openCalory weigh-in first (`pulled`).
     - Filter out any local entry that matches `pulled` (`entry.id === pulled.id` OR `entry.date === pulled.date && Math.abs(entry.weightKg - pulled.weightKg) < 0.01`).
     - Accept an optional `lastSyncedAt?: number | null` in the `POST /api/suite/sync` request body. When `lastSyncedAt` is a positive number, only consider local entries with `updatedAt > lastSyncedAt`.
     - Select the single newest remaining local entry (`newestLocal`, ordered by `Date.parse(recordedAt) || updatedAt` descending).
     - Compare same-date recency against `pulled` using `recordedAt` timestamps (`Date.parse(newestLocal.recordedAt)`) rather than `updatedAt` (because openCalory's `/api/weight/latest` returns `recorded_at`, not `updatedAt`). Skip pushing if `pulled` is on the same date (or newer date) and `Date.parse(newestLocal.recordedAt) <= Date.parse(pulled.recordedAt)`. This keeps existing tests green while preventing duplicate-push loops on repeated syncs.

3. **Automatic Background openSuite Sync (`src/lib/suite/auto-sync.ts`)**
   - New lightweight client orchestrator:
     - Caches `GET /api/suite/status` for the active session (invalidated whenever Local-Only Mode changes or auth unlocks).
     - Exports `getSuiteStatus(forceRefresh?)`, `runSuiteBridgeSync(opts?)`, and `maybeAutoSyncSuite(trigger: 'boot' | 'focus' | 'online' | 'weight' | 'workout')`.
     - Behavior by mode:
       - **`shared-db`:** No extra REST call needed — `syncWithServer()` already synchronizes `weight_logs` and `training_days` atomically. Records `lastSyncedAt` in memory/UI from cloud sync.
       - **`rest-bridge`:** If not Local-Only, not auth-locked, online, and either `syncWeight` or `pushTrainingDays` is enabled:
         - On `'boot'`, `'focus'`, `'online'`: runs `POST /api/suite/sync` with a 60s cooldown, merges returned `pulledWeights` into Dexie via LWW, and updates `suiteBridge.lastSyncedAt`.
         - On `'weight'` (after saving a weigh-in) or `'workout'` (after `finishActiveWorkout()`): triggers a debounced (2s) non-blocking bridge sync so newly logged weigh-ins and training days appear in openCalory automatically.
       - **`file-only`:** No-op.

4. **Reactive `SuiteBridgePanel` (`src/components/settings/suite-bridge-panel.tsx`)**
   - Subscribe to `useLocalOnlyConfig()` so toggling Local-Only Mode in `SyncPanel` immediately updates `SuiteBridgePanel` (and re-fetches `/api/suite/status` when returning to Standard Mode).
   - In **Tier 1 (`shared-db`)**: display live shared-DB status, count of synced weigh-ins & training days, last synced time, and a **"Sync Now"** button wired to `syncWithServer()`.
   - In **Tier 2 (`rest-bridge`)**: display connected peer host, automatic sync badge, `lastSyncedAt` timestamp, `Sync bodyweight` & `Push training days` toggles, and **"Sync openSuite Now"**.
   - In **Tier 3 (`file-only`)**: keep existing merge-safe JSON export/import and deep-link handoff cleanly available.

---

### Part C — Reactive Local-Only Config & Boot Loading Screen

1. **Reactive Local-Only Store (`src/lib/config/local-only.ts`, `src/lib/config/local-only-client.ts`, `src/components/config/runtime-config-provider.tsx`)**
   - Mirror openCalory's `useSyncExternalStore` module:
     - Storage key: `openlyft_local_only_v1` (preserving existing key!).
     - Server-safe `isServerLocalOnlyEnv()` checks `process.env.LOCAL_ONLY` and `process.env.NEXT_PUBLIC_LOCAL_ONLY`.
     - `RuntimeConfigProvider` rendered in `src/app/layout.tsx` (Server Component) passes `serverLocalOnly={isServerLocalOnlyEnv()}` to hydrate `setServerLocalOnlyFlag()` before client components render.
     - Exports `useLocalOnlyConfig()` returning `{ isLocalOnly, isLockedByServer, setLocalOnly }` and cross-tab `storage` event sync.
     - `disableLocalOnlyWithSessionCheck()` checks `GET /api/auth/sync-session` when turning Local-Only off, updates reactive `syncAuthLocked` state, and triggers `syncWithServer()` if unlocked.
   - Update `src/lib/db/cloud-sync.ts` to delegate `isLocalOnlyMode`, `isServerLocalOnlyEnv`, `setLocalOnlyMode` to `src/lib/config/local-only.ts` and expose reactive `useSyncAuthLocked()` / `setSyncAuthLocked()` helpers.

2. **Reusable `SyncUnlockCard` (`src/components/auth/sync-unlock-card.tsx`)**
   - Compact password form submitting `POST /api/auth/sync-session` with inline error handling, accessible labels, and `onUnlocked()` callback.
   - Reused by both `BootSplashOverlay` (when locked) and `SyncPanel` in Settings.

3. **Boot Gate & Splash Overlay (`src/components/shell/app-boot-gate.tsx`, `src/components/shell/boot-splash-overlay.tsx`)**
   - Root layout hierarchy (`src/app/layout.tsx`):
     ```tsx
     <ThemeProvider defaultTheme="dark">
       <RuntimeConfigProvider serverLocalOnly={serverLocalOnly}>
         <PwaRegister />
         <VisualViewportSync />
         <AppBootGate>
           <AppShell>{children}</AppShell>
         </AppBootGate>
       </RuntimeConfigProvider>
     </ThemeProvider>
     ```
   - `AppBootGate` phases: `'checking' | 'locked' | 'confirmed' | 'revealing' | 'ready'` (bypassed in jsdom/vitest unless `forceGate={true}`).
   - Timing & behavior (matching openCalory):
     - Minimum hold `560ms` (`100ms` with `prefers-reduced-motion`), 3s fetch abort timeout on `GET /api/auth/sync-session`.
     - Local-Only Mode → skips fetch → `"Local-Only Mode"` → reveal.
     - Offline (`navigator.onLine === false`) or network error → `"Offline · Local Mode"` → reveal.
     - `authRequired && !authenticated` → sets `syncAuthLocked(true)`, switches to `'locked'` phase with status `"Passphrase Required"`. Does **not** mount `{children}` while locked.
       - Successful unlock → clears `syncAuthLocked`, triggers background `syncWithServer()`, reveals app (`"Cloud Sync Verified"`).
       - Clicking **"Continue in Local-Only Mode"** → calls `setUserLocalOnly(true)`, clears `syncAuthLocked`, reveals app (`"Local-Only Mode"`).
     - Unlocked or no passphrase → reveals app (`"Cloud Sync Verified"` or `"Ready"`), `240ms` confirm beat (`60ms` reduced motion) + `440ms` dissolve (`130ms` reduced motion).
   - `BootSplashOverlay` visuals (openLyft Cobalt Liquid Glass):
     - Fixed full-screen `z-[90]` opaque `bg-background` with `--canvas-ambient` glow.
     - Elevated smoked-glass square emblem (`w-24 h-24 rounded-[28px] surface-elevated-sheet`) with traveling specular sheen, calibrating 240° Cobalt arc SVG (`--accent-cobalt` while checking, `--status-emerald` when confirmed, `--status-amber` when locked), and center indicator (3 pulsing dots → check mark / lock icon).
     - `openLyft` bold wordmark + glass status pill.
     - When `mode === 'locked'`: renders `boot-sync-gate-card` (`surface-elevated-sheet rounded-3xl`) containing `SyncUnlockCard` and a divider + **"Continue in Local-Only Mode"** pill button with brief privacy explanation.
   - Add matching boot CSS keyframes (`boot-splash-enter`, `boot-splash-exit`, `boot-page-reveal`, `boot-emblem-enter`, `boot-arc-sweep`, `boot-glass-sheen`, `boot-dot`, `boot-pulse-dot`, `boot-copy-enter`, `animate-check-pop`) to `src/app/globals.css`, all respecting `@media (prefers-reduced-motion: reduce)`.

---

### Part D — 4-Step Onboarding `<dialog>` Wizard

1. **Sync-Gated Opening (`src/components/shell/app-shell.tsx`, `src/lib/onboarding/onboarding.ts`, `src/components/onboarding/onboarding-wizard-gate.tsx`)**
   - `AppShell` manages `initialSyncDone` state:
     - In Local-Only Mode, offline, auth-locked, or test env → `initialSyncDone` immediately resolves to `true`.
     - Otherwise awaits initial `syncWithServer()` (settled in `finally` with a safety timeout so onboarding is never deadlocked by a hanging network) → sets `initialSyncDone = true` → kicks off `maybeAutoSyncSuite('boot')`.
   - `shouldAutoOpenOnboarding(db)`:
     - Returns `false` if `localStorage` dismissal flag (`openlyft_onboarding_dismissed_v1`) is set.
     - Returns `false` if `userSettings('active')?.onboardingCompleted === true`.
     - Returns `false` if `workouts.count() > 0 || routines.count() > 0` (existing user restored from Turso or backup — marks `onboardingCompleted: true` automatically if missing).
     - Otherwise returns `true`.
   - `OnboardingWizardGate` (replaces `OnboardingGate` in `AppShell`):
     - Waits until `initialSyncDone === true`, evaluates `shouldAutoOpenOnboarding(db)` once (skipped in jsdom/vitest unless `forceAutoOpen={true}`).
     - Subscribes to a lightweight module/store trigger (`openOnboardingWizard()`) so Settings can reopen the wizard anytime via a **"Run Setup Wizard"** button.

2. **4-Step `<dialog>` Presentation (`src/components/onboarding/onboarding-wizard.tsx`, `onboarding-steps.tsx`)**
   - Uses native `<dialog>` (`showModal()` with fallback attribute + focus trap + Escape handling) matching openCalory's Option B presentation: centered elevated glass card (`max-w-xl max-h-[92dvh] surface-elevated-sheet rounded-3xl`) over dimmed/blurred backdrop (`::backdrop`), 4-segment Cobalt progress bar (`Step X of 4`), **"Skip for now"** top-right button, animated step transitions (`motion/react`), and sticky footer (`Back` / `Continue` / `Start Lifting`).
   - Draft state auto-saves to `localStorage` (`openlyft_onboarding_draft_v1`) while open and clears on completion or skip.
   - **Step 1 — Welcome & Setup Mode:**
     - **Units:** Metric (`kg · cm`) vs Imperial (`lb · ft·in`), prefilled from `suiteHints` if shared openCalory `user_goals` exists.
     - **Connection Mode:** **Standard Mode** (Cloud Sync & openSuite when configured) vs **Local-Only Mode** (device-only, zero sync requests), or read-only banner if locked by server `LOCAL_ONLY=1`.
     - *(Designer call — Local-Only → Standard transition inside Step 1):* `AppBootGate` remains a one-shot boot gate (never re-locks the full viewport after `'ready'`, matching openCalory). Switching from Local-Only → Standard calls `disableLocalOnlyWithSessionCheck()`:
       - If `GET /api/auth/sync-session` reports `{ authRequired: true, authenticated: false }`, sets `syncAuthLocked(true)` and reveals an inline `SyncUnlockCard` right inside Step 1 so the user can unlock immediately (or switch back to Local-Only / continue locally and unlock later in Settings).
       - Once unlocked (or if no passphrase is required), runs `syncWithServer()`. If that sync downloads existing returning-user data (`onboardingCompleted: true`, `workouts > 0`, or `routines > 0`), the wizard auto-closes without overwriting their cloud `userSettings` (and otherwise refreshes Step 1 & Step 3 prefill from any newly fetched `suiteHints` / `weightLogs`).
   - **Step 2 — Training Focus:**
     - The 5 existing `GOAL_PRESETS` (`general`, `hypertrophy`, `powerlifting`, `calisthenics`, `power`) with module count pills and descriptions.
     - *(Designer call — re-run safety):* When reopening the wizard from Settings, if the user leaves `goalPreset` unchanged from their existing `userSettings.goalPreset`, preserve their customized `modules` and `effortScale` on save; apply `GOAL_PRESETS[selectedPreset]` on first-run or whenever the user explicitly picks a different preset.
   - **Step 3 — Weekly Goal & Body Snapshot:**
     - **Weekly Target:** Pill selector for `2`–`7` days/week (default `4`).
     - **Bodyweight (optional):** Numeric input in chosen unit (`kg` or `lb`), auto-prefilled from the newest `db.weightLogs` entry or `suiteHints.profileWeightKg` (showing a subtle `"Prefilled from openCalory"` hint pill when sourced from shared DB).
   - **Step 4 — Starter Split & Ready:**
     - Optional 1-tap program picker listing existing `STARTER_PROGRAMS` plus **"Start blank — build my own"** (labeled **"Keep my current routines"** and selected by default when reopening the wizard with existing routines; selecting a starter program explicitly installs it and sets it as the active rotation via `installStarterProgram`, noted plainly on the card).
     - Compact summary card showing Units, Mode, Focus + enabled modules, Weekly Goal, and Starter Split → **"Start Lifting"**.
   - **On Completion (`completeOnboarding`):**
     - Writes `UserSettings` (`onboardingCompleted: true`, `unitSystem`, `weightUnit`, `weeklyWorkoutGoal`, `goalPreset`, `effortScale`, `modules`, `updatedAt: Date.now()`).
     - If user entered a bodyweight that differs from (or adds to) existing latest weight log, saves a `WeightLogEntry` to `db.weightLogs`.
     - If a starter program was selected, calls `installStarterProgram(programId)`.
     - Clears onboarding draft & local dismissal flag, triggers `syncWithServer()` (if unlocked & cloud sync enabled) + `maybeAutoSyncSuite('weight')`, and closes.
   - **On Skip (`Skip for now`):**
     - Preserves any Step 1 unit/Local-Only selection, marks `onboardingCompleted: true` on `db.userSettings`, sets local dismissal flag, clears draft, triggers sync if unlocked, and closes.

---

### Part E — `.env.example`

- Add a root `.env.example` documenting all supported variables grouped clearly:
  1. **Database & Shared openCalory Turso Setup** (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, explaining that pointing both openCalory and openLyft at the same Turso URL automatically enables Tier 1 shared sync)
  2. **Security & Access** (`SYNC_ACCESS_KEY`, `OPENLYFT_PUBLIC_ORIGIN`, `LOCAL_ONLY`, `NEXT_PUBLIC_LOCAL_ONLY`)
  3. **openSuite Tier 2 REST Bridge** (`OPENCALORY_URL`, `OPENCALORY_BRIDGE_KEY`, `OPENCALORY_ALLOW_PRIVATE_URL`, `OPENSUITE_WEIGHT_SOURCE_OPENLYFT`)
  4. **Web Push Notifications** (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_ALLOWED_HOSTS`)
  5. **Docker** (`PORT`)

---

## 6. What's Left to the Builder

- Exact SVG geometry/keyframes of the openLyft boot emblem arc and `<dialog>::backdrop` styling in `src/app/globals.css` (using existing `DESIGN.md` variables).
- Exact component split and unit/integration test organization (new tests for `ol_tombstones` + openCalory schema compatibility, `AppBootGate` / `BootSplashOverlay`, `OnboardingWizard` / `OnboardingWizardGate`, reactive `useLocalOnlyConfig`, and seamless openSuite Tier 2 auto-sync + deduplication).
- Re-running full verification (`npm test`, `npm run lint`, `npm run build`, and visual verification via live browser screenshots at desktop & mobile viewports).
