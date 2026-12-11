import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { getVapidPublicKey, isWebPushSupported } from '@/lib/pwa/push-server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supported = isWebPushSupported();
  return NextResponse.json(
    {
      supported,
      publicKey: supported ? getVapidPublicKey() : null,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
