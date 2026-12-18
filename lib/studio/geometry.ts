import { FONT_STACKS, elementCenter, freehandOutline, rotatePoint, wrapText, type Ctx2D } from './draw';
import type { Element, TextEl, Viewport, FreeDrawEl, LineEl } from './types';

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export type Box = { x: number; y: number; width: number; height: number };

/* ------------------------------------------------------------------ */
/* Text measurement                                                    */
/* ------------------------------------------------------------------ */

let measureCtx: Ctx2D | null = null;

function getMeasureCtx(): Ctx2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCtx) {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    measureCtx = canvas.getContext('2d');
  }
  return measureCtx;
}

export function fontForText(fontSize: number, family: TextEl['fontFamily'], bold = false, italic = false): string {
  return `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${fontSize}px ${FONT_STACKS[family]}`;
}

/** Measures wrapped text; the canvas path is exact, the fallback is an estimate (SSR/tests). */
export function measureTextBlock(
  text: string,
  opts: { fontSize: number; fontFamily: TextEl['fontFamily']; bold?: boolean; italic?: boolean; maxWidth: number; lineHeight?: number },
): { width: number; height: number; lines: string[] } {
  const lineHeight = opts.lineHeight ?? 1.25;
  const ctx = getMeasureCtx();
  if (ctx) {
    ctx.font = fontForText(opts.fontSize, opts.fontFamily, opts.bold, opts.italic);
    const lines = wrapText(ctx, text, opts.maxWidth);
    let maxW = 0;
    for (const line of lines) maxW = Math.max(maxW, ctx.measureText(line).width);
    const safeLines = lines.length ? lines : [''];
    return {
      width: Math.min(opts.maxWidth, Math.max(8, Math.ceil(maxW))),
      height: Math.max(opts.fontSize, Math.ceil(safeLines.length * opts.fontSize * lineHeight)),
      lines: safeLines,
    };
  }
  const charWidth = opts.fontSize * (opts.fontFamily === 'hand' ? 0.46 : opts.fontFamily === 'mono' ? 0.6 : 0.54);
  const lines: string[] = [];
  for (const paragraph of (text || '').split('\n')) {
    const words = paragraph.split(/(\s+)/).filter(Boolean);
    let cur = '';
    for (const w of words) {
      if ((cur + w).length * charWidth > opts.maxWidth && cur) {
        lines.push(cur.trimEnd());
        cur = w.trimStart();
      } else cur += w;
    }
    lines.push(cur.trimEnd());
  }
  const safeLines = lines.length ? lines : [''];
  const maxLen = Math.max(...safeLines.map((l) => l.length), 1);
  return {
    width: Math.min(opts.maxWidth, Math.max(8, Math.ceil(maxLen * charWidth))),
    height: Math.max(opts.fontSize, Math.ceil(safeLines.length * opts.fontSize * lineHeight)),
    lines: safeLines,
  };
}

/** Initial text box size (unwrapped). */
export function sizeTextElement(el: Pick<TextEl, 'text' | 'fontSize' | 'fontFamily' | 'bold' | 'italic' | 'lineHeight'>): { width: number; height: number } {
  const ctx = getMeasureCtx();
  const lines = (el.text || ' ').split('\n');
  if (ctx) {
    ctx.font = fontForText(el.fontSize, el.fontFamily, el.bold, el.italic);
    let maxW = 0;
    for (const line of lines) maxW = Math.max(maxW, ctx.measureText(line || ' ').width);
    return {
      width: Math.max(el.fontSize, Math.ceil(maxW) + 4),
      height: Math.max(el.fontSize, Math.ceil(lines.length * el.fontSize * el.lineHeight)),
    };
  }
  const charWidth = el.fontSize * (el.fontFamily === 'hand' ? 0.46 : el.fontFamily === 'mono' ? 0.6 : 0.54);
  const maxW = Math.max(...lines.map((l) => l.length), 1) * charWidth;
  return {
    width: Math.max(el.fontSize, Math.ceil(maxW) + 4),
    height: Math.max(el.fontSize, Math.ceil(lines.length * el.fontSize * el.lineHeight)),
  };
}

/* ------------------------------------------------------------------ */
/* Bounds                                                              */
/* ------------------------------------------------------------------ */

export function localBounds(el: Element): Box {
  if (el.type === 'line' || el.type === 'arrow') {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of el.points) {
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
    if (!Number.isFinite(minX)) return { x: el.x, y: el.y, width: 0, height: 0 };
    return { x: el.x + minX, y: el.y + minY, width: maxX - minX, height: maxY - minY };
  }
  if (el.type === 'freedraw') {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of el.points) {
      minX = Math.min(minX, px);
      minY = Math.min(minY, py);
      maxX = Math.max(maxX, px);
      maxY = Math.max(maxY, py);
    }
    if (!Number.isFinite(minX)) return { x: el.x, y: el.y, width: 0, height: 0 };
    const pad = el.strokeWidth + 2;
    return {
      x: el.x + minX - pad,
      y: el.y + minY - pad,
      width: maxX - minX + pad * 2,
      height: maxY - minY + pad * 2,
    };
  }
  return { x: el.x, y: el.y, width: el.width, height: el.height };
}

export function elementCorners(el: Element): [number, number][] {
  const b = localBounds(el);
  const corners: [number, number][] = [
    [b.x, b.y],
    [b.x + b.width, b.y],
    [b.x + b.width, b.y + b.height],
    [b.x, b.y + b.height],
  ];
  if (!el.angle) return corners;
  const { cx, cy } = elementCenter(el);
  return corners.map(([x, y]) => rotatePoint(x, y, cx, cy, el.angle));
}

export function aabbOfElements(elements: Element[]): Box | null {
  if (!elements.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    for (const [x, y] of elementCorners(el)) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/* ------------------------------------------------------------------ */
/* Hit testing                                                         */
/* ------------------------------------------------------------------ */

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.000001) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function pointInPolygon(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToPolygon(px: number, py: number, poly: [number, number][]): number {
  let min = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    min = Math.min(min, distToSegment(px, py, a[0], a[1], b[0], b[1]));
  }
  return min;
}

function toLocal(el: Element, wx: number, wy: number): [number, number] {
  if (!el.angle) return [wx, wy];
  const { cx, cy } = elementCenter(el);
  return rotatePoint(wx, wy, cx, cy, -el.angle);
}

export function hitTestElement(el: Element, wx: number, wy: number, zoom: number): boolean {
  const tol = Math.max(7 / zoom, el.strokeWidth / 2 + 3 / zoom);
  const [lx, ly] = toLocal(el, wx, wy);

  if (el.type === 'line' || el.type === 'arrow') {
    const t = Math.max(tol, 9 / zoom);
    for (let i = 1; i < el.points.length; i++) {
      const [ax, ay] = el.points[i - 1];
      const [bx, by] = el.points[i];
      if (distToSegment(lx, ly, el.x + ax, el.y + ay, el.x + bx, el.y + by) <= t) return true;
    }
    return false;
  }

  if (el.type === 'freedraw') {
    const b = localBounds(el);
    if (lx < b.x - tol || ly < b.y - tol || lx > b.x + b.width + tol || ly > b.y + b.height + tol) return false;
    const t = Math.max(tol, el.strokeWidth * 0.8 + 4 / zoom);
    for (const [px, py] of el.points) {
      if (Math.hypot(lx - (el.x + px), ly - (el.y + py)) <= t) return true;
    }
    if (el.points.length > 2) {
      const outline = freehandOutline(el.points as [number, number, number][], el.simulatePressure, el.strokeWidth);
      if (outline.length > 2) {
        const poly = outline.map(([x, y]) => [x + el.x, y + el.y] as [number, number]);
        if (pointInPolygon(lx, ly, poly)) return true;
      }
    }
    return false;
  }

  if (el.type === 'ellipse') {
    const rx = Math.max(1, el.width / 2);
    const ry = Math.max(1, el.height / 2);
    const cx = el.x + rx;
    const cy = el.y + ry;
    const nx = (lx - cx) / (rx + tol);
    const ny = (ly - cy) / (ry + tol);
    const d = nx * nx + ny * ny;
    if (el.fill) return d <= 1;
    if (d > 1) return false;
    const ix = (lx - cx) / Math.max(1, rx - tol);
    const iy = (ly - cy) / Math.max(1, ry - tol);
    return ix * ix + iy * iy >= 1;
  }

  if (el.type === 'diamond') {
    const cx = el.x + el.width / 2;
    const cy = el.y + el.height / 2;
    const poly: [number, number][] = [
      [cx, el.y],
      [el.x + el.width, cy],
      [cx, el.y + el.height],
      [el.x, cy],
    ];
    if (el.fill) return pointInPolygon(lx, ly, poly) || distToPolygon(lx, ly, poly) <= tol;
    return distToPolygon(lx, ly, poly) <= tol;
  }

  const withinBox = lx >= el.x - tol && ly >= el.y - tol && lx <= el.x + el.width + tol && ly <= el.y + el.height + tol;
  if (!withinBox) return false;
  if (el.type === 'rect' && !el.fill) {
    const inner = Math.max(1, tol);
    const inInterior = lx > el.x + inner && ly > el.y + inner && lx < el.x + el.width - inner && ly < el.y + el.height - inner;
    return !inInterior;
  }
  return true;
}

export function hitTestElements(elements: Element[], wx: number, wy: number, zoom: number): Element | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    if (hitTestElement(elements[i], wx, wy, zoom)) return elements[i];
  }
  return null;
}

/** Elements whose (rotated) bounds overlap the selection rectangle. */
export function elementsInRect(elements: Element[], rect: Box): Element[] {
  const r2 = { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
  const hit: Element[] = [];
  for (const el of elements) {
    const corners = elementCorners(el);
    const minX = Math.min(...corners.map((c) => c[0]));
    const maxX = Math.max(...corners.map((c) => c[0]));
    const minY = Math.min(...corners.map((c) => c[1]));
    const maxY = Math.max(...corners.map((c) => c[1]));
    const overlaps = !(maxX < r2.x || minX > r2.x + r2.w || maxY < r2.y || minY > r2.y + r2.h);
    if (overlaps) hit.push(el);
  }
  return hit;
}

export function elementsInPolygon(elements: Element[], polygon: [number, number][]): Element[] {
  return elements.filter((el) => {
    const corners = elementCorners(el);
    const minX = Math.min(...corners.map((c) => c[0]));
    const maxX = Math.max(...corners.map((c) => c[0]));
    const minY = Math.min(...corners.map((c) => c[1]));
    const maxY = Math.max(...corners.map((c) => c[1]));
    const probe: [number, number][] = [
      [(minX + maxX) / 2, (minY + maxY) / 2],
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ];
    return probe.some(([x, y]) => pointInPolygon(x, y, polygon));
  });
}

/* ------------------------------------------------------------------ */
/* Transforms                                                          */
/* ------------------------------------------------------------------ */

export function moveElement<T extends Element>(el: T, dx: number, dy: number): T {
  return { ...el, x: el.x + dx, y: el.y + dy };
}

function normalizeLinear(el: LineEl): LineEl {
  if (!el.points.length) {
    return { ...el, points: [[0, 0]], width: 0, height: 0 };
  }
  const xs = el.points.map((p) => p[0]);
  const ys = el.points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  return {
    ...el,
    x: el.x + minX,
    y: el.y + minY,
    width: maxX - minX,
    height: maxY - minY,
    points: el.points.map(([px, py]) => [px - minX, py - minY] as [number, number]),
  };
}

/**
 * Scales an element as if its anchor (ax, ay) stayed fixed in world space.
 * Works for rotated elements as well as lines / freedraw.
 */
export function scaleElement(el: Element, scaleX: number, scaleY: number, ax: number, ay: number): Element {
  if (el.type === 'line' || el.type === 'arrow') {
    const points = el.points.map(
      ([px, py]) => [(el.x + px - ax) * scaleX + ax, (el.y + py - ay) * scaleY + ay] as [number, number],
    );
    const minX = Math.min(...points.map((p) => p[0]));
    const minY = Math.min(...points.map((p) => p[1]));
    return normalizeLinear({
      ...el,
      x: minX,
      y: minY,
      points: points.map(([px, py]) => [px - minX, py - minY] as [number, number]),
    });
  }
  if (el.type === 'freedraw') {
    return {
      ...el,
      x: ax + (el.x - ax) * scaleX,
      y: ay + (el.y - ay) * scaleY,
      width: Math.abs(el.width * scaleX),
      height: Math.abs(el.height * scaleY),
      rawWidth: Math.abs(el.rawWidth * scaleX),
      rawHeight: Math.abs(el.rawHeight * scaleY),
      points: el.points.map(([px, py, pr]) => [px * scaleX, py * scaleY, pr] as [number, number, number]),
    };
  }
  const next: Element = {
    ...el,
    x: ax + (el.x - ax) * scaleX,
    y: ay + (el.y - ay) * scaleY,
    width: Math.max(1, Math.abs(el.width * scaleX)),
    height: Math.max(1, Math.abs(el.height * scaleY)),
  };
  if (next.type === 'sticky' && el.type === 'sticky') {
    const factor = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
    next.fontSize = Math.max(11, Math.min(44, Math.round(el.fontSize * factor * 10) / 10));
  }
  return next;
}

/**
 * Resizes one element by dragging a handle. The opposite side/corner stays put
 * in world space, even when the element is rotated.
 */
export function resizeElement<T extends Element>(
  original: T,
  handle: Handle,
  pointer: [number, number],
  opts: { keepAspect?: boolean; fromCenter?: boolean } = {},
): T {
  if (original.type === 'line' || original.type === 'arrow') {
    return resizeLinear(original, handle, pointer) as T;
  }

  const b = localBounds(original);
  const { cx, cy } = elementCenter(original);
  let [px, py] = pointer;
  if (original.angle) [px, py] = rotatePoint(px, py, cx, cy, -original.angle);

  let left = b.x;
  let top = b.y;
  let right = b.x + b.width;
  let bottom = b.y + b.height;

  const hasW = handle === 'nw' || handle === 'w' || handle === 'sw';
  const hasE = handle === 'ne' || handle === 'e' || handle === 'se';
  const hasN = handle === 'nw' || handle === 'n' || handle === 'ne';
  const hasS = handle === 'sw' || handle === 's' || handle === 'se';

  if (opts.fromCenter) {
    if (hasW) { const d = Math.max(1, cx - px); left = cx - d; right = cx + d; }
    if (hasE) { const d = Math.max(1, px - cx); left = cx - d; right = cx + d; }
    if (hasN) { const d = Math.max(1, cy - py); top = cy - d; bottom = cy + d; }
    if (hasS) { const d = Math.max(1, py - cy); top = cy - d; bottom = cy + d; }
  } else {
    if (hasW) left = Math.min(px, right - 1);
    if (hasE) right = Math.max(px, left + 1);
    if (hasN) top = Math.min(py, bottom - 1);
    if (hasS) bottom = Math.max(py, top + 1);
  }

  let newW = Math.max(2, right - left);
  let newH = Math.max(2, bottom - top);

  const aspectLock = opts.keepAspect || original.type === 'image' || original.type === 'sticky';
  if (aspectLock && b.width > 0 && b.height > 0) {
    const ratio = b.width / b.height;
    const corner = (hasW || hasE) && (hasN || hasS);
    if (corner || original.type === 'image' || original.type === 'sticky') {
      if (newW / newH > ratio) newW = newH * ratio;
      else newH = newW / ratio;
      const centerX = opts.fromCenter ? cx : hasW ? b.x + b.width : b.x;
      const centerY = opts.fromCenter ? cy : hasN ? b.y + b.height : b.y;
      if (opts.fromCenter) {
        left = centerX - newW / 2;
        right = centerX + newW / 2;
        top = centerY - newH / 2;
        bottom = centerY + newH / 2;
      } else {
        if (hasW) { left = centerX - newW; right = centerX; } else { left = centerX; right = centerX + newW; }
        if (hasN) { top = centerY - newH; bottom = centerY; } else { top = centerY; bottom = centerY + newH; }
      }
    }
  }

  const newBox: Box = { x: left, y: top, width: newW, height: newH };

  // Keep the anchor (opposite corner/edge) fixed in world space for rotated elements.
  let anchorWorld: [number, number];
  const anchorIsCenter = opts.fromCenter;
  if (anchorIsCenter || original.angle === 0) {
    anchorWorld = [cx, cy];
  } else {
    const ax = hasW ? b.x + b.width : hasE ? b.x : b.x + b.width / 2;
    const ay = hasN ? b.y + b.height : hasS ? b.y : b.y + b.height / 2;
    anchorWorld = rotatePoint(ax, ay, cx, cy, original.angle);
  }

  const moved = applyLocalBox(original, newBox);

  if (original.angle || anchorIsCenter) {
    // Find where the anchor would land after the local resize and shift to compensate.
    const newFx = hasW ? 1 : hasE ? 0 : 0.5;
    const newFy = hasN ? 1 : hasS ? 0 : 0.5;
    const newAnchorLocal: [number, number] = [newBox.x + newBox.width * newFx, newBox.y + newBox.height * newFy];
    const movedCenter = elementCenter({ x: newBox.x, y: newBox.y, width: newBox.width, height: newBox.height });
    const newAnchorWorld = original.angle
      ? rotatePoint(newAnchorLocal[0], newAnchorLocal[1], movedCenter.cx, movedCenter.cy, original.angle)
      : newAnchorLocal;
    const dx = anchorWorld[0] - newAnchorWorld[0];
    const dy = anchorWorld[1] - newAnchorWorld[1];
    return { ...moved, x: moved.x + dx, y: moved.y + dy } as T;
  }

  return moved as T;
}

function applyLocalBox<T extends Element>(original: T, box: Box): T {
  if (original.type === 'text') {
    return { ...original, x: box.x, y: box.y, width: Math.max(40, box.width), height: Math.max(original.fontSize, box.height) };
  }
  if (original.type === 'freedraw') {
    const b = localBounds(original);
    const pad = original.strokeWidth + 2;
    const innerW = Math.max(1, b.width - pad * 2);
    const innerH = Math.max(1, b.height - pad * 2);
    const sx = box.width > pad * 2 ? (box.width - pad * 2) / innerW : 1;
    const sy = box.height > pad * 2 ? (box.height - pad * 2) / innerH : 1;
    return {
      ...original,
      x: box.x + pad,
      y: box.y + pad,
      width: box.width,
      height: box.height,
      rawWidth: Math.abs(original.rawWidth * sx),
      rawHeight: Math.abs(original.rawHeight * sy),
      points: original.points.map(([px, py, pr]) => [px * sx, py * sy, pr] as [number, number, number]),
    } as T;
  }
  return { ...original, x: box.x, y: box.y, width: Math.max(1, box.width), height: Math.max(1, box.height) } as T;
}

function resizeLinear(original: LineEl, handle: Handle, pointer: [number, number]): LineEl {
  const pts = original.points.map(([px, py]) => [original.x + px, original.y + py] as [number, number]);
  if (!pts.length) return original;
  const firstHandle = handle === 'nw' || handle === 'w' || handle === 'sw';
  const lastHandle = handle === 'ne' || handle === 'e' || handle === 'se';
  if (firstHandle) {
    pts[0] = [pointer[0], pointer[1]];
  } else if (lastHandle) {
    pts[pts.length - 1] = [pointer[0], pointer[1]];
  } else {
    // Top/bottom handles move the nearest end vertically (useful when the line is vertical).
    if (Math.abs(pts[0][0] - pointer[0]) <= Math.abs(pts[pts.length - 1][0] - pointer[0])) {
      pts[0] = [pts[0][0], pointer[1]];
    } else {
      pts[pts.length - 1] = [pts[pts.length - 1][0], pointer[1]];
    }
  }
  const minX = Math.min(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  const maxX = Math.max(...pts.map((p) => p[0]));
  const maxY = Math.max(...pts.map((p) => p[1]));
  return {
    ...original,
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    points: pts.map(([x, y]) => [x - minX, y - minY] as [number, number]),
  };
}

/** Proportional resize for a multi-element selection around its bounding box. */
export function resizeSelection(
  elements: Element[],
  originalBox: Box,
  handle: Handle,
  pointer: [number, number],
  fromCenter = false,
): Element[] {
  let left = originalBox.x;
  let top = originalBox.y;
  let right = originalBox.x + originalBox.width;
  let bottom = originalBox.y + originalBox.height;
  const cx = originalBox.x + originalBox.width / 2;
  const cy = originalBox.y + originalBox.height / 2;
  const [px, py] = pointer;

  const hasW = handle === 'nw' || handle === 'w' || handle === 'sw';
  const hasE = handle === 'ne' || handle === 'e' || handle === 'se';
  const hasN = handle === 'nw' || handle === 'n' || handle === 'ne';
  const hasS = handle === 'sw' || handle === 's' || handle === 'se';

  if (fromCenter) {
    if (hasW) { const d = Math.max(1, cx - px); left = cx - d; right = cx + d; }
    if (hasE) { const d = Math.max(1, px - cx); left = cx - d; right = cx + d; }
    if (hasN) { const d = Math.max(1, cy - py); top = cy - d; bottom = cy + d; }
    if (hasS) { const d = Math.max(1, py - cy); top = cy - d; bottom = cy + d; }
  } else {
    if (hasW) left = Math.min(px, right - 2);
    if (hasE) right = Math.max(px, left + 2);
    if (hasN) top = Math.min(py, bottom - 2);
    if (hasS) bottom = Math.max(py, top + 2);
  }

  const scaleX = Math.max(2, right - left) / Math.max(1, originalBox.width);
  const scaleY = Math.max(2, bottom - top) / Math.max(1, originalBox.height);
  if (fromCenter) {
    return elements.map((el) => scaleElement(el, scaleX, scaleY, cx, cy));
  }
  return elements.map((el) => scaleElement(el, scaleX, scaleY, left, top));
}

/* ------------------------------------------------------------------ */
/* Element factories                                                   */
/* ------------------------------------------------------------------ */

let seedCounter = 1;
export function nextSeed(): number {
  seedCounter = (seedCounter + 1) % 2_000_000_000;
  return Math.floor(Math.random() * 1_000_000_000) + seedCounter;
}

export function normalizeBox(x1: number, y1: number, x2: number, y2: number): Box {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

export function clampViewport(v: Viewport): Viewport {
  return { ...v, zoom: Math.max(0.05, Math.min(8, v.zoom)) };
}

/** Fits elements into a viewport with padding; returns the new viewport. */
export function fitToElements(elements: Element[], width: number, height: number, padding = 96): Viewport {
  const box = aabbOfElements(elements.filter((e) => e.type !== 'frame')) ?? aabbOfElements(elements);
  if (!box || box.width < 1 || box.height < 1) {
    return { x: width / 2, y: height / 2, zoom: 1 };
  }
  const zoom = Math.max(0.05, Math.min(2, Math.min((width - padding * 2) / box.width, (height - padding * 2) / box.height)));
  return {
    x: width / 2 - (box.x + box.width / 2) * zoom,
    y: height / 2 - (box.y + box.height / 2) * zoom,
    zoom,
  };
}

export { rotatePoint };
export type { FreeDrawEl };
