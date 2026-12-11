import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { updateCatalogManifest } from './lib/manifest';

const PARAM_COUNTS: Record<string, number> = {
  M: 2,
  m: 2,
  L: 2,
  l: 2,
  H: 1,
  h: 1,
  V: 1,
  v: 1,
  C: 6,
  c: 6,
  S: 4,
  s: 4,
  Q: 4,
  q: 4,
  T: 2,
  t: 2,
  A: 7,
  a: 7,
  Z: 0,
  z: 0,
};

type PathCommand = [cmd: string, args: number[]];

export function parseSvgPath(d: string): PathCommand[] {
  const cmds: PathCommand[] = [];
  let i = 0;
  const n = d.length;

  const skipWs = () => {
    while (i < n && (d[i] === ' ' || d[i] === ',' || d[i] === '\t' || d[i] === '\n' || d[i] === '\r')) {
      i++;
    }
  };

  const readNumber = (): number => {
    skipWs();
    const start = i;
    if (i < n && (d[i] === '+' || d[i] === '-')) i++;
    let hasDigits = false;
    while (i < n && d[i] >= '0' && d[i] <= '9') {
      i++;
      hasDigits = true;
    }
    if (i < n && d[i] === '.') {
      i++;
      while (i < n && d[i] >= '0' && d[i] <= '9') {
        i++;
        hasDigits = true;
      }
    }
    if (!hasDigits) {
      throw new Error(`Expected SVG number at offset ${start}: "${d.slice(start, start + 24)}"`);
    }
    if (i < n && (d[i] === 'e' || d[i] === 'E')) {
      i++;
      if (i < n && (d[i] === '+' || d[i] === '-')) i++;
      while (i < n && d[i] >= '0' && d[i] <= '9') i++;
    }
    return Number.parseFloat(d.slice(start, i));
  };

  const readArcFlag = (): number => {
    skipWs();
    if (i < n && (d[i] === '0' || d[i] === '1')) return Number(d[i++]);
    throw new Error(`Expected SVG arc flag (0|1) at offset ${i}: "${d.slice(i, i + 24)}"`);
  };

  let lastCmd = '';
  while (true) {
    skipWs();
    if (i >= n) break;
    let cmd = d[i];
    const code = cmd.charCodeAt(0);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      i++;
    } else {
      if (!lastCmd) throw new Error(`Unexpected SVG token at offset ${i}`);
      cmd = lastCmd === 'M' ? 'L' : lastCmd === 'm' ? 'l' : lastCmd;
    }

    const count = PARAM_COUNTS[cmd];
    if (count === undefined) throw new Error(`Unsupported SVG path command "${cmd}"`);

    const args: number[] = [];
    if (cmd === 'A' || cmd === 'a') {
      args.push(readNumber(), readNumber(), readNumber(), readArcFlag(), readArcFlag(), readNumber(), readNumber());
    } else {
      for (let k = 0; k < count; k++) args.push(readNumber());
    }
    cmds.push([cmd, args]);
    lastCmd = cmd;
  }

  return cmds;
}

function qHalf(value: number): number {
  const rounded = Math.round(value * 2) / 2;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function formatHalf(value: number): string {
  if (value === 0) return '0';
  const str = Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (str.startsWith('0.')) return str.slice(1);
  if (str.startsWith('-0.')) return `-${str.slice(2)}`;
  return str;
}

export function quantizeSvgPath(d: string): string {
  const cmds = parseSvgPath(d);
  let cx = 0;
  let cy = 0;
  let qx = 0;
  let qy = 0;
  let sx = 0;
  let sy = 0;
  let qsx = 0;
  let qsy = 0;

  const parts: string[] = [];
  let prevCmd = '';
  let prevTokenHasDot = false;

  for (const [cmd, a] of cmds) {
    let qa: number[];

    if (cmd === 'Z' || cmd === 'z') {
      cx = sx;
      cy = sy;
      qx = qsx;
      qy = qsy;
      qa = [];
    } else if (cmd === 'M' || cmd === 'L' || cmd === 'T') {
      cx = a[0];
      cy = a[1];
      qx = qHalf(cx);
      qy = qHalf(cy);
      if (cmd === 'M') {
        sx = cx;
        sy = cy;
        qsx = qx;
        qsy = qy;
      }
      qa = [qx, qy];
    } else if (cmd === 'm' || cmd === 'l' || cmd === 't') {
      cx += a[0];
      cy += a[1];
      const nx = qHalf(cx);
      const ny = qHalf(cy);
      qa = [qHalf(nx - qx), qHalf(ny - qy)];
      qx = nx;
      qy = ny;
      if (cmd === 'm') {
        sx = cx;
        sy = cy;
        qsx = qx;
        qsy = qy;
      }
    } else if (cmd === 'H') {
      cx = a[0];
      qx = qHalf(cx);
      qa = [qx];
    } else if (cmd === 'h') {
      cx += a[0];
      const nx = qHalf(cx);
      qa = [qHalf(nx - qx)];
      qx = nx;
    } else if (cmd === 'V') {
      cy = a[0];
      qy = qHalf(cy);
      qa = [qy];
    } else if (cmd === 'v') {
      cy += a[0];
      const ny = qHalf(cy);
      qa = [qHalf(ny - qy)];
      qy = ny;
    } else if (cmd === 'C') {
      cx = a[4];
      cy = a[5];
      qx = qHalf(cx);
      qy = qHalf(cy);
      qa = [qHalf(a[0]), qHalf(a[1]), qHalf(a[2]), qHalf(a[3]), qx, qy];
    } else if (cmd === 'c') {
      const dx1 = qHalf(qHalf(cx + a[0]) - qx);
      const dy1 = qHalf(qHalf(cy + a[1]) - qy);
      const dx2 = qHalf(qHalf(cx + a[2]) - qx);
      const dy2 = qHalf(qHalf(cy + a[3]) - qy);
      cx += a[4];
      cy += a[5];
      const nx = qHalf(cx);
      const ny = qHalf(cy);
      qa = [dx1, dy1, dx2, dy2, qHalf(nx - qx), qHalf(ny - qy)];
      qx = nx;
      qy = ny;
    } else if (cmd === 'S' || cmd === 'Q') {
      cx = a[2];
      cy = a[3];
      qx = qHalf(cx);
      qy = qHalf(cy);
      qa = [qHalf(a[0]), qHalf(a[1]), qx, qy];
    } else if (cmd === 's' || cmd === 'q') {
      const dx1 = qHalf(qHalf(cx + a[0]) - qx);
      const dy1 = qHalf(qHalf(cy + a[1]) - qy);
      cx += a[2];
      cy += a[3];
      const nx = qHalf(cx);
      const ny = qHalf(cy);
      qa = [dx1, dy1, qHalf(nx - qx), qHalf(ny - qy)];
      qx = nx;
      qy = ny;
    } else if (cmd === 'A') {
      cx = a[5];
      cy = a[6];
      qx = qHalf(cx);
      qy = qHalf(cy);
      qa = [qHalf(a[0]), qHalf(a[1]), qHalf(a[2]), a[3], a[4], qx, qy];
    } else if (cmd === 'a') {
      cx += a[5];
      cy += a[6];
      const nx = qHalf(cx);
      const ny = qHalf(cy);
      qa = [qHalf(a[0]), qHalf(a[1]), qHalf(a[2]), a[3], a[4], qHalf(nx - qx), qHalf(ny - qy)];
      qx = nx;
      qy = ny;
    } else {
      throw new Error(`Unhandled SVG command "${cmd}"`);
    }

    const implicit =
      (cmd === prevCmd && cmd !== 'M' && cmd !== 'm' && cmd !== 'Z' && cmd !== 'z') ||
      (prevCmd === 'M' && cmd === 'L') ||
      (prevCmd === 'm' && cmd === 'l');

    if (!implicit) {
      parts.push(cmd);
      prevTokenHasDot = false;
    }

    const isArc = cmd === 'A' || cmd === 'a';
    for (let k = 0; k < qa.length; k++) {
      const isFlag = isArc && (k === 3 || k === 4);
      const token = isFlag ? String(qa[k]) : formatHalf(qa[k]);
      const needSpace =
        ((implicit && k === 0) || k > 0) &&
        !(token[0] === '-' || (token[0] === '.' && prevTokenHasDot));
      if (needSpace) parts.push(' ');
      parts.push(token);
      prevTokenHasDot = !isFlag && token.includes('.');
    }

    prevCmd = cmd;
  }

  return parts.join('');
}

function resolveGymManeDir(): string {
  const flagIdx = process.argv.indexOf('--gymmane');
  const dir = flagIdx >= 0 ? process.argv[flagIdx + 1] : process.env.GYMMANE_DIR;
  if (!dir) {
    throw new Error('GYMMANE_DIR environment variable (or --gymmane <path>) is required.');
  }
  const artDir = path.join(dir, 'assets', 'art');
  if (!fs.existsSync(artDir)) {
    throw new Error(`GymMane art directory not found: ${artDir}`);
  }
  return dir;
}

function main(): void {
  const gymManeDir = resolveGymManeDir();
  const artSrcDir = path.join(gymManeDir, 'assets', 'art');
  const outArtDir = path.resolve('public', 'art');
  const outPackPath = path.resolve('public', 'data', 'exercise-art-pack.json.gz');

  fs.mkdirSync(outArtDir, { recursive: true });
  fs.mkdirSync(path.dirname(outPackPath), { recursive: true });

  const files = fs
    .readdirSync(artSrcDir)
    .filter((f) => f.endsWith('.txt'))
    .sort((a, b) => a.localeCompare(b));

  const pack: Record<string, string[]> = {};
  const writtenFiles = new Set<string>();

  for (const file of files) {
    const slug = file.slice(0, -4);
    const rawLines = fs
      .readFileSync(path.join(artSrcDir, file), 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const frames = rawLines.map((line) => {
      const quantized = quantizeSvgPath(line);
      parseSvgPath(quantized);
      return quantized;
    });

    pack[slug] = frames;
    const jsonName = `${slug}.json`;
    writtenFiles.add(jsonName);
    fs.writeFileSync(
      path.join(outArtDir, jsonName),
      JSON.stringify({ slug, viewBox: '0 0 512 512', frames }),
      'utf8',
    );
  }

  for (const existing of fs.readdirSync(outArtDir)) {
    if (existing.endsWith('.json') && !writtenFiles.has(existing)) {
      fs.unlinkSync(path.join(outArtDir, existing));
    }
  }

  const packRaw = Buffer.from(JSON.stringify(pack), 'utf8');
  const packGz = zlib.gzipSync(packRaw, { level: 9 });
  fs.writeFileSync(outPackPath, packGz);

  const artPackSha256 = crypto.createHash('sha256').update(packGz).digest('hex');
  updateCatalogManifest({
    artCount: files.length,
    artPackGzipBytes: packGz.byteLength,
    artPackRawBytes: packRaw.byteLength,
    artPackSha256,
  });

  console.log(
    `Built ${files.length} vector art files -> ${outPackPath} (${(packGz.byteLength / 1_000_000).toFixed(2)} MB gz, ${(packRaw.byteLength / 1_000_000).toFixed(2)} MB raw)`,
  );
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}
