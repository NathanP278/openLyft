import { MUSCLE_METADATA } from '@/lib/muscles/muscles';
import { formatWeight, type WeightUnit } from '@/lib/units';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';

export type ShareSlideKind = 'overview' | 'muscles' | 'prs' | 'calendar';
export type ShareCardBackground = 'dark' | 'light' | 'transparent';

export interface RenderShareCardOptions {
  background?: ShareCardBackground;
  transparentBg?: boolean;
}

const CARD_W = 1080;
const CARD_H = 1350;

function formatDeltaLabel(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '— vs prev';
  return `${pct >= 0 ? '+' : ''}${pct}% vs prev`;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = Math.round(safe / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs <= 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function deltaColor(pct: number | null | undefined, mutedColor: string): string {
  if (pct == null || !Number.isFinite(pct) || pct === 0) return mutedColor;
  return pct > 0 ? '#4caf79' : '#e06c75';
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
  unit: WeightUnit = 'kg',
  options?: RenderShareCardOptions,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas to export share card.');
  }

  const bgMode: ShareCardBackground =
    options?.transparentBg ? 'transparent' : (options?.background ?? 'dark');
  const isLight = bgMode === 'light';

  if (bgMode === 'dark') {
    const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bg.addColorStop(0, '#1e2229');
    bg.addColorStop(1, '#14171d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const glow = ctx.createRadialGradient(840, 220, 40, 840, 220, 520);
    glow.addColorStop(0, 'rgba(108, 142, 255, 0.24)');
    glow.addColorStop(1, 'rgba(108, 142, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  } else if (bgMode === 'light') {
    const bg = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    bg.addColorStop(0, '#f8fafc');
    bg.addColorStop(1, '#eef2f9');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  const fgPrimary = isLight ? '#0f172a' : '#f8fafc';
  const fgMuted = isLight ? '#475569' : '#94a3b8';
  const cardBg = isLight ? 'rgba(15, 23, 42, 0.05)' : 'rgba(255, 255, 255, 0.06)';
  const cardBorder = isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.14)';

  // Header
  ctx.fillStyle = '#6c8eff';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('OPENLYFT TRAINING REPORT', 80, 120);

  ctx.fillStyle = fgPrimary;
  ctx.font = '700 64px system-ui, -apple-system, sans-serif';
  ctx.fillText(report.periodLabel, 80, 200);

  if (slide === 'overview') {
    const cards = [
      {
        label: 'WORKOUTS',
        value: String(report.workoutCount),
        deltaPct: report.workoutsDeltaPct,
        delta: formatDeltaLabel(report.workoutsDeltaPct),
      },
      {
        label: 'TOTAL TIME',
        value: formatDuration(report.totalDurationSec),
        deltaPct: report.durationDeltaPct,
        delta: formatDeltaLabel(report.durationDeltaPct),
      },
      {
        label: 'VOLUME',
        value: formatWeight(report.totalVolumeKg, unit),
        deltaPct: report.volumeDeltaPct,
        delta: formatDeltaLabel(report.volumeDeltaPct),
      },
      {
        label: 'WORKING SETS',
        value: String(report.totalWorkingSets),
        deltaPct: report.setsDeltaPct,
        delta: formatDeltaLabel(report.setsDeltaPct),
      },
    ];
    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 80 + col * 480;
      const y = 290 + row * 260;
      drawRoundedRect(ctx, x, y, 440, 224, 36);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.strokeStyle = cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = fgMuted;
      ctx.font = '600 24px system-ui, sans-serif';
      ctx.fillText(c.label, x + 36, y + 60);

      ctx.fillStyle = fgPrimary;
      ctx.font = '700 54px system-ui, sans-serif';
      ctx.fillText(c.value, x + 36, y + 138);

      ctx.fillStyle = deltaColor(c.deltaPct, fgMuted);
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.fillText(c.delta, x + 36, y + 188);
    });

    ctx.fillStyle = '#4caf79';
    ctx.font = '600 32px system-ui, sans-serif';
    ctx.fillText(report.volumeComparison, 80, 880);
  } else if (slide === 'muscles') {
    ctx.fillStyle = fgMuted;
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText('TOP MUSCLE GROUPS (WORKING SETS)', 80, 280);

    const top = report.topMuscles.slice(0, 8);
    if (top.length === 0) {
      ctx.fillStyle = fgMuted;
      ctx.font = '500 32px system-ui, sans-serif';
      ctx.fillText('No working sets logged in this period yet.', 80, 380);
    } else {
      const maxSets = Math.max(1, top[0]?.sets ?? 1);
      top.forEach((item, idx) => {
        const y = 350 + idx * 100;
        ctx.fillStyle = fgPrimary;
        ctx.font = '600 30px system-ui, sans-serif';
        ctx.fillText(MUSCLE_METADATA[item.slug].label, 80, y, 720);

        ctx.fillStyle = '#6c8eff';
        ctx.fillText(`${item.sets} sets`, 840, y, 180);

        drawRoundedRect(ctx, 80, y + 20, 920, 22, 11);
        ctx.fillStyle = cardBg;
        ctx.fill();

        drawRoundedRect(ctx, 80, y + 20, Math.max(24, (item.sets / maxSets) * 920), 22, 11);
        ctx.fillStyle = '#6c8eff';
        ctx.fill();
      });
    }
  } else if (slide === 'prs') {
    ctx.fillStyle = fgMuted;
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText(`MONTHLY PERSONAL RECORDS (${report.prs.length})`, 80, 280);

    if (report.prs.length === 0) {
      ctx.fillStyle = fgMuted;
      ctx.font = '500 32px system-ui, sans-serif';
      ctx.fillText('Keep showing up — new PRs will appear here.', 80, 380);
    } else {
      report.prs.slice(0, 7).forEach((pr, idx) => {
        const y = 340 + idx * 115;
        drawRoundedRect(ctx, 80, y, 920, 96, 24);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.strokeStyle = cardBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // PR-type accent medal badge
        const badgeColor =
          pr.kind === '1rm' ? '#e8c547' : pr.kind === 'session-volume' ? '#6c8eff' : '#4caf79';
        const badgeText =
          pr.kind === '1rm' ? '1RM' : pr.kind === 'session-volume' ? 'VOL' : 'RM';
        ctx.fillStyle = badgeColor;
        ctx.beginPath();
        ctx.arc(130, y + 48, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.fillStyle = '#14171d';
        ctx.font = '800 18px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, 130, y + 49);
        ctx.restore();

        ctx.fillStyle = fgPrimary;
        ctx.font = '700 30px system-ui, sans-serif';
        ctx.fillText(pr.exerciseName, 178, y + 42, 790);

        ctx.fillStyle = badgeColor;
        ctx.font = '600 24px system-ui, sans-serif';
        ctx.fillText(pr.detail, 178, y + 78, 790);
      });
    }
  } else {
    ctx.fillStyle = fgMuted;
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText('WORKOUT DAYS LOG', 80, 280);

    ctx.fillStyle = fgPrimary;
    ctx.font = '700 72px system-ui, sans-serif';
    ctx.fillText(`${report.activeDates.length} active days`, 80, 385);

    ctx.fillStyle = '#4caf79';
    ctx.font = '600 32px system-ui, sans-serif';
    ctx.fillText(`${report.longestWeeklyStreak}-week consistency streak`, 80, 445);

    // Draw exact month day grid (Monday-aligned with weekday headers) for YYYY-MM reports, or 12-month bar summary for Quarter/Year
    const monthMatch = /^(\d{4})-(\d{2})$/.exec(report.periodKey);
    if (monthMatch) {
      const yearNum = Number(monthMatch[1]);
      const monthNum = Number(monthMatch[2]);
      const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
      const firstOfMonth = new Date(Date.UTC(yearNum, monthNum - 1, 1));
      const startOffset = (firstOfMonth.getUTCDay() + 6) % 7; // Monday = 0
      const activeDayNums = new Set(
        report.activeDates.map((iso) => Number(iso.slice(8, 10))).filter((n) => Number.isFinite(n)),
      );
      const cols = 7;
      const cellW = 112;
      const cellH = 82;
      const gap = 18;
      const weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fgMuted;
      ctx.font = '700 24px system-ui, sans-serif';
      weekdays.forEach((wd, colIdx) => {
        const cx = 80 + colIdx * (cellW + gap) + cellW / 2;
        ctx.fillText(wd, cx, 505);
      });
      for (let day = 1; day <= daysInMonth; day++) {
        const idx = startOffset + (day - 1);
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = 80 + col * (cellW + gap);
        const y = 536 + row * (cellH + gap);
        const active = activeDayNums.has(day);
        drawRoundedRect(ctx, x, y, cellW, cellH, 20);
        ctx.fillStyle = active ? '#6c8eff' : cardBg;
        ctx.fill();
        ctx.fillStyle = active ? '#ffffff' : fgMuted;
        ctx.font = '700 28px system-ui, sans-serif';
        ctx.fillText(String(day), x + cellW / 2, y + cellH / 2 + 1);
      }
      ctx.restore();
    } else {
      const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const countByMonth = new Map<number, number>();
      for (const iso of report.activeDates) {
        const mIdx = Number(iso.slice(5, 7)) - 1;
        if (Number.isFinite(mIdx) && mIdx >= 0 && mIdx < 12) {
          countByMonth.set(mIdx, (countByMonth.get(mIdx) ?? 0) + 1);
        }
      }
      const cols = 4;
      const cellW = 212;
      const cellH = 128;
      const gap = 24;
      shortMonths.forEach((label, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = 80 + col * (cellW + gap);
        const y = 510 + row * (cellH + gap);
        const count = countByMonth.get(idx) ?? 0;
        drawRoundedRect(ctx, x, y, cellW, cellH, 24);
        ctx.fillStyle = count > 0 ? '#6c8eff' : cardBg;
        ctx.fill();
        ctx.fillStyle = count > 0 ? '#ffffff' : fgMuted;
        ctx.font = '700 30px system-ui, sans-serif';
        ctx.fillText(label, x + 28, y + 52);
        ctx.font = '600 24px system-ui, sans-serif';
        ctx.fillText(`${count}d`, x + 28, y + 96);
      });
    }
  }

  // Footer
  ctx.fillStyle = fgMuted;
  ctx.font = '600 26px system-ui, sans-serif';
  ctx.fillText('openLyft · Offline-First Gym Tracker', 80, CARD_H - 72);

  return new Promise<Blob>((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') {
      reject(new Error('This browser does not support PNG canvas export.'));
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob || blob.size === 0) {
        reject(new Error('Could not encode share card PNG.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}
