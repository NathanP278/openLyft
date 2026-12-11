import crypto from 'node:crypto';
import net from 'node:net';
import { z } from 'zod';
import { ensureServerSchema, getLibsqlClient } from '@/lib/db/server-db';
import { isServerLocalOnlyEnv } from '@/lib/db/cloud-sync';

const DEFAULT_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'push.services.mozilla.com',
  'notify.windows.com',
  'push.apple.com',
] as const;

const MAX_DELAY_MS = 60 * 60_000;
const MAX_SCHEDULED_TIMERS = 500;

interface ScheduledEntry {
  timer: ReturnType<typeof setTimeout>;
  fireAtMs: number;
}

const scheduledTimers = new Map<string, ScheduledEntry>();

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(lower) !== 0) {
    return true; // Reject all raw IP literals (v4 & v6, including 127.x, 10.x, 169.254.x, ::1)
  }
  return false;
}

function getExtraAllowedPushHosts(): string[] {
  const raw = process.env.PUSH_ALLOWED_HOSTS?.trim();
  if (!raw) return [];
  return raw
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter((h) => h.length > 0 && !isPrivateOrLoopbackHost(h));
}

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || isPrivateOrLoopbackHost(host)) return false;

  const allowedSuffixes = [...DEFAULT_PUSH_HOST_SUFFIXES, ...getExtraAllowedPushHosts()];
  return allowedSuffixes.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}

export const PushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .refine((u) => isAllowedPushEndpoint(u), 'Push endpoint must be an allowed HTTPS Web Push host'),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export type PushSubscriptionPayload = z.infer<typeof PushSubscriptionSchema>;

function parseVapidPrivateKey(privRaw: string, pubRaw: string): crypto.KeyObject | null {
  try {
    if (privRaw.includes('BEGIN')) {
      return crypto.createPrivateKey(privRaw);
    }
    const dBuf = Buffer.from(privRaw, 'base64url');
    const pubBuf = Buffer.from(pubRaw, 'base64url');
    if (dBuf.length !== 32 || pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
      return null;
    }
    const x = pubBuf.subarray(1, 33).toString('base64url');
    const y = pubBuf.subarray(33, 65).toString('base64url');
    return crypto.createPrivateKey({
      key: { kty: 'EC', crv: 'P-256', x, y, d: privRaw },
      format: 'jwk',
    });
  } catch {
    return null;
  }
}

export function isWebPushSupported(): boolean {
  if (process.env.VERCEL === '1') return false;
  if (isServerLocalOnlyEnv()) return false;
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const sub = process.env.VAPID_SUBJECT?.trim();
  if (!pub || !priv || !sub) return false;
  return parseVapidPrivateKey(priv, pub) !== null;
}

export function getVapidPublicKey(): string | null {
  return isWebPushSupported() ? (process.env.VAPID_PUBLIC_KEY?.trim() ?? null) : null;
}

export async function savePushSubscription(
  deviceId: string,
  rawSubscription: unknown,
): Promise<PushSubscriptionPayload> {
  const subscription = PushSubscriptionSchema.parse(rawSubscription);
  await ensureServerSchema();
  const client = getLibsqlClient();
  const now = Date.now();
  await client.execute({
    sql: `INSERT INTO ol_push_subscriptions (device_id, endpoint, updated_at, data)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(device_id) DO UPDATE SET
            endpoint = excluded.endpoint,
            updated_at = excluded.updated_at,
            data = excluded.data`,
    args: [deviceId, subscription.endpoint, now, JSON.stringify(subscription)],
  });
  return subscription;
}

export async function hasPushSubscription(deviceId: string): Promise<boolean> {
  await ensureServerSchema();
  const client = getLibsqlClient();
  const res = await client.execute({
    sql: 'SELECT 1 FROM ol_push_subscriptions WHERE device_id = ? LIMIT 1',
    args: [deviceId],
  });
  return res.rows.length > 0;
}

export async function deletePushSubscription(deviceId: string): Promise<void> {
  cancelRestPush(deviceId);
  await ensureServerSchema();
  const client = getLibsqlClient();
  await client.execute({
    sql: 'DELETE FROM ol_push_subscriptions WHERE device_id = ?',
    args: [deviceId],
  });
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function buildVapidAuthHeader(endpoint: string): string | null {
  if (!isAllowedPushEndpoint(endpoint)) return null;
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const sub = process.env.VAPID_SUBJECT?.trim();
  if (!pub || !priv || !sub) return null;

  const keyObj = parseVapidPrivateKey(priv, pub);
  if (!keyObj) return null;

  try {
    const origin = new URL(endpoint).origin;
    const header = base64UrlEncode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const payload = base64UrlEncode(
      JSON.stringify({
        aud: origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub,
      }),
    );
    const signingInput = `${header}.${payload}`;
    const sig = crypto.sign('sha256', Buffer.from(signingInput), {
      key: keyObj,
      dsaEncoding: 'ieee-p1363',
    });
    const jwt = `${signingInput}.${base64UrlEncode(sig)}`;
    return `vapid t=${jwt}, k=${pub}`;
  } catch {
    return null;
  }
}

async function deliverRestPush(deviceId: string): Promise<void> {
  scheduledTimers.delete(deviceId);
  if (!isWebPushSupported()) return;

  try {
    await ensureServerSchema();
    const client = getLibsqlClient();
    const res = await client.execute({
      sql: 'SELECT endpoint FROM ol_push_subscriptions WHERE device_id = ? LIMIT 1',
      args: [deviceId],
    });
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row || typeof row.endpoint !== 'string' || !isAllowedPushEndpoint(row.endpoint)) {
      return;
    }

    const authHeader = buildVapidAuthHeader(row.endpoint);
    if (!authHeader) return;

    const response = await fetch(row.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        TTL: '60',
        Urgency: 'high',
        'Content-Length': '0',
      },
    });

    if (response.status === 404 || response.status === 410) {
      await deletePushSubscription(deviceId);
    }
  } catch {
    // Best-effort delivery; client Wake Lock + Web Audio remain primary
  }
}

export function scheduleRestPush(
  deviceId: string,
  fireAtMs: number,
  _title = 'Rest Complete',
  _body = 'Time for your next set.',
): { scheduled: boolean; delayMs?: number } {
  void _title;
  void _body;
  if (!isWebPushSupported()) return { scheduled: false };
  cancelRestPush(deviceId);

  if (scheduledTimers.size >= MAX_SCHEDULED_TIMERS) {
    const oldestKey = scheduledTimers.keys().next().value;
    if (oldestKey) cancelRestPush(oldestKey);
  }

  const delayMs = Math.min(MAX_DELAY_MS, Math.max(0, Math.round(fireAtMs - Date.now())));
  const timer = setTimeout(() => {
    void deliverRestPush(deviceId);
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();

  scheduledTimers.set(deviceId, { timer, fireAtMs });
  return { scheduled: true, delayMs };
}

export function cancelRestPush(deviceId: string): boolean {
  const existing = scheduledTimers.get(deviceId);
  if (!existing) return false;
  clearTimeout(existing.timer);
  scheduledTimers.delete(deviceId);
  return true;
}

export function getScheduledPushCount(): number {
  return scheduledTimers.size;
}
