import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { MUSCLES_22, MUSCLE_METADATA } from '@/lib/muscles/muscles';
import type { CatalogExercise, MuscleSlug } from '@/types/exercise';
import { parseSvgPath, quantizeSvgPath } from '../build-exercise-art';

const KEBAB_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe('exercise catalog & vector art artifacts', () => {
  it('defines metadata and Spec 9.3 recovery half-lives for all 22 canonical muscles', () => {
    expect(MUSCLES_22).toHaveLength(22);
    const expectedHalfLives: Record<MuscleSlug, number> = {
      'front-delts': 24,
      'side-delts': 24,
      'rear-delts': 24,
      biceps: 24,
      triceps: 24,
      forearm: 24,
      neck: 24,
      abs: 24,
      obliques: 24,
      serratus: 24,
      'hip-flexors': 24,
      tibialis: 24,
      chest: 30,
      lats: 30,
      'upper-back': 30,
      trapezius: 30,
      quadriceps: 48,
      hamstring: 48,
      gluteal: 48,
      'lower-back': 48,
      adductors: 48,
      calves: 48,
    };

    for (const slug of MUSCLES_22) {
      const meta = MUSCLE_METADATA[slug];
      expect(meta).toBeDefined();
      expect(meta.slug).toBe(slug);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.weeklyTargetSets).toBeGreaterThan(0);
      expect(meta.recoveryHalfLifeHours).toBe(expectedHalfLives[slug]);
    }
  });

  it('quantizes SVG paths to 0.5 precision while preserving arc flags and preventing relative drift', () => {
    // Arc commands with both packed ("01", "10") and spaced ("0 1") flags must preserve exact 0|1 flags
    const arcInput = 'M10.2 20.7A53.4 25.6 0 0114.8 30.2a12.3 12.7 45 10-4.4 9.6z';
    const arcQuantized = quantizeSvgPath(arcInput);
    const arcCmds = parseSvgPath(arcQuantized);

    expect(arcCmds[0]).toEqual(['M', [10, 20.5]]);
    expect(arcCmds[1]).toEqual(['A', [53.5, 25.5, 0, 0, 1, 15, 30]]);
    expect(arcCmds[2]).toEqual(['a', [12.5, 12.5, 45, 1, 0, -4.5, 10]]);
    expect(arcCmds[3]).toEqual(['z', []]);

    // 20 chained relative segments of (+0.2, +0.2) move total (+4, +4); error diffusion prevents drift to (0, 0)
    const chainedRelative = `M0 0${'l0.2 0.2'.repeat(20)}`;
    const driftQuantized = quantizeSvgPath(chainedRelative);
    const driftCmds = parseSvgPath(driftQuantized);
    let x = 0;
    let y = 0;
    for (const [cmd, args] of driftCmds) {
      if (cmd === 'M') {
        x = args[0];
        y = args[1];
      } else if (cmd === 'l') {
        x += args[0];
        y += args[1];
      }
    }
    expect(x).toBe(4);
    expect(y).toBe(4);
  });

  it('builds 850-1050 deduplicated exercises under 350KB gzip covering all 22 muscles', () => {
    const gz = fs.readFileSync('public/data/exercises-v1.json.gz');
    expect(gz.byteLength).toBeLessThan(350_000);

    const items = JSON.parse(zlib.gunzipSync(gz).toString('utf8')) as CatalogExercise[];
    expect(items.length).toBeGreaterThanOrEqual(850);
    expect(items.length).toBeLessThanOrEqual(1050);

    const ids = new Set(items.map((e) => e.id));
    expect(ids.size).toBe(items.length);

    const validMuscles = new Set<string>(MUSCLES_22);
    const covered = new Set<MuscleSlug>();
    let gymManeCount = 0;

    for (const item of items) {
      expect(item.id).toMatch(KEBAB_SLUG_RE);
      expect(item.name.trim().length).toBeGreaterThan(0);
      expect(validMuscles.has(item.primaryMuscle)).toBe(true);
      covered.add(item.primaryMuscle);

      const seenSec = new Set<string>();
      for (const sec of item.secondaryMuscles) {
        expect(validMuscles.has(sec)).toBe(true);
        expect(sec).not.toBe(item.primaryMuscle);
        expect(seenSec.has(sec)).toBe(false);
        seenSec.add(sec);
      }

      if (item.gymManeId) gymManeCount++;
    }

    expect(gymManeCount).toBe(515);
    for (const m of MUSCLES_22) expect(covered.has(m)).toBe(true);
    expect(items.some((e) => e.id === 'bayesian-cable-curl')).toBe(true);
  });

  it('quantizes 473 CC BY-SA art files into valid per-slug JSON and offline pack under 9MB gzip', () => {
    const packGz = fs.readFileSync('public/data/exercise-art-pack.json.gz');
    expect(packGz.byteLength).toBeLessThan(9_000_000);

    const pack = JSON.parse(zlib.gunzipSync(packGz).toString('utf8')) as Record<string, string[]>;
    const slugs = Object.keys(pack);
    expect(slugs.length).toBeGreaterThanOrEqual(470);

    const catalogGz = fs.readFileSync('public/data/exercises-v1.json.gz');
    const items = JSON.parse(zlib.gunzipSync(catalogGz).toString('utf8')) as CatalogExercise[];
    for (const item of items) {
      if (!item.artSlug) continue;
      expect(Array.isArray(pack[item.artSlug])).toBe(true);
      expect(fs.existsSync(path.join('public/art', `${item.artSlug}.json`))).toBe(true);
    }

    for (const sampleSlug of ['ab-wheel', 'bayesian-cable-curl', 'bench-press']) {
      const file = JSON.parse(
        fs.readFileSync(path.join('public/art', `${sampleSlug}.json`), 'utf8'),
      ) as { slug: string; viewBox: string; frames: string[] };
      expect(file.slug).toBe(sampleSlug);
      expect(file.viewBox).toBe('0 0 512 512');
      expect(file.frames.length).toBeGreaterThanOrEqual(2);
      for (const frame of file.frames) {
        expect(frame.length).toBeGreaterThan(20);
        const decimals = frame.match(/\.\d+/g) ?? [];
        for (const dec of decimals) {
          expect(dec).toBe('.5');
        }
      }
    }
  });

  it('writes accurate catalog-manifest.json checksums and byte counts', () => {
    const manifest = JSON.parse(
      fs.readFileSync('public/data/catalog-manifest.json', 'utf8'),
    ) as {
      version: number;
      exerciseCount: number;
      catalogGzipBytes: number;
      catalogRawBytes: number;
      catalogSha256: string;
      artCount: number;
      artPackGzipBytes: number;
      artPackRawBytes: number;
      artPackSha256: string;
    };

    const catGz = fs.readFileSync('public/data/exercises-v1.json.gz');
    const catRaw = zlib.gunzipSync(catGz);
    const artGz = fs.readFileSync('public/data/exercise-art-pack.json.gz');
    const artRaw = zlib.gunzipSync(artGz);

    expect(manifest.version).toBe(1);
    expect(manifest.exerciseCount).toBe(JSON.parse(catRaw.toString('utf8')).length);
    expect(manifest.catalogGzipBytes).toBe(catGz.byteLength);
    expect(manifest.catalogRawBytes).toBe(catRaw.byteLength);
    expect(manifest.catalogSha256).toBe(crypto.createHash('sha256').update(catGz).digest('hex'));
    expect(manifest.artCount).toBe(Object.keys(JSON.parse(artRaw.toString('utf8'))).length);
    expect(manifest.artPackGzipBytes).toBe(artGz.byteLength);
    expect(manifest.artPackRawBytes).toBe(artRaw.byteLength);
    expect(manifest.artPackSha256).toBe(crypto.createHash('sha256').update(artGz).digest('hex'));
  });
});
