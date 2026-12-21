import { describe, it, expect, beforeEach } from 'vitest';
import { exportWorkoutsCsv, exportWeighInsCsv } from '@/lib/export/csv-export';
import { encodeWorkoutFit, fitCategoryFor, fitCrc } from '@/lib/export/fit-export';
import {
  clearWebdavConfigLocal,
  loadWebdavConfigLocal,
  runWebdavBackup,
  saveWebdavConfigLocal,
  testWebdavConnection,
} from '@/lib/backup/webdav';
import { exportBackupJson } from '@/lib/db/backup';
import { db } from '@/lib/db/openlyft-db';
import type { WorkoutSession } from '@/types/workout';

describe('CSV export, Garmin FIT & WebDAV backup', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    clearWebdavConfigLocal();
  });

  it('neutralizes CSV formula injection in notes/titles and matches openCalory weigh-in headers (Review Focus #2)', () => {
    const session: WorkoutSession = {
      id: 'w1',
      date: '2026-12-11',
      startedAt: 1700000000000,
      finishedAt: 1700003600000,
      durationSec: 3600,
      pausedSec: 0,
      name: '=SUM(A1)',
      createdAt: 1700000000000,
      updatedAt: 1700003600000,
      exercises: [
        {
          id: 'ex1',
          exerciseId: 'squat',
          nameSnapshot: '@Squat, Heavy',
          sets: [
            {
              id: 's1',
              phase: 'work',
              type: 'normal',
              done: true,
              weightKg: 100,
              reps: 5,
              rir: 2,
              note: '+1+1',
            },
            {
              id: 's2',
              phase: 'work',
              type: 'normal',
              done: true,
              weightKg: 100,
              reps: 5,
              note: "-cmd|' /C calc'!A0",
            },
          ],
        },
      ],
    };

    const csv = exportWorkoutsCsv([session], 'kg');
    expect(csv).toContain("'=SUM(A1)");
    expect(csv).toContain(`"'@Squat, Heavy"`);
    expect(csv).toContain("'+1+1");
    expect(csv).toContain("'-cmd|' /C calc'!A0");

    // Leading whitespace / newline before formula trigger must also be neutralized
    const trickyCsv = exportWorkoutsCsv(
      [{ ...session, id: 'w2', name: ' =SUM(B1)', exercises: [{ ...session.exercises[0], sets: [{ ...session.exercises[0].sets[0], note: '\n=HYPERLINK("x")', drops: [{ weightKg: 80, reps: 8 }] }] }] }],
      'kg',
    );
    expect(trickyCsv).toContain("' =SUM(B1)");
    expect(trickyCsv).toContain("'\n=HYPERLINK");
    expect(trickyCsv).toContain(',drop,80,kg,8,');

    const wCsv = exportWeighInsCsv([
      {
        id: 'wl1',
        date: '2026-12-11',
        weightKg: 80.5,
        source: 'openlyft',
        recordedAt: '2026-12-11T07:00:00.000Z',
        note: '=HYPERLINK("bad")',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ]);
    expect(wCsv.split('\n')[0].trim()).toBe('date,recordedAt,id,weightKg,weightLb,source,note');
    expect(wCsv).toContain(`"'=HYPERLINK(""bad"")"`);
  });

  it('produces a valid binary .FIT file with matching header and file CRC-16/ARC', () => {
    const session: WorkoutSession = {
      id: 'w_fit_1',
      date: '2026-12-11',
      startedAt: 1700000000000,
      finishedAt: 1700003600000,
      durationSec: 3600,
      pausedSec: 0,
      name: 'Upper Power',
      createdAt: 1700000000000,
      updatedAt: 1700003600000,
      exercises: [
        {
          id: 'ex1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          sets: [
            {
              id: 's1',
              phase: 'work',
              type: 'normal',
              done: true,
              completedAt: 1700000300000,
              weightKg: 100,
              reps: 5,
            },
          ],
        },
      ],
    };

    const fit = encodeWorkoutFit(session);
    expect(fit[0]).toBe(14);
    expect(new TextDecoder().decode(fit.slice(8, 12))).toBe('.FIT');

    // Verify header CRC (bytes 12..13)
    const view = new DataView(fit.buffer, fit.byteOffset, fit.byteLength);
    expect(view.getUint16(12, true)).toBe(fitCrc(fit.subarray(0, 12)));

    // Verify full-file CRC (last 2 bytes)
    expect(view.getUint16(fit.length - 2, true)).toBe(fitCrc(fit.subarray(0, fit.length - 2)));
  });

  it('isolates WebDAV credentials in localStorage and never leaks them into Dexie backup JSON (Review Focus #5)', async () => {
    saveWebdavConfigLocal({
      url: 'https://dav.example.com/openlyft/',
      username: 'lifter',
      password: 'SUPER_SECRET_PASSWORD',
      enabled: true,
      daily: true,
    });

    const loaded = loadWebdavConfigLocal();
    expect(loaded?.url).toBe('https://dav.example.com/openlyft/');
    expect(loaded?.password).toBe('SUPER_SECRET_PASSWORD');

    const backup = await exportBackupJson();
    expect(backup).not.toContain('SUPER_SECRET_PASSWORD');
    expect(backup).not.toContain('dav.example.com');

    // Verify client-direct GET/PUT/MKCOL flow with mocked fetch
    const calls: Array<{ method: string; url: string }> = [];
    const store = new Map<string, string>();
    let folderExists = false;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push({ method, url });
      if (method === 'MKCOL') {
        folderExists = true;
        return new Response('', { status: 201 });
      }
      if (method === 'PUT') {
        if (!folderExists) return new Response('missing', { status: 404 });
        store.set(url, String(init?.body ?? ''));
        return new Response('', { status: 201 });
      }
      if (method === 'GET') {
        const val = store.get(url);
        return val != null ? new Response(val, { status: 200 }) : new Response('not found', { status: 404 });
      }
      if (method === 'DELETE') {
        store.delete(url);
        return new Response('', { status: 204 });
      }
      return new Response('', { status: 405 });
    };

    const res = await runWebdavBackup(loaded!, { fetchFn: mockFetch, now: Date.parse('2026-12-11T08:00:00Z') });
    expect(res.name).toBe('openlyft-backup-2026-12-11.json');
    expect(calls.some((c) => c.method === 'MKCOL')).toBe(true);
    expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('openlyft-backups.json'))).toBe(true);

    const testRes = await testWebdavConnection(loaded!, { fetchFn: mockFetch });
    expect(testRes.ok).toBe(true);

    // Missing folder returning 404 on both index and folder GET must fail cleanly
    const missingRes = await testWebdavConnection(loaded!, {
      fetchFn: async () => new Response('Not Found', { status: 404 }),
    });
    expect(missingRes.ok).toBe(false);
  });

  it('classifies neck curls/extensions to FIT neck/shrug category without hijacking behind-neck lifts', () => {
    expect(fitCategoryFor('Plate Neck Curl', 'neck')).toBe(26);
    expect(fitCategoryFor('Lying Plate Neck Flexion', 'neck')).toBe(26);
    expect(fitCategoryFor('Cable Neck Curl', 'neck')).toBe(26);
    expect(fitCategoryFor('Custom Isometric', 'neck')).toBe(26);
    expect(fitCategoryFor('Cable Wide Grip Rear Pulldown Behind Neck', 'lats')).toBe(21);
    expect(fitCategoryFor('Smith Behind Neck Press', 'front-delts')).toBe(24);
  });
});
