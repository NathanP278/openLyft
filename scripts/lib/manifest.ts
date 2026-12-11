import fs from 'node:fs';
import path from 'node:path';

export interface CatalogManifest {
  version: 1;
  exerciseCount: number;
  catalogGzipBytes: number;
  catalogRawBytes: number;
  catalogSha256: string;
  artCount: number;
  artPackGzipBytes: number;
  artPackRawBytes: number;
  artPackSha256: string;
}

const DEFAULT_MANIFEST: CatalogManifest = {
  version: 1,
  exerciseCount: 0,
  catalogGzipBytes: 0,
  catalogRawBytes: 0,
  catalogSha256: '',
  artCount: 0,
  artPackGzipBytes: 0,
  artPackRawBytes: 0,
  artPackSha256: '',
};

export function updateCatalogManifest(patch: Partial<CatalogManifest>): CatalogManifest {
  const manifestPath = path.resolve('public', 'data', 'catalog-manifest.json');
  let existing: Partial<CatalogManifest> = {};
  if (fs.existsSync(manifestPath)) {
    existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Partial<CatalogManifest>;
  }

  const merged: CatalogManifest = {
    ...DEFAULT_MANIFEST,
    ...existing,
    ...patch,
    version: 1,
  };

  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  return merged;
}
