import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  applyCentralMutation,
  getServerDbStatus,
  readAllCentralTables,
  readOpenSuiteHints,
  syncCentralTables,
  type CentralTableName,
} from '@/lib/db/server-db';
import { SYNC_TABLE_NAMES } from '@/lib/db/openlyft-db';
import { isServerLocalOnlyEnv } from '@/lib/db/cloud-sync';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';

export const dynamic = 'force-dynamic';

const VALID_TABLES = new Set<CentralTableName>(SYNC_TABLE_NAMES);
const VALID_OPS = new Set(['put', 'delete', 'clear']);

function requireNotServerLocalOnly(): NextResponse | null {
  if (!isServerLocalOnlyEnv()) return null;
  return NextResponse.json(
    { ok: false, error: 'Disabled in Local-Only mode' },
    { status: 403, headers: NO_STORE_HEADERS }
  );
}

function sanitizeLogText(text: string): string {
  return text
    .replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^@\s/]+@/g, '$1[redacted]@')
    .replace(
      /([?&](?:auth_?token|access_?key|token|key|api_?key|password|secret)=)[^&\s]+/gi,
      '$1[redacted]'
    )
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]');
}

function formatZodSummary(err: ZodError): string {
  const issueSummaries = err.issues.slice(0, 5).map((issue) => {
    const fieldPath = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    return `${fieldPath} (${issue.code})`;
  });
  const suffix = err.issues.length > 5 ? `, +${err.issues.length - 5} more` : '';
  return `Validation error (${err.issues.length} ${err.issues.length === 1 ? 'issue' : 'issues'}): ${issueSummaries.join(', ')}${suffix}`;
}

function formatSyncError(err: unknown): string {
  if (err instanceof ZodError) return formatZodSummary(err);
  if (err instanceof Error) return sanitizeLogText(err.message);
  return sanitizeLogText(String(err));
}

export async function GET(request?: Request) {
  const localOnlyError = requireNotServerLocalOnly();
  if (localOnlyError) return localOnlyError;

  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const status = getServerDbStatus();
    const data = await readAllCentralTables();
    const suiteHints = await readOpenSuiteHints();
    return NextResponse.json(
      { ok: true, ...status, ...data, ...(suiteHints ? { suiteHints } : {}) },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const safeMessage = formatSyncError(err);
    console.error(`[sync] GET failed: ${safeMessage}`);
    return NextResponse.json(
      { ok: false, error: safeMessage },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request: Request) {
  const localOnlyError = requireNotServerLocalOnly();
  if (localOnlyError) return localOnlyError;

  if (!hasValidRequestOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: 'Invalid origin' },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const body = (await request.json()) as Record<string, unknown>;

    if (body?.action === 'mutate') {
      const table = body.table as CentralTableName;
      const op = body.op as 'put' | 'delete' | 'clear';

      if (!VALID_TABLES.has(table) || !VALID_OPS.has(op)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid table or operation' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      await applyCentralMutation({
        table,
        op,
        values: Array.isArray(body.values) ? body.values : undefined,
        keys: Array.isArray(body.keys)
          ? body.keys.filter((k): k is string => typeof k === 'string' && k.length > 0)
          : undefined,
        deletedAt:
          typeof body.deletedAt === 'number' && Number.isFinite(body.deletedAt)
            ? body.deletedAt
            : undefined,
      });

      return NextResponse.json(
        { ok: true },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (body?.action === 'sync') {
      const mode = body.mode === 'replace' ? 'replace' : 'merge';
      const tables = body.tables ?? {};
      const result = await syncCentralTables(tables, mode);
      const status = getServerDbStatus();
      const suiteHints = await readOpenSuiteHints();

      return NextResponse.json(
        { ok: true, ...status, ...result, ...(suiteHints ? { suiteHints } : {}) },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: false, error: 'Invalid sync action' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const safeMessage = formatSyncError(err);
    console.error(`[sync] POST failed: ${safeMessage}`);
    const statusCode =
      err instanceof ZodError || err instanceof SyntaxError ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: safeMessage },
      { status: statusCode, headers: NO_STORE_HEADERS }
    );
  }
}
