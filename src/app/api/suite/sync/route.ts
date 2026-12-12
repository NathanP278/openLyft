import { NextResponse } from 'next/server';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { isServerLocalOnlyEnv } from '@/lib/db/cloud-sync';
import { TrainingDaySchema, WeightLogEntrySchema } from '@/lib/db/backup';
import { applyCentralMutation, readAllCentralTables } from '@/lib/db/server-db';
import { isAllowPrivatePeerEnv, validatePeerUrl } from '@/lib/suite/url-guard';
import type { WeightLogEntry } from '@/types/suite';
import type { TrainingDaySummary } from '@/types/workout';

export const dynamic = 'force-dynamic';

interface SuiteSyncRequestBody {
  syncWeight?: boolean;
  pushTrainingDays?: boolean;
  lastSyncedAt?: number | null;
  weightLogs?: unknown[];
  trainingDays?: unknown[];
}

function parseBodySafe(raw: unknown): SuiteSyncRequestBody {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as SuiteSyncRequestBody;
}

export async function POST(request: Request): Promise<NextResponse> {
  if (isServerLocalOnlyEnv()) {
    return NextResponse.json(
      { error: 'openSuite REST bridge is disabled in Local-Only mode.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  if (!hasValidRequestOrigin(request)) {
    return NextResponse.json(
      { error: 'Invalid request origin.' },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  const authError = requireSyncAuth(request);
  if (authError) return authError;

  const rawPeerUrl = process.env.OPENCALORY_URL?.trim() ?? '';
  const bridgeKey = process.env.OPENCALORY_BRIDGE_KEY?.trim() ?? '';
  if (!rawPeerUrl || !bridgeKey) {
    return NextResponse.json(
      { error: 'OPENCALORY_URL and OPENCALORY_BRIDGE_KEY must be configured on the server.' },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const guard = validatePeerUrl(rawPeerUrl, isAllowPrivatePeerEnv());
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.reason },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  let body: SuiteSyncRequestBody = {};
  try {
    const text = await request.text();
    if (text.trim()) body = parseBodySafe(JSON.parse(text));
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const syncWeight = body.syncWeight !== false;
  const pushTrainingDays = body.pushTrainingDays !== false;

  let localWeights: WeightLogEntry[] = [];
  let localTrainingDays: TrainingDaySummary[] = [];

  if (Array.isArray(body.weightLogs)) {
    localWeights = body.weightLogs.flatMap((w) => {
      const r = WeightLogEntrySchema.safeParse(w);
      return r.success ? [r.data] : [];
    });
  }
  if (Array.isArray(body.trainingDays)) {
    localTrainingDays = body.trainingDays.flatMap((t) => {
      const r = TrainingDaySchema.safeParse(t);
      return r.success ? [r.data] : [];
    });
  }

  if (localWeights.length === 0 && localTrainingDays.length === 0) {
    try {
      const all = await readAllCentralTables();
      localWeights = all.tables.weightLogs;
      localTrainingDays = all.tables.trainingDays;
    } catch {
      // Proceed with empty arrays if server DB not initialized
    }
  }

  const peerOrigin = guard.url.origin;
  const authHeaders = {
    Authorization: `Bearer ${bridgeKey}`,
    'Content-Type': 'application/json',
  };

  // 1. Prefer native openSuite bridge endpoint on patched openCalory
  try {
    const bridgeRes = await fetch(`${peerOrigin}/api/suite/bridge`, {
      method: 'POST',
      headers: authHeaders,
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        weightLogs: syncWeight ? localWeights : [],
        trainingDays: pushTrainingDays ? localTrainingDays : [],
      }),
    });

    if (bridgeRes.ok) {
      const peerData = (await bridgeRes.json()) as { weightLogs?: unknown[] };
      const pulledWeights: WeightLogEntry[] = [];
      for (const item of Array.isArray(peerData.weightLogs) ? peerData.weightLogs : []) {
        const parsed = WeightLogEntrySchema.safeParse(item);
        if (parsed.success) pulledWeights.push(parsed.data);
      }
      if (pulledWeights.length > 0) {
        try {
          await applyCentralMutation({ table: 'weightLogs', op: 'put', values: pulledWeights });
        } catch {
          // Client also merges returned pulledWeights into Dexie
        }
      }
      return NextResponse.json(
        {
          ok: true,
          protocol: 'opensuite-bridge',
          peerHost: guard.url.host,
          pulledWeights,
          pushedWeights: syncWeight ? localWeights.length : 0,
          pushedTrainingDays: pushTrainingDays ? localTrainingDays.length : 0,
          syncedAt: Date.now(),
        },
        { status: 200, headers: NO_STORE_HEADERS },
      );
    }

    if (bridgeRes.status !== 404 && bridgeRes.status !== 405) {
      return NextResponse.json(
        { error: `Peer openCalory rejected bridge sync (HTTP ${bridgeRes.status}).` },
        { status: 502, headers: NO_STORE_HEADERS },
      );
    }
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to reach peer openCalory: ${err instanceof Error ? err.message : 'network error'}` },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }

  // 2. Fallback for unpatched openCalory v0.3.2: /api/weight/latest + /api/weight/import
  const pulledWeights: WeightLogEntry[] = [];
  let pushedWeights = 0;

  if (syncWeight) {
    try {
      const latestRes = await fetch(`${peerOrigin}/api/weight/latest?includeImported=1`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${bridgeKey}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!latestRes.ok) {
        return NextResponse.json(
          { error: `Peer openCalory rejected weight pull (HTTP ${latestRes.status}).` },
          { status: 502, headers: NO_STORE_HEADERS },
        );
      }
      const latest = (await latestRes.json()) as {
        id?: string | null;
        date?: string | null;
        weight_kg?: number | null;
        recorded_at?: string | null;
      };
      if (
        latest.id &&
        typeof latest.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(latest.date) &&
        typeof latest.weight_kg === 'number' &&
        Number.isFinite(latest.weight_kg) &&
        latest.weight_kg >= 20 &&
        latest.weight_kg <= 400
      ) {
        const ts = latest.recorded_at ? Date.parse(latest.recorded_at) || Date.now() : Date.now();
        const candidate: WeightLogEntry = {
          id: latest.id,
          date: latest.date,
          weightKg: latest.weight_kg,
          source: 'manual',
          recordedAt: latest.recorded_at ?? `${latest.date}T12:00:00.000Z`,
          createdAt: ts,
          updatedAt: ts,
        };
        const validated = WeightLogEntrySchema.safeParse(candidate);
        if (validated.success) {
          pulledWeights.push(validated.data);
          try {
            await applyCentralMutation({ table: 'weightLogs', op: 'put', values: [validated.data] });
          } catch {
            // Non-fatal in local/test DB modes
          }
        }
      }

      const pulled = pulledWeights[0] ?? null;
      const lastSyncedAt =
        typeof body.lastSyncedAt === 'number' &&
        Number.isFinite(body.lastSyncedAt) &&
        body.lastSyncedAt > 0
          ? body.lastSyncedAt
          : null;

      const candidates = localWeights.filter((w) => {
        if (
          pulled &&
          (w.id === pulled.id ||
            (w.date === pulled.date && Math.abs(w.weightKg - pulled.weightKg) < 0.01))
        ) {
          return false;
        }
        if (lastSyncedAt !== null && w.updatedAt <= lastSyncedAt) {
          return false;
        }
        return true;
      });

      const newestLocal = [...candidates].sort(
        (a, b) =>
          (Date.parse(b.recordedAt) || b.updatedAt) - (Date.parse(a.recordedAt) || a.updatedAt),
      )[0];

      const isOlderOrEqualThanPulled =
        Boolean(newestLocal && pulled) &&
        newestLocal!.date <= pulled!.date &&
        (Date.parse(newestLocal!.recordedAt) || 0) <= (Date.parse(pulled!.recordedAt) || 0);

      if (newestLocal && !isOlderOrEqualThanPulled) {
        const pushRes = await fetch(`${peerOrigin}/api/weight/import`, {
          method: 'POST',
          headers: authHeaders,
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({
            weight_kg: newestLocal.weightKg,
            date: newestLocal.date,
            recorded_at: newestLocal.recordedAt,
            ...(newestLocal.note ? { note: newestLocal.note } : {}),
          }),
        });
        if (!pushRes.ok) {
          return NextResponse.json(
            { error: `Peer openCalory rejected weight push (HTTP ${pushRes.status}).` },
            { status: 502, headers: NO_STORE_HEADERS },
          );
        }
        pushedWeights = 1;
      }
    } catch (err) {
      return NextResponse.json(
        { error: `Fallback sync with openCalory failed: ${err instanceof Error ? err.message : 'network error'}` },
        { status: 502, headers: NO_STORE_HEADERS },
      );
    }
  }

  return NextResponse.json(
    {
      ok: true,
      protocol: 'opencalory-v0.3-fallback',
      peerHost: guard.url.host,
      pulledWeights,
      pushedWeights,
      pushedTrainingDays: 0,
      syncedAt: Date.now(),
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
