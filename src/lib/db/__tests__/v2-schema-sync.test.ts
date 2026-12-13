import { beforeEach, describe, expect, it } from 'vitest';
import { db, SYNC_TABLE_NAMES } from '@/lib/db/openlyft-db';
import { exportBackupJson } from '@/lib/db/backup';
import { resetServerDbForTests, syncCentralTables } from '@/lib/db/server-db';
import { createDefaultUserSettings } from '@/lib/settings/modules';

describe('IndexedDB v2 schema & local-only progressPhotos', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('defaults smartSupersetScroll to true in createDefaultUserSettings', () => {
    const defaults = createDefaultUserSettings(0);
    expect(defaults.smartSupersetScroll).toBe(true);
  });

  it('supports put/get round-trips on exerciseNotes, bodyMeasurements (14-point), progressPhotos, and restDays', async () => {
    await db.exerciseNotes.put({
      exerciseId: 'barbell-bench-press',
      note: 'Retract scapulae and pause 1s on chest',
      updatedAt: 1000,
    });
    const note = await db.exerciseNotes.get('barbell-bench-press');
    expect(note?.note).toContain('Retract scapulae');

    await db.bodyMeasurements.put({
      id: 'bm_1',
      date: '2026-12-12',
      recordedAt: 2000,
      unit: 'cm',
      values: {
        neck: 39,
        shoulders: 122,
        chest: 104,
        leftBicep: 38,
        rightBicep: 38.5,
        leftForearm: 31,
        rightForearm: 31.2,
        waist: 81,
        abdomen: 83,
        hips: 96,
        leftThigh: 59,
        rightThigh: 59.5,
        leftCalf: 38,
        rightCalf: 38,
      },
      createdAt: 2000,
      updatedAt: 2000,
    });
    const bm = await db.bodyMeasurements.get('bm_1');
    expect(bm?.values?.abdomen).toBe(83);
    expect(bm?.values?.rightBicep).toBe(38.5);

    const photoBlob = new Blob(['webp-bytes'], { type: 'image/webp' });
    await db.progressPhotos.put({
      id: 'pp_1',
      date: '2026-12-12',
      pose: 'front',
      blob: photoBlob,
      mimeType: 'image/webp',
      width: 640,
      height: 800,
      note: 'Morning lighting',
      createdAt: 3000,
    });
    const photo = await db.progressPhotos.get('pp_1');
    expect(photo?.pose).toBe('front');
    expect(photo?.width).toBe(640);

    await db.restDays.put({
      date: '2026-12-11',
      note: 'Active recovery walk',
      updatedAt: 4000,
    });
    const restDay = await db.restDays.get('2026-12-11');
    expect(restDay?.note).toBe('Active recovery walk');
  });

  it('strictly excludes progressPhotos from SYNC_TABLE_NAMES and JSON backup exports', async () => {
    expect((SYNC_TABLE_NAMES as readonly string[]).includes('progressPhotos')).toBe(false);

    await db.progressPhotos.put({
      id: 'pp_local_only',
      date: '2026-12-12',
      pose: 'side',
      blob: new Blob(['secret-photo'], { type: 'image/webp' }),
      mimeType: 'image/webp',
      width: 400,
      height: 600,
      createdAt: 5000,
    });
    await db.exerciseNotes.put({
      exerciseId: 'barbell-squat',
      note: 'Brace hard',
      updatedAt: 5000,
    });
    await db.restDays.put({
      date: '2026-12-12',
      note: 'Rest',
      updatedAt: 5000,
    });

    const backupRaw = await exportBackupJson();
    const parsed = JSON.parse(backupRaw) as { tables: Record<string, unknown[]> };
    expect('progressPhotos' in parsed.tables).toBe(false);
    expect(parsed.tables.exerciseNotes).toHaveLength(1);
    expect(parsed.tables.restDays).toHaveLength(1);
  });

  it('includes exerciseNotes and restDays in SYNC_TABLE_NAMES and cloud sync round-trips while keeping progressPhotos local-only', async () => {
    expect((SYNC_TABLE_NAMES as readonly string[]).includes('exerciseNotes')).toBe(true);
    expect((SYNC_TABLE_NAMES as readonly string[]).includes('restDays')).toBe(true);
    expect((SYNC_TABLE_NAMES as readonly string[]).includes('progressPhotos')).toBe(false);

    resetServerDbForTests();
    const res = await syncCentralTables(
      {
        exerciseNotes: [{ exerciseId: 'barbell-squat', note: 'Drive knees out', updatedAt: 5000 }],
        restDays: [{ date: '2026-12-11', note: 'Walk', updatedAt: 5000 }],
      },
      'merge',
    );
    expect(res.tables.exerciseNotes).toHaveLength(1);
    expect(res.tables.exerciseNotes[0].note).toBe('Drive knees out');
    expect(res.tables.restDays).toHaveLength(1);
    expect(res.tables.restDays[0].date).toBe('2026-12-11');
  });
});
