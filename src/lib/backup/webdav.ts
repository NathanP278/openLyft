// Client-direct browser WebDAV daily backup (GET/PUT/DELETE/MKCOL only; zero PROPFIND).
// Credentials stay strictly in device-only localStorage['openlyft_webdav_v1'] and are NEVER
// persisted to Dexie userSettings, exportBackupJson(), or /api/db/sync payloads.
// Adapted from openGym's frontend/src/lib/webdav.js (AGPL-3.0, credit: DuarteSantos8).

import { exportBackupJson, importBackupJson, type ImportBackupResult } from '@/lib/db/backup';

export const WEBDAV_STORAGE_KEY = 'openlyft_webdav_v1';
export const WEBDAV_INDEX_NAME = 'openlyft-backups.json';
export const WEBDAV_KEEP = 14;
export const WEBDAV_DUE_MS = 20 * 3_600_000;
const BACKUP_NAME_RE = /^openlyft-backup-\d{4}-\d{2}-\d{2}\.json$/;

export interface WebdavConfig {
  url: string;
  username: string;
  password: string;
  enabled: boolean;
  daily?: boolean;
  lastOkAt?: number;
  lastStatus?: { ok: boolean; at: number; name?: string; message?: string };
}

export interface WebdavIndexEntry {
  name: string;
  at: number;
  size: number;
}

export class WebdavError extends Error {
  constructor(
    public readonly code: 'bad-url' | 'auth' | 'forbidden' | 'missing' | 'full' | 'network' | 'http',
    public readonly status = 0,
    message?: string,
  ) {
    super(message ?? `WebDAV error (${code})`);
    this.name = 'WebdavError';
  }
}

function getLocalStorageSafe(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function normalizeWebdavFolderUrl(raw: string): string | null {
  let trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  u.hash = '';
  u.search = '';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.toString();
}

export function loadWebdavConfigLocal(): WebdavConfig | null {
  const ls = getLocalStorageSafe();
  if (!ls) return null;
  try {
    const raw = ls.getItem(WEBDAV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WebdavConfig>;
    const normalizedUrl = normalizeWebdavFolderUrl(String(parsed.url ?? ''));
    if (!normalizedUrl) return null;
    return {
      url: normalizedUrl,
      username: String(parsed.username ?? '').slice(0, 200),
      password: String(parsed.password ?? ''),
      enabled: parsed.enabled === true,
      daily: parsed.daily !== false,
      lastOkAt: Number.isFinite(parsed.lastOkAt) ? parsed.lastOkAt : undefined,
      lastStatus: parsed.lastStatus,
    };
  } catch {
    return null;
  }
}

export function saveWebdavConfigLocal(cfg: WebdavConfig): WebdavConfig {
  const normalizedUrl = normalizeWebdavFolderUrl(cfg.url);
  if (!normalizedUrl) {
    throw new WebdavError('bad-url', 0, 'Invalid WebDAV folder URL.');
  }
  const existing = loadWebdavConfigLocal();
  const clean: WebdavConfig = {
    url: normalizedUrl,
    username: cfg.username.slice(0, 200),
    password: cfg.password,
    enabled: cfg.enabled,
    daily: cfg.daily !== false,
    lastOkAt: cfg.lastOkAt ?? existing?.lastOkAt,
    lastStatus: cfg.lastStatus ?? existing?.lastStatus,
  };
  const ls = getLocalStorageSafe();
  ls?.setItem(WEBDAV_STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

export function clearWebdavConfigLocal(): void {
  getLocalStorageSafe()?.removeItem(WEBDAV_STORAGE_KEY);
}

function buildBasicAuthHeader(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `Basic ${btoa(bin)}`;
}

function statusToError(status: number): WebdavError {
  if (status === 401) return new WebdavError('auth', status, 'WebDAV authentication failed (401).');
  if (status === 403) return new WebdavError('forbidden', status, 'WebDAV folder write forbidden (403).');
  if (status === 404 || status === 409) return new WebdavError('missing', status, 'WebDAV folder not found (404).');
  if (status === 507) return new WebdavError('full', status, 'WebDAV server storage is full (507).');
  return new WebdavError('http', status, `WebDAV server returned HTTP ${status}.`);
}

function formatBackupFileName(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `openlyft-backup-${y}-${m}-${day}.json`;
}

function cleanIndexEntries(doc: unknown): WebdavIndexEntry[] {
  if (!doc || typeof doc !== 'object' || !Array.isArray((doc as { backups?: unknown }).backups)) {
    return [];
  }
  const seen = new Set<string>();
  const out: WebdavIndexEntry[] = [];
  for (const item of (doc as { backups: unknown[] }).backups) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.name !== 'string' || !BACKUP_NAME_RE.test(rec.name) || seen.has(rec.name)) continue;
    seen.add(rec.name);
    out.push({
      name: rec.name,
      at: typeof rec.at === 'number' && Number.isFinite(rec.at) ? rec.at : 0,
      size: typeof rec.size === 'number' && Number.isFinite(rec.size) ? rec.size : 0,
    });
  }
  return out.sort((a, b) => b.name.localeCompare(a.name) || b.at - a.at);
}

function createDavClient(cfg: WebdavConfig, fetchFn: typeof fetch = fetch) {
  const base = normalizeWebdavFolderUrl(cfg.url);
  if (!base) throw new WebdavError('bad-url', 0, 'Invalid WebDAV folder URL.');
  const auth = buildBasicAuthHeader(cfg.username, cfg.password);

  const call = async (method: string, name: string | null, body?: string, contentType?: string) => {
    const targetUrl = name === null ? base : `${base}${encodeURIComponent(name)}`;
    const headers: Record<string, string> = { Authorization: auth };
    if (contentType) headers['Content-Type'] = contentType;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 15_000) : null;
    try {
      return await fetchFn(targetUrl, {
        method,
        headers,
        ...(body !== undefined ? { body } : {}),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } catch {
      throw new WebdavError(
        'network',
        0,
        'Could not reach WebDAV server. Ensure the server allows browser CORS for this origin.',
      );
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
    }
  };

  return {
    async probeFolder(): Promise<void> {
      const res = await call('GET', null);
      // WebDAV folders return 200/204/207/301/302 or 405 (if directory listing disabled);
      // 401/403/404/409/5xx indicate invalid auth or missing folder path.
      if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 409 || res.status >= 500) {
        throw statusToError(res.status);
      }
    },
    async get(name: string): Promise<string | null> {
      const res = await call('GET', name);
      if (res.status === 404) return null;
      if (!res.ok) throw statusToError(res.status);
      return res.text();
    },
    async put(name: string, text: string): Promise<void> {
      let res = await call('PUT', name, text, 'application/json');
      if (res.status === 404 || res.status === 409) {
        const mk = await call('MKCOL', null);
        if (!mk.ok && mk.status !== 405) {
          throw statusToError(mk.status === 401 ? 401 : res.status);
        }
        res = await call('PUT', name, text, 'application/json');
      }
      if (!res.ok) throw statusToError(res.status);
    },
    async del(name: string): Promise<void> {
      const res = await call('DELETE', name);
      if (!res.ok && res.status !== 404) throw statusToError(res.status);
    },
    async index(): Promise<WebdavIndexEntry[]> {
      const raw = await this.get(WEBDAV_INDEX_NAME);
      if (!raw) return [];
      try {
        return cleanIndexEntries(JSON.parse(raw));
      } catch {
        return [];
      }
    },
  };
}

export async function testWebdavConnection(
  cfg: WebdavConfig,
  opts: { fetchFn?: typeof fetch } = {},
): Promise<{ ok: true; backupCount: number } | { ok: false; error: string }> {
  try {
    const client = createDavClient(cfg, opts.fetchFn);
    const rawIndex = await client.get(WEBDAV_INDEX_NAME);
    if (rawIndex !== null) {
      let list: WebdavIndexEntry[] = [];
      try {
        list = cleanIndexEntries(JSON.parse(rawIndex));
      } catch {
        list = [];
      }
      return { ok: true, backupCount: list.length };
    }
    // Index file doesn't exist yet — probe the folder itself so 404 typos don't falsely succeed
    await client.probeFolder();
    return { ok: true, backupCount: 0 };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'WebDAV connection failed.' };
  }
}

export async function listWebdavBackups(
  cfg: WebdavConfig,
  opts: { fetchFn?: typeof fetch } = {},
): Promise<WebdavIndexEntry[]> {
  const client = createDavClient(cfg, opts.fetchFn);
  return client.index();
}

export async function runWebdavBackup(
  cfg: WebdavConfig,
  opts: { fetchFn?: typeof fetch; now?: number } = {},
): Promise<{ name: string; size: number; at: number; pruned: number }> {
  const now = opts.now ?? Date.now();
  const client = createDavClient(cfg, opts.fetchFn);
  const payload = await exportBackupJson();
  const name = formatBackupFileName(now);

  await client.put(name, payload);
  const existing = await client.index();
  const updated = cleanIndexEntries({
    backups: [{ name, at: now, size: payload.length }, ...existing.filter((b) => b.name !== name)],
  });
  const kept = updated.slice(0, WEBDAV_KEEP);
  const dropped = updated.slice(WEBDAV_KEEP);

  await client.put(
    WEBDAV_INDEX_NAME,
    JSON.stringify({ v: 1, app: 'openLyft', backups: kept }, null, 2),
  );

  for (const old of dropped) {
    try {
      await client.del(old.name);
    } catch {
      // Leave failed deletes for next run
    }
  }

  saveWebdavConfigLocal({
    ...cfg,
    lastOkAt: now,
    lastStatus: { ok: true, at: now, name },
  });

  return { name, size: payload.length, at: now, pruned: dropped.length };
}

export async function restoreWebdavBackup(
  cfg: WebdavConfig,
  fileName: string,
  mode: 'merge' | 'replace' = 'merge',
  opts: { fetchFn?: typeof fetch } = {},
): Promise<ImportBackupResult> {
  if (!BACKUP_NAME_RE.test(fileName)) {
    throw new Error('Invalid openLyft backup filename.');
  }
  const client = createDavClient(cfg, opts.fetchFn);
  const raw = await client.get(fileName);
  if (!raw) throw new WebdavError('missing', 404, 'Backup file not found on WebDAV server.');
  return importBackupJson(raw, mode);
}

export async function maybeRunDailyWebdavBackup(
  opts: { fetchFn?: typeof fetch; now?: number } = {},
): Promise<boolean> {
  const cfg = loadWebdavConfigLocal();
  if (!cfg || !cfg.enabled || cfg.daily === false) return false;
  const now = opts.now ?? Date.now();
  if (cfg.lastOkAt && now - cfg.lastOkAt < WEBDAV_DUE_MS) return false;
  try {
    await runWebdavBackup(cfg, opts);
    return true;
  } catch (err) {
    saveWebdavConfigLocal({
      ...cfg,
      lastStatus: {
        ok: false,
        at: now,
        message: err instanceof Error ? err.message : 'WebDAV backup failed',
      },
    });
    return false;
  }
}
