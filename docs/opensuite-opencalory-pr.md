# openSuite Companion PR Specification for `openCalory` (MIT, Non-Breaking)

This document specifies the minimal, 100% backwards-compatible companion PR for [`NathanP278/openCalory`](https://github.com/NathanP278/openCalory) that upgrades `openLift` ↔ `openCalory` from fallback weight-only sync to full bidirectional **openSuite** integration (shared bodyweight + training-day context) while keeping `openCalory` standalone and MIT-licensed.

> **Compatibility Guarantee:** `openLift` already works with **unpatched `openCalory` v0.3.2** across all 3 tiers (Tier 1 shared Turso DB via `source: 'manual'` fallback, Tier 2 REST fallback to `/api/weight/latest` + `/api/weight/import`, and Tier 3 v2 JSON/CSV handoff). Applying this PR unlocks `source: 'openlift'`, full delta sync, `training_days` badges in the Diary, and one-tap deep-link handoff.

---

## 1. Expand `WeightLogEntry.source` Union & Advertise Capability Flag

### `src/types/nutrition.ts`
```ts
export type WeightLogSource = 'manual' | 'apple_health' | 'openlift';
```

### `src/lib/db/backup.ts`
```ts
export const WeightLogEntrySchema = z.object({
  id: z.string(),
  date: z.string(),
  weightKg: z.number(),
  note: z.string().optional(),
  source: z.enum(['manual', 'apple_health', 'openlift']),
  recordedAt: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
```

### `src/lib/db/server-db.ts` (Capability Flag in `server_metadata`)
On schema initialization (`ensureServerSchema`), write a capability row so `openLift` in Tier 1 (shared Turso DB) knows it can safely store `source: 'openlift'` without breaking older `openCalory` Zod schemas:

```sql
INSERT OR REPLACE INTO server_metadata (key, value, updated_at)
VALUES ('opensuite_weight_source_openlift', '1', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
```

---

## 2. Add `training_days` Table (Exact Shared DDL)

Add this table to `openCalory`'s `SCHEMA_SQL` in `src/lib/db/server-db.ts` and as an optional read-only Dexie table (`trainingDays: 'id, date, updatedAt'`):

```sql
CREATE TABLE IF NOT EXISTS training_days (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  session_count INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL,
  working_sets INTEGER NOT NULL,
  volume_kg REAL NOT NULL,
  updated_at INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_training_days_date ON training_days(date DESC);
```

JSON payload shape stored in `training_days.data`:
```ts
export interface TrainingDaySummary {
  id: string; // 'YYYY-MM-DD'
  date: string; // 'YYYY-MM-DD'
  sessionCount: number;
  durationSec: number;
  workingSets: number;
  volumeKg: number;
  primaryMuscles: string[];
  sessionNames: string[];
  updatedAt: number;
}
```

---

## 3. Add `/api/suite/bridge` Route (Tier 2 Cross-Domain Sync)

Create `src/app/api/suite/bridge/route.ts` in `openCalory`, authenticated with `OPENSUITE_BRIDGE_KEY` (falling back to `SHORTCUT_API_KEY`) via HMAC-SHA256 `crypto.timingSafeEqual`:

```ts
import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { requireShortcutAuth } from '@/lib/auth/shortcut-auth';
import { requireNotServerLocalOnly } from '@/lib/config/server-local-only';
import {
  applyTableMutation,
  ensureServerSchema,
  getLibsqlClient,
  readAllCentralTables,
} from '@/lib/db/server-db';
import { WeightLogEntrySchema } from '@/lib/db/backup';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const localOnlyError = requireNotServerLocalOnly();
  if (localOnlyError) return localOnlyError;

  const auth = requireShortcutAuth(request);
  if ('response' in auth) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    weightLogs?: unknown[];
    trainingDays?: Array<{
      id: string;
      date: string;
      sessionCount: number;
      durationSec: number;
      workingSets: number;
      volumeKg: number;
      updatedAt: number;
    }>;
  };

  // 1. Merge incoming weightLogs (last-write-wins via applyTableMutation)
  const incomingWeights = (Array.isArray(body.weightLogs) ? body.weightLogs : []).flatMap((w) => {
    const parsed = WeightLogEntrySchema.safeParse(w);
    return parsed.success ? [parsed.data] : [];
  });
  if (incomingWeights.length > 0) {
    await applyTableMutation({ table: 'weightLogs', op: 'put', values: incomingWeights });
  }

  // 2. Validate & upsert incoming trainingDays into training_days table
  const TrainingDaySchema = z.object({
    id: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    sessionCount: z.number().int().min(0),
    durationSec: z.number().int().min(0),
    workingSets: z.number().int().min(0),
    volumeKg: z.number().min(0),
    primaryMuscles: z.array(z.string()).default([]),
    sessionNames: z.array(z.string()).default([]),
    updatedAt: z.number().int().nonnegative(),
  });
  const validDays = (Array.isArray(body.trainingDays) ? body.trainingDays : []).flatMap((td) => {
    const parsed = TrainingDaySchema.safeParse(td);
    return parsed.success ? [parsed.data] : [];
  });
  if (validDays.length > 0) {
    await ensureServerSchema();
    const client = getLibsqlClient();
    await client.batch(
      validDays.map((td) => ({
        sql: `INSERT OR REPLACE INTO training_days
              (id, date, session_count, duration_sec, working_sets, volume_kg, updated_at, data)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          td.id,
          td.date,
          td.sessionCount,
          td.durationSec,
          td.workingSets,
          td.volumeKg,
          td.updatedAt,
          JSON.stringify(td),
        ],
      })),
      'write',
    );
  }

  // 3. Return current openCalory weightLogs to openLift
  const all = await readAllCentralTables();
  return NextResponse.json(
    { ok: true, weightLogs: all.tables.weightLogs },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
```

---

## 4. Deep-Link Weight Handoff (`/?suiteImport=weight&kg=...&date=...`)

In `openCalory`'s main Diary entry client component, inspect `window.location.search` once on mount:
- If `suiteImport === 'weight'` and `kg` is a finite number in `[20, 400]` and `date` matches `/^\d{4}-\d{2}-\d{2}$/`:
  - Open the Weigh-In Drawer prefilled with `{ weightKg: Number(kg), date }` and strip the query params via `window.history.replaceState({}, '', '/')`.
  - Never auto-write without user confirmation to prevent cross-site link spoofing.

---

## 5. Subtle Diary Training-Day Badge & Optional Training-Day Macro Preset

1. **Diary Header Pill:** When a `training_days` row exists for the selected Diary date, render a subtle single-line Liquid Glass pill below the date bar:
   - `Trained today · Upper Power · 18 working sets`
2. **Optional Training-Day Calorie/Macro Cycling:** In `openCalory`'s Weekly Cycling settings, add an opt-in checkbox:
   - `"Automatically use Training-Day targets when openLift logs a workout on that date"`
   - Purely additive; disabled by default so existing `openCalory` users see zero behavior change.
