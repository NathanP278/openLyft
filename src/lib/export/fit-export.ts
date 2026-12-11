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
  lats: 21, 'upper-back': 23, trapezius: 26, 'lower-back': 13,
  biceps: 7, triceps: 30, forearm: 7, abs: 6, obliques: 6,
  quadriceps: 28, hamstring: 15, gluteal: 10, calves: 1,
};

function fitCategoryFor(name: string, primaryMuscle?: MuscleSlug): number {
  const lower = name.toLowerCase();
  for (const [re, cat] of CATEGORY_BY_NAME) {
    if (re.test(lower)) return cat;
  }
  return (primaryMuscle ? CATEGORY_BY_MUSCLE[primaryMuscle] : undefined) ?? UNKNOWN_CATEGORY;
}

export function encodeFit(messages: FitMessage[]): Uint8Array {
  const out: number[] = [];
  const u8 = (v: number) => out.push(v & 0xff);
  const u16 = (v: number) => {
    u8(v);
    u8(v >>> 8);
  };
  const u32 = (v: number) => {
    u16(v & 0xffff);
    u16(v >>> 16);
  };
  const enc = new TextEncoder();
  const slots = new Map<string, number>();
  const owner: string[] = [];
  let nextSlot = 0;

  for (const m of messages) {
    const fields = m.fields.map(([num, type, value, size]) => {
      const [base, width, invalid] = BASE[type];
      return {
        num,
        type,
        value,
        base,
        invalid,
        size: type === 'string' ? Math.max(1, size ?? 1) : width,
      };
    });

    const sig = `${m.global}:${fields.map((f) => `${f.num}/${f.base}/${f.size}`).join(',')}`;
    let local = slots.get(sig);
    if (local === undefined || owner[local] !== sig) {
      local = nextSlot;
      nextSlot = (nextSlot + 1) % 16;
      if (owner[local]) slots.delete(owner[local]);
      owner[local] = sig;
      slots.set(sig, local);
      u8(0x40 | local);
      u8(0);
      u8(0);
      u16(m.global);
      u8(fields.length);
      for (const f of fields) {
        u8(f.num);
        u8(f.size);
        u8(f.base);
      }
    }

    u8(local);
    for (const f of fields) {
      if (f.type === 'string') {
        let bytes = Array.from(enc.encode(String(f.value ?? '')));
        if (bytes.length > f.size - 1) {
          bytes = bytes.slice(0, f.size - 1);
          while (bytes.length > 0 && (bytes[bytes.length - 1] & 0xc0) === 0x80) bytes.pop();
          if (bytes.length > 0 && bytes[bytes.length - 1] >= 0xc0) bytes.pop();
        }
        for (let i = 0; i < f.size; i++) u8(bytes[i] ?? 0);
      } else {
        const numVal =
          f.value === null || f.value === undefined || !Number.isFinite(Number(f.value))
            ? null
            : Math.round(Number(f.value));
        const max = f.size === 1 ? 0xff : f.size === 2 ? 0xffff : 0xffffffff;
        const val = numVal === null || numVal < 0 || numVal > max ? f.invalid : numVal;
        if (f.size === 1) u8(val);
        else if (f.size === 2) u16(val);
        else u32(val);
      }
    }
  }

  const data = Uint8Array.from(out);
  const header = new Uint8Array(14);
  const hv = new DataView(header.buffer);
  header[0] = 14;
  header[1] = PROTOCOL_VERSION;
  hv.setUint16(2, PROFILE_VERSION, true);
  hv.setUint32(4, data.length, true);
  header.set([0x2e, 0x46, 0x49, 0x54], 8);
  hv.setUint16(12, fitCrc(header.subarray(0, 12)), true);

  const file = new Uint8Array(14 + data.length + 2);
  file.set(header, 0);
  file.set(data, 14);
  const crc = fitCrc(file.subarray(0, 14 + data.length));
  file[file.length - 2] = crc & 0xff;
  file[file.length - 1] = (crc >>> 8) & 0xff;
  return file;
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
