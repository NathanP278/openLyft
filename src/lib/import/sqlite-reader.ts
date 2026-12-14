// Pure-TypeScript SQLite3 B-tree binary reader for offline FitNotes (.fitnotes/.db) imports.
// Adapted from GymMane's lib/services/sqlite_reader.dart (GPL-3.0, credit: InlitX).

export type SqliteCellValue = string | number | null;
export type SqliteRow = Record<string, SqliteCellValue>;

export class SqliteFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqliteFormatError';
  }
}

const SQLITE_MAGIC = 'SQLite format 3\0';
const MAX_PAYLOAD_BYTES = 64 * 1024 * 1024;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: false });
const TABLE_CONSTRAINT_KEYWORDS = new Set([
  'primary',
  'foreign',
  'unique',
  'check',
  'constraint',
]);

interface TableDef {
  rootPage: number;
  columns: Array<{ name: string; isRowId: boolean }>;
}

interface RawRecord {
  rowId: number;
  values: SqliteCellValue[];
}

export function looksLikeSqlite(bytes: Uint8Array): boolean {
  if (bytes.length < SQLITE_MAGIC.length) return false;
  for (let i = 0; i < SQLITE_MAGIC.length; i++) {
    if (bytes[i] !== SQLITE_MAGIC.charCodeAt(i)) return false;
  }
  return true;
}

function be16(b: Uint8Array, at: number): number {
  return ((b[at] << 8) | b[at + 1]) >>> 0;
}

function be32(b: Uint8Array, at: number): number {
  return (((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0);
}

function readVarint(b: Uint8Array, at: number): { value: number; length: number } | null {
  if (at < 0 || at >= b.length) return null;
  // Fast 1-byte SMI path (covers >90% of SQLite varints with zero BigInt allocations)
  const b0 = b[at];
  if ((b0 & 0x80) === 0) return { value: b0, length: 1 };
  // Fast 2-4 byte SMI path (up to 2^28 - 1)
  if (at + 1 >= b.length) return null;
  const b1 = b[at + 1];
  let smi = ((b0 & 0x7f) << 7) | (b1 & 0x7f);
  if ((b1 & 0x80) === 0) return { value: smi, length: 2 };
  if (at + 2 >= b.length) return null;
  const b2 = b[at + 2];
  smi = (smi << 7) | (b2 & 0x7f);
  if ((b2 & 0x80) === 0) return { value: smi, length: 3 };
  if (at + 3 >= b.length) return null;
  const b3 = b[at + 3];
  smi = (smi << 7) | (b3 & 0x7f);
  if ((b3 & 0x80) === 0) return { value: smi, length: 4 };

  // 5-9 byte fallback via BigInt for full 64-bit signed precision
  let value = BigInt(smi);
  const shift7 = BigInt(7);
  const shift8 = BigInt(8);
  for (let i = 4; i < 8; i++) {
    if (at + i >= b.length) return null;
    const byte = b[at + i];
    value = (value << shift7) | BigInt(byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return { value: Number(value), length: i + 1 };
    }
  }
  if (at + 8 >= b.length) return null;
  value = (value << shift8) | BigInt(b[at + 8]);
  const signed = BigInt.asIntN(64, value);
  return { value: Number(signed), length: 9 };
}

function serialTypeSize(serialType: number): number {
  if (serialType === 0 || serialType === 8 || serialType === 9) return 0;
  if (serialType === 1) return 1;
  if (serialType === 2) return 2;
  if (serialType === 3) return 3;
  if (serialType === 4) return 4;
  if (serialType === 5) return 6;
  if (serialType === 6 || serialType === 7) return 8;
  if (serialType >= 12) return (serialType - 12) >>> 1;
  return 0;
}

function decodeSignedInt(b: Uint8Array, at: number, size: number): number {
  if (size === 1) {
    const v = b[at];
    return v >= 0x80 ? v - 0x100 : v;
  }
  if (size === 2) {
    const v = (b[at] << 8) | b[at + 1];
    return v >= 0x8000 ? v - 0x10000 : v;
  }
  if (size === 3) {
    const v = (b[at] << 16) | (b[at + 1] << 8) | b[at + 2];
    return v >= 0x800000 ? v - 0x1000000 : v;
  }
  if (size === 4) {
    return (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3];
  }
  let acc = BigInt(0);
  const shift8 = BigInt(8);
  for (let i = 0; i < size; i++) {
    acc = (acc << shift8) | BigInt(b[at + i]);
  }
  return Number(BigInt.asIntN(size * 8, acc));
}

function decodeSerialValue(
  serialType: number,
  b: Uint8Array,
  at: number,
  size: number,
): SqliteCellValue {
  if (serialType === 0) return null;
  if (serialType === 8) return 0;
  if (serialType === 9) return 1;
  if (serialType === 7) {
    const view = new DataView(b.buffer, b.byteOffset + at, 8);
    return view.getFloat64(0, false);
  }
  if (serialType >= 1 && serialType <= 6) {
    return decodeSignedInt(b, at, size);
  }
  if (serialType >= 13 && serialType % 2 === 1) {
    return UTF8_DECODER.decode(b.subarray(at, at + size));
  }
  return null;
}

function decodeRecord(payload: Uint8Array): SqliteCellValue[] {
  const headerSize = readVarint(payload, 0);
  if (!headerSize || headerSize.value < headerSize.length || headerSize.value > payload.length) {
    return [];
  }

  const serialTypes: number[] = [];
  let cursor = headerSize.length;
  while (cursor < headerSize.value) {
    const st = readVarint(payload, cursor);
    if (!st) break;
    serialTypes.push(st.value);
    cursor += st.length;
  }

  let bodyCursor = headerSize.value;
  let truncated = false;
  const values: SqliteCellValue[] = [];
  for (const st of serialTypes) {
    if (truncated) {
      values.push(null);
      continue;
    }
    const size = serialTypeSize(st);
    if (size < 0 || bodyCursor + size > payload.length) {
      truncated = true;
      values.push(null);
      continue;
    }
    values.push(decodeSerialValue(st, payload, bodyCursor, size));
    bodyCursor += size;
  }
  return values;
}

function parseCreateTableColumns(sql: string): Array<{ name: string; isRowId: boolean }> {
  // Strip SQL single-line comments before locating table parentheses
  const cleanedSql = sql.replace(/--[^\n]*/g, '');
  const open = cleanedSql.indexOf('(');
  const close = cleanedSql.lastIndexOf(')');
  if (open < 0 || close <= open) return [];
  const body = cleanedSql.slice(open + 1, close);

  const parts: string[] = [];
  let depth = 0;
  let inQuote: string | null = null;
  let inBracket = false;
  let current = '';

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inQuote) {
      current += ch;
      if (ch === inQuote) {
        if (body[i + 1] === inQuote) {
          current += body[i + 1];
          i++;
        } else {
          inQuote = null;
        }
      }
      continue;
    }
    if (inBracket) {
      current += ch;
      if (ch === ']') inBracket = false;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inQuote = ch;
      current += ch;
      continue;
    }
    if (ch === '[') {
      inBracket = true;
      current += ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);

    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current);

  const columns: Array<{ name: string; isRowId: boolean }> = [];
  for (const rawPart of parts) {
    const trimmed = rawPart.trim();
    if (!trimmed) continue;

    const quotedMatch = /^(?:"((?:[^"]|"")+)"|`((?:[^`]|``)+)`|\[([^\]]+)\]|([^\s(]+))/.exec(trimmed);
    if (!quotedMatch) continue;
    const rawName =
      (quotedMatch[1]?.replace(/""/g, '"')) ??
      (quotedMatch[2]?.replace(/``/g, '`')) ??
      quotedMatch[3] ??
      quotedMatch[4] ??
      '';
    if (!rawName) continue;
    if (!quotedMatch[1] && !quotedMatch[2] && !quotedMatch[3] && TABLE_CONSTRAINT_KEYWORDS.has(rawName.toLowerCase())) {
      continue;
    }

    const lower = trimmed.toLowerCase();
    const isRowId = /\binteger\b/.test(lower) && /\bprimary\s+key\b/.test(lower);
    columns.push({ name: rawName, isRowId });
  }
  return columns;
}

class SqliteReader {
  constructor(
    private readonly bytes: Uint8Array,
    private readonly pageSize: number,
    private readonly usableSize: number,
  ) {}

  readTableTree(rootPage: number): RawRecord[] {
    const records: RawRecord[] = [];
    const visited = new Set<number>();
    this.walkPage(rootPage, records, visited, 0);
    return records;
  }

  private walkPage(page: number, out: RawRecord[], visited: Set<number>, depth: number): void {
    if (page < 1 || depth > 32 || visited.has(page)) return;
    visited.add(page);

    const start = (page - 1) * this.pageSize;
    if (start < 0 || start + this.pageSize > this.bytes.length) return;
    const pageLimit = start + this.usableSize;

    const headerOffset = page === 1 ? start + 100 : start;
    if (headerOffset + 8 > pageLimit) return;

    const pageType = this.bytes[headerOffset];
    const cellCount = be16(this.bytes, headerOffset + 3);

    if (pageType === 0x05) {
      const ptrsOffset = headerOffset + 12;
      if (ptrsOffset + cellCount * 2 > pageLimit) return;
      for (let i = 0; i < cellCount; i++) {
        const cellOffset = start + be16(this.bytes, ptrsOffset + i * 2);
        if (cellOffset + 4 > pageLimit) continue;
        this.walkPage(be32(this.bytes, cellOffset), out, visited, depth + 1);
      }
      const rightMostChild = be32(this.bytes, headerOffset + 8);
      this.walkPage(rightMostChild, out, visited, depth + 1);
      return;
    }

    if (pageType !== 0x0d) return;

    const ptrsOffset = headerOffset + 8;
    if (ptrsOffset + cellCount * 2 > pageLimit) return;

    for (let i = 0; i < cellCount; i++) {
      const cellOffset = start + be16(this.bytes, ptrsOffset + i * 2);
      if (cellOffset < headerOffset || cellOffset >= pageLimit) continue;

      let cursor = cellOffset;
      const payloadSize = readVarint(this.bytes, cursor);
      if (!payloadSize || payloadSize.value < 0 || payloadSize.value > this.bytes.length || payloadSize.value > MAX_PAYLOAD_BYTES) {
        continue;
      }
      cursor += payloadSize.length;

      const rowId = readVarint(this.bytes, cursor);
      if (!rowId) continue;
      cursor += rowId.length;

      const payload = this.readPayload(cursor, payloadSize.value, pageLimit);
      if (!payload) continue;
      out.push({ rowId: rowId.value, values: decodeRecord(payload) });
    }
  }

  private readPayload(at: number, totalBytes: number, pageLimit: number): Uint8Array | null {
    if (totalBytes < 0 || totalBytes > this.bytes.length || totalBytes > MAX_PAYLOAD_BYTES) {
      return null;
    }

    const maxLocal = this.usableSize - 35;
    if (totalBytes <= maxLocal) {
      if (at < 0 || at + totalBytes > pageLimit) return null;
      return this.bytes.subarray(at, at + totalBytes);
    }

    const minLocal = Math.floor(((this.usableSize - 12) * 32) / 255) - 23;
    let local = minLocal + ((totalBytes - minLocal) % (this.usableSize - 4));
    if (local > maxLocal) local = minLocal;
    if (local < 0 || at + local + 4 > pageLimit) return null;

    // Collect overflow chunks incrementally without pre-allocating untrusted totalBytes
    const chunks: Uint8Array[] = [this.bytes.subarray(at, at + local)];
    let collected = local;
    let nextPage = be32(this.bytes, at + local);
    let left = totalBytes - local;
    const seenOverflow = new Set<number>();

    while (nextPage > 0 && left > 0 && seenOverflow.size < 4096) {
      if (seenOverflow.has(nextPage)) break;
      seenOverflow.add(nextPage);

      const pageStart = (nextPage - 1) * this.pageSize;
      if (pageStart < 0 || pageStart + this.usableSize > this.bytes.length) break;

      const take = Math.min(left, this.usableSize - 4);
      if (collected + take > this.bytes.length) break;
      chunks.push(this.bytes.subarray(pageStart + 4, pageStart + 4 + take));
      collected += take;
      left -= take;
      nextPage = be32(this.bytes, pageStart);
    }

    const assembled = new Uint8Array(collected);
    let offset = 0;
    for (const chunk of chunks) {
      assembled.set(chunk, offset);
      offset += chunk.length;
    }
    return assembled;
  }
}

export function readSqliteTables(bytes: Uint8Array): Record<string, SqliteRow[]> {
  if (!(bytes instanceof Uint8Array) || bytes.length < 100 || !looksLikeSqlite(bytes)) {
    throw new SqliteFormatError('Invalid SQLite3 file: missing "SQLite format 3" header.');
  }

  let pageSize = be16(bytes, 16);
  if (pageSize === 1) pageSize = 65536;
  const isPowerOfTwo = pageSize >= 512 && pageSize <= 65536 && (pageSize & (pageSize - 1)) === 0;
  if (!isPowerOfTwo || bytes.length < pageSize) {
    throw new SqliteFormatError('Invalid SQLite3 file: unsupported or truncated page size.');
  }

  const textEncoding = be32(bytes, 56);
  if (textEncoding !== 0 && textEncoding !== 1) {
    throw new SqliteFormatError('Unsupported SQLite text encoding (only UTF-8 databases are supported).');
  }

  const reservedPerPage = bytes[20];
  const usableSize = pageSize - reservedPerPage;
  if (usableSize < 480) {
    throw new SqliteFormatError('Invalid SQLite3 file: usable page size too small.');
  }

  const rootPageType = bytes[100];
  if (rootPageType !== 0x05 && rootPageType !== 0x0d) {
    throw new SqliteFormatError('Invalid SQLite3 file: corrupt schema root page header.');
  }

  const reader = new SqliteReader(bytes, pageSize, usableSize);
  const masterRows = reader.readTableTree(1);
  const tables = new Map<string, TableDef>();

  for (const rec of masterRows) {
    const [type, name, , rootPage, sql] = rec.values;
    if (type !== 'table' || typeof name !== 'string' || !name) continue;
    if (typeof rootPage !== 'number' || rootPage < 1 || typeof sql !== 'string') continue;
    tables.set(name.toLowerCase(), {
      rootPage: Math.trunc(rootPage),
      columns: parseCreateTableColumns(sql),
    });
  }

  const result: Record<string, SqliteRow[]> = {};
  for (const [tableName, def] of tables.entries()) {
    const records = reader.readTableTree(def.rootPage);
    result[tableName] = records.map((rec) => {
      const row: SqliteRow = {};
      for (let i = 0; i < def.columns.length; i++) {
        const col = def.columns[i];
        const rawVal = i < rec.values.length ? rec.values[i] : null;
        row[col.name] = rawVal === null && col.isRowId ? rec.rowId : rawVal;
      }
      return row;
    });
  }

  return result;
}
