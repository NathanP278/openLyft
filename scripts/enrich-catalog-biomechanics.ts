import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import {
  CATALOG_BIOMECHANICS_MAP,
  classifyCatalogBodyweight,
} from '../src/lib/training/bodyweight-biomechanics';
import type { CatalogExercise } from '../src/types/exercise';
import { updateCatalogManifest } from './lib/manifest';

export function enrichCatalogExercises(exercises: CatalogExercise[]): CatalogExercise[] {
  return exercises.map((ex) => {
    const bio = classifyCatalogBodyweight(ex);
    const hasExplicitNote = ex.id in CATALOG_BIOMECHANICS_MAP;
    const next: CatalogExercise = {
      ...ex,
      bodyweightLoadPct: bio.bodyweightLoadPct,
      bodyweightMode: bio.bodyweightMode,
    };
    if (hasExplicitNote) {
      next.biomechanicsNote = bio.biomechanicsNote;
    } else {
      delete next.biomechanicsNote;
    }
    return next;
  });
}

function main(): void {
  const catalogPath = path.resolve('public', 'data', 'exercises-v1.json.gz');
  const current = JSON.parse(
    zlib.gunzipSync(fs.readFileSync(catalogPath)).toString('utf8'),
  ) as CatalogExercise[];

  const enriched = enrichCatalogExercises(current);
  enriched.sort((a, b) => a.id.localeCompare(b.id));

  const raw = Buffer.from(JSON.stringify(enriched), 'utf8');
  const gz = zlib.gzipSync(raw, { level: 9 });
  fs.writeFileSync(catalogPath, gz);

  const bwCount = enriched.filter((e) => e.bodyweightMode === 'bodyweight').length;
  const assistedCount = enriched.filter((e) => e.bodyweightMode === 'assisted').length;

  updateCatalogManifest({
    exerciseCount: enriched.length,
    catalogGzipBytes: gz.byteLength,
    catalogRawBytes: raw.byteLength,
    catalogSha256: crypto.createHash('sha256').update(gz).digest('hex'),
  });

  console.log(
    `Enriched ${enriched.length} exercises (${bwCount} bodyweight, ${assistedCount} assisted) -> ${catalogPath} (${(gz.byteLength / 1024).toFixed(1)} KB gz, ${(raw.byteLength / 1024).toFixed(1)} KB raw)`,
  );
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main();
}
