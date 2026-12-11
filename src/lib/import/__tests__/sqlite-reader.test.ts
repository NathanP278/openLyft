import { describe, it, expect } from 'vitest';
import { readSqliteTables, SqliteFormatError } from '@/lib/import/sqlite-reader';

describe('pure-TS SQLite3 B-tree reader', () => {
  it('rejects non-SQLite, empty, or truncated buffers cleanly (Review Focus #3)', () => {
    expect(() => readSqliteTables(new Uint8Array([]))).toThrow(SqliteFormatError);
    expect(() => readSqliteTables(new Uint8Array([1, 2, 3, 4]))).toThrow(/sqlite/i);
    expect(() => readSqliteTables(new TextEncoder().encode('not a database file at all'))).toThrow(/sqlite/i);

    // Valid magic header but truncated before first full page
    const truncated = new Uint8Array(64);
    truncated.set(new TextEncoder().encode('SQLite format 3\0'), 0);
    truncated[16] = 0x10; // page size 4096
    truncated[17] = 0x00;
    expect(() => readSqliteTables(truncated)).toThrow(/sqlite/i);
  });

  it('rejects corrupt page headers and cyclic interior pointers without hanging (Review Focus #3)', () => {
    const corrupt = new Uint8Array(4096);
    corrupt.set(new TextEncoder().encode('SQLite format 3\0'), 0);
    corrupt[16] = 0x10;
    corrupt[17] = 0x00; // page size 4096
    // Page 1 header at offset 100: interior table page pointing right-child back to page 1 (cycle)
    corrupt[100] = 0x05;
    corrupt[103] = 0x00;
    corrupt[104] = 0x00; // 0 cells
    corrupt[108] = 0x00;
    corrupt[109] = 0x00;
    corrupt[110] = 0x00;
    corrupt[111] = 0x01; // right-most child = page 1 (cycle)
    expect(readSqliteTables(corrupt)).toEqual({});

    // Corrupt page 1 pageType (0xFF) must throw SqliteFormatError
    const badRoot = new Uint8Array(4096);
    badRoot.set(new TextEncoder().encode('SQLite format 3\0'), 0);
    badRoot[16] = 0x10;
    badRoot[100] = 0xff;
    expect(() => readSqliteTables(badRoot)).toThrow(SqliteFormatError);

    // Corrupt huge payloadSize varint on leaf page must not crash with RangeError / OOM
    const hugePayload = new Uint8Array(4096);
    hugePayload.set(new TextEncoder().encode('SQLite format 3\0'), 0);
    hugePayload[16] = 0x10;
    hugePayload[100] = 0x0d; // leaf table page
    hugePayload[104] = 0x01; // 1 cell
    hugePayload[108] = 0x01;
    hugePayload[109] = 0x00; // cell pointer at offset 256
    // 6-byte varint encoding huge payload (~100 GB)
    hugePayload.set([0xff, 0xff, 0xff, 0xff, 0xff, 0x01, 0x01], 256);
    expect(() => readSqliteTables(hugePayload)).not.toThrow();
  });

  it('parses sqlite_master, INTEGER PRIMARY KEY rowids, floats, NULLs, interior B-tree splits, and overflow payloads', async () => {
    const { createClient } = await import('@libsql/client');
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');

    const tmp = path.join(os.tmpdir(), `fitnotes-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
    const client = createClient({ url: `file:${tmp}` });
    try {
      await client.executeMultiple(`
        PRAGMA page_size = 512;
        CREATE TABLE exercise (_id INTEGER PRIMARY KEY, name TEXT NOT NULL, category_id INTEGER);
        CREATE TABLE training_log (
          _id INTEGER PRIMARY KEY,
          exercise_id INTEGER,
          date TEXT,
          metric_weight REAL,
          reps INTEGER,
          comment TEXT
        );
        INSERT INTO exercise VALUES (1, 'Barbell Bench Press', 2);
        INSERT INTO exercise VALUES (2, 'Pull Up', NULL);
      `);

      // Insert 120 rows + a long overflow comment (>1200 bytes on 512B pages) to exercise 0x05 interior pages & overflow chains
      const longNote = 'Paused tempo rep '.repeat(80);
      const stmts = [];
      for (let i = 1; i <= 120; i++) {
        stmts.push({
          sql: 'INSERT INTO training_log (_id, exercise_id, date, metric_weight, reps, comment) VALUES (?, ?, ?, ?, ?, ?)',
          args: [i, i % 2 === 0 ? 2 : 1, '2026-12-10', 102.5, i, i === 1 ? longNote : i === 2 ? null : `Set ${i}`],
        });
      }
      await client.batch(stmts, 'write');
      client.close();

      const bytes = new Uint8Array(fs.readFileSync(tmp));
      const tables = readSqliteTables(bytes);

      expect(tables.exercise).toEqual([
        { _id: 1, name: 'Barbell Bench Press', category_id: 2 },
        { _id: 2, name: 'Pull Up', category_id: null },
      ]);
      expect(tables.training_log).toHaveLength(120);
      expect(tables.training_log[0]).toEqual({
        _id: 1,
        exercise_id: 1,
        date: '2026-12-10',
        metric_weight: 102.5,
        reps: 1,
        comment: longNote,
      });
      expect(tables.training_log[1]).toEqual({
        _id: 2,
        exercise_id: 2,
        date: '2026-12-10',
        metric_weight: 102.5,
        reps: 2,
        comment: null,
      });
      expect(tables.training_log[119]._id).toBe(120);
      expect(tables.training_log[119].reps).toBe(120);
    } finally {
      try { client.close(); } catch { /* ignore */ }
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* Windows native handle release */ }
    }
  });
});
