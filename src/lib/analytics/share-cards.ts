import {
  getBodyBaseArtUrl,
  INERT_BODY_PARTS,
  MUSCLES_21,
  MUSCLE_METADATA,
  splitBodyPaths,
  type BodySex,
  type SplitBodyView,
} from '@/lib/muscles/muscles';
import { kgToLb, type WeightUnit } from '@/lib/units';
import type { MonthlyReport } from '@/lib/analytics/monthly-report';
import type { WorkoutRecapData } from '@/lib/analytics/workout-recap';
import type { MuscleSlug } from '@/types/exercise';
import type { WorkoutSession } from '@/types/workout';

export type ShareCardBackground = 'dark' | 'light' | 'transparent';

export type WorkoutRecapSlideId =
  | 'session-muscles'
  | 'seven-day-rhythm'
  | 'workout-breakdown'
  | 'exercise-highlights'
  | 'personal-records'
  | 'streak-milestone';

export type ShareSlideKind =
  | 'period-hero'
  | 'activity-calendar'
  | 'longest-streak'
  | 'muscle-focus'
  | 'top-exercises'
  | 'period-prs'
  // Legacy aliases preserved for backward compatibility
  | 'overview'
  | 'muscles'
  | 'prs'
  | 'calendar';

export interface RenderShareCardOptions {
  background?: ShareCardBackground;
  transparentBg?: boolean;
  bodyMapSex?: BodySex;
}

export interface RenderWorkoutRecapCardOptions {
  background?: ShareCardBackground;
  bodyMapSex?: BodySex;
  isReopened?: boolean;
}

const CARD_W = 1080;
const CARD_H = 1350;
const FONT_SANS = 'Geist, Inter, system-ui, -apple-system, sans-serif';
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatOrdinal(n: number): string {
  const safe = Math.max(0, Math.floor(n));
  const mod100 = safe % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${safe}th`;
  switch (safe % 10) {
    case 1:
      return `${safe}st`;
    case 2:
      return `${safe}nd`;
    case 3:
      return `${safe}rd`;
    default:
      return `${safe}th`;
  }
}

export function formatCompactVolume(volumeKg: number, unit: WeightUnit): string {
  const raw = Math.max(0, unit === 'lb' ? kgToLb(volumeKg) : volumeKg);
  if (raw >= 100_000) {
    const k = Math.round(raw / 1000);
    return `${k.toLocaleString('en-US')}k ${unit}`;
  }
  return `${Math.round(raw).toLocaleString('en-US')} ${unit}`;
}

export function formatDurationHuman(sec: number, minOneMinute = false): string {
  const safe = Math.max(0, Math.round(sec));
  const totalMins = minOneMinute ? Math.max(1, Math.round(safe / 60)) : Math.round(safe / 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function formatPeriodReviewHeading(periodKey: string, periodLabel: string): string {
  if (/^\d{4}$/.test(periodKey)) {
    return `${periodKey} in Review`;
  }
  const qMatch = /^(\d{4})-Q([1-4])$/i.exec(periodKey);
  if (qMatch) {
    return `Q${qMatch[2]} ${qMatch[1]} in Review`;
  }
  return periodLabel;
}

interface CanvasPalette {
  bgOuter: string;
  cardBg: string;
  cardBorder: string;
  subBg: string;
  subBorder: string;
  fgPrimary: string;
  fgMuted: string;
  cobalt: string;
  cobaltInk: string;
  amber: string;
  emerald: string;
  coral: string;
  flameOuter: string;
  flameInner: string;
  flameStroke: string;
  isTransparent: boolean;
  isLight: boolean;
}

function getCanvasPalette(bgMode: ShareCardBackground): CanvasPalette {
  if (bgMode === 'light') {
    return {
      bgOuter: '#F6F7F9',
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(15, 23, 42, 0.10)',
      subBg: '#F1F5F9',
      subBorder: 'rgba(15, 23, 42, 0.08)',
      fgPrimary: '#09090B',
      fgMuted: '#525C6B',
      cobalt: '#3B63E6',
      cobaltInk: '#FFFFFF',
      amber: '#926706',
      emerald: '#217A4B',
      coral: '#D45338',
      flameOuter: '#E0533C',
      flameInner: '#F59E0B',
      flameStroke: '#FFFFFF',
      isTransparent: false,
      isLight: true,
    };
  }
  if (bgMode === 'transparent') {
    return {
      bgOuter: 'transparent',
      cardBg: 'transparent',
      cardBorder: 'transparent',
      subBg: 'rgba(9, 9, 11, 0.48)',
      subBorder: 'rgba(255, 255, 255, 0.22)',
      fgPrimary: '#FFFFFF',
      fgMuted: 'rgba(255, 255, 255, 0.82)',
      cobalt: '#6C8EFF',
      cobaltInk: '#09090B',
      amber: '#E8C547',
      emerald: '#4CAF79',
      coral: '#E56B4E',
      flameOuter: '#E56B4E',
      flameInner: '#F4B942',
      flameStroke: '#09090B',
      isTransparent: true,
      isLight: false,
    };
  }
  return {
    bgOuter: '#09090B',
    cardBg: '#111216',
    cardBorder: 'rgba(255, 255, 255, 0.09)',
    subBg: 'rgba(255, 255, 255, 0.05)',
    subBorder: 'rgba(255, 255, 255, 0.09)',
    fgPrimary: '#FAFAFA',
    fgMuted: '#8B909A',
    cobalt: '#6C8EFF',
    cobaltInk: '#09090B',
    amber: '#E8C547',
    emerald: '#4CAF79',
    coral: '#E56B4E',
    flameOuter: '#E56B4E',
    flameInner: '#F4B942',
    flameStroke: '#111216',
    isTransparent: false,
    isLight: false,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function paintCardFrame(ctx: CanvasRenderingContext2D, pal: CanvasPalette): void {
  if (pal.isTransparent) {
    // Keep shadows strictly zeroed so vector BodyMaps, 365-dot calendars, and badges stay razor-sharp.
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    return;
  }
  ctx.fillStyle = pal.bgOuter;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  drawRoundedRect(ctx, 48, 48, CARD_W - 96, CARD_H - 96, 44);
  ctx.fillStyle = pal.cardBg;
  ctx.fill();
  ctx.strokeStyle = pal.cardBorder;
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

function drawBrandFooter(
  ctx: CanvasRenderingContext2D,
  pal: CanvasPalette,
  rightLabel: string,
): void {
  const yDivider = CARD_H - 168;
  if (!pal.isTransparent) {
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(104, yDivider);
    ctx.lineTo(CARD_W - 104, yDivider);
    ctx.stroke();
  }

  // oL monogram badge
  drawRoundedRect(ctx, 104, yDivider + 34, 42, 42, 10);
  ctx.fillStyle = pal.cobalt;
  ctx.fill();

  ctx.save();
  ctx.fillStyle = pal.cobaltInk;
  ctx.font = `800 21px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('oL', 125, yDivider + 56, 36);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = pal.fgPrimary;
  ctx.font = `700 30px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('openLyft', 162, yDivider + 56, 360);

  ctx.fillStyle = pal.fgMuted;
  ctx.font = `500 26px ${FONT_SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(rightLabel, CARD_W - 104, yDivider + 56, 420);
  ctx.restore();
}

function normalizeMuscleValues(
  muscleSets: Partial<Record<MuscleSlug, number>>,
): Partial<Record<MuscleSlug, number>> {
  const entries = Object.entries(muscleSets) as Array<[MuscleSlug, number]>;
  const maxVal = entries.reduce((m, [, v]) => Math.max(m, v ?? 0), 0);
  if (maxVal <= 0) return {};
  const out: Partial<Record<MuscleSlug, number>> = {};
  for (const [slug, val] of entries) {
    if ((val ?? 0) > 0) out[slug] = Math.min(1, (val ?? 0) / maxVal);
  }
  return out;
}

function isVitestRuntime(): boolean {
  return (
    typeof process !== 'undefined' &&
    Boolean(process.env?.VITEST || process.env?.NODE_ENV === 'test')
  );
}

function loadLocalImage(url: string, timeoutMs = 800): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined' || isVitestRuntime()) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const img = new Image();
    const finish = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(result);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.crossOrigin = 'anonymous';
    img.onload = () => finish(img.naturalWidth > 0 ? img : null);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

function parseViewBox(vb: string): { x: number; y: number; w: number; h: number } {
  const parts = vb.trim().split(/\s+/).map(Number);
  if (parts.length === 4 && parts.every(Number.isFinite)) {
    return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
  }
  return { x: 0, y: 0, w: 600, h: 1200 };
}

function drawSingleBodyView(
  ctx: CanvasRenderingContext2D,
  viewData: SplitBodyView,
  baseImg: HTMLImageElement | null,
  rect: { x: number; y: number; w: number; h: number },
  values: Partial<Record<MuscleSlug, number>>,
  bgMode: ShareCardBackground,
): void {
  const vb = parseViewBox(viewData.vb);
  const scale = Math.min(rect.w / vb.w, rect.h / vb.h);
  const drawW = vb.w * scale;
  const drawH = vb.h * scale;
  const dx = rect.x + (rect.w - drawW) / 2;
  const dy = rect.y + (rect.h - drawH) / 2;

  const isLight = bgMode === 'light';
  const isTransparent = bgMode === 'transparent';
  const hasPath2D = typeof Path2D !== 'undefined';

  // Composite onto an offscreen canvas when WebP base art is available on Dark/Light
  if (baseImg && !isTransparent && hasPath2D && typeof document !== 'undefined') {
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.round(vb.w));
    off.height = Math.max(1, Math.round(vb.h));
    const octx = off.getContext('2d');
    if (octx) {
      octx.save();
      octx.translate(-vb.x, -vb.y);
      const targetFilter = isLight
        ? 'brightness(0.90) contrast(1.10)'
        : 'brightness(0.56) contrast(1.18) saturate(0.85)';
      octx.filter = targetFilter;
      const filterSupported = octx.filter === targetFilter;
      octx.drawImage(baseImg, 0, 0, 600, 1200);
      octx.filter = 'none';

      // Safari < 18 fallback when ctx.filter is silently ignored on Dark mode
      if (!filterSupported && !isLight) {
        octx.save();
        octx.globalCompositeOperation = 'source-atop';
        octx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        octx.fillRect(0, 0, 600, 1200);
        octx.restore();
      }

      // Clip muscle tint layer cleanly to body contours so cobalt fills never bleed onto transparent pixels
      const clipComposite = new Path2D();
      const canAddPath = typeof clipComposite.addPath === 'function';
      if (canAddPath) {
        for (const part of INERT_BODY_PARTS) {
          for (const d of viewData.inert[part] ?? []) clipComposite.addPath(new Path2D(d));
        }
        for (const slug of MUSCLES_21) {
          for (const d of viewData.p[slug] ?? []) clipComposite.addPath(new Path2D(d));
        }
        octx.clip(clipComposite);
      }

      octx.globalCompositeOperation = isLight ? 'multiply' : 'color';
      for (const slug of MUSCLES_21) {
        const val = values[slug] ?? 0;
        if (val <= 0) continue;
        const alpha = 0.35 + Math.min(1, val) * 0.57;
        octx.fillStyle = isLight
          ? `rgba(59, 99, 230, ${alpha.toFixed(2)})`
          : `rgba(108, 142, 255, ${alpha.toFixed(2)})`;
        for (const d of viewData.p[slug] ?? []) {
          octx.fill(new Path2D(d));
        }
      }

      // Mask final composited image to base art alpha so overhanging muscle strokes never escape
      octx.globalCompositeOperation = 'destination-in';
      octx.drawImage(baseImg, 0, 0, 600, 1200);
      octx.restore();
      ctx.drawImage(off, dx, dy, drawW, drawH);
      return;
    }
  }

  // Vector silhouette rendering (always used for Transparent stickers, and graceful fallback when offline/jsdom)
  if (!hasPath2D) return;
  ctx.save();
  ctx.translate(dx, dy);
  ctx.scale(scale, scale);
  ctx.translate(-vb.x, -vb.y);

  const inertFill = isTransparent
    ? 'rgba(255, 255, 255, 0.14)'
    : isLight
      ? 'rgba(15, 23, 42, 0.12)'
      : 'rgba(255, 255, 255, 0.12)';
  const baseFill = isTransparent
    ? 'rgba(255, 255, 255, 0.22)'
    : isLight
      ? 'rgba(15, 23, 42, 0.18)'
      : 'rgba(255, 255, 255, 0.18)';
  const strokeColor = isTransparent
    ? 'rgba(255, 255, 255, 0.42)'
    : isLight
      ? 'rgba(15, 23, 42, 0.24)'
      : 'rgba(255, 255, 255, 0.22)';

  ctx.lineWidth = Math.max(1, 1.2 / scale);
  ctx.strokeStyle = strokeColor;

  for (const part of INERT_BODY_PARTS) {
    ctx.fillStyle = inertFill;
    for (const d of viewData.inert[part] ?? []) {
      const p = new Path2D(d);
      ctx.fill(p);
      ctx.stroke(p);
    }
  }

  for (const slug of MUSCLES_21) {
    const val = values[slug] ?? 0;
    if (val > 0) {
      const alpha = 0.45 + Math.min(1, val) * 0.50;
      ctx.fillStyle = isLight
        ? `rgba(59, 99, 230, ${alpha.toFixed(2)})`
        : `rgba(108, 142, 255, ${alpha.toFixed(2)})`;
    } else {
      ctx.fillStyle = baseFill;
    }
    for (const d of viewData.p[slug] ?? []) {
      const p = new Path2D(d);
      ctx.fill(p);
      ctx.stroke(p);
    }
  }
  ctx.restore();
}

async function drawBodyMapOnCanvas(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  sex: BodySex,
  values: Partial<Record<MuscleSlug, number>>,
  bgMode: ShareCardBackground,
): Promise<void> {
  const geometry = await splitBodyPaths().catch(() => null);
  if (!geometry) return;
  const views = geometry[sex] ?? geometry.male;

  const [frontImg, backImg] =
    bgMode === 'transparent'
      ? [null, null]
      : await Promise.all([
          loadLocalImage(getBodyBaseArtUrl(sex, 'front')),
          loadLocalImage(getBodyBaseArtUrl(sex, 'back')),
        ]);

  const gap = 44;
  const halfW = (rect.w - gap) / 2;
  drawSingleBodyView(
    ctx,
    views.front,
    frontImg,
    { x: rect.x, y: rect.y, w: halfW, h: rect.h },
    values,
    bgMode,
  );
  drawSingleBodyView(
    ctx,
    views.back,
    backImg,
    { x: rect.x + halfW + gap, y: rect.y, w: halfW, h: rect.h },
    values,
    bgMode,
  );
}

function drawFlameBadgeOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  weeks: number,
  pal: CanvasPalette,
): void {
  ctx.save();
  // Scale SVG 120×132 flame geometry by 2.4x centered at (cx, cy)
  const scale = 2.4;
  ctx.translate(cx - 60 * scale, cy - 66 * scale);
  ctx.scale(scale, scale);

  // Subtle non-shadow radial glow behind flame on opaque cards
  if (!pal.isTransparent) {
    const glow = ctx.createRadialGradient(60, 74, 8, 60, 74, 58);
    glow.addColorStop(0, pal.isLight ? 'rgba(224, 83, 60, 0.16)' : 'rgba(229, 107, 78, 0.22)');
    glow.addColorStop(1, pal.isLight ? 'rgba(224, 83, 60, 0)' : 'rgba(229, 107, 78, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(60, 74, 58, 0, Math.PI * 2);
    ctx.fill();
  }

  const outerGrad = ctx.createLinearGradient(60, 8, 60, 118);
  outerGrad.addColorStop(0, pal.isLight ? '#F97316' : '#FB923C');
  outerGrad.addColorStop(0.55, pal.flameOuter);
  outerGrad.addColorStop(1, pal.isLight ? '#C83E2B' : '#C94B31');

  const innerGrad = ctx.createLinearGradient(61, 46, 61, 98);
  innerGrad.addColorStop(0, pal.isLight ? '#FDE047' : '#FDE68A');
  innerGrad.addColorStop(0.65, pal.flameInner);
  innerGrad.addColorStop(1, pal.isLight ? '#EA580C' : '#E57A3C');

  const hasPath2D = typeof Path2D !== 'undefined';
  if (hasPath2D) {
    ctx.fillStyle = outerGrad;
    ctx.fill(
      new Path2D(
        'M62 8C59 24 46 34 39 46C31 58 26 70 28 84C30 104 45 118 62 118C81 118 95 103 95 82C95 66 87 53 79 44C79 52 75 58 70 61C73 45 70 24 62 8Z',
      ),
    );
    ctx.save();
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = innerGrad;
    ctx.fill(
      new Path2D(
        'M61 46C58 57 50 64 47 74C44 84 49 98 61 98C72 98 79 89 78 77C77 67 71 58 61 46Z',
      ),
    );
    ctx.restore();
  } else {
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.arc(60, 74, 38, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${weeks >= 100 ? 34 : 44}px ${FONT_SANS}`;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = pal.flameStroke;
  ctx.strokeText(String(weeks), 60, 82, 110);
  ctx.fillStyle = pal.fgPrimary;
  ctx.fillText(String(weeks), 60, 82, 110);
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.fgPrimary;
  ctx.font = `700 44px ${FONT_SANS}`;
  ctx.fillText(weeks === 1 ? 'week' : 'weeks', cx, cy + 185, 420);
  ctx.restore();
}

function drawPeriodDotCalendarOnCanvas(
  ctx: CanvasRenderingContext2D,
  rect: { x: number; y: number; w: number; h: number },
  periodKey: string,
  activeDates: string[],
  pal: CanvasPalette,
): void {
  const activeSet = new Set(activeDates);
  const inactiveDot = pal.isLight
    ? 'rgba(15, 23, 42, 0.12)'
    : pal.isTransparent
      ? 'rgba(255, 255, 255, 0.24)'
      : 'rgba(255, 255, 255, 0.12)';

  const monthMatch = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (monthMatch) {
    const year = Number(monthMatch[1]);
    const mIdx = Math.max(0, Math.min(11, Number(monthMatch[2]) - 1));
    const daysInMonth = new Date(Date.UTC(year, mIdx + 1, 0)).getUTCDate();
    const startOffset = (new Date(Date.UTC(year, mIdx, 1)).getUTCDay() + 6) % 7;
    const prefix = `${year}-${String(mIdx + 1).padStart(2, '0')}-`;
    const colW = rect.w / 7;
    const rowH = 92;
    const radius = 34;
    const weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `700 24px ${FONT_SANS}`;
    weekdays.forEach((wd, idx) => {
      ctx.fillText(wd, rect.x + idx * colW + colW / 2, rect.y + 18, colW);
    });

    for (let day = 1; day <= daysInMonth; day++) {
      const slot = startOffset + (day - 1);
      const col = slot % 7;
      const row = Math.floor(slot / 7);
      const cx = rect.x + col * colW + colW / 2;
      const cy = rect.y + 78 + row * rowH;
      const active = activeSet.has(`${prefix}${String(day).padStart(2, '0')}`);

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = active ? pal.cobalt : inactiveDot;
      ctx.fill();

      ctx.fillStyle = active ? pal.cobaltInk : pal.fgMuted;
      ctx.font = `700 26px ${FONT_SANS}`;
      ctx.fillText(String(day), cx, cy + 1, radius * 1.8);
    }
    ctx.restore();
    return;
  }

  const quarterMatch = /^(\d{4})-Q([1-4])$/i.exec(periodKey);
  if (quarterMatch) {
    const year = Number(quarterMatch[1]);
    const q = Number(quarterMatch[2]);
    const startM = (q - 1) * 3;
    const colGap = 36;
    const blockW = (rect.w - colGap * 2) / 3;
    const dotStep = blockW / 7;
    const dotR = Math.min(13, dotStep * 0.34);

    for (let i = 0; i < 3; i++) {
      const mIdx = startM + i;
      const bx = rect.x + i * (blockW + colGap);
      const by = rect.y + 60;
      const daysInMonth = new Date(Date.UTC(year, mIdx + 1, 0)).getUTCDate();
      const startOffset = (new Date(Date.UTC(year, mIdx, 1)).getUTCDay() + 6) % 7;
      const prefix = `${year}-${String(mIdx + 1).padStart(2, '0')}-`;
      let monthActiveCount = 0;
      for (let d = 1; d <= daysInMonth; d++) {
        if (activeSet.has(`${prefix}${String(d).padStart(2, '0')}`)) monthActiveCount += 1;
      }

      ctx.save();
      ctx.textAlign = 'left';
      ctx.fillStyle = pal.fgMuted;
      ctx.font = `700 26px ${FONT_SANS}`;
      ctx.fillText(SHORT_MONTHS[mIdx], bx, by - 20, blockW * 0.6);

      ctx.textAlign = 'right';
      ctx.fillStyle = pal.cobalt;
      ctx.font = `700 24px ${FONT_SANS}`;
      ctx.fillText(`${monthActiveCount}d`, bx + blockW, by - 20, blockW * 0.4);
      ctx.restore();

      for (let day = 1; day <= daysInMonth; day++) {
        const slot = startOffset + (day - 1);
        const col = slot % 7;
        const row = Math.floor(slot / 7);
        const cx = bx + col * dotStep + dotStep / 2;
        const cy = by + 20 + row * (dotStep + 8);
        const active = activeSet.has(`${prefix}${String(day).padStart(2, '0')}`);
        ctx.beginPath();
        ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
        ctx.fillStyle = active ? pal.cobalt : inactiveDot;
        ctx.fill();
      }
    }
    return;
  }

  // Year: 3×4 12-month mini dot-calendar matrix
  const yearMatch = /^(\d{4})$/.exec(periodKey);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getUTCFullYear();
  const cols = 3;
  const colGap = 42;
  const rowGap = 34;
  const blockW = (rect.w - colGap * (cols - 1)) / cols;
  const blockH = (rect.h - rowGap * 3) / 4;
  const dotStepX = blockW / 7;
  const dotStepY = Math.min(22, (blockH - 36) / 6);
  const dotR = Math.min(8, dotStepX * 0.32, dotStepY * 0.36);

  for (let mIdx = 0; mIdx < 12; mIdx++) {
    const gridCol = mIdx % cols;
    const gridRow = Math.floor(mIdx / cols);
    const bx = rect.x + gridCol * (blockW + colGap);
    const by = rect.y + gridRow * (blockH + rowGap);
    const daysInMonth = new Date(Date.UTC(year, mIdx + 1, 0)).getUTCDate();
    const startOffset = (new Date(Date.UTC(year, mIdx, 1)).getUTCDay() + 6) % 7;
    const prefix = `${year}-${String(mIdx + 1).padStart(2, '0')}-`;

    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillText(SHORT_MONTHS[mIdx], bx, by + 20, blockW);
    ctx.restore();

    for (let day = 1; day <= daysInMonth; day++) {
      const slot = startOffset + (day - 1);
      const col = slot % 7;
      const row = Math.floor(slot / 7);
      const cx = bx + col * dotStepX + dotStepX / 2;
      const cy = by + 44 + row * dotStepY;
      const active = activeSet.has(`${prefix}${String(day).padStart(2, '0')}`);
      ctx.beginPath();
      ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
      ctx.fillStyle = active ? pal.cobalt : inactiveDot;
      ctx.fill();
    }
  }
}

function encodeCanvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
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

/**
 * Renders any of the 6 Post-Workout Recap slides at 1080×1350 with 1:1 visual fidelity.
 */
export async function renderWorkoutRecapCardPng(
  slide: WorkoutRecapSlideId,
  session: WorkoutSession,
  recap: WorkoutRecapData,
  unit: WeightUnit = 'kg',
  options?: RenderWorkoutRecapCardOptions,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas to export share card.');
  }

  const bgMode: ShareCardBackground = options?.background ?? 'dark';
  const sex: BodySex = options?.bodyMapSex ?? 'male';
  const pal = getCanvasPalette(bgMode);
  paintCardFrame(ctx, pal);

  const durationLabel = formatDurationHuman(recap.kpis.durationSec, true);
  const volumeLabel = formatCompactVolume(recap.kpis.volumeKg, unit);

  if (slide === 'session-muscles') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 54px ${FONT_SANS}`;
    ctx.fillText(session.name, CARD_W / 2, 168, 860);
    ctx.restore();

    await drawBodyMapOnCanvas(
      ctx,
      { x: 140, y: 225, w: 800, h: 660 },
      sex,
      normalizeMuscleValues(recap.muscleSets),
      bgMode,
    );

    const cols = [
      { label: 'Duration', value: durationLabel },
      { label: 'Volume', value: volumeLabel },
      { label: 'Sets', value: String(recap.kpis.workingSets) },
    ];
    cols.forEach((item, i) => {
      const cx = 200 + i * 340;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 28px ${FONT_SANS}`;
      ctx.fillText(item.label, cx, 980, 280);
      ctx.fillStyle = pal.fgPrimary;
      ctx.font = `700 44px ${FONT_SANS}`;
      ctx.fillText(item.value, cx, 1040, 300);
      ctx.restore();
    });
  } else if (slide === 'seven-day-rhythm') {
    await drawBodyMapOnCanvas(
      ctx,
      { x: 180, y: 120, w: 720, h: 570 },
      sex,
      normalizeMuscleValues(recap.last7Days.muscleSets),
      bgMode,
    );

    // 7-day strip pill
    const stripX = 116;
    const stripY = 785;
    const stripW = CARD_W - 232;
    const stripH = 120;
    const step = stripW / 7;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 26px ${FONT_SANS}`;
    recap.last7Days.strip.forEach((day, idx) => {
      const cx = stripX + idx * step + step / 2;
      ctx.fillText(day.weekdayLetter, cx, stripY - 26, step);
    });
    ctx.restore();

    drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 60);
    ctx.fillStyle = pal.subBg;
    ctx.fill();
    if (!pal.isTransparent) {
      ctx.strokeStyle = pal.subBorder;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    recap.last7Days.strip.forEach((day, idx) => {
      const cx = stripX + idx * step + step / 2;
      const cy = stripY + stripH / 2;
      if (day.hasWorkout) {
        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
        ctx.fillStyle = pal.cobalt;
        ctx.fill();
        ctx.save();
        ctx.strokeStyle = pal.cobaltInk;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy + 1);
        ctx.lineTo(cx - 3, cy + 11);
        ctx.lineTo(cx + 14, cy - 10);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fillStyle = pal.isLight ? 'rgba(59, 99, 230, 0.16)' : 'rgba(108, 142, 255, 0.22)';
        ctx.fill();
      }
    });

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `600 34px ${FONT_SANS}`;
    const n = recap.last7Days.trainedDays;
    ctx.fillText(
      `You trained ${n} ${n === 1 ? 'day' : 'days'} in the last 7 days`,
      CARD_W / 2,
      995,
      860,
    );
    ctx.restore();
  } else if (slide === 'workout-breakdown') {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.cobalt;
    ctx.font = `600 28px ${FONT_SANS}`;
    ctx.fillText(`Workout #${recap.workoutNumber}`, 110, 175, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 64px ${FONT_SANS}`;
    ctx.fillText(session.name, 110, 260, 860);

    const grid = [
      { label: 'Duration', value: durationLabel, accent: false },
      { label: 'Volume', value: volumeLabel, accent: false },
      { label: 'Exercises', value: String(recap.kpis.exerciseCount), accent: false },
      {
        label: recap.kpis.prCount === 1 ? 'Record' : 'Records',
        value: String(recap.kpis.prCount),
        accent: recap.kpis.prCount > 0,
      },
    ];

    grid.forEach((cell, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 110 + col * 445;
      const y = 460 + row * 255;

      ctx.fillStyle = cell.accent ? pal.amber : pal.fgPrimary;
      ctx.font = `700 68px ${FONT_SANS}`;
      ctx.fillText(cell.value, x, y, 420);

      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 32px ${FONT_SANS}`;
      ctx.fillText(cell.label, x, y + 58, 420);
    });

    ctx.fillStyle = pal.fgMuted;
    ctx.font = `500 30px ${FONT_SANS}`;
    ctx.fillText(
      `${recap.kpis.workingSets} working ${recap.kpis.workingSets === 1 ? 'set' : 'sets'}  ·  ${recap.kpis.totalReps} total ${recap.kpis.totalReps === 1 ? 'rep' : 'reps'}`,
      110,
      1030,
      860,
    );
    ctx.restore();
  } else if (slide === 'exercise-highlights') {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.cobalt;
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.fillText('TOP SETS', 104, 160, 860);
    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 54px ${FONT_SANS}`;
    ctx.fillText(session.name, 104, 232, 860);

    const visible = recap.exerciseHighlights.slice(0, 6);
    visible.forEach((item, idx) => {
      const y = 310 + idx * 124;
      drawRoundedRect(ctx, 104, y, CARD_W - 208, 104, 24);
      ctx.fillStyle = pal.subBg;
      ctx.fill();
      if (!pal.isTransparent) {
        ctx.strokeStyle = pal.subBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.fillStyle = pal.fgPrimary;
      ctx.font = `700 30px ${FONT_SANS}`;
      ctx.fillText(item.exerciseName, 136, y + 46, 460);

      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 24px ${FONT_SANS}`;
      ctx.fillText(
        `${item.workingSets} working ${item.workingSets === 1 ? 'set' : 'sets'}`,
        136,
        y + 82,
        420,
      );

      ctx.textAlign = 'right';
      ctx.fillStyle = item.hasPr ? pal.amber : pal.fgPrimary;
      ctx.font = `700 30px ${FONT_SANS}`;
      ctx.fillText(
        `${item.hasPr ? '★ ' : ''}${item.bestSetLabel}`,
        CARD_W - 136,
        y + 62,
        310,
      );
      ctx.textAlign = 'left';
    });

    if (recap.exerciseHighlights.length > 6) {
      const extraCount = recap.exerciseHighlights.length - 6;
      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 26px ${FONT_SANS}`;
      ctx.fillText(
        `+${extraCount} more ${extraCount === 1 ? 'exercise' : 'exercises'}`,
        104,
        1092,
        860,
      );
    }
    ctx.restore();
  } else if (slide === 'personal-records') {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.amber;
    ctx.font = `700 28px ${FONT_SANS}`;
    ctx.fillText('PERSONAL RECORDS', 104, 162, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 56px ${FONT_SANS}`;
    ctx.fillText(
      `${recap.prs.length} New ${recap.prs.length === 1 ? 'Record' : 'Records'}`,
      104,
      238,
      860,
    );

    recap.prs.slice(0, 5).forEach((pr, idx) => {
      const y = 320 + idx * 142;
      drawRoundedRect(ctx, 104, y, CARD_W - 208, 120, 26);
      ctx.fillStyle = pal.subBg;
      ctx.fill();
      if (!pal.isTransparent) {
        ctx.strokeStyle = pal.subBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.fillStyle = pal.fgPrimary;
      ctx.font = `700 32px ${FONT_SANS}`;
      ctx.fillText(pr.exerciseName, 140, y + 50, 490);

      ctx.fillStyle = pal.amber;
      ctx.font = `700 28px ${FONT_SANS}`;
      ctx.fillText(pr.deltaLabel, 140, y + 92, 490);

      ctx.textAlign = 'right';
      ctx.fillStyle = pal.fgPrimary;
      ctx.font = `700 32px ${FONT_SANS}`;
      ctx.fillText(pr.valueLabel, CARD_W - 140, y + 68, 270);
      ctx.textAlign = 'left';
    });

    if (recap.prs.length > 5) {
      const extraPrs = recap.prs.length - 5;
      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 26px ${FONT_SANS}`;
      ctx.fillText(`+${extraPrs} more ${extraPrs === 1 ? 'PR' : 'PRs'}`, 104, 1068, 860);
    }
    ctx.restore();
  } else {
    // streak-milestone
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 30px ${FONT_SANS}`;
    ctx.fillText('Active Weekly Streak', CARD_W / 2, 185, 860);
    ctx.restore();

    drawFlameBadgeOnCanvas(ctx, CARD_W / 2, 460, recap.streak.activeWeeklyStreak, pal);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.emerald;
    ctx.font = `600 32px ${FONT_SANS}`;
    ctx.fillText(
      `${recap.streak.thisWeekDays}/${recap.streak.weeklyGoalDays} this week${recap.streak.goalMetThisWeek ? ' · Goal met' : ''}`,
      CARD_W / 2,
      735,
      860,
    );

    if (!options?.isReopened) {
      const span = Math.max(1, recap.nextMilestone - recap.prevMilestone);
      const pct = recap.isMilestoneHit
        ? 1
        : Math.min(1, Math.max(0.06, (recap.workoutNumber - recap.prevMilestone) / span));
      const rem = Math.max(0, recap.nextMilestone - recap.workoutNumber);

      drawRoundedRect(ctx, 180, 845, CARD_W - 360, 24, 12);
      ctx.fillStyle = pal.isLight
        ? 'rgba(15, 23, 42, 0.10)'
        : pal.isTransparent
          ? 'rgba(255, 255, 255, 0.15)'
          : 'rgba(255, 255, 255, 0.10)';
      ctx.fill();

      drawRoundedRect(ctx, 180, 845, Math.max(28, (CARD_W - 360) * pct), 24, 12);
      ctx.fillStyle = pal.cobalt;
      ctx.fill();

      ctx.fillStyle = pal.fgPrimary;
      ctx.font = `600 30px ${FONT_SANS}`;
      ctx.fillText(
        recap.isMilestoneHit
          ? `Milestone #${recap.workoutNumber} reached · Next: #${recap.nextMilestone}`
          : `Workout #${recap.workoutNumber} · ${rem} to #${recap.nextMilestone}`,
        CARD_W / 2,
        925,
        860,
      );
    }
    ctx.restore();
  }

  drawBrandFooter(ctx, pal, session.date);
  return encodeCanvasPng(canvas);
}

function resolvePeriodSlide(
  slide: ShareSlideKind,
): 'period-hero' | 'activity-calendar' | 'longest-streak' | 'muscle-focus' | 'top-exercises' | 'period-prs' {
  switch (slide) {
    case 'overview':
      return 'period-hero';
    case 'calendar':
      return 'activity-calendar';
    case 'muscles':
      return 'muscle-focus';
    case 'prs':
      return 'period-prs';
    default:
      return slide;
  }
}

/**
 * Renders any of the 6 Period & Year-in-Review slides at 1080×1350 with 1:1 visual fidelity.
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
  const sex: BodySex = options?.bodyMapSex ?? 'male';
  const pal = getCanvasPalette(bgMode);
  paintCardFrame(ctx, pal);

  const canonicalSlide = resolvePeriodSlide(slide);
  const heading = formatPeriodReviewHeading(report.periodKey, report.periodLabel);

  if (canonicalSlide === 'period-hero') {
    // Subtle diagonal geometric accent bars
    if (!pal.isTransparent) {
      ctx.save();
      ctx.strokeStyle = pal.isLight
        ? 'rgba(59, 99, 230, 0.10)'
        : 'rgba(108, 142, 255, 0.12)';
      ctx.lineWidth = 28;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(140 + i * 70, 560 - i * 80);
        ctx.lineTo(360 + i * 70, 440 - i * 80);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(680 + i * 50, 520 + i * 65);
        ctx.lineTo(900 + i * 50, 400 + i * 65);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.cobalt;
    ctx.font = `700 30px ${FONT_SANS}`;
    ctx.fillText(heading, CARD_W / 2, 185, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `800 180px ${FONT_SANS}`;
    ctx.fillText(String(report.workoutCount), CARD_W / 2, 540, 860);

    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 40px ${FONT_SANS}`;
    ctx.fillText(
      report.workoutCount === 1 ? 'Workout' : 'Workouts',
      CARD_W / 2,
      620,
      860,
    );

    // 2-column typographic Duration & Volume row
    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 58px ${FONT_SANS}`;
    ctx.fillText(formatDurationHuman(report.totalDurationSec, false), 310, 845, 420);
    ctx.fillText(formatCompactVolume(report.totalVolumeKg, unit), 770, 845, 420);

    ctx.fillStyle = pal.fgMuted;
    ctx.font = `500 30px ${FONT_SANS}`;
    ctx.fillText('Duration', 310, 902, 420);
    ctx.fillText('Volume', 770, 902, 420);

    // Real working-set & active-day summary line (zero gimmicks)
    ctx.fillStyle = pal.emerald;
    ctx.font = `600 28px ${FONT_SANS}`;
    const deltaPart =
      report.volumeDeltaPct != null && Number.isFinite(report.volumeDeltaPct)
        ? `  ·  ${report.volumeDeltaPct >= 0 ? '+' : ''}${report.volumeDeltaPct}% vol vs prev`
        : '';
    ctx.fillText(
      `${report.totalWorkingSets.toLocaleString('en-US')} working ${report.totalWorkingSets === 1 ? 'set' : 'sets'}  ·  ${report.activeDates.length} active ${report.activeDates.length === 1 ? 'day' : 'days'}${deltaPart}`,
      CARD_W / 2,
      1030,
      860,
    );
    ctx.restore();
  } else if (canonicalSlide === 'activity-calendar') {
    const periodNoun = /^\d{4}$/.test(report.periodKey)
      ? 'this year'
      : /^\d{4}-Q[1-4]$/i.test(report.periodKey)
        ? 'this quarter'
        : 'this month';

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 26px ${FONT_SANS}`;
    ctx.fillText(heading, CARD_W / 2, 138, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `800 92px ${FONT_SANS}`;
    ctx.fillText(String(report.workoutCount), CARD_W / 2, 240, 860);

    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 32px ${FONT_SANS}`;
    ctx.fillText(
      `${report.workoutCount === 1 ? 'Workout' : 'Workouts'} ${periodNoun} · ${report.activeDates.length} active ${report.activeDates.length === 1 ? 'day' : 'days'}`,
      CARD_W / 2,
      298,
      860,
    );
    ctx.restore();

    drawPeriodDotCalendarOnCanvas(
      ctx,
      { x: 108, y: 356, w: CARD_W - 216, h: 770 },
      report.periodKey,
      report.activeDates,
      pal,
    );
  } else if (canonicalSlide === 'longest-streak') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 28px ${FONT_SANS}`;
    ctx.fillText(heading, CARD_W / 2, 165, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 50px ${FONT_SANS}`;
    ctx.fillText('Your Longest Streak', CARD_W / 2, 245, 860);
    ctx.restore();

    drawFlameBadgeOnCanvas(ctx, CARD_W / 2, 535, report.longestWeeklyStreak, pal);

    const streakPeriodNoun = /^\d{4}$/.test(report.periodKey)
      ? 'this year'
      : /^\d{4}-Q[1-4]$/i.test(report.periodKey)
        ? 'this quarter'
        : 'this month';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `500 32px ${FONT_SANS}`;
    ctx.fillText(
      `consistent ${report.longestWeeklyStreak === 1 ? 'week' : 'weeks'} of training ${streakPeriodNoun}`,
      CARD_W / 2,
      810,
      860,
    );

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `600 30px ${FONT_SANS}`;
    ctx.fillText(
      `${report.activeDates.length} active ${report.activeDates.length === 1 ? 'day' : 'days'}  ·  ${report.totalWorkingSets.toLocaleString('en-US')} working ${report.totalWorkingSets === 1 ? 'set' : 'sets'}`,
      CARD_W / 2,
      935,
      860,
    );
    ctx.restore();
  } else if (canonicalSlide === 'muscle-focus') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = pal.fgMuted;
    ctx.font = `600 26px ${FONT_SANS}`;
    ctx.fillText(heading, CARD_W / 2, 138, 860);
    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 48px ${FONT_SANS}`;
    ctx.fillText('Muscles Trained', CARD_W / 2, 206, 860);
    ctx.restore();

    await drawBodyMapOnCanvas(
      ctx,
      { x: 180, y: 245, w: 720, h: 520 },
      sex,
      normalizeMuscleValues(report.muscleLoad),
      bgMode,
    );

    const top = report.topMuscles.slice(0, 4);
    const maxSets = Math.max(1, top[0]?.sets ?? 1);
    top.forEach((item, idx) => {
      const y = 835 + idx * 78;
      ctx.save();
      ctx.textAlign = 'left';
      ctx.fillStyle = pal.fgPrimary;
      ctx.font = `600 26px ${FONT_SANS}`;
      ctx.fillText(MUSCLE_METADATA[item.slug].label, 110, y, 560);

      ctx.textAlign = 'right';
      ctx.fillStyle = pal.cobalt;
      ctx.font = `700 26px ${FONT_SANS}`;
      ctx.fillText(`${item.sets} ${item.sets === 1 ? 'set' : 'sets'}`, CARD_W - 110, y, 220);
      ctx.restore();

      drawRoundedRect(ctx, 110, y + 16, CARD_W - 220, 16, 8);
      ctx.fillStyle = pal.subBg;
      ctx.fill();

      drawRoundedRect(
        ctx,
        110,
        y + 16,
        Math.max(20, (item.sets / maxSets) * (CARD_W - 220)),
        16,
        8,
      );
      ctx.fillStyle = pal.cobalt;
      ctx.fill();
    });
  } else if (canonicalSlide === 'top-exercises') {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.cobalt;
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.fillText(heading.toUpperCase(), 104, 155, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 54px ${FONT_SANS}`;
    ctx.fillText('Most Trained Lifts', 104, 228, 860);

    if (report.topExercises.length === 0) {
      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 32px ${FONT_SANS}`;
      ctx.fillText('No exercises logged in this period yet.', 104, 380, 860);
    } else {
      report.topExercises.slice(0, 5).forEach((ex, idx) => {
        const y = 308 + idx * 146;
        drawRoundedRect(ctx, 104, y, CARD_W - 208, 122, 26);
        ctx.fillStyle = pal.subBg;
        ctx.fill();
        if (!pal.isTransparent) {
          ctx.strokeStyle = pal.subBorder;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(162, y + 61, 28, 0, Math.PI * 2);
        ctx.fillStyle = pal.cobalt;
        ctx.fill();

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = pal.cobaltInk;
        ctx.font = `800 26px ${FONT_SANS}`;
        ctx.fillText(String(idx + 1), 162, y + 62, 48);
        ctx.restore();

        ctx.fillStyle = pal.fgPrimary;
        ctx.font = `700 31px ${FONT_SANS}`;
        ctx.fillText(ex.name, 212, y + 52, 500);

        ctx.fillStyle = pal.fgMuted;
        ctx.font = `500 25px ${FONT_SANS}`;
        ctx.fillText(
          `${ex.sessions} ${ex.sessions === 1 ? 'session' : 'sessions'} · ${ex.sets} ${ex.sets === 1 ? 'set' : 'sets'}`,
          212,
          y + 92,
          500,
        );

        ctx.textAlign = 'right';
        ctx.fillStyle = pal.fgPrimary;
        ctx.font = `700 29px ${FONT_SANS}`;
        ctx.fillText(formatCompactVolume(ex.volumeKg, unit), CARD_W - 138, y + 68, 220);
        ctx.textAlign = 'left';
      });
    }
    ctx.restore();
  } else {
    // period-prs
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = pal.amber;
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.fillText(heading.toUpperCase(), 104, 155, 860);

    ctx.fillStyle = pal.fgPrimary;
    ctx.font = `700 54px ${FONT_SANS}`;
    ctx.fillText(`Personal Records (${report.prs.length})`, 104, 228, 860);

    if (report.prs.length === 0) {
      ctx.fillStyle = pal.fgMuted;
      ctx.font = `500 32px ${FONT_SANS}`;
      ctx.fillText('Keep showing up — new PRs will appear here.', 104, 380, 860);
    } else {
      report.prs.slice(0, 5).forEach((pr, idx) => {
        const y = 308 + idx * 146;
        drawRoundedRect(ctx, 104, y, CARD_W - 208, 122, 26);
        ctx.fillStyle = pal.subBg;
        ctx.fill();
        if (!pal.isTransparent) {
          ctx.strokeStyle = pal.subBorder;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        const badgeColor =
          pr.kind === '1rm' ? pal.amber : pr.kind === 'session-volume' ? pal.cobalt : pal.emerald;
        const badgeText =
          pr.kind === '1rm' ? '1RM' : pr.kind === 'session-volume' ? 'VOL' : 'RM';
        ctx.beginPath();
        ctx.arc(162, y + 61, 30, 0, Math.PI * 2);
        ctx.fillStyle = badgeColor;
        ctx.fill();

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = pal.isLight ? '#FFFFFF' : '#09090B';
        ctx.font = `800 19px ${FONT_SANS}`;
        ctx.fillText(badgeText, 162, y + 62, 52);
        ctx.restore();

        ctx.fillStyle = pal.fgPrimary;
        ctx.font = `700 31px ${FONT_SANS}`;
        ctx.fillText(pr.exerciseName, 214, y + 52, 720);

        ctx.fillStyle = badgeColor;
        ctx.font = `600 26px ${FONT_SANS}`;
        ctx.fillText(pr.detail, 214, y + 92, 720);
      });
    }
    ctx.restore();
  }

  drawBrandFooter(ctx, pal, report.periodLabel);
  return encodeCanvasPng(canvas);
}
