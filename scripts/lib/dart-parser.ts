export interface GymManeRaw {
  id: string;
  name: string;
  primary: string;
  secondary: string[];
  equipment: string;
  art: string;
  steps: string[];
  aliases: string[];
  mode: string;
  kind: string;
}

const LADDER_NAMES = [
  'planche',
  'front-lever',
  'back-lever',
  'handstand',
  'muscle-up',
  'human-flag',
  'push-up',
  'inverted-row',
  'shrimp-squat',
  'pistol-squat',
  'nordic-curl',
  'dip',
  'pull-up',
] as const;

function readDartString(src: string, start: number): { value: string; next: number } {
  const quote = src[start];
  let i = start + 1;
  let out = '';
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\' && i + 1 < src.length) {
      const next = src[i + 1];
      out += next === 'n' ? '\n' : next === 't' ? '\t' : next;
      i += 2;
      continue;
    }
    if (ch === quote) return { value: out, next: i + 1 };
    out += ch;
    i++;
  }
  throw new Error(`Unterminated Dart string starting at ${start}`);
}

function readBalanced(
  src: string,
  start: number,
  open: string,
  close: string,
): { body: string; next: number } {
  let depth = 0;
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "'" || ch === '"') {
      i = readDartString(src, i).next;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return { body: src.slice(start + 1, i), next: i + 1 };
    }
    i++;
  }
  throw new Error(`Unbalanced ${open}${close} starting at ${start}`);
}

function parseDartStringList(body: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (ch === "'" || ch === '"') {
      const parsed = readDartString(body, i);
      out.push(parsed.value);
      i = parsed.next;
    } else {
      i++;
    }
  }
  return out;
}

export function parseDartMap(src: string, declName: string): Record<string, string> {
  const idx = src.indexOf(declName);
  if (idx < 0) return {};
  const brace = src.indexOf('{', idx);
  const { body } = readBalanced(src, brace, '{', '}');
  const out: Record<string, string> = {};
  let i = 0;
  while (i < body.length) {
    if (body[i] === "'" || body[i] === '"') {
      const key = readDartString(body, i);
      i = key.next;
      while (i < body.length && body[i] !== "'" && body[i] !== '"') i++;
      if (i < body.length) {
        const val = readDartString(body, i);
        out[key.value] = val.value;
        i = val.next;
      }
    } else {
      i++;
    }
  }
  return out;
}

export function parseDartAliasMap(src: string): Record<string, string[]> {
  const idx = src.indexOf('kExerciseAliases');
  if (idx < 0) return {};
  const brace = src.indexOf('{', idx);
  const { body } = readBalanced(src, brace, '{', '}');
  const out: Record<string, string[]> = {};
  let i = 0;
  while (i < body.length) {
    if (body[i] === "'" || body[i] === '"') {
      const key = readDartString(body, i);
      i = key.next;
      const bracket = body.indexOf('[', i);
      if (bracket < 0) break;
      const list = readBalanced(body, bracket, '[', ']');
      out[key.value] = parseDartStringList(list.body);
      i = list.next;
    } else {
      i++;
    }
  }
  return out;
}

export function parseDartProgressions(
  src: string,
): Map<string, { ladderId: string; ladderStep: number }> {
  const idx = src.indexOf('kProgressions');
  const map = new Map<string, { ladderId: string; ladderStep: number }>();
  if (idx < 0) return map;
  const outer = readBalanced(src, src.indexOf('[', idx), '[', ']');
  let i = 0;
  let chainIdx = 0;
  while (i < outer.body.length) {
    if (outer.body[i] === '[') {
      const inner = readBalanced(outer.body, i, '[', ']');
      const ids = parseDartStringList(inner.body);
      const ladderId = LADDER_NAMES[chainIdx] ?? `ladder-${chainIdx + 1}`;
      ids.forEach((exId, stepIdx) => {
        map.set(exId, { ladderId, ladderStep: stepIdx + 1 });
      });
      chainIdx++;
      i = inner.next;
    } else {
      i++;
    }
  }
  return map;
}

export function parseGymManeExercises(src: string): GymManeRaw[] {
  const declIdx = src.indexOf('const List<Exercise> kExercises');
  if (declIdx < 0) throw new Error('Could not locate kExercises in exercise_catalog.dart');
  const listBlock = readBalanced(src, src.indexOf('[', declIdx), '[', ']').body;

  const results: GymManeRaw[] = [];
  let cursor = 0;
  while (cursor < listBlock.length) {
    const start = listBlock.indexOf('Exercise(', cursor);
    if (start < 0) break;
    const paren = readBalanced(listBlock, start + 'Exercise'.length, '(', ')');
    cursor = paren.next;

    const ex: GymManeRaw = {
      id: '',
      name: '',
      primary: '',
      secondary: [],
      equipment: '',
      art: '',
      steps: [],
      aliases: [],
      mode: '',
      kind: '',
    };

    let i = 0;
    const body = paren.body;
    while (i < body.length) {
      const fieldMatch = /^\s*([a-zA-Z]+)\s*:/.exec(body.slice(i));
      if (!fieldMatch) {
        i++;
        continue;
      }
      const field = fieldMatch[1];
      i += fieldMatch[0].length;
      while (i < body.length && /\s/.test(body[i])) i++;

      if (body[i] === "'" || body[i] === '"') {
        const parsed = readDartString(body, i);
        i = parsed.next;
        if (field === 'id') ex.id = parsed.value;
        else if (field === 'name') ex.name = parsed.value;
        else if (field === 'primary') ex.primary = parsed.value;
        else if (field === 'equipment') ex.equipment = parsed.value;
        else if (field === 'art') ex.art = parsed.value;
        else if (field === 'mode') ex.mode = parsed.value;
        else if (field === 'kind') ex.kind = parsed.value;
      } else if (body[i] === '[') {
        const list = readBalanced(body, i, '[', ']');
        i = list.next;
        const vals = parseDartStringList(list.body);
        if (field === 'secondary') ex.secondary = vals;
        else if (field === 'steps') ex.steps = vals;
        else if (field === 'aliases') ex.aliases = vals;
      } else {
        while (i < body.length && body[i] !== ',') i++;
      }
      if (body[i] === ',') i++;
    }

    if (ex.id && ex.name) results.push(ex);
  }
  return results;
}
