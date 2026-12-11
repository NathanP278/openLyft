import { db } from '@/lib/db/openlift-db';
import { parseCsvNumber, parseCsvRows, parseFlexibleDate, round2 } from '@/lib/import/types';
import { lbToKg } from '@/lib/units';
import type { WeightLogEntry, WeightLogSource } from '@/types/suite';

const MIN_WEIGHT_KG = 20;
const MAX_WEIGHT_KG = 400;

/**
 * Emits an exact openCalory v0.3.2 `OpenCaloryBackupV2` JSON envelope so Local-Only users
 * can import it into openCalory via Merge without touching foodLogs or tripping source enum validation.
 */
export function exportOpenCaloryWeightHandoff(
  weightLogs: WeightLogEntry[],
  allowOpenLiftSource = false,
): string {
  const mapped = weightLogs
    .filter((w) => Number.isFinite(w.weightKg) && w.weightKg >= MIN_WEIGHT_KG && w.weightKg <= MAX_WEIGHT_KG)
    .map((w) => ({
      id: w.id,
      date: w.date,
      weightKg: round2(w.weightKg),
      ...(w.note ? { note: w.note } : {}),
      source: (w.source === 'openlift' && !allowOpenLiftSource ? 'manual' : w.source) as WeightLogSource,
      recordedAt: w.recordedAt,
      createdAt: w.createdAt,
      updatedAt: w.updatedAt,
    }));

  return JSON.stringify(
    {
      version: 2,
      exportedAt: Date.now(),
      tables: {
        foodLogs: [],
        foodsCache: [],
        customRecipes: [],
        userGoals: [],
        weightLogs: mapped,
        pinnedFoods: [],
      },
    },
    null,
    2,
  );
}

function normalizeSource(raw: unknown): WeightLogSource {
  if (raw === 'apple_health' || raw === 'openlift' || raw === 'manual') return raw;
  return 'manual';
}

function parseJsonWeightEntries(rawText: string): WeightLogEntry[] {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid openCalory JSON payload.');
  }
  const doc = parsed as Record<string, unknown>;
  const rawList =
    doc.tables && typeof doc.tables === 'object' && Array.isArray((doc.tables as Record<string, unknown>).weightLogs)
      ? ((doc.tables as Record<string, unknown>).weightLogs as unknown[])
      : Array.isArray(doc.weightLogs)
        ? doc.weightLogs
        : null;

  if (!rawList) {
    throw new Error('JSON file does not contain openCalory weightLogs.');
  }

  const now = Date.now();
  const out: WeightLogEntry[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const date = typeof r.date === 'string' ? r.date.trim() : '';
    const weightKg = typeof r.weightKg === 'number' ? r.weightKg : Number(r.weight_kg ?? NaN);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(weightKg)) continue;
    if (weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) continue;

    const recordedAt =
      typeof r.recordedAt === 'string' && r.recordedAt.trim()
        ? r.recordedAt.trim()
        : typeof r.recorded_at === 'string' && r.recorded_at.trim()
          ? r.recorded_at.trim()
          : `${date}T12:00:00.000Z`;
    const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : now;
    const updatedAt = typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : createdAt;

    out.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `w_oc_${date}_${Math.round(weightKg * 100)}`,
      date,
      weightKg: round2(weightKg),
      ...(typeof r.note === 'string' && r.note.trim() ? { note: r.note.trim().slice(0, 280) } : {}),
      source: normalizeSource(r.source),
      recordedAt,
      createdAt,
      updatedAt,
    });
  }
  return out;
}

function parseCsvWeightEntries(rawText: string): WeightLogEntry[] {
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) {
    throw new Error('Weight CSV is empty.');
  }
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const dateCol = headers.indexOf('date');
  const recordedCol = headers.findIndex((h) => h === 'recordedat' || h === 'recorded_at');
  const idCol = headers.indexOf('id');
  const kgCol = headers.findIndex((h) => h === 'weightkg' || h === 'weight_kg' || h === 'weight (kg)');
  const lbCol = headers.findIndex((h) => h === 'weightlb' || h === 'weight_lb' || h === 'weight (lb)' || h === 'weight (lbs)');
  const srcCol = headers.indexOf('source');
  const noteCol = headers.indexOf('note');

  if (dateCol < 0 || (kgCol < 0 && lbCol < 0)) {
    throw new Error('Unsupported weigh-in CSV: expected date and weightKg/weightLb columns.');
  }

  const now = Date.now();
  const out: WeightLogEntry[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const dateInfo = parseFlexibleDate(r[dateCol]);
    if (!dateInfo) continue;

    const rawKg = kgCol >= 0 ? parseCsvNumber(r[kgCol]) : null;
    const rawLb = lbCol >= 0 ? parseCsvNumber(r[lbCol]) : null;
    const weightKg = rawKg != null ? rawKg : rawLb != null ? lbToKg(rawLb) : null;
    if (weightKg == null || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) continue;

    const recordedRaw = recordedCol >= 0 ? (r[recordedCol] ?? '').trim() : '';
    const recordedAt = recordedRaw || `${dateInfo.date}T12:00:00.000Z`;
    const parsedTs = Date.parse(recordedAt);
    const ts = Number.isFinite(parsedTs) ? parsedTs : now;
    const idRaw = idCol >= 0 ? (r[idCol] ?? '').trim() : '';
    const noteRaw = noteCol >= 0 ? (r[noteCol] ?? '').trim() : '';

    out.push({
      id: idRaw || `w_oc_${dateInfo.date}_${Math.round(weightKg * 100)}`,
      date: dateInfo.date,
      weightKg: round2(weightKg),
      ...(noteRaw ? { note: noteRaw.slice(0, 280) } : {}),
      source: normalizeSource(srcCol >= 0 ? r[srcCol]?.trim() : 'manual'),
      recordedAt,
      createdAt: ts,
      updatedAt: ts,
    });
  }
  return out;
}

export async function importOpenCaloryWeights(
  rawJsonOrCsv: string,
): Promise<{ imported: number; updated: number }> {
  const trimmed = rawJsonOrCsv.trim();
  if (!trimmed) {
    throw new Error('Empty openCalory weight handoff payload.');
  }

  const incoming = trimmed.startsWith('{')
    ? parseJsonWeightEntries(trimmed)
    : parseCsvWeightEntries(trimmed);

  let imported = 0;
  let updated = 0;
  await db.transaction('rw', [db.weightLogs], async () => {
    for (const entry of incoming) {
      const existing = await db.weightLogs.get(entry.id);
      if (!existing) {
        await db.weightLogs.put(entry);
        imported += 1;
      } else if (entry.updatedAt > existing.updatedAt) {
        await db.weightLogs.put(entry);
        updated += 1;
      }
    }
  });

  return { imported, updated };
}

export function buildWeightDeepLink(
  openCaloryOrigin: string,
  entry: { weightKg: number; date: string },
): string {
  const parsed = new URL(openCaloryOrigin.trim());
  if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || parsed.origin === 'null') {
    throw new Error('openCalory URL must start with https:// or http://.');
  }
  const base = parsed.origin;
  const params = new URLSearchParams({
    suiteImport: 'weight',
    kg: String(round2(entry.weightKg)),
    date: entry.date,
  });
  return `${base}/?${params.toString()}`;
}
