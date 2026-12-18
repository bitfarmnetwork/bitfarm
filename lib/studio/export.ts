import {
  FONT_STACKS,
  STICKY_COLORS,
  drawBackground,
  drawElement,
  elementCenter,
  freehandOutline,
  getRoughDrawable,
  getRoughLineDrawable,
  strokeDash,
  stickyRadius,
  wrapText,
  type Ctx2D,
} from './draw';
import { aabbOfElements, localBounds } from './geometry';
import type { Element, FreeDrawEl, SceneFile, StickyEl, TextEl, Viewport } from './types';

/* ------------------------------------------------------------------ */
/* Scene (de)serialization                                             */
/* ------------------------------------------------------------------ */

export const SCENE_BACKGROUNDS = ['#faf7f2', '#ffffff', '#f3eee5', '#1f1b16'];

export function createEmptyScene(title = 'Untitled board'): SceneFile {
  return {
    type: 'bitfarm-scene',
    version: 1,
    title,
    viewport: { x: 0, y: 0, zoom: 1 },
    background: '#faf7f2',
    elements: [],
  };
}

const VALID_TYPES = new Set(['rect', 'diamond', 'ellipse', 'line', 'arrow', 'freedraw', 'text', 'sticky', 'image', 'frame']);

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Sanitizes arbitrary JSON into a valid scene. Never throws. */
export function parseScene(input: unknown): SceneFile | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as Record<string, unknown>;
  if (obj.type !== 'bitfarm-scene' || !Array.isArray(obj.elements)) return null;
  const elements: Element[] = [];
  for (const raw of obj.elements) {
    if (!raw || typeof raw !== 'object') continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.type !== 'string' || !VALID_TYPES.has(e.type)) continue;
    if (typeof e.id !== 'string') continue;
    const base = {
      id: e.id,
      type: e.type,
      x: num(e.x, 0),
      y: num(e.y, 0),
      width: Math.max(0, num(e.width, 0)),
      height: Math.max(0, num(e.height, 0)),
      angle: num(e.angle, 0),
      stroke: typeof e.stroke === 'string' ? e.stroke : '#1f1b16',
      strokeWidth: Math.max(0.5, num(e.strokeWidth, 2)),
      strokeStyle: e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted' ? e.strokeStyle : 'solid',
      fill: typeof e.fill === 'string' ? e.fill : null,
      fillStyle: (['hachure', 'solid', 'cross-hatch', 'dots', 'zigzag'] as const).includes(e.fillStyle as never)
        ? (e.fillStyle as Element['fillStyle'])
        : 'hachure',
      opacity: Math.min(1, Math.max(0.02, num(e.opacity, 1))),
      seed: num(e.seed, 1),
    };
    const el = { ...e, ...base } as unknown as Element;
    if (el.type === 'line' || el.type === 'arrow') {
      const pts = Array.isArray((e as { points?: unknown }).points) ? ((e as { points: unknown[] }).points as unknown[]) : [];
      el.points = pts
        .map((p) => (Array.isArray(p) ? ([num(p[0], 0), num(p[1], 0)] as [number, number]) : null))
        .filter((p): p is [number, number] => p !== null);
      if (el.points.length < 2) continue;
      el.sketch = true;
      el.startArrow = (['none', 'arrow', 'triangle', 'bar'] as const).includes(el.startArrow as never) ? el.startArrow : 'none';
      el.endArrow = (['none', 'arrow', 'triangle', 'bar'] as const).includes(el.endArrow as never) ? el.endArrow : 'arrow';
    } else if (el.type === 'freedraw') {
      const pts = Array.isArray((e as { points?: unknown }).points) ? ((e as { points: unknown[] }).points as unknown[]) : [];
      el.points = pts
        .map((p) => (Array.isArray(p) ? ([num(p[0], 0), num(p[1], 0), num(p[2], 0.5)] as [number, number, number]) : null))
        .filter((p): p is [number, number, number] => p !== null);
      if (el.points.length < 1) continue;
      el.simulatePressure = Boolean((e as { simulatePressure?: unknown }).simulatePressure);
      const xs = el.points.map((p) => p[0]);
      const ys = el.points.map((p) => p[1]);
      el.rawWidth = Math.max(...xs) - Math.min(...xs);
      el.rawHeight = Math.max(...ys) - Math.min(...ys);
    } else if (el.type === 'text') {
      el.text = typeof el.text === 'string' ? el.text : '';
      el.fontSize = Math.max(6, num(el.fontSize, 24));
      el.fontFamily = (['hand', 'sans', 'serif', 'mono'] as const).includes(el.fontFamily as never) ? el.fontFamily : 'hand';
      el.textAlign = el.textAlign === 'center' || el.textAlign === 'right' ? el.textAlign : 'left';
      el.bold = Boolean(el.bold);
      el.italic = Boolean(el.italic);
      el.lineHeight = Math.max(0.8, num(el.lineHeight, 1.25));
    } else if (el.type === 'sticky') {
      el.text = typeof el.text === 'string' ? el.text : '';
      el.fontSize = Math.max(8, num(el.fontSize, 26));
      el.fontFamily = (['hand', 'sans', 'serif', 'mono'] as const).includes(el.fontFamily as never) ? el.fontFamily : 'hand';
      el.textAlign = el.textAlign === 'center' ? 'center' : 'left';
      el.color = typeof el.color === 'string' ? el.color : STICKY_COLORS[0].color;
      el.width = Math.max(60, el.width);
      el.height = Math.max(60, el.height);
    } else if (el.type === 'image') {
      if (typeof (e as { src?: unknown }).src !== 'string') continue;
      el.src = (e as { src: string }).src;
    } else if (el.type === 'frame') {
      el.name = typeof (e as { name?: unknown }).name === 'string' ? (e as { name: string }).name : 'Frame';
    } else if (el.type === 'rect') {
      el.sketch = true;
      el.roundness = el.roundness === 'round' || el.roundness === 'pill' ? el.roundness : 'sharp';
    }
    elements.push(el);
  }

  const vp = (obj.viewport ?? {}) as Record<string, unknown>;
  return {
    type: 'bitfarm-scene',
    version: 1,
    title: typeof obj.title === 'string' ? obj.title : 'Untitled board',
    viewport: { x: num(vp.x, 0), y: num(vp.y, 0), zoom: Math.max(0.05, Math.min(8, num(vp.zoom, 1))) },
    background: typeof obj.background === 'string' ? obj.background : '#faf7f2',
    elements,
  };
}

export function serializeScene(scene: SceneFile): string {
  return JSON.stringify(scene, null, 2);
}

/* ------------------------------------------------------------------ */
/* SVG export                                                          */
/* ------------------------------------------------------------------ */

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function opsToPath(ops: { op: string; data: number[] }[]): string {
  let d = '';
  for (const op of ops) {
    const v = op.data;
    if (op.op === 'move') d += `M${v[0].toFixed(2)} ${v[1].toFixed(2)} `;
    else if (op.op === 'bcurveTo') d += `C${v[0].toFixed(2)} ${v[1].toFixed(2)} ${v[2].toFixed(2)} ${v[3].toFixed(2)} ${v[4].toFixed(2)} ${v[5].toFixed(2)} `;
    else if (op.op === 'lineTo') d += `L${v[0].toFixed(2)} ${v[1].toFixed(2)} `;
    else if (op.op === 'qcurveTo') d += `Q${v[0].toFixed(2)} ${v[1].toFixed(2)} ${v[2].toFixed(2)} ${v[3].toFixed(2)} `;
  }
  return d.trim();
}

function dashAttr(el: Element): string {
  const dash = strokeDash(el);
  if (!dash.length) return '';
  return ` stroke-dasharray="${dash.map((n) => n.toFixed(1)).join(' ')}" stroke-linecap="${el.strokeStyle === 'dotted' ? 'round' : 'butt'}"`;
}

function transformAttr(el: Element): string {
  if (!el.angle) return '';
  const { cx, cy } = elementCenter(el);
  return ` transform="rotate(${((el.angle * 180) / Math.PI).toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})"`;
}

function opacityAttr(el: Element): string {
  return el.opacity !== 1 ? ` opacity="${el.opacity}"` : '';
}

function svgRoughElement(el: Element, defs: string[], counter: { n: number }): string {
  const drawable = el.type === 'line' || el.type === 'arrow' ? getRoughLineDrawable(el) : getRoughDrawable(el);
  if (!drawable) return '';
  let out = '';
  for (const set of drawable.sets) {
    const d = opsToPath(set.ops);
    if (!d) continue;
    if (set.type === 'fillSketch') {
      out += `<path d="${d}" fill="none" stroke="${el.fill ?? el.stroke}" stroke-width="${Math.max(1, el.strokeWidth * 0.6).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (set.type === 'fillPath') {
      out += `<path d="${d}" fill="${el.fill ?? el.stroke}" stroke="none"/>`;
    } else {
      out += `<path d="${d}" fill="none" stroke="${el.stroke}" stroke-width="${el.strokeWidth.toFixed(2)}" stroke-linejoin="round"${dashAttr(el)}/>`;
    }
  }
  if (el.type === 'line' || el.type === 'arrow') {
    if (el.points.length >= 2) {
      const headSize = Math.max(8, el.strokeWidth * 3.4);
      const first = el.points[0];
      const last = el.points[el.points.length - 1];
      const sx = el.x + first[0];
      const sy = el.y + first[1];
      const ex = el.x + last[0];
      const ey = el.y + last[1];
      const angle = Math.atan2(ey - sy, ex - sx);
      const head = (kind: string, tx: number, ty: number, dir: number) => {
        if (kind === 'none') return '';
        const spread = 0.48;
        const a1 = dir + Math.PI - spread;
        const a2 = dir + Math.PI + spread;
        if (kind === 'arrow') {
          return `<path d="M${(tx + Math.cos(a1) * headSize).toFixed(2)} ${(ty + Math.sin(a1) * headSize).toFixed(2)} L${tx} ${ty} L${(tx + Math.cos(a2) * headSize).toFixed(2)} ${(ty + Math.sin(a2) * headSize).toFixed(2)}" fill="none" stroke="${el.stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`;
        }
        if (kind === 'triangle') {
          return `<path d="M${(tx + Math.cos(a1) * headSize).toFixed(2)} ${(ty + Math.sin(a1) * headSize).toFixed(2)} L${tx} ${ty} L${(tx + Math.cos(a2) * headSize).toFixed(2)} ${(ty + Math.sin(a2) * headSize).toFixed(2)} Z" fill="${el.stroke}" stroke="${el.stroke}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"/>`;
        }
        const bx = tx + Math.cos(dir + Math.PI / 2) * headSize * 0.6;
        const by = ty + Math.sin(dir + Math.PI / 2) * headSize * 0.6;
        const cx2 = tx - Math.cos(dir + Math.PI / 2) * headSize * 0.6;
        const cy2 = ty - Math.sin(dir + Math.PI / 2) * headSize * 0.6;
        return `<path d="M${bx.toFixed(2)} ${by.toFixed(2)} L${cx2.toFixed(2)} ${cy2.toFixed(2)}" fill="none" stroke="${el.stroke}" stroke-width="${el.strokeWidth}" stroke-linecap="round"/>`;
      };
      out += head(el.endArrow, ex, ey, angle);
      out += head(el.startArrow, sx, sy, angle + Math.PI);
    }
  }
  return out;
}

function svgFreehand(el: FreeDrawEl): string {
  const outline = freehandOutline(el.points as [number, number, number][], el.simulatePressure, el.strokeWidth);
  if (outline.length < 2) return '';
  const pts = outline.map(([x, y]) => `${(x + el.x).toFixed(2)},${(y + el.y).toFixed(2)}`).join(' ');
  return `<polygon points="${pts}" fill="${el.stroke}" stroke="none"/>`;
}

function svgText(el: TextEl, measure: (text: string, el: TextEl) => string[]): string {
  const lines = measure(el.text, el);
  const lh = el.fontSize * el.lineHeight;
  const anchor = el.textAlign === 'center' ? 'middle' : el.textAlign === 'right' ? 'end' : 'start';
  const x = el.textAlign === 'center' ? el.x + el.width / 2 : el.textAlign === 'right' ? el.x + el.width : el.x;
  const family = FONT_STACKS[el.fontFamily];
  const weight = el.bold ? '700' : '400';
  const style = el.italic ? 'italic' : 'normal';
  let out = `<text x="${x.toFixed(2)}" y="${(el.y + el.fontSize * 0.82).toFixed(2)}" font-family='${escapeXml(family)}' font-size="${el.fontSize}" font-weight="${weight}" font-style="${style}" fill="${el.stroke}" text-anchor="${anchor}">`;
  lines.forEach((line, i) => {
    out += `<tspan x="${x.toFixed(2)}" dy="${i === 0 ? 0 : lh.toFixed(2)}">${escapeXml(line)}</tspan>`;
  });
  out += '</text>';
  return out;
}

function svgSticky(el: StickyEl, defs: string[], counter: { n: number }, measure: (text: string, el: StickyEl) => string[]): string {
  const r = stickyRadius(el);
  const fold = Math.min(22, Math.min(el.width, el.height) * 0.14);
  const pad = Math.max(10, Math.min(18, el.width * 0.09));
  const lines = measure(el.text, el);
  const lh = el.fontSize * 1.22;
  const total = lines.length * lh;
  const ink = STICKY_COLORS.find((c) => c.color === el.color)?.ink ?? '#1f1b16';
  const filterId = `s${counter.n++}`;
  defs.push(
    `<filter id="${filterId}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#1f1b16" flood-opacity="0.22"/></filter>`,
  );
  let out = `<g filter="url(#${filterId})"><rect x="${el.x + 4}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${r}" fill="${el.color}"/></g>`;
  out += `<path d="M${(el.x + el.width - fold).toFixed(2)} ${(el.y + el.height).toFixed(2)} L${(el.x + el.width).toFixed(2)} ${(el.y + el.height - fold).toFixed(2)} L${(el.x + el.width).toFixed(2)} ${(el.y + el.height).toFixed(2)} Z" fill="#1f1b16" fill-opacity="0.12"/>`;
  const anchor = el.textAlign === 'center' ? 'middle' : 'start';
  const tx = el.textAlign === 'center' ? el.x + el.width / 2 : el.x + pad;
  let y = el.y + Math.max(pad, (el.height - total) / 2);
  out += `<text font-family='${escapeXml(FONT_STACKS[el.fontFamily])}' font-size="${el.fontSize}" fill="${ink}" text-anchor="${anchor}">`;
  lines.forEach((line, i) => {
    out += `<tspan x="${tx.toFixed(2)}" y="${(y + el.fontSize * 0.85).toFixed(2)}">${escapeXml(line)}</tspan>`;
    y += lh;
    if (i > 40) return;
  });
  out += '</text>';
  return out;
}

export type SvgExportOptions = {
  background?: boolean;
  /** Measures lines using a canvas; defaults to a rough estimate. */
  measureLines?: (ctx: Ctx2D | null, text: string, opts: { fontSize: number; fontFamily: TextEl['fontFamily']; bold?: boolean; italic?: boolean; maxWidth: number }) => string[];
};

function estimateLines(text: string, maxWidth: number, fontSize: number, family: TextEl['fontFamily']): string[] {
  const charW = fontSize * (family === 'hand' ? 0.46 : family === 'mono' ? 0.6 : 0.54);
  const maxChars = Math.max(4, Math.floor(maxWidth / charW));
  const out: string[] = [];
  for (const paragraph of (text || '').split('\n')) {
    if (paragraph.length <= maxChars) {
      out.push(paragraph);
      continue;
    }
    let cur = '';
    for (const word of paragraph.split(/(\s+)/)) {
      if ((cur + word).length > maxChars && cur) {
        out.push(cur.trimEnd());
        cur = word.trimStart();
      } else cur += word;
    }
    out.push(cur.trimEnd());
  }
  return out.length ? out : [''];
}

/** Builds a standalone SVG document for the given elements. */
export function sceneToSvg(
  elements: Element[],
  opts: { background?: string | null; zoom?: number; padding?: number; measureLines?: SvgExportOptions['measureLines'] } = {},
): string {
  const padding = opts.padding ?? 48;
  const box = aabbOfElements(elements);
  const b = box ?? { x: 0, y: 0, width: 800, height: 500 };
  const x0 = Math.floor(b.x - padding);
  const y0 = Math.floor(b.y - padding);
  const w = Math.max(1, Math.ceil(b.width + padding * 2));
  const h = Math.max(1, Math.ceil(b.height + padding * 2));
  const defs: string[] = [];
  const counter = { n: 0 };
  let body = '';

  for (const el of elements) {
    let inner = '';
    const opacity = opacityAttr(el);
    const transform = transformAttr(el);
    const open = `<g${opacity}${transform}>`;
    if (el.type === 'text') {
      inner = svgText(el, (text, e) =>
        opts.measureLines ? opts.measureLines(null, text, { fontSize: e.fontSize, fontFamily: e.fontFamily, bold: e.bold, italic: e.italic, maxWidth: Math.max(20, e.width) }) : estimateLines(text, Math.max(20, e.width), e.fontSize, e.fontFamily),
      );
    } else if (el.type === 'sticky') {
      inner = svgSticky(el, defs, counter, (text, e) =>
        opts.measureLines ? opts.measureLines(null, text, { fontSize: e.fontSize, fontFamily: e.fontFamily, maxWidth: Math.max(20, e.width - 24) }) : estimateLines(text, Math.max(20, e.width - 24), e.fontSize, e.fontFamily),
      );
    } else if (el.type === 'freedraw') {
      inner = svgFreehand(el);
    } else if (el.type === 'image') {
      const clip = `c${counter.n++}`;
      defs.push(`<clipPath id="${clip}"><rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="10"/></clipPath>`);
      inner = `<image href="${escapeXml(el.src)}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" preserveAspectRatio="none" clip-path="url(#${clip})"/>`;
    } else if (el.type === 'frame') {
      inner = `<rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="12" fill="none" stroke="#b8afa2" stroke-width="1" stroke-dasharray="5 5"/><text x="${el.x + 6}" y="${el.y - 8}" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="600" fill="#8b8378">${escapeXml(el.name)}</text>`;
    } else {
      inner = svgRoughElement(el, defs, counter);
    }
    body += `${open}${inner}</g>`;
  }

  const bg = opts.background
    ? `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${opts.background}"/>`
    : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${w}" height="${h}">
  <defs>${defs.join('')}</defs>
  ${bg}
  ${body}
</svg>`;
}

/* ------------------------------------------------------------------ */
/* PNG export (browser)                                                */
/* ------------------------------------------------------------------ */

export async function sceneToPngBlob(
  elements: Element[],
  opts: { background?: string | null; grid?: boolean; backgroundBase?: string; scale?: number; padding?: number } = {},
): Promise<Blob> {
  const box = aabbOfElements(elements) ?? { x: 0, y: 0, width: 800, height: 500 };
  const padding = opts.padding ?? 48;
  const maxDim = 4096;
  const rawW = Math.max(1, box.width + padding * 2);
  const rawH = Math.max(1, box.height + padding * 2);
  const scale = Math.min(opts.scale ?? 2, maxDim / rawW, maxDim / rawH, 4);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rawW * scale));
  canvas.height = Math.max(1, Math.round(rawH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const viewport: Viewport = { x: (-box.x + padding) * scale, y: (-box.y + padding) * scale, zoom: scale };
  if (opts.background) {
    drawBackground(ctx, canvas.width, canvas.height, viewport, opts.backgroundBase ?? opts.background, opts.grid ? 'dots' : 'none');
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  ctx.save();
  ctx.translate(viewport.x, viewport.y);
  ctx.scale(scale, scale);
  // Wait for images referenced by image elements to decode.
  await Promise.all(
    elements
      .filter((e): e is Element & { type: 'image' } => e.type === 'image')
      .map(
        (e) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = e.src;
          }),
      ),
  );
  for (const el of elements) drawElement(ctx, el);
  ctx.restore();
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode the PNG.'));
    }, 'image/png');
  });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadText(text: string, filename: string, mime = 'application/json') {
  downloadBlob(new Blob([text], { type: mime }), filename);
}

export { wrapText, localBounds };
