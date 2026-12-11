import { NextResponse } from 'next/server';
import { ZodError, z } from 'zod';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import {
  cancelRestPush,
  hasPushSubscription,
  isWebPushSupported,
  scheduleRestPush,
} from '@/lib/pwa/push-server';

export const dynamic = 'force-dynamic';

const ScheduleBodySchema = z.object({
  deviceId: z.string().min(1).max(128),
  fireAtMs: z.number().finite().positive(),
  title: z.string().min(1).max(100).default('Rest Complete'),
  body: z.string().min(1).max(200).default('Time for your next set.'),
});

const CancelBodySchema = z.object({
  deviceId: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  if (!isWebPushSupported()) {
    return NextResponse.json(
      { ok: false, scheduled: false, error: 'Web Push unavailable in this deployment.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  if (!hasValidRequestOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid origin' }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const body = ScheduleBodySchema.parse(await request.json());
    if (!(await hasPushSubscription(body.deviceId))) {
      return NextResponse.json(
        { ok: false, scheduled: false, error: 'Device is not subscribed to Web Push.' },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    const result = scheduleRestPush(body.deviceId, body.fireAtMs, body.title, body.body);
    return NextResponse.json({ ok: true, ...result }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    const status = err instanceof ZodError || err instanceof SyntaxError ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Invalid request' },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}

export async function DELETE(request: Request) {
  if (!isWebPushSupported()) {
    return NextResponse.json({ ok: true, cancelled: false }, { status: 200, headers: NO_STORE_HEADERS });
  }
  if (!hasValidRequestOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid origin' }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const body = CancelBodySchema.parse(await request.json());
    const cancelled = cancelRestPush(body.deviceId);
    return NextResponse.json({ ok: true, cancelled }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    const status = err instanceof ZodError || err instanceof SyntaxError ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Invalid request' },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
