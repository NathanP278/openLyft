import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';

export type ShareSlideKind = 'overview' | 'muscles' | 'prs' | 'calendar';

const CARD_W = 1080;
const CARD_H = 1350;

function formatDuration(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.round((sec % 3600) / 60);
  if (hrs <= 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a 1080x1350 Liquid Glass Monthly Report share card directly on HTML5 Canvas.
 */
export async function renderShareCardPng(
  slide: ShareSlideKind,
  report: MonthlyReport,
  unit: WeightUnit,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return new Blob([], { type: 'image/png' });
  }

  // Deep volumetric obsidian backdrop
  const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  bg.addColorStop(0, '#1e2229');
  bg.addColorStop(1, '#14171d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Subtle cobalt radial glow
  const glow = ctx.createRadialGradient(840, 220, 40, 840, 220, 520);
  glow.addColorStop(0, 'rgba(108, 142, 255, 0.24)');
  glow.addColorStop(1, 'rgba(108, 142, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  // Header
  ctx.fillStyle = '#6c8eff';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('OPENLYFT TRAINING REPORT', 80, 120);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 64px system-ui, -apple-system, sans-serif';
  ctx.fillText(report.periodLabel, 80, 200);

  if (slide === 'overview') {
    const cards = [
      { label: 'WORKOUTS', value: String(report.workoutCount) },
      { label: 'TOTAL TIME', value: formatDuration(report.totalDurationSec) },
      { label: 'VOLUME', value: formatWeight(report.totalVolumeKg, unit) },
      { label: 'WORKING SETS', value: String(report.totalWorkingSets) },
    ];
    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 80 + col * 480;
      const y = 290 + row * 250;
      drawRoundedRect(ctx, x, y, 440, 210, 36);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText(c.label, x + 36, y + 66);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 54px system-ui, sans-serif';
      ctx.fillText(c.value, x + 36, y + 146);
    });

    ctx.fillStyle = '#4caf79';
    ctx.font = '600 32px system-ui, sans-serif';
    ctx.fillText(report.volumeComparison, 80, 860);
  } else if (slide === 'muscles') {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText('TOP MUSCLE GROUPS (WORKING SETS)', 80, 280);

    const top = report.topMuscles.slice(0, 8);
    if (top.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 32px system-ui, sans-serif';
      ctx.fillText('No working sets logged in this period yet.', 80, 380);
    } else {
      const maxSets = Math.max(1, top[0]?.sets ?? 1);
      top.forEach((item, idx) => {
        const y = 350 + idx * 100;
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 30px system-ui, sans-serif';
        ctx.fillText(MUSCLE_METADATA[item.slug].label, 80, y, 720);

        ctx.fillStyle = '#6c8eff';
        ctx.fillText(`${item.sets} sets`, 840, y, 180);

        drawRoundedRect(ctx, 80, y + 20, 920, 22, 11);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();

        drawRoundedRect(ctx, 80, y + 20, Math.max(24, (item.sets / maxSets) * 920), 22, 11);
        ctx.fillStyle = '#6c8eff';
        ctx.fill();
      });
    }
  } else if (slide === 'prs') {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText(`PERSONAL RECORDS HIT (${report.prs.length})`, 80, 280);

    if (report.prs.length === 0) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 32px system-ui, sans-serif';
      ctx.fillText('Keep showing up — new PRs will appear here.', 80, 380);
    } else {
      report.prs.slice(0, 7).forEach((pr, idx) => {
        const y = 340 + idx * 115;
        drawRoundedRect(ctx, 80, y, 920, 96, 24);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 30px system-ui, sans-serif';
        ctx.fillText(pr.exerciseName, 110, y + 42, 860);

        ctx.fillStyle = '#4caf79';
        ctx.font = '600 24px system-ui, sans-serif';
        ctx.fillText(pr.detail, 110, y + 78, 860);
      });
    }
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText('CONSISTENCY & ACTIVE DAYS', 80, 280);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 84px system-ui, sans-serif';
    ctx.fillText(`${report.activeDates.length} active days`, 80, 420);

    ctx.fillStyle = '#4caf79';
    ctx.font = '600 36px system-ui, sans-serif';
    ctx.fillText(`${report.longestWeeklyStreak}-week consistency streak`, 80, 500);
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText('openLyft · Offline-First Gym Tracker', 80, CARD_H - 72);

  return new Promise<Blob>((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => resolve(blob ?? new Blob([], { type: 'image/png' })), 'image/png');
    } else {
      resolve(new Blob([], { type: 'image/png' }));
    }
  });
}
