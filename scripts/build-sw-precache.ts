import fs from 'node:fs';
import path from 'node:path';
import { buildPrecacheManifest } from '../src/lib/pwa/precache-manifest';

const rootDir = process.cwd();
const manifest = buildPrecacheManifest(rootDir);
const outPath = path.join(rootDir, 'public', 'sw-precache-manifest.json');

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(
  `[sw-precache] wrote public/sw-precache-manifest.json (buildId=${manifest.buildId}, routes=${manifest.routes.length}, core=${manifest.coreAssets.length}, static=${manifest.staticAssets.length})`,
);
