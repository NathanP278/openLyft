import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { MUSCLES_22 } from '../src/lib/muscles/muscles';
import {
  CATALOG_BIOMECHANICS_MAP,
  classifyCatalogBodyweight,
} from '../src/lib/training/bodyweight-biomechanics';
import type { CatalogExercise, MuscleSlug } from '../src/types/exercise';
import {
  parseDartAliasMap,
  parseDartMap,
  parseDartProgressions,
  parseGymManeExercises,
} from './lib/dart-parser';
import { updateCatalogManifest } from './lib/manifest';
import {
  EACH_SIDE_RE,
  HOLD_NAME_RE,
  OPENGYM_EQUIPMENT_MAP,
  UNDERREPRESENTED_MUSCLES,
  inferDbLoadDefault,
  mapGymManeEquipment,
  mapGymManeMuscle,
  normalizeName,
  resolveOpenGymMuscle,
  slugify,
  titleCase,
} from './lib/muscle-mapping';

const TARGET_CATALOG_SIZE = 900;
const MIN_PER_MUSCLE_QUOTA = 12;

interface OpenGymMuscleMap {
  primaries?: string[];
  secondaries?: string[];
}

interface OpenGymRaw {
  id: string;
  name: string;
  bodyPart?: string;
  equipment?: string;
  target?: string;
  secondaryMuscles?: string[];
  category?: string;
  instructions?: string[];
  variantOf?: string;
  muscleMap?: OpenGymMuscleMap;
  machineKind?: string;
  hold?: boolean;
  assisted?: boolean;
}

interface ScoredCandidate {
  exercise: CatalogExercise;
  score: number;
}

function resolvePaths(): { gymManeDir: string; openGymDir: string } {
  const gmIdx = process.argv.indexOf('--gymmane');
  const ogIdx = process.argv.indexOf('--opengym');
  const gymManeDir = gmIdx >= 0 ? process.argv[gmIdx + 1] : process.env.GYMMANE_DIR;
  const openGymDir = ogIdx >= 0 ? process.argv[ogIdx + 1] : process.env.OPENGYM_DIR;
  if (!gymManeDir || !openGymDir) {
    throw new Error('Both GYMMANE_DIR and OPENGYM_DIR environment variables are required.');
  }
  return { gymManeDir, openGymDir };
}

function scoreOpenGymCandidate(
  og: OpenGymRaw,
  cleanName: string,
  primaryMuscle: MuscleSlug,
  equipment: CatalogExercise['equipment'],
  hasMuscleMap: boolean,
  hasMachineKind: boolean,
): number {
  let score = 0;
  const cat = (og.category ?? '').toLowerCase();
  if (cat === 'strength') score += 32;
  else if (cat === 'calisthenics') score += 22;
  else if (cat === 'olympic') score += 20;
  else if (cat === 'isometric') score += 16;
  else if (cat === 'plyometrics') score += 8;
  else if (cat === 'stretching' || cat === 'yoga' || cat === 'pilates' || cat === 'mobility') score -= 18;
  else if (cat === 'combat' || cat === 'rehab') score -= 12;

  if (hasMuscleMap) score += 26;
  if (hasMachineKind) score += 22;
  if (og.hold) score += 12;
  if (og.assisted || /\bassisted\b/i.test(cleanName)) score += 15;
  if (UNDERREPRESENTED_MUSCLES.has(primaryMuscle)) score += 18;
  if (
    equipment === 'barbell' ||
    equipment === 'dumbbell' ||
    equipment === 'cable' ||
    equipment === 'machine' ||
    equipment === 'smith' ||
    equipment === 'ez-bar' ||
    equipment === 'trap-bar' ||
    equipment === 'kettlebell' ||
    equipment === 'sled'
  ) {
    score += 10;
  }
  if (cleanName.length > 48) score -= 12;
  if (/\b(v\.?\s*\d|version \d|female|male|towel|partner|on bosu|stability ball)\b/i.test(cleanName)) {
    score -= 25;
  }
  if ((og.instructions ?? []).length >= 3) score += 4;
  return score;
}

function main(): void {
  const { gymManeDir, openGymDir } = resolvePaths();
  const dartCatalogSrc = fs.readFileSync(
    path.join(gymManeDir, 'lib', 'catalog', 'exercise_catalog.dart'),
    'utf8',
  );
  const dartAliasSrc = fs.readFileSync(
    path.join(gymManeDir, 'lib', 'catalog', 'exercise_aliases.dart'),
    'utf8',
  );
  const dartOpenGymIdsSrc = fs.readFileSync(
    path.join(gymManeDir, 'lib', 'catalog', 'opengym_ids.dart'),
    'utf8',
  );

  const artSlugs = new Set(
    fs
      .readdirSync(path.join(gymManeDir, 'assets', 'art'))
      .filter((f) => f.endsWith('.txt'))
      .map((f) => f.slice(0, -4)),
  );

  const gymManeRaw = parseGymManeExercises(dartCatalogSrc);
  const exerciseModes = parseDartMap(dartCatalogSrc, 'kExerciseModes');
  const aliasMap = parseDartAliasMap(dartAliasSrc);
  const openGymIdToGymMane = parseDartMap(dartOpenGymIdsSrc, 'kOpenGymIds');
  const progressions = parseDartProgressions(dartCatalogSrc);

  const gymManeToOpenGym = new Map<string, string>();
  for (const [ogId, gmId] of Object.entries(openGymIdToGymMane).sort(([a], [b]) => a.localeCompare(b))) {
    if (!gymManeToOpenGym.has(gmId)) gymManeToOpenGym.set(gmId, ogId);
  }

  // Strictly read openGym text JSONs only; NEVER read openGym/catalogue/media.
  const ogMuscleMapPath = path.join(openGymDir, 'frontend', 'src', 'lib', 'exercise-muscle-map.json');
  const ogMuscleOverrides: Record<string, OpenGymMuscleMap> = fs.existsSync(ogMuscleMapPath)
    ? (JSON.parse(fs.readFileSync(ogMuscleMapPath, 'utf8')) as Record<string, OpenGymMuscleMap>)
    : {};

  const ogExercisesDir = path.join(openGymDir, 'catalogue', 'exercises');
  const ogById = new Map<string, OpenGymRaw>();
  for (const file of fs.readdirSync(ogExercisesDir).filter((f) => f.endsWith('.json')).sort()) {
    const parsed = JSON.parse(fs.readFileSync(path.join(ogExercisesDir, file), 'utf8')) as OpenGymRaw;
    if (!parsed.variantOf && parsed.id && parsed.name) ogById.set(parsed.id, parsed);
  }

  const catalog: CatalogExercise[] = [];
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();

  for (const gm of gymManeRaw) {
    const baseSlug = slugify(gm.name);
    let id = baseSlug;
    let suffix = 2;
    while (usedIds.has(id)) id = `${baseSlug}-${suffix++}`;
    usedIds.add(id);

    const linkedOgId = gymManeToOpenGym.get(gm.id);
    const linkedOg = linkedOgId ? ogById.get(linkedOgId) : undefined;
    const mode = gm.mode || exerciseModes[gm.id] || '';
    const equipment = mapGymManeEquipment(gm.equipment, gm.name, mode);

    let primaryMuscle: MuscleSlug;
    const secSet = new Set<MuscleSlug>();
    const linkedOverride = linkedOgId ? ogMuscleOverrides[linkedOgId] ?? linkedOg?.muscleMap : undefined;

    if ((gm.primary === 'shoulders' || gm.primary === 'back') && linkedOverride?.primaries?.length) {
      primaryMuscle =
        resolveOpenGymMuscle(linkedOverride.primaries[0], gm.name) ??
        mapGymManeMuscle(gm.primary, gm.name, true).slug;
      for (const extra of linkedOverride.primaries.slice(1)) {
        const s = resolveOpenGymMuscle(extra, gm.name);
        if (s && s !== primaryMuscle) secSet.add(s);
      }
    } else if ((gm.primary === 'shoulders' || gm.primary === 'back') && linkedOg?.target) {
      primaryMuscle =
        resolveOpenGymMuscle(linkedOg.target, gm.name) ??
        mapGymManeMuscle(gm.primary, gm.name, true).slug;
    } else {
      const mapped = mapGymManeMuscle(gm.primary, gm.name, true);
      primaryMuscle = mapped.slug;
      if (mapped.extra && mapped.extra !== primaryMuscle) secSet.add(mapped.extra);
    }

    for (const rawSec of gm.secondary) {
      const m = mapGymManeMuscle(rawSec, gm.name, false).slug;
      if (m !== primaryMuscle) secSet.add(m);
    }

    const aliases = Array.from(
      new Set(
        [...(gm.aliases ?? []), ...(aliasMap[gm.name] ?? [])]
          .map((a) => a.trim())
          .filter((a) => a && a !== gm.name),
      ),
    );
    usedNames.add(normalizeName(gm.name));
    for (const a of aliases) usedNames.add(normalizeName(a));

    const ladder = progressions.get(gm.id);
    const dbLoadDefault = inferDbLoadDefault(equipment, gm.name);
    catalog.push({
      id,
      name: gm.name,
      gymManeId: gm.id,
      ...(linkedOgId ? { openGymId: linkedOgId } : {}),
      aliases,
      ...(gm.art && artSlugs.has(gm.art) ? { artSlug: gm.art } : {}),
      instructions: gm.steps,
      primaryMuscle,
      secondaryMuscles: Array.from(secSet),
      equipment,
      ...(linkedOg?.machineKind && linkedOg.machineKind !== 'none' && linkedOg.machineKind !== 'other'
        ? { machineKind: linkedOg.machineKind }
        : {}),
      ...(mode === 'time' || HOLD_NAME_RE.test(gm.name) ? { hold: true } : {}),
      ...(/\bassisted\b/i.test(gm.name) ? { assisted: true } : {}),
      ...(EACH_SIDE_RE.test(gm.name) ? { eachSideDefault: true } : {}),
      ...(dbLoadDefault ? { dbLoadDefault } : {}),
      ...(ladder ? { ladderId: ladder.ladderId, ladderStep: ladder.ladderStep } : {}),
    });
  }

  const candidates: ScoredCandidate[] = [];
  const candidateNames = new Set<string>();
  const candidateIds = new Set<string>();

  for (const og of ogById.values()) {
    if (openGymIdToGymMane[og.id]) continue;
    const equipment = OPENGYM_EQUIPMENT_MAP[(og.equipment ?? '').toLowerCase().trim()];
    if (!equipment) continue;

    const cleanName = titleCase(og.name);
    const norm = normalizeName(cleanName);
    const id = slugify(cleanName);
    if (!norm || !id || usedNames.has(norm) || candidateNames.has(norm) || usedIds.has(id) || candidateIds.has(id)) {
      continue;
    }

    const mm = og.muscleMap ?? ogMuscleOverrides[og.id];
    let primaryMuscle: MuscleSlug | null = null;
    const secSet = new Set<MuscleSlug>();
    if (mm?.primaries?.length) {
      primaryMuscle = resolveOpenGymMuscle(mm.primaries[0], cleanName);
      for (const extra of mm.primaries.slice(1)) {
        const s = resolveOpenGymMuscle(extra, cleanName);
        if (s && s !== primaryMuscle) secSet.add(s);
      }
    }
    if (!primaryMuscle) primaryMuscle = resolveOpenGymMuscle(og.target, cleanName);
    if (!primaryMuscle) continue;

    for (const rawSec of mm?.secondaries?.length ? mm.secondaries : og.secondaryMuscles ?? []) {
      const s = resolveOpenGymMuscle(rawSec, cleanName);
      if (s && s !== primaryMuscle) secSet.add(s);
    }

    const hasMachineKind = Boolean(og.machineKind && og.machineKind !== 'none' && og.machineKind !== 'other');
    const dbLoadDefault = inferDbLoadDefault(equipment, cleanName);
    candidateNames.add(norm);
    candidateIds.add(id);

    candidates.push({
      score: scoreOpenGymCandidate(og, cleanName, primaryMuscle, equipment, Boolean(mm), hasMachineKind),
      exercise: {
        id,
        name: cleanName,
        openGymId: og.id,
        aliases: [],
        instructions: og.instructions ?? [],
        primaryMuscle,
        secondaryMuscles: Array.from(secSet),
        equipment,
        ...(hasMachineKind ? { machineKind: og.machineKind } : {}),
        ...(og.hold || HOLD_NAME_RE.test(cleanName) ? { hold: true } : {}),
        ...(og.assisted || /\bassisted\b/i.test(cleanName) ? { assisted: true } : {}),
        ...(EACH_SIDE_RE.test(cleanName) ? { eachSideDefault: true } : {}),
        ...(dbLoadDefault ? { dbLoadDefault } : {}),
      },
    });
  }

  candidates.sort((a, b) => b.score - a.score || (a.exercise.openGymId ?? '').localeCompare(b.exercise.openGymId ?? ''));

  const muscleCounts = new Map<MuscleSlug, number>(MUSCLES_22.map((m) => [m, 0]));
  for (const ex of catalog) muscleCounts.set(ex.primaryMuscle, (muscleCounts.get(ex.primaryMuscle) ?? 0) + 1);

  const pickedIds = new Set<string>();
  const addCandidate = (c: ScoredCandidate) => {
    pickedIds.add(c.exercise.id);
    catalog.push(c.exercise);
    muscleCounts.set(c.exercise.primaryMuscle, (muscleCounts.get(c.exercise.primaryMuscle) ?? 0) + 1);
  };

  for (const muscle of MUSCLES_22) {
    for (const c of candidates) {
      if (catalog.length >= TARGET_CATALOG_SIZE || (muscleCounts.get(muscle) ?? 0) >= MIN_PER_MUSCLE_QUOTA) break;
      if (c.exercise.primaryMuscle === muscle && !pickedIds.has(c.exercise.id)) addCandidate(c);
    }
  }
  for (const c of candidates) {
    if (catalog.length >= TARGET_CATALOG_SIZE) break;
    if (!pickedIds.has(c.exercise.id)) addCandidate(c);
  }

  catalog.sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < catalog.length; i++) {
    const ex = catalog[i];
    const bio = classifyCatalogBodyweight(ex);
    catalog[i] = {
      ...ex,
      bodyweightLoadPct: bio.bodyweightLoadPct,
      bodyweightMode: bio.bodyweightMode,
      ...(ex.id in CATALOG_BIOMECHANICS_MAP ? { biomechanicsNote: bio.biomechanicsNote } : {}),
    };
  }

  const outPath = path.resolve('public', 'data', 'exercises-v1.json.gz');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const raw = Buffer.from(JSON.stringify(catalog), 'utf8');
  const gz = zlib.gzipSync(raw, { level: 9 });
  fs.writeFileSync(outPath, gz);

  updateCatalogManifest({
    exerciseCount: catalog.length,
    catalogGzipBytes: gz.byteLength,
    catalogRawBytes: raw.byteLength,
    catalogSha256: crypto.createHash('sha256').update(gz).digest('hex'),
  });

  console.log(
    `Built ${catalog.length} exercises (${gymManeRaw.length} GymMane + ${catalog.length - gymManeRaw.length} openGym) -> ${outPath} (${(gz.byteLength / 1024).toFixed(1)} KB gz, ${(raw.byteLength / 1024).toFixed(1)} KB raw)`,
  );
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}
