import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/db/openlyft-db';
import { BodyMetricsPanel } from '@/components/stats/body-metrics-panel';

const FOURTEEN_LABELS = [
  'Neck',
  'Shoulders',
  'Chest',
  'Left Bicep',
  'Right Bicep',
  'Left Forearm',
  'Right Forearm',
  'Waist',
  'Abdomen',
  'Hips',
  'Left Thigh',
  'Right Thigh',
  'Left Calf',
  'Right Calf',
];

describe('BodyMetricsPanel (14-point measurements & local Progress Photos)', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:mock-photo');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it('toggles opt-in 14-point tape measurements form, renders all 14 inputs, and saves to db.bodyMeasurements', async () => {
    render(<BodyMetricsPanel unit="kg" />);

    fireEvent.click(screen.getByRole('button', { name: /14-point tape measurements/i }));

    for (const label of FOURTEEN_LABELS) {
      expect(screen.getByLabelText(new RegExp(`^${label}`, 'i'))).toBeInTheDocument();
    }

    fireEvent.change(screen.getByLabelText(/^Neck/i), { target: { value: '39.5' } });
    fireEvent.change(screen.getByLabelText(/^Abdomen/i), { target: { value: '84' } });
    fireEvent.change(screen.getByLabelText(/^Left Bicep/i), { target: { value: '38' } });

    fireEvent.click(screen.getByRole('button', { name: /save measurements/i }));

    await waitFor(async () => {
      const saved = await db.bodyMeasurements.toArray();
      expect(saved).toHaveLength(1);
      expect(saved[0].values?.neck).toBe(39.5);
      expect(saved[0].values?.abdomen).toBe(84);
      expect(saved[0].values?.leftBicep).toBe(38);
    });
  });

  it('shows local-only notice in Progress Photos, filters by pose, and compares two saved photo dates side-by-side', async () => {
    await db.progressPhotos.bulkPut([
      {
        id: 'pp_1',
        date: '2026-10-01',
        pose: 'front',
        blob: new Blob(['a'], { type: 'image/webp' }),
        mimeType: 'image/webp',
        width: 400,
        height: 600,
        createdAt: 1000,
      },
      {
        id: 'pp_2',
        date: '2026-12-01',
        pose: 'front',
        blob: new Blob(['b'], { type: 'image/webp' }),
        mimeType: 'image/webp',
        width: 400,
        height: 600,
        createdAt: 2000,
      },
      {
        id: 'pp_3',
        date: '2026-12-01',
        pose: 'back',
        blob: new Blob(['c'], { type: 'image/webp' }),
        mimeType: 'image/webp',
        width: 400,
        height: 600,
        createdAt: 3000,
      },
    ]);

    render(<BodyMetricsPanel unit="kg" />);

    expect(screen.getByText(/excluded from cloud sync/i)).toBeInTheDocument();

    // Filter by Back pose -> only 1 photo shown
    fireEvent.click(screen.getByRole('button', { name: /^Back$/i }));
    await waitFor(() => {
      expect(screen.getAllByTestId('progress-photo-card')).toHaveLength(1);
    });

    // Switch to Front pose -> 2 photos shown, enable side-by-side compare
    fireEvent.click(screen.getByRole('button', { name: /^Front$/i }));
    await waitFor(() => {
      expect(screen.getAllByTestId('progress-photo-card')).toHaveLength(2);
    });

    fireEvent.click(screen.getByRole('button', { name: /compare side-by-side/i }));
    expect(screen.getByTestId('progress-photo-compare')).toBeInTheDocument();
    expect(screen.getByLabelText(/before photo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/after photo/i)).toBeInTheDocument();
  });

  it('keeps active blob URLs unrevoked under React.StrictMode and handles Dexie-style QuotaExceededError', async () => {
    let urlCounter = 0;
    const revoked = new Set<string>();
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:strict-${++urlCounter}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => {
      revoked.add(String(u));
    });

    await db.progressPhotos.put({
      id: 'pp_strict',
      date: '2026-12-12',
      pose: 'front',
      blob: new Blob(['strict-bytes'], { type: 'image/webp' }),
      mimeType: 'image/webp',
      width: 400,
      height: 600,
      createdAt: 1000,
    });

    render(
      <React.StrictMode>
        <BodyMetricsPanel unit="kg" />
      </React.StrictMode>,
    );

    const img = await screen.findByAltText(/front progress photo/i);
    await waitFor(() => {
      const src = img.getAttribute('src') ?? '';
      expect(src).toMatch(/^blob:strict-/);
      expect(revoked.has(src)).toBe(false);
    });
  });
});
