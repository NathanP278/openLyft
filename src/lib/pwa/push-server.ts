import crypto from 'node:crypto';
import { z } from 'zod';
import { ensureServerSchema, getLibsqlClient } from '@/lib/db/server-db';
import { isServerLocalOnlyEnv } from '@/lib/db/cloud-sync';

export const PushSubscriptionSchema = z.object({
  endpoint: z.string().url().refine((u) => u.startsWith('https://'), 'Push endpoint must use HTTPS'),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export type PushSubscriptionPayload = z.infer<typeof PushSubscriptionSchema>;

interface ScheduledEntry {
  timer: ReturnType<typeof setTimeout>;
  fireAtMs: number;
  title: string;
  body: string;
}

const MAX_DELAY_MS = 60 * 60_000;
const scheduledTimers = new Map<string, ScheduledEntry>();

export function isWebPushSupported(): boolean {
  if (process.env.VERCEL === '1') return false;
  if (isServerLocalOnlyEnv()) return false;
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const sub = process.env.VAPID_SUBJECT?.trim();
  return Boolean(pub && priv && sub);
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

function buildVapidAuthHeader(endpoint: string): string | null {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const sub = process.env.VAPID_SUBJECT?.trim();
  if (!pub || !priv || !sub) return null;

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
    const privPem = priv.includes('BEGIN')
      ? priv
      : undefined;
    if (!privPem) return null;
    const sig = crypto.sign('sha256', Buffer.from(signingInput), {
      key: privPem,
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
      sql: 'SELECT endpoint, data FROM ol_push_subscriptions WHERE device_id = ? LIMIT 1',
      args: [deviceId],
    });
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row || typeof row.endpoint !== 'string') return;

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
  title: string,
  body: string,
): { scheduled: boolean; delayMs?: number } {
  if (!isWebPushSupported()) return { scheduled: false };
  cancelRestPush(deviceId);

  const delayMs = Math.min(MAX_DELAY_MS, Math.max(0, Math.round(fireAtMs - Date.now())));
  const timer = setTimeout(() => {
    void deliverRestPush(deviceId);
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();

  scheduledTimers.set(deviceId, { timer, fireAtMs, title, body });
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
