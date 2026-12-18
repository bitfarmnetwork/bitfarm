import rough from 'roughjs';
import { getStroke } from 'perfect-freehand';
import type {
  ArrowHead,
  Element,
  EllipseEl,
  FreeDrawEl,
  ImageEl,
  LineEl,
  StickyEl,
  TextEl,
  Viewport,
} from './types';

/** Canvas 2D context surface we rely on (works with DOM canvas and node-canvas). */
export type Ctx2D = CanvasRenderingContext2D;

export const STICKY_COLORS: { name: string; color: string; ink: string }[] = [
  { name: 'Butter', color: '#f9e6a6', ink: '#3d3418' },
  { name: 'Peach', color: '#fbd9c8', ink: '#44261a' },
  { name: 'Rose', color: '#f8cfd6', ink: '#471c25' },
  { name: 'Sage', color: '#d3e4cf', ink: '#1f3520' },
  { name: 'Sky', color: '#cfe0f4', ink: '#182c44' },
  { name: 'Lilac', color: '#e0d4f2', ink: '#2c2145' },
  { name: 'Paper', color: '#ffffff', ink: '#1f1b16' },
];

export const STROKE_SWATCHES = ['#1f1b16', '#d97757', '#c2453c', '#b8862d', '#5c7a6b', '#4c6fa5', '#7a5aa6', '#ffffff'];
export const FILL_SWATCHES = ['#f9e9e2', '#f9e6a6', '#d3e4cf', '#cfe0f4', '#e0d4f2', '#fbd9c8', '#1f1b16', '#ffffff'];

export const FONT_STACKS: Record<TextEl['fontFamily'], string> = {
  hand: '"Caveat Variable", "Caveat", "Segoe Print", "Bradley Hand", cursive',
  sans: '"Inter Variable", "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  serif: '"Instrument Serif", Georgia, "Times New Roman", serif',
  mono: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace',
};

export const GRID_SIZES: Record<string, number> = { none: 0, dots: 22, grid: 24 };

type RoughGenerator = ReturnType<typeof rough.generator>;
let generator: RoughGenerator | null = null;
export function getGenerator(): RoughGenerator {
  if (!generator) generator = rough.generator();
  return generator;
}

type Drawable = ReturnType<RoughGenerator['rectangle']>;

const roughCache = new Map<string, Drawable>();

function exportKey(el: Element, kind: string): string {
  return `${kind}|${el.id}|${el.seed}|${el.stroke}|${el.strokeWidth}|${el.fill ?? ''}|${el.fillStyle}|${el.width}|${el.height}`;
}

function cacheGet(key: string): Drawable | undefined {
  return roughCache.get(key);
}
function cacheSet(key: string, value: Drawable) {
  if (roughCache.size > 2500) roughCache.clear();
  roughCache.set(key, value);
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

export function elementCenter(el: { x: number; y: number; width: number; height: number }) {
  return { cx: el.x + el.width / 2, cy: el.y + el.height / 2 };
}

export function rotatePoint(px: number, py: number, cx: number, cy: number, angleRad: number): [number, number] {
  if (!angleRad) return [px, py];
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dx = px - cx;
  const dy = py - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

export function strokeDash(el: { strokeStyle: Element['strokeStyle']; strokeWidth: number }): number[] {
  const sw = el.strokeWidth;
  if (el.strokeStyle === 'dashed') return [sw * 4 + 4, sw * 2.6 + 2];
  if (el.strokeStyle === 'dotted') return [0.01, sw * 2.1 + 2.5];
  return [];
}

/** Builds a rough.js rectangle matching an element's style. */
export function getRoughDrawable(el: Element): Drawable | null { return roughShape(el); }
export function getRoughLineDrawable(el: LineEl): Drawable { return roughLine(el); }

export function roughShape(el: Element): Drawable | null {
  const gen = getGenerator();
  const key = exportKey(el, 'shape');
  const cached = cacheGet(key);
  if (cached) return cached;
  const dash = strokeDash(el);
  const roughness = el.type === 'diamond' ? 1.1 : 1.15;
  const options = {
    seed: el.seed,
    roughness,
    bowing: 1.05,
    stroke: el.stroke,
    strokeWidth: el.strokeWidth,
    fill: el.fill ?? undefined,
    fillStyle: el.fillStyle,
    fillWeight: Math.max(1.2, el.strokeWidth * 0.6),
    hachureGap: Math.max(6, el.strokeWidth * 3),
    hachureAngle: -41,
    disableMultiStroke: false,
    strokeLineDash: dash.length ? dash : undefined,
  };

  let drawable: Drawable | null = null;
  switch (el.type) {
    case 'rect':
      drawable = gen.rectangle(el.x, el.y, el.width, el.height, options);
      break;
    case 'diamond': {
      const cx = el.x + el.width / 2;
      const cy = el.y + el.height / 2;
      const path = `M ${el.x + el.width / 2} ${el.y} L ${el.x + el.width} ${cy} L ${cx} ${el.y + el.height} L ${el.x} ${cy} Z`;
      drawable = gen.path(path, options);
      break;
    }
    case 'ellipse':
      drawable = gen.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width, el.height, options);
      break;
    case 'frame': {
      drawable = gen.rectangle(el.x, el.y, el.width, el.height, { ...options, strokeWidth: 1, fill: 'none' });
      break;
    }
    default:
      break;
  }
  if (!drawable) return null;
  cacheSet(key, drawable);
  return drawable;
}

export function roughLine(el: LineEl): Drawable {
  const gen = getGenerator();
  const key = exportKey(el, 'line');
  const cached = cacheGet(key);
  if (cached) return cached;
  const pts = el.points.map(([x, y]) => [el.x + x, el.y + y] as [number, number]);
  const dash = strokeDash(el);
  const drawable =
    pts.length === 2
      ? gen.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], {
          seed: el.seed,
          roughness: 0.9,
          bowing: 0.8,
          stroke: el.stroke,
          strokeWidth: el.strokeWidth,
          strokeLineDash: dash.length ? dash : undefined,
        })
      : gen.linearPath(pts, {
          seed: el.seed,
          roughness: 0.9,
          bowing: 0.8,
          stroke: el.stroke,
          strokeWidth: el.strokeWidth,
          strokeLineDash: dash.length ? dash : undefined,
        });
  cacheSet(key, drawable);
  return drawable;
}

/* ------------------------------------------------------------------ */
/* Canvas drawing                                                      */
/* ------------------------------------------------------------------ */

function traceDrawable(ctx: Ctx2D, drawable: { sets: { type: string; ops: { op: string; data: number[] }[] }[] }) {
  for (const set of drawable.sets) {
    ctx.beginPath();
    let started = false;
    for (const item of set.ops) {
      const d = item.data;
      if (item.op === 'move') {
        ctx.moveTo(d[0], d[1]);
        started = true;
      } else if (item.op === 'bcurveTo') {
        if (!started) {
          ctx.moveTo(d[0], d[1]);
          started = true;
        }
        ctx.bezierCurveTo(d[0], d[1], d[2], d[3], d[4], d[5]);
      } else if (item.op === 'lineTo') {
        ctx.lineTo(d[0], d[1]);
      } else if (item.op === 'qcurveTo') {
        ctx.quadraticCurveTo(d[0], d[1], d[2], d[3]);
      }
    }
    if (set.type === 'fillPath' || set.type === 'fillSketch') {
      ctx.fill();
    } else {
      ctx.stroke();
    }
  }
}

function computeDash(ctx: Ctx2D, el: Element) {
  const dash = strokeDash(el);
  ctx.setLineDash(dash);
  ctx.lineCap = el.strokeStyle === 'dotted' ? 'round' : dash.length ? 'butt' : 'round';
  ctx.lineJoin = 'round';
}

function drawRoughEl(ctx: Ctx2D, el: Element) {
  const drawable = roughShape(el);
  if (!drawable) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const set of drawable.sets) {
    if (set.type === 'fillSketch') {
      ctx.strokeStyle = el.fill ?? el.stroke;
      ctx.fillStyle = el.fill ?? el.stroke;
      ctx.lineWidth = Math.max(1, el.strokeWidth * 0.55);
      ctx.setLineDash([]);
      traceDrawable(ctx, { sets: [set] });
    } else if (set.type === 'fillPath') {
      ctx.fillStyle = el.fill ?? el.stroke;
      ctx.setLineDash([]);
      traceDrawable(ctx, { sets: [set] });
    } else {
      ctx.strokeStyle = el.stroke;
      ctx.lineWidth = el.strokeWidth;
      computeDash(ctx, el);
      traceDrawable(ctx, { sets: [set] });
    }
  }
  ctx.restore();
}

import type { ArrowHead as ArrowHeadType } from './types';
export type { ArrowHeadType as ArrowHead };
export function arrowheadPath(kind: ArrowHeadType, tipX: number, tipY: number, angleRad: number, size: number): [number, number][] {
  const wings: [number, number][] = [];
  const spread = 0.48;
  const a1 = angleRad + Math.PI - spread;
  const a2 = angleRad + Math.PI + spread;
  if (kind === 'arrow') {
    wings.push([tipX + Math.cos(a1) * size, tipY + Math.sin(a1) * size]);
    wings.push([tipX, tipY]);
    wings.push([tipX + Math.cos(a2) * size, tipY + Math.sin(a2) * size]);
  } else if (kind === 'triangle') {
    wings.push([tipX + Math.cos(a1) * size, tipY + Math.sin(a1) * size]);
    wings.push([tipX, tipY]);
    wings.push([tipX + Math.cos(a2) * size, tipY + Math.sin(a2) * size]);
    wings.push([tipX + Math.cos(a1) * size, tipY + Math.sin(a1) * size]);
  } else if (kind === 'bar') {
    const bx = tipX + Math.cos(angleRad + Math.PI / 2) * size * 0.6;
    const by = tipY + Math.sin(angleRad + Math.PI / 2) * size * 0.6;
    wings.push([bx, by]);
    wings.push([tipX - Math.cos(angleRad + Math.PI / 2) * size * 0.6, tipY - Math.sin(angleRad + Math.PI / 2) * size * 0.6]);
  }
  return wings;
}

function drawLineEl(ctx: Ctx2D, el: LineEl) {
  drawableStroke(ctx, roughLine(el), el.stroke, el.strokeWidth, el);
  if (el.points.length < 2) return;
  const headSize = Math.max(8, el.strokeWidth * 3.4);
  const first = el.points[0];
  const second = el.points[el.points.length - 1];
  const sx = el.x + first[0];
  const sy = el.y + first[1];
  const ex = el.x + second[0];
  const ey = el.y + second[1];
  const angle = Math.atan2(ey - sy, ex - sx);
  for (const [kind, tipX, tipY, dir] of [
    [el.endArrow, ex, ey, angle],
    [el.startArrow, sx, sy, angle + Math.PI],
  ] as [ArrowHead, number, number, number][]) {
    if (kind === 'none') continue;
    const pts = arrowheadPath(kind, tipX, tipY, dir, headSize);
    ctx.save();
    ctx.strokeStyle = el.stroke;
    ctx.fillStyle = el.stroke;
    ctx.lineWidth = el.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([]);
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
    ctx.restore();
  }
}

function drawableStroke(ctx: Ctx2D, drawable: { sets: { type: string; ops: { op: string; data: number[] }[] }[] }, stroke: string, width: number, el: Element) {
  ctx.save();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  computeDash(ctx, el);
  traceDrawable(ctx, drawable);
  ctx.restore();
}

export function freehandOutline(points: [number, number, number][], simulatePressure: boolean, size = 4): number[][] {
  const input = points.map(([x, y, p]) => [x, y, p]);
  return getStroke(input, {
    size: Math.max(1.5, size * 1.35),
    thinning: 0.62,
    smoothing: 0.58,
    streamline: 0.42,
    easing: (t) => Math.sin((t * Math.PI) / 2),
    simulatePressure,
    last: true,
  });
}

function drawFreehand(ctx: Ctx2D, el: FreeDrawEl) {
  if (!el.points.length) return;
  const outline = freehandOutline(el.points as [number, number, number][], el.simulatePressure, el.strokeWidth);
  if (!outline.length) return;
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.beginPath();
  const first = outline[0];
  ctx.moveTo(first[0], first[1]);
  for (let i = 1; i < outline.length; i++) {
    const p0 = outline[i - 1];
    const p1 = outline[i];
    const midX = (p0[0] + p1[0]) / 2;
    const midY = (p0[1] + p1[1]) / 2;
    ctx.quadraticCurveTo(p0[0], p0[1], midX, midY);
  }
  ctx.closePath();
  ctx.fillStyle = el.stroke;
  ctx.fill();
  ctx.restore();
}

export function wrapText(ctx: Ctx2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    const words = paragraph.split(/(\s+)/);
    let current = '';
    for (const word of words) {
      const candidate = current + word;
      if (ctx.measureText(candidate).width > maxWidth && current.trim()) {
        lines.push(current.trimEnd());
        current = word.trimStart();
        // Hard-break very long words
        while (ctx.measureText(current).width > maxWidth && current.length > 1) {
          let cut = current.length - 1;
          while (cut > 1 && ctx.measureText(current.slice(0, cut)).width > maxWidth) cut -= 1;
          lines.push(current.slice(0, cut));
          current = current.slice(cut);
        }
      } else {
        current = candidate;
      }
    }
    if (current.trim() || !words.length) lines.push(current.trimEnd());
    else if (current) lines.push(current);
  }
  return lines;
}

function fontString(el: TextEl | StickyEl): string {
  if (el.type === 'sticky') return `${el.fontSize}px ${FONT_STACKS[el.fontFamily]}`;
  const style = el.italic ? 'italic ' : '';
  const weight = el.bold ? '700 ' : '';
  return `${style}${weight}${el.fontSize}px ${FONT_STACKS[el.fontFamily]}`;
}

function drawText(ctx: Ctx2D, el: TextEl) {
  ctx.save();
  ctx.font = fontString(el);
  ctx.fillStyle = el.stroke;
  ctx.textBaseline = 'top';
  const lineHeight = el.fontSize * el.lineHeight;
  ctx.translate(el.x, el.y);
  const lines = wrapText(ctx, el.text || ' ', Math.max(20, el.width));
  let y = 0;
  for (const line of lines) {
    if (el.textAlign === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(line, el.width / 2, y);
    } else if (el.textAlign === 'right') {
      ctx.textAlign = 'right';
      ctx.fillText(line, el.width, y);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(line, 0, y);
    }
    y += lineHeight;
  }
  ctx.restore();
}

export function stickyRadius(el: { width: number; height: number }): number {
  return Math.min(18, Math.max(8, Math.min(el.width, el.height) * 0.08));
}

function roundRectPath(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawSticky(ctx: Ctx2D, el: StickyEl) {
  ctx.save();
  ctx.translate(el.x, el.y);
  const r = stickyRadius(el);
  // soft shadow
  ctx.save();
  ctx.shadowColor = 'rgba(31,27,22,0.22)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = el.color;
  ctx.beginPath();
  roundRectPath(ctx, 0, 0, el.width, el.height, r);
  ctx.fill();
  ctx.restore();

  // subtle top highlight
  const grad = ctx.createLinearGradient(0, 0, 0, el.height);
  grad.addColorStop(0, 'rgba(255,255,255,0.28)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(31,27,22,0.07)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  roundRectPath(ctx, 0, 0, el.width, el.height, r);
  ctx.fill();

  // folded corner
  const fold = Math.min(22, Math.min(el.width, el.height) * 0.14);
  ctx.beginPath();
  ctx.moveTo(el.width - fold, el.height);
  ctx.lineTo(el.width, el.height - fold);
  ctx.lineTo(el.width, el.height);
  ctx.closePath();
  ctx.fillStyle = 'rgba(31,27,22,0.12)';
  ctx.fill();

  // text
  const ink = STICKY_COLORS.find((c) => c.color === el.color)?.ink ?? '#1f1b16';
  const pad = Math.max(10, Math.min(18, el.width * 0.09));
  ctx.font = fontString(el);
  ctx.fillStyle = ink;
  ctx.textBaseline = 'top';
  const lines = wrapText(ctx, el.text || '', Math.max(20, el.width - pad * 2));
  const lh = el.fontSize * 1.22;
  const total = lines.length * lh;
  let y = Math.max(pad, (el.height - total) / 2);
  for (const line of lines) {
    if (el.textAlign === 'center') {
      ctx.textAlign = 'center';
      ctx.fillText(line, el.width / 2, y);
    } else {
      ctx.textAlign = 'left';
      ctx.fillText(line, pad, y);
    }
    y += lh;
    if (y > el.height - 6) break;
  }
  ctx.restore();
}

let imageCache: Map<string, { img: HTMLImageElement; loaded: boolean }> | null = null;
const imageListeners = new Set<() => void>();

export function subscribeImages(listener: () => void): () => void {
  imageListeners.add(listener);
  return () => imageListeners.delete(listener);
}

function getImage(src: string): HTMLImageElement | null {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  if (!imageCache) imageCache = new Map();
  const existing = imageCache.get(src);
  if (existing) return existing.loaded ? existing.img : null;
  const img = new Image();
  img.decoding = 'async';
  const entry = { img, loaded: false };
  imageCache.set(src, entry);
  img.onload = () => {
    entry.loaded = true;
    imageListeners.forEach((l) => l());
  };
  img.onerror = () => {
    entry.loaded = true;
    imageListeners.forEach((l) => l());
  };
  img.src = src;
  return null;
}

function drawImageEl(ctx: Ctx2D, el: ImageEl) {
  const img = getImage(el.src);
  if (!img) {
    ctx.save();
    ctx.translate(el.x, el.y);
    ctx.strokeStyle = el.stroke;
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, el.width, el.height);
    ctx.setLineDash([]);
    ctx.fillStyle = el.stroke;
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Loading image…', el.width / 2, el.height / 2);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(el.x, el.y);
  const r = 10;
  ctx.beginPath();
  roundRectPath(ctx, 0, 0, el.width, el.height, r);
  ctx.clip();
  ctx.drawImage(img, 0, 0, el.width, el.height);
  ctx.restore();
}

function drawFrame(ctx: Ctx2D, el: Element & { type: 'frame' }) {
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.strokeStyle = '#b8afa2';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(0, 0, el.width, el.height, 12);
    ctx.stroke();
  } else {
    ctx.strokeRect(0, 0, el.width, el.height);
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#8b8378';
  ctx.font = '600 12px "Inter", system-ui, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(el.name || 'Frame', 6, -8);
  ctx.restore();
}

/** Draws a single element in world coordinates (caller applies viewport transform). */
export function drawElement(ctx: Ctx2D, el: Element) {
  ctx.save();
  if (el.opacity !== 1) ctx.globalAlpha = Math.max(0.02, Math.min(1, el.opacity));
  if (el.angle) {
    const { cx, cy } = elementCenter(el);
    ctx.translate(cx, cy);
    ctx.rotate(el.angle);
    ctx.translate(-cx, -cy);
  }
  switch (el.type) {
    case 'rect':
    case 'diamond':
    case 'ellipse':
      drawRoughEl(ctx, el);
      break;
    case 'line':
    case 'arrow':
      drawLineEl(ctx, el);
      break;
    case 'freedraw':
      drawFreehand(ctx, el);
      break;
    case 'text':
      drawText(ctx, el);
      break;
    case 'sticky':
      drawSticky(ctx, el);
      break;
    case 'image':
      drawImageEl(ctx, el);
      break;
    case 'frame':
      drawFrame(ctx, el);
      break;
  }
  ctx.restore();
}

/** Paints the canvas background (solid + dots/grid) in screen space. */
export function drawBackground(
  ctx: Ctx2D,
  width: number,
  height: number,
  viewport: Viewport,
  background: string,
  grid: 'none' | 'dots' | 'grid',
) {
  ctx.save();
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  if (grid === 'none') {
    ctx.restore();
    return;
  }
  const step = GRID_SIZES[grid] ?? 22;
  const zoom = viewport.zoom;
  let spacing = step * zoom;
  // Keep grid legible at extreme zoom levels.
  while (spacing < 12) spacing *= 2;
  while (spacing > 120) spacing /= 2;
  const offsetX = ((viewport.x % spacing) + spacing) % spacing;
  const offsetY = ((viewport.y % spacing) + spacing) % spacing;

  if (grid === 'dots') {
    ctx.fillStyle = 'rgba(31, 27, 22, 0.16)';
    const radius = Math.max(0.9, Math.min(1.8, 1.1 * Math.sqrt(zoom)));
    for (let x = offsetX; x < width; x += spacing) {
      for (let y = offsetY; y < height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    ctx.strokeStyle = 'rgba(31, 27, 22, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < width; x += spacing) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, height);
    }
    for (let y = offsetY; y < height; y += spacing) {
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function screenToWorld(viewport: Viewport, sx: number, sy: number): [number, number] {
  return [(sx - viewport.x) / viewport.zoom, (sy - viewport.y) / viewport.zoom];
}

export function worldToScreen(viewport: Viewport, wx: number, wy: number): [number, number] {
  return [wx * viewport.zoom + viewport.x, wy * viewport.zoom + viewport.y];
}
