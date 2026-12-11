import { NextResponse } from 'next/server';
import { ZodError, z } from 'zod';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import {
  PushSubscriptionSchema,
  deletePushSubscription,
  isWebPushSupported,
  savePushSubscription,
} from '@/lib/pwa/push-server';

export const dynamic = 'force-dynamic';

const SubscribeBodySchema = z.object({
  deviceId: z.string().min(1).max(128),
  subscription: PushSubscriptionSchema,
});

const UnsubscribeBodySchema = z.object({
  deviceId: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  if (!isWebPushSupported()) {
    return NextResponse.json(
      { ok: false, error: 'Web Push is only available on self-hosted Node instances with VAPID keys.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  if (!hasValidRequestOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid origin' }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const body = SubscribeBodySchema.parse(await request.json());
    await savePushSubscription(body.deviceId, body.subscription);
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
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
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  }
  if (!hasValidRequestOrigin(request)) {
    return NextResponse.json({ ok: false, error: 'Invalid origin' }, { status: 403, headers: NO_STORE_HEADERS });
  }
  const authError = requireSyncAuth(request);
  if (authError) return authError;

  try {
    const body = UnsubscribeBodySchema.parse(await request.json());
    await deletePushSubscription(body.deviceId);
    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    const status = err instanceof ZodError || err instanceof SyntaxError ? 400 : 500;
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Invalid request' },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
