import { NextResponse } from 'next/server';
import {
  isSyncAuthConfigured,
  isSyncRequestAuthenticated,
  NO_STORE_HEADERS,
} from '@/lib/auth/sync-auth';
import { isServerLocalOnlyEnv } from '@/lib/db/cloud-sync';
import { detectSharedOpenCaloryDb } from '@/lib/db/server-db';
import { isAllowPrivatePeerEnv, validatePeerUrl } from '@/lib/suite/url-guard';
import type { SuiteBridgeStatus } from '@/types/suite';

export const dynamic = 'force-dynamic';

export async function GET(request?: Request): Promise<NextResponse> {
  if (isServerLocalOnlyEnv()) {
    const body: SuiteBridgeStatus = { configured: false, mode: 'file-only' };
    return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
  }

  const rawPeerUrl = process.env.OPENCALORY_URL?.trim() ?? '';
  const hasBridgeKey = Boolean(process.env.OPENCALORY_BRIDGE_KEY?.trim());

  if (rawPeerUrl && hasBridgeKey) {
    const check = validatePeerUrl(rawPeerUrl, isAllowPrivatePeerEnv());
    if (check.ok) {
      const canShowHost = !isSyncAuthConfigured() || isSyncRequestAuthenticated(request);
      const body: SuiteBridgeStatus = {
        configured: true,
        mode: 'rest-bridge',
        ...(canShowHost ? { peerHost: check.url.host } : {}),
      };
      return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(
      {
        configured: false,
        mode: 'file-only',
        error: check.reason,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  if (await detectSharedOpenCaloryDb()) {
    const body: SuiteBridgeStatus = { configured: true, mode: 'shared-db' };
    return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
  }

  const body: SuiteBridgeStatus = { configured: false, mode: 'file-only' };
  return NextResponse.json(body, { status: 200, headers: NO_STORE_HEADERS });
}
