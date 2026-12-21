// Pure-TypeScript Garmin .FIT binary activity encoder (zero dependencies).
// Adapted from openGym's frontend/src/lib/fit-export.js (AGPL-3.0, credit: DuarteSantos8).

import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';
import type { WeightUnit } from '@/lib/units';

export const FIT_EPOCH_OFFSET = 631_065_600;

export function fitTime(ms: number): number {
  return Math.max(0, Math.round(ms / 1000) - FIT_EPOCH_OFFSET);
}

const CRC_TABLE = [
  0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400,
] as const;

export function fitCrc(bytes: Uint8Array, initial = 0): number {
  let crc = initial;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    let tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[b & 0xf];
    tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(b >> 4) & 0xf];
  }
  return crc & 0xffff;
}

type FitBaseType = 'enum' | 'uint8' | 'uint16' | 'uint32' | 'uint32z' | 'string';
type FitFieldSpec = [number, FitBaseType, number | string | null | undefined, number?];

export interface FitMessage {
  global: number;
  fields: FitFieldSpec[];
}

const BASE: Record<FitBaseType, readonly [number, number, number]> = {
  enum: [0x00, 1, 0xff],
  uint8: [0x02, 1, 0xff],
  uint16: [0x84, 2, 0xffff],
  uint32: [0x86, 4, 0xffffffff],
  uint32z: [0x8c, 4, 0],
  string: [0x07, 0, 0],
};

const PROTOCOL_VERSION = 0x10;
const PROFILE_VERSION = 2132;
const MSG = {
  fileId: 0,
  session: 18,
  lap: 19,
  event: 21,
  deviceInfo: 23,
  activity: 34,
  fileCreator: 49,
  set: 225,
} as const;
const SPORT_TRAINING = 10;
const SUB_SPORT_STRENGTH = 20;
const MANUFACTURER_DEVELOPMENT = 255;
const UNKNOWN_CATEGORY = 65534;

const CATEGORY_BY_NAME: Array<[RegExp, number]> = [
  [/leg curl|hamstring curl|nordic/, 15],
  [/leg raise|knee raise|toes to bar/, 16],
  [/calf|heel raise/, 1],
  [/bench press|chest press|floor press/, 0],
  [/deadlift|rack pull|good morning/, 8],
  [/hip thrust|glute bridge|hip raise/, 10],
  [/hyperextension|back extension/, 13],
  [/lateral raise|side raise|front raise|rear delt|reverse fly/, 14],
  [/\bfly|flye|crossover|pec deck/, 9],
  [/^(?!.*behind[\s-]+neck).*\bneck\b/, 26],
  [/curl/, 7],
  [/lunge|split squat|step ?up/, 17],
  [/clean|snatch|jerk/, 18],
  [/plank/, 19],
  [/pull ?up|chin ?up|pull ?down/, 21],
  [/push ?up/, 22],
  [/\brow\b|rows\b/, 23],
  [/shoulder press|overhead press|military press|arnold press/, 24],
  [/shrug/, 26],
  [/sit ?up/, 27],
  [/crunch/, 6],
  [/squat|leg press|hack/, 28],
  [/tricep|push ?down|skull|\bdips?\b|kickback/, 30],
  [/carry|farmer/, 3],
  [/chop/, 4],
];

const CATEGORY_BY_MUSCLE: Partial<Record<MuscleSlug, number>> = {
  chest: 0, 'front-delts': 24, 'side-delts': 14, 'rear-delts': 14,
  lats: 21, 'upper-back': 23, trapezius: 26, neck: 26, 'lower-back': 13,
  biceps: 7, triceps: 30, forearm: 7, abs: 6, obliques: 6,
  quadriceps: 28, hamstring: 15, gluteal: 10, calves: 1,
};

export function fitCategoryFor(name: string, primaryMuscle?: MuscleSlug): number {
  const lower = name.toLowerCase();
  for (const [re, cat] of CATEGORY_BY_NAME) {
    if (re.test(lower)) return cat;
  }
  return (primaryMuscle ? CATEGORY_BY_MUSCLE[primaryMuscle] : undefined) ?? UNKNOWN_CATEGORY;
}

const UTF8_ENCODER = new TextEncoder();

export function encodeFit(messages: FitMessage[]): Uint8Array {
  // Reserve 14 bytes up front for header so we can finalize in one contiguous buffer
  let cap = Math.max(256, 14 + messages.length * 32 + 64);
  let buf = new Uint8Array(cap);
  let pos = 14;

  const ensure = (need: number) => {
    if (pos + need <= cap) return;
    while (cap < pos + need) cap *= 2;
    const grown = new Uint8Array(cap);
    grown.set(buf.subarray(0, pos), 0);
    buf = grown;
  };

  const slots = new Map<string, number>();
  const owner: string[] = new Array(16);
  let nextSlot = 0;

  for (let mIdx = 0; mIdx < messages.length; mIdx++) {
    const m = messages[mIdx];
    const mFields = m.fields;
    const fLen = mFields.length;

    let sig = `${m.global}:`;
    let msgDataBytes = 1;
    for (let i = 0; i < fLen; i++) {
      const f = mFields[i];
      const baseInfo = BASE[f[1]];
      const size = f[1] === 'string' ? Math.max(1, f[3] ?? 1) : baseInfo[1];
      msgDataBytes += size;
      if (i > 0) sig += ',';
      sig += `${f[0]}/${baseInfo[0]}/${size}`;
    }

    let local = slots.get(sig);
    if (local === undefined || owner[local] !== sig) {
      local = nextSlot;
      nextSlot = (nextSlot + 1) & 15;
      if (owner[local]) slots.delete(owner[local]);
      owner[local] = sig;
      slots.set(sig, local);

      ensure(6 + fLen * 3 + msgDataBytes);
      buf[pos++] = 0x40 | local;
      buf[pos++] = 0;
      buf[pos++] = 0;
      buf[pos++] = m.global & 0xff;
      buf[pos++] = (m.global >>> 8) & 0xff;
      buf[pos++] = fLen & 0xff;
      for (let i = 0; i < fLen; i++) {
        const f = mFields[i];
        const baseInfo = BASE[f[1]];
        const size = f[1] === 'string' ? Math.max(1, f[3] ?? 1) : baseInfo[1];
        buf[pos++] = f[0] & 0xff;
        buf[pos++] = size & 0xff;
        buf[pos++] = baseInfo[0] & 0xff;
      }
    } else {
      ensure(msgDataBytes);
    }

    buf[pos++] = local & 0xff;
    for (let i = 0; i < fLen; i++) {
      const f = mFields[i];
      const type = f[1];
      const value = f[2];
      const baseInfo = BASE[type];
      if (type === 'string') {
        const size = Math.max(1, f[3] ?? 1);
        const encoded = UTF8_ENCODER.encode(String(value ?? ''));
        let copyLen = encoded.length;
        if (copyLen > size - 1) {
          copyLen = size - 1;
          while (copyLen > 0 && (encoded[copyLen - 1] & 0xc0) === 0x80) copyLen--;
          if (copyLen > 0 && encoded[copyLen - 1] >= 0xc0) copyLen--;
        }
        for (let b = 0; b < copyLen; b++) buf[pos++] = encoded[b];
        for (let b = copyLen; b < size; b++) buf[pos++] = 0;
      } else {
        const size = baseInfo[1];
        const invalid = baseInfo[2];
        const rawNum = value === null || value === undefined ? NaN : Number(value);
        const numVal = Number.isFinite(rawNum) ? Math.round(rawNum) : null;
        const max = size === 1 ? 0xff : size === 2 ? 0xffff : 0xffffffff;
        const val = numVal === null || numVal < 0 || numVal > max ? invalid : numVal;
        if (size === 1) {
          buf[pos++] = val & 0xff;
        } else if (size === 2) {
          buf[pos++] = val & 0xff;
          buf[pos++] = (val >>> 8) & 0xff;
        } else {
          buf[pos++] = val & 0xff;
          buf[pos++] = (val >>> 8) & 0xff;
          buf[pos++] = (val >>> 16) & 0xff;
          buf[pos++] = (val >>> 24) & 0xff;
        }
      }
    }
  }

  ensure(2);
  const dataLen = pos - 14;
  buf[0] = 14;
  buf[1] = PROTOCOL_VERSION;
  buf[2] = PROFILE_VERSION & 0xff;
  buf[3] = (PROFILE_VERSION >>> 8) & 0xff;
  buf[4] = dataLen & 0xff;
  buf[5] = (dataLen >>> 8) & 0xff;
  buf[6] = (dataLen >>> 16) & 0xff;
  buf[7] = (dataLen >>> 24) & 0xff;
  buf[8] = 0x2e;
  buf[9] = 0x46;
  buf[10] = 0x49;
  buf[11] = 0x54;
  const hCrc = fitCrc(buf.subarray(0, 12));
  buf[12] = hCrc & 0xff;
  buf[13] = (hCrc >>> 8) & 0xff;

  const fileCrc = fitCrc(buf.subarray(0, pos));
  buf[pos++] = fileCrc & 0xff;
  buf[pos++] = (fileCrc >>> 8) & 0xff;

  return buf.slice(0, pos);
}

function serialOf(session: WorkoutSession): number {
  const s = String(session.id || session.startedAt);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return h || 1;
}

interface RawFitItem {
  at: number | null;
  chained: boolean;
  lenMs: number;
  reps: number | null;
  weightKg: number | null;
  category: number;
}

interface PlacedSet {
  start: number;
  end: number;
  reps: number | null;
  weightKg: number | null;
  category: number;
}

function placeFitItems(items: RawFitItem[], startMs: number, endMs: number): PlacedSet[] {
  if (items.length === 0) return [];
  if (items.every((x) => x.at != null || x.chained)) {
    const units: RawFitItem[][] = [];
    for (const x of items) {
      if (x.chained && units.length > 0) units[units.length - 1].push(x);
      else units.push([x]);
    }
    const ordered = units
      .map((u, idx) => ({ u, idx, tick: u[0].at ?? 0 }))
      .sort((a, b) => a.tick - b.tick || a.idx - b.idx)
      .flatMap((x) => x.u);

    let cursor = startMs;
    const placed: PlacedSet[] = ordered.map((x) => {
      const tick = x.chained ? cursor + x.lenMs : Math.max(x.at ?? cursor, cursor);
      const s = x.chained ? cursor : Math.max(cursor, tick - x.lenMs);
      const e = Math.max(tick, s + x.lenMs);
      cursor = e;
      return { start: s, end: e, reps: x.reps, weightKg: x.weightKg, category: x.category };
    });
    if (cursor <= endMs + 1000) return placed;
  }

  const totalMs = Math.max(1000, endMs - startMs);
  const activeMs = items.reduce((sum, x) => sum + x.lenMs, 0);
  const gaps = items.slice(1).filter((x) => !x.chained).length;
  const scale = activeMs > totalMs && activeMs > 0 ? totalMs / activeMs : 1;
  const restMs = gaps > 0 && activeMs < totalMs ? (totalMs - activeMs) / gaps : 0;
  let cursor = startMs;
  return items.map((item, i) => {
    if (i > 0 && !item.chained) cursor += restMs;
    const s = cursor;
    const e = s + Math.max(1000, item.lenMs * scale);
    cursor = e;
    return { start: s, end: e, reps: item.reps, weightKg: item.weightKg, category: item.category };
  });
}

export function encodeWorkoutFit(
  session: WorkoutSession,
  opts: {
    unit?: WeightUnit;
    version?: string;
    catalogById?: Map<string, CatalogExercise>;
  } = {},
): Uint8Array {
  const startMs = Number.isFinite(session.startedAt) ? session.startedAt : Date.now();
  const rawItems: RawFitItem[] = [];

  for (const ex of session.exercises ?? []) {
    const catMeta = opts.catalogById?.get(ex.exerciseId);
    const category = fitCategoryFor(ex.nameSnapshot, catMeta?.primaryMuscle);
    for (const s of ex.sets ?? []) {
      const tick = typeof s.completedAt === 'number' && Number.isFinite(s.completedAt) ? s.completedAt : null;
      if (s.sides) {
        for (const side of [s.sides.L, s.sides.R]) {
          if (!side?.done) continue;
          const reps = side.reps != null && side.reps > 0 ? Math.round(side.reps) : null;
          const durSec = side.durationSec != null && side.durationSec > 0 ? side.durationSec : 0;
          const lenMs = durSec > 0 ? durSec * 1000 : Math.min(120_000, Math.max(15_000, (reps ?? 5) * 3000));
          rawItems.push({ at: tick, chained: false, lenMs, reps, weightKg: side.weightKg ?? s.weightKg ?? null, category });
        }
        continue;
      }

      if (!s.done) continue;
      const clusterReps = s.clusters && s.clusters.length > 0
        ? s.clusters.reduce((sum, c) => sum + (c.reps ?? 0), 0)
        : null;
      const effectiveReps = s.reps != null && s.reps > 0 ? Math.round(s.reps) : clusterReps && clusterReps > 0 ? clusterReps : null;
      const durSec = s.durationSec != null && s.durationSec > 0 ? s.durationSec : 0;
      const lenMs = durSec > 0 ? durSec * 1000 : Math.min(120_000, Math.max(15_000, (effectiveReps ?? 5) * 3000));
      rawItems.push({ at: tick, chained: false, lenMs, reps: effectiveReps, weightKg: s.weightKg ?? null, category });

      for (const drop of s.drops ?? []) {
        if (drop.reps <= 0) continue;
        rawItems.push({
          at: null,
          chained: true,
          lenMs: Math.min(120_000, Math.max(15_000, drop.reps * 3000)),
          reps: Math.round(drop.reps),
          weightKg: drop.weightKg,
          category,
        });
      }
    }
  }

  const safeDurSec = Number.isFinite(session.durationSec) && session.durationSec > 0 ? session.durationSec : 0;
  const fallbackDurMs =
    rawItems.reduce((sum, x) => sum + x.lenMs, 0) + Math.max(0, rawItems.length - 1) * 60_000;
  let endMs =
    Number.isFinite(session.finishedAt) && session.finishedAt > startMs
      ? session.finishedAt
      : startMs + Math.max(safeDurSec * 1000, fallbackDurMs, 60_000);

  const placed = placeFitItems(rawItems, startMs, endMs);
  if (placed.length > 0) {
    endMs = Math.max(endMs, placed[placed.length - 1].end);
  }

  const t0 = fitTime(startMs);
  const t1 = fitTime(endMs);
  const elapsedMs = Math.max(0, endMs - startMs);
  const serial = serialOf(session);
  const verMatch = /^(\d+)\.(\d+)/.exec(opts.version ?? '0.4');
  const swVersion = verMatch ? Number(verMatch[1]) * 100 + Number(verMatch[2]) : 40;
  const displayUnit = opts.unit === 'lb' ? 2 : 1;

  const messages: FitMessage[] = [
    {
      global: MSG.fileId,
      fields: [
        [0, 'enum', 4],
        [1, 'uint16', MANUFACTURER_DEVELOPMENT],
        [2, 'uint16', 0],
        [3, 'uint32z', serial],
        [4, 'uint32', t0],
      ],
    },
    { global: MSG.fileCreator, fields: [[0, 'uint16', swVersion]] },
    { global: MSG.event, fields: [[253, 'uint32', t0], [0, 'enum', 0], [1, 'enum', 0]] },
    {
      global: MSG.deviceInfo,
      fields: [
        [253, 'uint32', t0],
        [0, 'uint8', 0],
        [2, 'uint16', MANUFACTURER_DEVELOPMENT],
        [3, 'uint32z', serial],
        [4, 'uint16', 0],
        [5, 'uint16', swVersion],
        [27, 'string', 'openLyft', 16],
      ],
    },
  ];

  let msgIdx = 0;
  let prevEnd: number | null = null;
  for (const p of placed) {
    if (prevEnd !== null && p.start - prevEnd >= 1000) {
      messages.push({
        global: MSG.set,
        fields: [
          [254, 'uint32', fitTime(p.start)],
          [0, 'uint32', p.start - prevEnd],
          [3, 'uint16', undefined],
          [4, 'uint16', undefined],
          [5, 'uint8', 0],
          [6, 'uint32', fitTime(prevEnd)],
          [7, 'uint16', undefined],
          [9, 'uint16', undefined],
          [10, 'uint16', msgIdx++],
        ],
      });
    }
    messages.push({
      global: MSG.set,
      fields: [
        [254, 'uint32', fitTime(p.end)],
        [0, 'uint32', p.end - p.start],
        [3, 'uint16', p.reps],
        [4, 'uint16', p.weightKg != null ? p.weightKg * 16 : undefined],
        [5, 'uint8', 1],
        [6, 'uint32', fitTime(p.start)],
        [7, 'uint16', p.category],
        [9, 'uint16', p.weightKg != null ? displayUnit : undefined],
        [10, 'uint16', msgIdx++],
      ],
    });
    prevEnd = p.end;
  }

  messages.push({ global: MSG.event, fields: [[253, 'uint32', t1], [0, 'enum', 0], [1, 'enum', 4]] });
  messages.push({
    global: MSG.lap,
    fields: [
      [254, 'uint16', 0], [253, 'uint32', t1], [0, 'enum', 9], [1, 'enum', 1],
      [2, 'uint32', t0], [7, 'uint32', elapsedMs], [8, 'uint32', elapsedMs],
      [25, 'enum', SPORT_TRAINING], [39, 'enum', SUB_SPORT_STRENGTH],
    ],
  });
  messages.push({
    global: MSG.session,
    fields: [
      [254, 'uint16', 0], [253, 'uint32', t1], [0, 'enum', 8], [1, 'enum', 1],
      [2, 'uint32', t0], [5, 'enum', SPORT_TRAINING], [6, 'enum', SUB_SPORT_STRENGTH],
      [7, 'uint32', elapsedMs], [8, 'uint32', elapsedMs], [25, 'uint16', 0], [26, 'uint16', 1],
    ],
  });
  messages.push({
    global: MSG.activity,
    fields: [[253, 'uint32', t1], [0, 'uint32', elapsedMs], [1, 'uint16', 1], [2, 'enum', 0], [3, 'enum', 26], [4, 'enum', 1]],
  });

  return encodeFit(messages);
}
