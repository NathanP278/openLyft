import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '@/lib/db/openlyft-db';
import { validatePeerUrl } from '@/lib/suite/url-guard';
import {
  buildWeightDeepLink,
  exportOpenCaloryWeightHandoff,
  importOpenCaloryWeights,
} from '@/lib/suite/handoff';
import { GET as getSuiteStatus } from '@/app/api/suite/status/route';
import { POST as postSuiteSync } from '@/app/api/suite/sync/route';

describe('openSuite bridge security & openCalory v0.3.2 compatibility', () => {
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    await db.delete();
    await db.open();
    process.env = { ...originalEnv };
    delete process.env.OPENCALORY_URL;
    delete process.env.OPENCALORY_BRIDGE_KEY;
    delete process.env.OPENCALORY_ALLOW_PRIVATE_URL;
    delete process.env.SYNC_ACCESS_KEY;
    delete process.env.LOCAL_ONLY;
    delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('blocks private, loopback, metadata, and non-HTTPS SSRF targets unless explicitly allowed (Review Focus #1)', () => {
    expect(validatePeerUrl('http://169.254.169.254/latest/meta-data', false).ok).toBe(false);
    expect(validatePeerUrl('http://169.254.169.254/latest/meta-data', true).ok).toBe(false);
    expect(validatePeerUrl('http://[::ffff:169.254.169.254]/latest/meta-data', true).ok).toBe(false);
    expect(validatePeerUrl('https://metadata.google.internal./', false).ok).toBe(false);
    expect(validatePeerUrl('https://localhost./', false).ok).toBe(false);
    expect(validatePeerUrl('https://[fe90::1]/', false).ok).toBe(false);
    expect(validatePeerUrl('http://[fd00:ec2::254]/', true).ok).toBe(false);
    expect(validatePeerUrl('http://127.0.0.1:3000', false).ok).toBe(false);
    expect(validatePeerUrl('https://[::1]:3000', false).ok).toBe(false);
    expect(validatePeerUrl('https://10.0.0.5', false).ok).toBe(false);
    expect(validatePeerUrl('https://192.168.1.50', false).ok).toBe(false);
    expect(validatePeerUrl('http://opencalory:3000', false).ok).toBe(false);
    expect(validatePeerUrl('http://opencalory.example.com', false).ok).toBe(false);
    expect(validatePeerUrl('https://user:pass@opencalory.example.com', false).ok).toBe(false);

    expect(validatePeerUrl('http://opencalory:3000', true).ok).toBe(true);
    expect(validatePeerUrl('http://127.0.0.1:3001', true).ok).toBe(true);
    expect(validatePeerUrl('https://opencalory.example.com', false).ok).toBe(true);
  });

  it('rejects SSRF targets with 400 on /api/suite/sync and never leaks OPENCALORY_BRIDGE_KEY on /api/suite/status (Review Focus #1)', async () => {
    process.env.OPENCALORY_URL = 'http://169.254.169.254/latest/meta-data';
    process.env.OPENCALORY_BRIDGE_KEY = 'SUPER_SECRET_BRIDGE_KEY_999';

    const statusRes = await getSuiteStatus(new Request('http://localhost/api/suite/status'));
    const statusText = await statusRes.text();
    expect(statusText).not.toContain('SUPER_SECRET_BRIDGE_KEY_999');
    expect(JSON.parse(statusText).configured).toBe(false);

    const syncReq = new Request('http://localhost/api/suite/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncWeight: true }),
    });
    const syncRes = await postSuiteSync(syncReq);
    expect(syncRes.status).toBe(400);
    const syncText = await syncRes.text();
    expect(syncText).not.toContain('SUPER_SECRET_BRIDGE_KEY_999');
  });

  it('never leaks bridge key when configured validly and falls back cleanly to openCalory v0.3.2 /api/weight/* routes', async () => {
    process.env.OPENCALORY_URL = 'https://calory.example.com';
    process.env.OPENCALORY_BRIDGE_KEY = 'BRIDGE_SECRET_TOKEN_XYZ';

    const statusRes = await getSuiteStatus(new Request('http://localhost/api/suite/status'));
    expect(statusRes.status).toBe(200);
    const statusBody = await statusRes.json();
    expect(statusBody).toEqual({
      configured: true,
      mode: 'rest-bridge',
      peerHost: 'calory.example.com',
    });
    expect(JSON.stringify(statusBody)).not.toContain('BRIDGE_SECRET_TOKEN_XYZ');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/suite/bridge')) {
        return new Response('Not Found', { status: 404 });
      }
      if (url.includes('/api/weight/latest')) {
        return new Response(
          JSON.stringify({
            id: 'w_cal_1',
            date: '2026-12-11',
            weight_kg: 77.8,
            weight_lb: 171.52,
            recorded_at: '2026-12-11T06:30:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/weight/import')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    const syncReq = new Request('http://localhost/api/suite/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncWeight: true,
        weightLogs: [
          {
            id: 'w_ol_1',
            date: '2026-12-11',
            weightKg: 78.1,
            source: 'openlyft',
            recordedAt: '2026-12-11T08:00:00.000Z',
            createdAt: 1000,
            updatedAt: 2000,
          },
        ],
      }),
    });

    const syncRes = await postSuiteSync(syncReq);
    expect(syncRes.status).toBe(200);
    const syncJson = await syncRes.json();
    expect(syncJson.ok).toBe(true);
    expect(syncJson.protocol).toBe('opencalory-v0.3-fallback');
    expect(syncJson.pulledWeights).toHaveLength(1);
    expect(syncJson.pulledWeights[0].weightKg).toBe(77.8);
    expect(syncJson.pushedWeights).toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('emits an exact openCalory v2 backup envelope with source=manual and imports JSON/CSV weights cleanly (Review Focus #4)', async () => {
    const raw = exportOpenCaloryWeightHandoff([
      {
        id: 'w_1',
        date: '2026-12-11',
        weightKg: 78.2,
        source: 'openlyft',
        recordedAt: '2026-12-11T07:00:00.000Z',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    const parsed = JSON.parse(raw);
    expect(parsed.version).toBe(2);
    expect(parsed.tables.foodLogs).toEqual([]);
    expect(parsed.tables.foodsCache).toEqual([]);
    expect(parsed.tables.customRecipes).toEqual([]);
    expect(parsed.tables.userGoals).toEqual([]);
    expect(parsed.tables.pinnedFoods).toEqual([]);
    expect(parsed.tables.weightLogs[0].source).toBe('manual');

    // Import back via JSON and CSV
    const jsonImport = await importOpenCaloryWeights(raw);
    expect(jsonImport.imported).toBe(1);

    const csv = [
      'date,recordedAt,id,weightKg,weightLb,source,note',
      '2026-12-12,2026-12-12T07:00:00.000Z,w_2,77.9,171.74,manual,Morning',
    ].join('\n');
    const csvImport = await importOpenCaloryWeights(csv);
    expect(csvImport.imported).toBe(1);
    expect((await db.weightLogs.get('w_2'))?.weightKg).toBe(77.9);

    const link = buildWeightDeepLink('https://calory.example.com/', { weightKg: 78.2, date: '2026-12-11' });
    expect(link).toBe('https://calory.example.com/?suiteImport=weight&kg=78.2&date=2026-12-11');
    expect(() => buildWeightDeepLink('javascript:alert(1)', { weightKg: 78.2, date: '2026-12-11' })).toThrow();
  });

  it('surfaces upstream 401 errors in v0.3.2 fallback instead of returning false 200 ok', async () => {
    process.env.OPENCALORY_URL = 'https://calory.example.com';
    process.env.OPENCALORY_BRIDGE_KEY = 'WRONG_KEY';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/suite/bridge')) return new Response('Not Found', { status: 404 });
      if (url.includes('/api/weight/latest')) return new Response('Unauthorized', { status: 401 });
      return new Response('unexpected', { status: 500 });
    });

    const res = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ syncWeight: true }),
      }),
    );
    expect(res.status).toBe(502);
  });

  it('deduplicates v0.3 fallback pushes matching pulled by id or same date and weight', async () => {
    process.env.OPENCALORY_URL = 'https://calory.example.com';
    process.env.OPENCALORY_BRIDGE_KEY = 'BRIDGE_SECRET_TOKEN_XYZ';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/suite/bridge')) return new Response('Not Found', { status: 404 });
      if (url.includes('/api/weight/latest')) {
        return new Response(
          JSON.stringify({
            id: 'w_cal_1',
            date: '2026-12-11',
            weight_kg: 77.8,
            recorded_at: '2026-12-11T06:30:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/weight/import')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    // Matching by id
    const resById = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: true,
          weightLogs: [
            {
              id: 'w_cal_1',
              date: '2026-12-11',
              weightKg: 78.4,
              source: 'openlyft',
              recordedAt: '2026-12-11T09:00:00.000Z',
              createdAt: 1000,
              updatedAt: 3000,
            },
          ],
        }),
      }),
    );
    expect(resById.status).toBe(200);
    expect((await resById.json()).pushedWeights).toBe(0);

    // Matching by same date and weight within 0.01 kg
    const resByDateWeight = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: true,
          weightLogs: [
            {
              id: 'w_local_same',
              date: '2026-12-11',
              weightKg: 77.805,
              source: 'openlyft',
              recordedAt: '2026-12-11T09:00:00.000Z',
              createdAt: 1000,
              updatedAt: 3000,
            },
          ],
        }),
      }),
    );
    expect(resByDateWeight.status).toBe(200);
    expect((await resByDateWeight.json()).pushedWeights).toBe(0);

    const importCalls = fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/weight/import'));
    expect(importCalls).toHaveLength(0);
  });

  it('skips v0.3 fallback push when local same-date entry has older or equal recordedAt', async () => {
    process.env.OPENCALORY_URL = 'https://calory.example.com';
    process.env.OPENCALORY_BRIDGE_KEY = 'BRIDGE_SECRET_TOKEN_XYZ';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/suite/bridge')) return new Response('Not Found', { status: 404 });
      if (url.includes('/api/weight/latest')) {
        return new Response(
          JSON.stringify({
            id: 'w_cal_1',
            date: '2026-12-11',
            weight_kg: 77.8,
            recorded_at: '2026-12-11T06:30:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/weight/import')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    const olderRes = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: true,
          weightLogs: [
            {
              id: 'w_ol_older',
              date: '2026-12-11',
              weightKg: 78.2,
              source: 'openlyft',
              recordedAt: '2026-12-11T06:00:00.000Z',
              createdAt: 1000,
              updatedAt: 9999999999999,
            },
          ],
        }),
      }),
    );
    expect(olderRes.status).toBe(200);
    expect((await olderRes.json()).pushedWeights).toBe(0);

    const equalRes = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: true,
          weightLogs: [
            {
              id: 'w_ol_equal',
              date: '2026-12-11',
              weightKg: 78.2,
              source: 'openlyft',
              recordedAt: '2026-12-11T06:30:00.000Z',
              createdAt: 1000,
              updatedAt: 9999999999999,
            },
          ],
        }),
      }),
    );
    expect(equalRes.status).toBe(200);
    expect((await equalRes.json()).pushedWeights).toBe(0);

    const importCalls = fetchSpy.mock.calls.filter(([u]) => String(u).endsWith('/api/weight/import'));
    expect(importCalls).toHaveLength(0);
  });

  it('skips v0.3 fallback push when all local entries have updatedAt <= lastSyncedAt and pushes at most 1 newest qualifying entry', async () => {
    process.env.OPENCALORY_URL = 'https://calory.example.com';
    process.env.OPENCALORY_BRIDGE_KEY = 'BRIDGE_SECRET_TOKEN_XYZ';

    const importPayloads: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/suite/bridge')) return new Response('Not Found', { status: 404 });
      if (url.includes('/api/weight/latest')) {
        return new Response(
          JSON.stringify({
            id: 'w_cal_1',
            date: '2026-12-10',
            weight_kg: 77.8,
            recorded_at: '2026-12-10T06:30:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/weight/import')) {
        importPayloads.push(JSON.parse(String(init?.body ?? '{}')));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    // All local entries have updatedAt <= lastSyncedAt -> 0 pushes
    const staleRes = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: true,
          lastSyncedAt: 5000,
          weightLogs: [
            {
              id: 'w_old_1',
              date: '2026-12-11',
              weightKg: 78.1,
              source: 'openlyft',
              recordedAt: '2026-12-11T08:00:00.000Z',
              createdAt: 1000,
              updatedAt: 4000,
            },
            {
              id: 'w_old_2',
              date: '2026-12-12',
              weightKg: 78.3,
              source: 'openlyft',
              recordedAt: '2026-12-12T08:00:00.000Z',
              createdAt: 1000,
              updatedAt: 5000,
            },
          ],
        }),
      }),
    );
    expect(staleRes.status).toBe(200);
    expect((await staleRes.json()).pushedWeights).toBe(0);
    expect(importPayloads).toHaveLength(0);

    // Multiple qualifying entries -> at most 1 POST for the single newest entry by recordedAt
    const multiRes = await postSuiteSync(
      new Request('http://localhost/api/suite/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          syncWeight: true,
          lastSyncedAt: 5000,
          weightLogs: [
            {
              id: 'w_new_earlier_recorded_higher_updated',
              date: '2026-12-11',
              weightKg: 78.0,
              source: 'openlyft',
              recordedAt: '2026-12-11T08:00:00.000Z',
              createdAt: 6000,
              updatedAt: 9000,
            },
            {
              id: 'w_new_latest_recorded',
              date: '2026-12-12',
              weightKg: 77.5,
              source: 'openlyft',
              recordedAt: '2026-12-12T09:15:00.000Z',
              createdAt: 6000,
              updatedAt: 7000,
            },
          ],
        }),
      }),
    );
    expect(multiRes.status).toBe(200);
    expect((await multiRes.json()).pushedWeights).toBe(1);
    expect(importPayloads).toHaveLength(1);
    expect(importPayloads[0]).toMatchObject({
      weight_kg: 77.5,
      date: '2026-12-12',
      recorded_at: '2026-12-12T09:15:00.000Z',
    });
  });
});
