'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TextCursorInput } from 'lucide-react';
import {
  arrowheadPath,
  drawBackground,
  drawElement,
  elementCenter,
  screenToWorld,
  subscribeImages,
  worldToScreen,
  type Ctx2D,
} from '@/lib/studio/draw';
import {
  aabbOfElements,
  clampViewport,
  elementCorners,
  elementsInPolygon,
  elementsInRect,
  fontForText,
  hitTestElement,
  hitTestElements,
  localBounds,
  nextSeed,
  normalizeBox,
  pointInPolygon,
  resizeElement,
  resizeSelection,
  rotatePoint,
  scaleElement,
  sizeTextElement,
  type Box,
  type Handle,
} from '@/lib/studio/geometry';
import type { Element, FrameEl, FreeDrawEl, LineEl, SceneFile, StickyEl, TextEl, Viewport } from '@/lib/studio/types';
import { STICKY_COLORS, STROKE_SWATCHES, type ArrowHead } from '@/lib/studio/draw';
import { useToast } from '@/components/ui/kit';
import type { Tool } from './tools';
import { DRAW_TOOLS } from './tools';
import { useHistory } from './useHistory';

export type StyleState = {
  stroke: string;
  fill: string | null;
  fillStyle: Element['fillStyle'];
  strokeWidth: number;
  strokeStyle: Element['strokeStyle'];
  opacity: number;
  fontSize: number;
  fontFamily: TextEl['fontFamily'];
  stickyColor: string;
  startArrow: ArrowHead;
  endArrow: ArrowHead;
  roundness: 'sharp' | 'round' | 'pill';
};

export const DEFAULT_STYLE: StyleState = {
  stroke: '#1f1b16',
  fill: '#f9e9e2',
  fillStyle: 'hachure',
  strokeWidth: 2.5,
  strokeStyle: 'solid',
  opacity: 1,
  fontSize: 26,
  fontFamily: 'hand',
  stickyColor: STICKY_COLORS[0].color,
  startArrow: 'none',
  endArrow: 'arrow',
  roundness: 'round',
};

type Interaction =
  | { kind: 'draw'; tool: Tool; start: [number, number]; current: [number, number]; points: [number, number][] }
  | { kind: 'pan'; startScreen: [number, number]; startViewport: Viewport }
  | { kind: 'move'; start: [number, number]; moved: boolean; ids: string[]; originals: Map<string, Element> }
  | { kind: 'resize'; handle: Handle; original: Element; ids: string[]; originals: Element[]; originalBox: Box; start: [number, number] }
  | { kind: 'rotate'; original: Element; cx: number; cy: number; startAngle: number }
  | { kind: 'marquee'; start: [number, number]; current: [number, number]; additive: boolean }
  | { kind: 'lasso'; points: [number, number][] }
  | { kind: 'erase'; last: [number, number] | null }
  | { kind: 'connect'; fromId: string | null; start: [number, number]; current: [number, number]; targetId: string | null };

type Props = {
  scene: SceneFile;
  onSceneChange?: (scene: SceneFile) => void;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  style: StyleState;
  grid: 'none' | 'dots' | 'grid';
  /** Exposed so parent panels can manipulate the scene. */
  apiRef?: React.MutableRefObject<BoardApi | null>;
  readOnly?: boolean;
  onElementsChange?: (elements: Element[], selected: string[]) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
};

export type BoardApi = {
  getElements: () => Element[];
  getSelected: () => string[];
  setElements: (els: Element[], opts?: { history?: boolean; selection?: string[] }) => void;
  selectAll: () => void;
  clearSelection: () => void;
  zoomBy: (delta: number, center?: [number, number]) => void;
  setZoom: (zoom: number, center?: [number, number]) => void;
  resetZoom: () => void;
  fitToContent: () => void;
  undo: () => boolean;
  redo: () => boolean;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  copySelection: () => void;
  paste: () => Promise<void>;
  bringToFront: () => void;
  sendToBack: () => void;
  toggleLockSelection: () => void;
  nudgeSelection: (dx: number, dy: number) => void;
  commitStyle: (patch: Partial<StyleState>) => void;
  startTextEditing: (el: TextEl) => void;
  addImageAtCenter: (src: string, naturalWidth: number, naturalHeight: number, name?: string) => string;
  getViewport: () => Viewport;
  getCanvasSize: () => { width: number; height: number };
  clearBoard: () => void;
  applyTheme: (background: string) => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
};

const GRID_NONE = 'none' as const;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export default function Board({
  scene,
  onSceneChange,
  tool,
  onToolChange,
  style,
  grid,
  apiRef,
  readOnly = false,
  onElementsChange,
  onGestureStart,
  onGestureEnd,
}: Props) {
  const toast = useToast();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const history = useHistory(scene.elements);
  const [viewport, setViewport] = useState<Viewport>(scene.viewport);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [interaction, setInteraction] = useState<Interaction | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [spaceDown, setSpaceDown] = useState(false);
  const [cursorWorld, setCursorWorld] = useState<[number, number] | null>(null);
  const cursorRef = useRef<[number, number]>([0, 0]);
  const dragRef = useRef<{ active: boolean; start: [number, number]; startViewport: Viewport; moved: boolean; pointerId: number | null }>({
    active: false,
    start: [0, 0],
    startViewport: { x: 0, y: 0, zoom: 1 },
    moved: false,
    pointerId: null,
  });
  const interactionRef = useRef<Interaction | null>(null);
  const viewportRef = useRef(viewport);
  const elementsRef = useRef(history.elements);
  const selectedRef = useRef(history.selected);
  const styleRef = useRef(style);
  const toolRef = useRef(tool);
  const gridRef = useRef(grid);
  const sceneRef = useRef(scene);
  const [renderTick, setRenderTick] = useState(0);
  const [imageTick, setImageTick] = useState(0);
  const clipboardRef = useRef<Element[]>([]);
  const pasteCountRef = useRef(0);
  const editingRef = useRef<{ id: string; isNew: boolean } | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const editStartRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);

  viewportRef.current = viewport;
  elementsRef.current = history.elements;
  selectedRef.current = history.selected;
  styleRef.current = style;
  toolRef.current = tool;
  gridRef.current = grid;
  sceneRef.current = scene;
  interactionRef.current = interaction;

  const background = scene.background || '#faf7f2';
  const isDark = background.toLowerCase() === '#1f1b16';
  const selectionColor = isDark ? '#f2b49c' : '#d97757';

  /* ---------------- container size ---------------- */
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ width: Math.max(1, rect.width), height: Math.max(1, rect.height) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ---------------- initial viewport for blank scenes ---------------- */
  useEffect(() => {
    if (size.width > 0 && scene.viewport.x === 0 && scene.viewport.y === 0 && scene.viewport.zoom === 1) {
      setViewport({ x: size.width / 2, y: size.height / 2, zoom: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width > 0]);

  /* ---------------- external scene swaps (starter / open / new) ---------------- */
  const lastSceneRef = useRef<SceneFile>(scene);
  useEffect(() => {
    if (lastSceneRef.current === scene) return;
    lastSceneRef.current = scene;
    setEditingId(null);
    editingRef.current = null;
    history.reset(scene.elements);
    setViewport(clampViewport(scene.viewport));
    pasteCountRef.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  /* ---------------- notify parent ---------------- */
  useEffect(() => {
    onElementsChange?.(history.elements, history.selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.elements, history.selected]);

  /* ---------------- persist viewport changes ---------------- */
  useEffect(() => {
    if (!onSceneChange) return;
    if (sceneRef.current.viewport.x === viewport.x && sceneRef.current.viewport.y === viewport.y && sceneRef.current.viewport.zoom === viewport.zoom) return;
    const timer = setTimeout(() => {
      onSceneChange({ ...sceneRef.current, viewport });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport]);

  /* ---------------- redraw on image loads ---------------- */
  useEffect(() => subscribeImages(() => setImageTick((v) => v + 1)), []);

  /* ---------------- render ---------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width < 1 || size.height < 1) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelW = Math.round(size.width * dpr);
    const pixelH = Math.round(size.height * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground(ctx, size.width, size.height, viewport, background, grid);

    ctx.save();
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.zoom, viewport.zoom);

    // Draft while drawing
    const draft = buildDraft();
    const activeIds = new Set(history.selected);

    for (const el of history.elements) {
      if (el.id === editingId) continue;
      drawElement(ctx, el);
    }
    if (draft) {
      for (const el of draft) drawElement(ctx, el);
    }

    // Connecting preview
    const inter = interactionRef.current;
    if (inter && inter.kind === 'connect') {
      ctx.save();
      ctx.strokeStyle = selectionColor;
      ctx.lineWidth = 2 / viewport.zoom;
      ctx.setLineDash([6 / viewport.zoom, 5 / viewport.zoom]);
      ctx.beginPath();
      ctx.moveTo(inter.start[0], inter.start[1]);
      ctx.lineTo(inter.current[0], inter.current[1]);
      ctx.stroke();
      ctx.restore();
    }

    drawOverlays(ctx, { activeIds, draft, inter });
    ctx.restore();

    // Marquee / lasso overlays in screen space
    if (inter && (inter.kind === 'marquee' || inter.kind === 'lasso')) {
      ctx.save();
      ctx.fillStyle = 'rgba(217, 119, 87, 0.09)';
      ctx.strokeStyle = selectionColor;
      ctx.lineWidth = 1;
      if (inter.kind === 'marquee') {
        const [sx, sy] = worldToScreen(viewport, inter.start[0], inter.start[1]);
        const [cx, cy] = worldToScreen(viewport, inter.current[0], inter.current[1]);
        const x = Math.min(sx, cx);
        const y = Math.min(sy, cy);
        ctx.setLineDash([]);
        ctx.fillRect(x, y, Math.abs(cx - sx), Math.abs(cy - sy));
        ctx.strokeRect(x + 0.5, y + 0.5, Math.abs(cx - sx), Math.abs(cy - sy));
      } else if (inter.points.length > 1) {
        const pts = inter.points.map(([wx, wy]) => worldToScreen(viewport, wx, wy));
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.fill();
        ctx.setLineDash([4, 4]);
        ctx.stroke();
      }
      ctx.restore();
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.elements, history.selected, viewport, size, background, grid, interaction, hoverId, editingId, renderTick, imageTick]);

  /* ---------------- draft builder ---------------- */
  function buildDraft(interOverride?: Interaction | null): Element[] | null {
    const inter = interOverride === undefined ? interactionRef.current : interOverride;
    if (!inter || inter.kind !== 'draw') return null;
    const [x1, y1] = inter.start;
    let [x2, y2] = inter.current;

    if (inter.tool === 'draw') {
      if (inter.points.length < 2) return [];
      const xs = inter.points.map((p) => p[0]);
      const ys = inter.points.map((p) => p[1]);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const w = Math.max(...xs) - minX;
      const h = Math.max(...ys) - minY;
      const el: FreeDrawEl = {
        id: '__draft__',
        type: 'freedraw',
        x: minX,
        y: minY,
        width: w,
        height: h,
        rawWidth: w,
        rawHeight: h,
        angle: 0,
        stroke: styleRef.current.stroke,
        strokeWidth: styleRef.current.strokeWidth,
        strokeStyle: styleRef.current.strokeStyle,
        fill: null,
        fillStyle: styleRef.current.fillStyle,
        opacity: styleRef.current.opacity,
        seed: 1,
        points: inter.points.map(([px, py]) => [px - minX, py - minY, 0.5] as [number, number, number]),
        simulatePressure: false,
      };
      return [el];
    }

    const shift = keysRef.current?.shift;
    const alt = keysRef.current?.alt;
    const mod = keysRef.current?.meta || keysRef.current?.ctrl;

    if (inter.tool === 'arrow' || inter.tool === 'line') {
      let dx = x2 - x1;
      let dy = y2 - y1;
      if (shift) {
        const angle = Math.atan2(dy, dx);
        const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        dx = Math.cos(snapped) * len;
        dy = Math.sin(snapped) * len;
        x2 = x1 + dx;
        y2 = y1 + dy;
      }
      const el: LineEl = {
        id: '__draft__',
        type: inter.tool === 'arrow' ? 'arrow' : 'line',
        x: Math.min(x1, x2),
        y: Math.min(y1, y2),
        width: Math.abs(x2 - x1),
        height: Math.abs(y2 - y1),
        angle: 0,
        stroke: styleRef.current.stroke,
        strokeWidth: styleRef.current.strokeWidth,
        strokeStyle: styleRef.current.strokeStyle,
        fill: null,
        fillStyle: styleRef.current.fillStyle,
        opacity: styleRef.current.opacity,
        seed: 1,
        points: [
          [x1 - Math.min(x1, x2), y1 - Math.min(y1, y2)],
          [x2 - Math.min(x1, x2), y2 - Math.min(y1, y2)],
        ],
        sketch: true,
        startArrow: styleRef.current.startArrow,
        endArrow: inter.tool === 'arrow' ? styleRef.current.endArrow : styleRef.current.endArrow === 'none' ? 'none' : styleRef.current.endArrow,
      };
      return [el];
    }

    if (inter.tool === 'frame') {
      const b = normalizeBox(x1, y1, x2, y2);
      if (b.width < 10 && b.height < 10) return [];
      return [
        {
          id: '__draft__',
          type: 'frame',
          ...b,
          angle: 0,
          stroke: selectionColor,
          strokeWidth: 1,
          strokeStyle: 'solid',
          fill: null,
          fillStyle: 'hachure',
          opacity: 1,
          seed: 1,
          name: 'Frame',
        },
      ];
    }

    // rect / diamond / ellipse
    let dx = x2 - x1;
    let dy = y2 - y1;
    void mod;
    if (shift) {
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      dx = Math.sign(dx || 1) * m;
      dy = Math.sign(dy || 1) * m;
    }
    let nx = x1;
    let ny = y1;
    if (alt) {
      nx = x1 - dx;
      ny = y1 - dy;
    }
    const b = normalizeBox(nx, ny, nx + dx, ny + dy);
    const base = {
      id: '__draft__',
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      angle: 0,
      stroke: styleRef.current.stroke,
      strokeWidth: styleRef.current.strokeWidth,
      strokeStyle: styleRef.current.strokeStyle,
      fill: styleRef.current.fill,
      fillStyle: styleRef.current.fillStyle,
      opacity: styleRef.current.opacity,
      seed: 1,
    };
    if (inter.tool === 'rect') {
      return [{ ...base, type: 'rect', sketch: true, roundness: styleRef.current.roundness }];
    }
    if (inter.tool === 'diamond') {
      return [{ ...base, type: 'diamond', sketch: true }];
    }
    return [{ ...base, type: 'ellipse', sketch: true }];
  }

  /* ---------------- overlay drawing ---------------- */
  function drawOverlays(
    ctx: Ctx2D,
    opts: { activeIds: Set<string>; draft: Element[] | null; inter: Interaction | null },
  ) {
    const zoom = viewportRef.current.zoom;
    const els = elementsRef.current;
    const active = els.filter((e) => opts.activeIds.has(e.id));

    // hover outline
    if (hoverId && !opts.activeIds.has(hoverId) && opts.inter?.kind !== 'pan' && opts.inter?.kind !== 'draw') {
      const h = els.find((e) => e.id === hoverId);
      if (h) {
        ctx.save();
        ctx.strokeStyle = isDark ? 'rgba(242,180,156,0.6)' : 'rgba(217,119,87,0.65)';
        ctx.lineWidth = 1 / zoom;
        drawElementOutline(ctx, h, zoom);
        ctx.restore();
      }
    }

    if (!active.length) return;

    ctx.save();
    ctx.strokeStyle = selectionColor;
    ctx.lineWidth = 1.25 / zoom;
    if (active.length === 1) {
      const el = active[0];
      const b = localBounds(el);
      ctx.save();
      if (el.angle) {
        const { cx, cy } = elementCenter(el);
        ctx.translate(cx, cy);
        ctx.rotate(el.angle);
        ctx.translate(-cx, -cy);
      }
      ctx.setLineDash([6 / zoom, 5 / zoom]);
      ctx.strokeRect(b.x, b.y, b.width, b.height);
      ctx.restore();

      const handleR = 5 / zoom;
      const corners = elementCorners(el);
      const mids: [number, number][] = [
        rotatePoint((b.x + b.x + b.width) / 2, b.y, elementCenter(el).cx, elementCenter(el).cy, el.angle),
        rotatePoint(b.x + b.width, (b.y + b.y + b.height) / 2, elementCenter(el).cx, elementCenter(el).cy, el.angle),
        rotatePoint((b.x + b.x + b.width) / 2, b.y + b.height, elementCenter(el).cx, elementCenter(el).cy, el.angle),
        rotatePoint(b.x, (b.y + b.y + b.height) / 2, elementCenter(el).cx, elementCenter(el).cy, el.angle),
      ];
      const all = [...corners, ...mids];
      for (const [hx, hy] of all) {
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = selectionColor;
        ctx.lineWidth = 1.5 / zoom;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.rect(hx - handleR, hy - handleR, handleR * 2, handleR * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      if (el.type !== 'line' && el.type !== 'arrow') {
        // rotate handle above the top edge
        const topMid = mids[0];
        const rad = 26 / zoom;
        const nx = Math.sin(el.angle);
        const ny = -Math.cos(el.angle);
        const rx = topMid[0] + nx * rad;
        const ry = topMid[1] + ny * rad;
        ctx.save();
        ctx.strokeStyle = selectionColor;
        ctx.lineWidth = 1.25 / zoom;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(topMid[0], topMid[1]);
        ctx.lineTo(rx, ry);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rx, ry, handleR * 1.25, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else {
      const box = aabbOfElements(active);
      if (box) {
        ctx.setLineDash([7 / zoom, 5 / zoom]);
        ctx.strokeRect(box.x, box.y, box.width, box.height);
        ctx.setLineDash([]);
        const handleR = 5 / zoom;
        const pts: [number, number][] = [
          [box.x, box.y],
          [box.x + box.width / 2, box.y],
          [box.x + box.width, box.y],
          [box.x + box.width, box.y + box.height / 2],
          [box.x + box.width, box.y + box.height],
          [box.x + box.width / 2, box.y + box.height],
          [box.x, box.y + box.height],
          [box.x, box.y + box.height / 2],
        ];
        for (const [hx, hy] of pts) {
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = selectionColor;
          ctx.lineWidth = 1.5 / zoom;
          ctx.beginPath();
          ctx.rect(hx - handleR, hy - handleR, handleR * 2, handleR * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  /* ---------------- handle hit testing ---------------- */
  function getSingleHandles(el: Element): { handle: Handle; pos: [number, number] }[] {
    const b = localBounds(el);
    const { cx, cy } = elementCenter(el);
    const raw: [Handle, number, number][] = [
      ['nw', b.x, b.y],
      ['ne', b.x + b.width, b.y],
      ['se', b.x + b.width, b.y + b.height],
      ['sw', b.x, b.y + b.height],
    ];
    if (el.type !== 'line' && el.type !== 'arrow') {
      raw.push(
        ['n', b.x + b.width / 2, b.y],
        ['e', b.x + b.width, b.y + b.height / 2],
        ['s', b.x + b.width / 2, b.y + b.height],
        ['w', b.x, b.y + b.height / 2],
      );
    }
    return raw.map(([handle, x, y]) => ({
      handle,
      pos: el.angle ? rotatePoint(x, y, cx, cy, el.angle) : ([x, y] as [number, number]),
    }));
  }

  function hitHandle(wx: number, wy: number): { kind: 'resize'; handle: Handle } | { kind: 'rotate' } | null {
    const zoom = viewportRef.current.zoom;
    const selected = selectedRef.current;
    const els = elementsRef.current;
    const tol = 10 / zoom;
    if (selected.length === 1) {
      const el = els.find((e) => e.id === selected[0]);
      if (!el) return null;
      if (el.type !== 'line' && el.type !== 'arrow') {
        const b = localBounds(el);
        const { cx, cy } = elementCenter(el);
        const topMid: [number, number] = [b.x + b.width / 2, b.y];
        const worldTop = el.angle ? rotatePoint(topMid[0], topMid[1], cx, cy, el.angle) : topMid;
        const nx = Math.sin(el.angle);
        const ny = -Math.cos(el.angle);
        const rad = 26 / zoom;
        if (Math.hypot(wx - (worldTop[0] + nx * rad), wy - (worldTop[1] + ny * rad)) <= tol) return { kind: 'rotate' };
      }
      for (const h of getSingleHandles(el)) {
        if (Math.hypot(wx - h.pos[0], wy - h.pos[1]) <= tol) return { kind: 'resize', handle: h.handle };
      }
    } else if (selected.length > 1) {
      const box = aabbOfElements(els.filter((e) => selected.includes(e.id)));
      if (box) {
        const pts: [Handle, number, number][] = [
          ['nw', box.x, box.y],
          ['ne', box.x + box.width, box.y],
          ['se', box.x + box.width, box.y + box.height],
          ['sw', box.x, box.y + box.height],
        ];
        for (const [handle, hx, hy] of pts) {
          if (Math.hypot(wx - hx, wy - hy) <= tol) return { kind: 'resize', handle };
        }
      }
    }
    return null;
  }

  /* ---------------- keyboard state ---------------- */
  const keysRef = useRef<{ shift: boolean; alt: boolean; meta: boolean; ctrl: boolean }>({ shift: false, alt: false, meta: false, ctrl: false });
  useEffect(() => {
    const update = (e: KeyboardEvent) => {
      keysRef.current = { shift: e.shiftKey, alt: e.altKey, meta: e.metaKey, ctrl: e.ctrlKey };
    };
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
    };
  }, []);

  /* ---------------- pointer helpers ---------------- */
  const worldOf = useCallback((clientX: number, clientY: number): [number, number] => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const vp = viewportRef.current;
    return [(sx - vp.x) / vp.zoom, (sy - vp.y) / vp.zoom];
  }, []);

  const screenOf = useCallback((clientX: number, clientY: number): [number, number] => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return [0, 0];
    return [clientX - rect.left, clientY - rect.top];
  }, []);

  /* ---------------- text editing ---------------- */
  const beginEditing = useCallback(
    (el: TextEl, isNew: boolean) => {
      setEditingId(el.id);
      editingRef.current = { id: el.id, isNew };
      setEditingValue(el.text);
      const screen = worldToScreen(viewportRef.current, el.x, el.y);
      editStartRef.current = { x: screen[0], y: screen[1], width: el.width, height: el.height };
      if (isNew) {
        history.transactionStart();
        history.update((prev) => [...prev.filter((e) => e.id !== el.id), el]);
        history.setSelection([el.id]);
      }
      requestAnimationFrame(() => {
        const ta = editTextareaRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
    },
    [history],
  );

  const commitEditing = useCallback(() => {
    const editing = editingRef.current;
    if (!editing) return;
    const id = editing.id;
    const value = editTextareaRef.current?.value ?? editingValue;
    const els = elementsRef.current;
    const existing = els.find((e) => e.id === id);
    editingRef.current = null;
    setEditingId(null);
    if (!existing) return;

    if (!value.trim()) {
      if (editing.isNew) {
        history.undo();
      } else {
        history.commit(els.filter((e) => e.id !== id), { selection: [] });
      }
      return;
    }

    if (existing.type === 'text') {
      const sized = sizeTextElement({ ...existing, text: value });
      const keepWrappedWidth = existing.width > sized.width + 8 && existing.height > sized.height;
      const next: TextEl = {
        ...existing,
        text: value,
        width: keepWrappedWidth ? existing.width : existing.width === 0 ? sized.width : existing.width,
        height: sized.height,
      };
      // If the wrapped box is now wider than the text, keep the user's box but update height.
      const measure = sizeTextElement({ ...next, text: value });
      const finalEl: TextEl = {
        ...next,
        width: Math.max(existing.width > 60 ? existing.width : 0, measure.width),
        height: measure.height,
      };
      history.update((prev) => prev.map((e) => (e.id === id ? finalEl : e)));
      if (editing.isNew) {
        history.transactionCommit();
      } else {
        history.commit((prev) => prev.map((e) => (e.id === id ? finalEl : e)));
      }
    } else if (existing.type === 'sticky') {
      const next: StickyEl = { ...existing, text: value };
      history.update((prev) => prev.map((e) => (e.id === id ? next : e)));
      if (editing.isNew) history.transactionCommit();
      else history.commit((prev) => prev.map((e) => (e.id === id ? next : e)));
    }
  }, [editingValue, history]);

  /* ---------------- element creation ---------------- */
  const addStickyAt = useCallback(
    (wx: number, wy: number) => {
      const el: StickyEl = {
        id: `sticky-${nextSeed()}`,
        type: 'sticky',
        x: wx - 110,
        y: wy - 110,
        width: 220,
        height: 220,
        angle: 0,
        stroke: '#1f1b16',
        strokeWidth: 2,
        strokeStyle: 'solid',
        fill: null,
        fillStyle: 'hachure',
        opacity: 1,
        seed: nextSeed(),
        text: '',
        fontSize: 27,
        fontFamily: styleRef.current.fontFamily === 'serif' ? 'hand' : styleRef.current.fontFamily,
        textAlign: 'left',
        color: styleRef.current.stickyColor,
      };
      history.commit((prev) => [...prev, el], { selection: [el.id] });
      onToolChange('select');
      setTimeout(() => {
        beginEditing({ ...el, type: 'text', text: '', width: el.width, height: el.height, textAlign: 'left', bold: false, italic: false, lineHeight: 1.22, fontFamily: el.fontFamily } as unknown as TextEl, false);
        // Use the generic editor path instead: re-point the editor at the sticky.
        editingRef.current = { id: el.id, isNew: false };
        setEditingId(el.id);
        setEditingValue('');
        const screen = worldToScreen(viewportRef.current, el.x, el.y);
        editStartRef.current = { x: screen[0], y: screen[1], width: el.width, height: el.height };
        requestAnimationFrame(() => editTextareaRef.current?.focus());
      }, 30);
    },
    [beginEditing, history, onToolChange],
  );

  const addTextAt = useCallback(
    (wx: number, wy: number) => {
      const el: TextEl = {
        id: `text-${nextSeed()}`,
        type: 'text',
        x: wx,
        y: wy,
        width: 0,
        height: 0,
        angle: 0,
        stroke: styleRef.current.stroke,
        strokeWidth: 2,
        strokeStyle: 'solid',
        fill: null,
        fillStyle: 'hachure',
        opacity: 1,
        seed: nextSeed(),
        text: '',
        fontSize: styleRef.current.fontSize,
        fontFamily: styleRef.current.fontFamily,
        textAlign: 'left',
        bold: false,
        italic: false,
        lineHeight: 1.25,
      };
      const sized = sizeTextElement({ ...el, text: ' ' });
      el.width = sized.width;
      el.height = sized.height;
      beginEditing(el, true);
    },
    [beginEditing],
  );

  const importImage = useCallback(
    (src: string, naturalWidth: number, naturalHeight: number, name?: string) => {
      const vp = viewportRef.current;
      const center = screenToWorld(vp, size.width / 2, size.height / 2 + (pasteCountRef.current % 5) * 24);
      const maxSide = 460;
      const scale = Math.min(1, maxSide / Math.max(naturalWidth || 400, naturalHeight || 300));
      const w = Math.max(40, (naturalWidth || 400) * scale);
      const h = Math.max(40, (naturalHeight || 300) * scale);
      const el: Element = {
        id: `img-${nextSeed()}`,
        type: 'image',
        x: center[0] - w / 2,
        y: center[1] - h / 2,
        width: w,
        height: h,
        angle: 0,
        stroke: '#1f1b16',
        strokeWidth: 2,
        strokeStyle: 'solid',
        fill: null,
        fillStyle: 'hachure',
        opacity: 1,
        seed: nextSeed(),
        src,
        name,
        mime: 'image/*',
      };
      history.commit((prev) => [...prev, el], { selection: [el.id] });
      pasteCountRef.current += 1;
      onToolChange('select');
      return el.id;
    },
    [history, onToolChange, size.height, size.width],
  );

  const handleImageFile = useCallback(
    (file: File, at?: [number, number]) => {
      if (!file.type.startsWith('image/')) {
        toast.error('That file is not an image', 'Try PNG, JPG, GIF, WebP or SVG.');
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        toast.error('Image is too large', 'Keep individual images under 12 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const src = String(reader.result);
        const img = new Image();
        img.onload = () => {
          if (at) {
            const maxSide = 480;
            const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 400, img.naturalHeight || 300));
            const w = Math.max(40, img.naturalWidth * scale);
            const h = Math.max(40, img.naturalHeight * scale);
            const el: Element = {
              id: `img-${nextSeed()}`,
              type: 'image',
              x: at[0] - w / 2,
              y: at[1] - h / 2,
              width: w,
              height: h,
              angle: 0,
              stroke: '#1f1b16',
              strokeWidth: 2,
              strokeStyle: 'solid',
              fill: null,
              fillStyle: 'hachure',
              opacity: 1,
              seed: nextSeed(),
              src,
              name: file.name,
            };
            history.commit((prev) => [...prev, el], { selection: [el.id] });
            onToolChange('select');
          } else {
            importImage(src, img.naturalWidth, img.naturalHeight, file.name);
          }
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    },
    [history, importImage, onToolChange, toast],
  );

  /* ---------------- pointer down ---------------- */
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button === 2) return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      // Finish any active text edit first.
      if (editingRef.current) {
        commitEditing();
      }

      canvas.setPointerCapture(e.pointerId);
      const [wx, wy] = worldOf(e.clientX, e.clientY);
      setCursorWorld([wx, wy]);
      cursorRef.current = [wx, wy];

      const currentTool = toolRef.current;
      const vp = viewportRef.current;
      const isPan = currentTool === 'hand' || spaceDown || e.button === 1;
      const multi = e.shiftKey;
      const altKey = e.altKey;
      const mod = e.metaKey || e.ctrlKey;

      if (isPan) {
        setInteraction({ kind: 'pan', startScreen: [e.clientX, e.clientY], startViewport: vp });
        return;
      }

      if (readOnly) {
        setInteraction({ kind: 'marquee', start: [wx, wy], current: [wx, wy], additive: multi });
        return;
      }

      if (currentTool === 'eraser') {
        history.transactionStart();
        const hit = hitTestElements(elementsRef.current, wx, wy, vp.zoom);
        if (hit) {
          history.update((prev) => prev.filter((el) => el.id !== hit.id));
          history.setSelection((prev) => prev.filter((id) => id !== hit.id));
        }
        setInteraction({ kind: 'erase', last: [wx, wy] });
        return;
      }

      if (DRAW_TOOLS.includes(currentTool)) {
        setInteraction({ kind: 'draw', tool: currentTool, start: [wx, wy], current: [wx, wy], points: [[wx, wy]] });
        history.setSelection([]);
        return;
      }

      if (currentTool === 'text') {
        addTextAt(wx, wy);
        onToolChange('select');
        return;
      }

      if (currentTool === 'sticky') {
        addStickyAt(wx, wy);
        return;
      }

      if (currentTool === 'image') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = () => {
          const file = input.files?.[0];
          if (file) handleImageFile(file, [wx, wy]);
        };
        input.click();
        onToolChange('select');
        return;
      }

      /* ------------ select tool ------------ */
      const handleHit = hitHandle(wx, wy);
      if (handleHit) {
        const selected = selectedRef.current;
        const els = elementsRef.current;
        if (handleHit.kind === 'rotate') {
          const el = els.find((x) => x.id === selected[0]);
          if (el) {
            const { cx, cy } = elementCenter(el);
            const startAngle = Math.atan2(wy - cy, wx - cx) - el.angle;
            history.transactionStart();
            onGestureStart?.();
            setInteraction({ kind: 'rotate', original: el, cx, cy, startAngle });
          }
          return;
        }
        if (selected.length === 1) {
          const el = els.find((x) => x.id === selected[0]);
          if (el) {
            history.transactionStart();
            onGestureStart?.();
            setInteraction({ kind: 'resize', handle: handleHit.handle, original: el, ids: selected, originals: [el], originalBox: localBounds(el), start: [wx, wy] });
          }
          return;
        }
        const originals = els.filter((x) => selected.includes(x.id));
        const box = aabbOfElements(originals);
        if (box) {
          history.transactionStart();
          onGestureStart?.();
          setInteraction({ kind: 'resize', handle: handleHit.handle, original: originals[0], ids: selected, originals, originalBox: box, start: [wx, wy] });
        }
        return;
      }

      // Connector creation: hovering the edge of a shape while it is selected and holding Alt
      // (or dragging from the selected shape with the select tool + Alt).
      const hit = hitTestElements(elementsRef.current, wx, wy, vp.zoom);
      if (hit) {
        if (altKey && selectedRef.current.includes(hit.id)) {
          setInteraction({ kind: 'connect', fromId: hit.id, start: [wx, wy], current: [wx, wy], targetId: null });
          return;
        }
        const isSelected = selectedRef.current.includes(hit.id);
        let nextSelection: string[];
        if (multi) {
          nextSelection = isSelected ? selectedRef.current.filter((id) => id !== hit.id) : [...selectedRef.current, hit.id];
        } else if (isSelected) {
          nextSelection = selectedRef.current;
        } else {
          nextSelection = [hit.id];
        }
        history.setSelection(nextSelection);
        history.transactionStart();
        onGestureStart?.();
        const originals = new Map<string, Element>();
        for (const id of nextSelection) {
          const el = elementsRef.current.find((x) => x.id === id);
          if (el) originals.set(id, el);
        }
        setInteraction({ kind: 'move', start: [wx, wy], moved: false, ids: nextSelection, originals });
        return;
      }

      // Empty space: marquee (or lasso with Alt).
      if (!multi) history.setSelection([]);
      if (altKey) {
        setInteraction({ kind: 'lasso', points: [[wx, wy]] });
      } else {
        setInteraction({ kind: 'marquee', start: [wx, wy], current: [wx, wy], additive: multi });
      }
    },
    [addStickyAt, addTextAt, commitEditing, handleImageFile, history, onGestureStart, onToolChange, readOnly, spaceDown, worldOf],
  );

  /* ---------------- pointer move ---------------- */
  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const [wx, wy] = worldOf(e.clientX, e.clientY);
      const vp = viewportRef.current;
      const inter = interactionRef.current;

      if (!inter) {
        setCursorWorld([wx, wy]);
        if (toolRef.current === 'select' && !readOnly) {
          const handleHit = hitHandle(wx, wy);
          let cursor = 'default';
          if (handleHit?.kind === 'resize') cursor = handleCursor(handleHit.handle);
          else if (handleHit?.kind === 'rotate') cursor = 'grab';
          else {
            const hit = hitTestElements(elementsRef.current, wx, wy, vp.zoom);
            if (hit) cursor = 'move';
          }
          setHoverId(hitTestElements(elementsRef.current, wx, wy, vp.zoom)?.id ?? null);
          if (canvasRef.current) canvasRef.current.style.cursor = cursor;
        } else if (canvasRef.current) {
          canvasRef.current.style.cursor = toolRef.current === 'hand' || spaceDown ? 'grab' : DRAW_TOOLS.includes(toolRef.current) ? 'crosshair' : toolRef.current === 'text' || toolRef.current === 'sticky' ? 'text' : toolRef.current === 'eraser' ? 'cell' : 'default';
        }
        return;
      }

      switch (inter.kind) {
        case 'pan': {
          const dx = e.clientX - inter.startScreen[0];
          const dy = e.clientY - inter.startScreen[1];
          setViewport({ ...inter.startViewport, x: inter.startViewport.x + dx, y: inter.startViewport.y + dy });
          break;
        }
        case 'draw': {
          if (inter.tool === 'draw') {
            const last = inter.points[inter.points.length - 1];
            const dist = Math.hypot(wx - last[0], wy - last[1]);
            if (dist * vp.zoom >= 1.6) {
              const next = { ...inter, current: [wx, wy] as [number, number], points: [...inter.points, [wx, wy] as [number, number]] };
              interactionRef.current = next;
              setInteraction(next);
            }
          } else {
            const next = { ...inter, current: [wx, wy] as [number, number] };
            interactionRef.current = next;
            setInteraction(next);
          }
          break;
        }
        case 'move': {
          const dx = wx - inter.start[0];
          const dy = wy - inter.start[1];
          if (!inter.moved && Math.hypot(dx, dy) * vp.zoom < 3) break;
          if (!inter.moved) {
            inter.moved = true;
          }
          history.update((prev) =>
            prev.map((el) => {
              const original = inter.originals.get(el.id);
              if (!original) return el;
              return { ...original, x: original.x + dx, y: original.y + dy };
            }),
          );
          break;
        }
        case 'resize': {
          history.update((prev) => {
            if (inter.ids.length === 1) {
              const next = resizeElement(inter.original, inter.handle, [wx, wy], {
                keepAspect: e.shiftKey,
                fromCenter: e.altKey,
              });
              return prev.map((el) => (el.id === next.id ? next : el));
            }
            const resized = resizeSelection(inter.originals, inter.originalBox, inter.handle, [wx, wy], e.altKey);
            const map = new Map(resized.map((el) => [el.id, el]));
            return prev.map((el) => map.get(el.id) ?? el);
          });
          break;
        }
        case 'rotate': {
          const angle = Math.atan2(wy - inter.cy, wx - inter.cx) - inter.startAngle;
          const snapped = e.shiftKey ? Math.round(angle / (Math.PI / 12)) * (Math.PI / 12) : angle;
          history.update((prev) => prev.map((el) => (el.id === inter.original.id ? { ...inter.original, angle: snapped } : el)));
          break;
        }
        case 'marquee': {
          const next = { ...inter, current: [wx, wy] as [number, number] };
          interactionRef.current = next;
          setInteraction(next);
          break;
        }
        case 'lasso': {
          const last = inter.points[inter.points.length - 1];
          if (Math.hypot(wx - last[0], wy - last[1]) * vp.zoom > 3) {
            const next = { ...inter, points: [...inter.points, [wx, wy] as [number, number]] };
            interactionRef.current = next;
            setInteraction(next);
          }
          break;
        }
        case 'erase': {
          const last = inter.last;
          const sweep: [number, number] = last ?? [wx, wy];
          let removed = false;
          history.update((prev) =>
            prev.filter((el) => {
              if (hitTestElement(el, wx, wy, vp.zoom)) {
                removed = true;
                return false;
              }
              if (last && Math.hypot(wx - last[0], wy - last[1]) > 4 / vp.zoom) {
                // Sample between previous and current to avoid skipping thin elements.
                for (let t = 0.25; t <= 1; t += 0.25) {
                  const px = last[0] + (wx - last[0]) * t;
                  const py = last[1] + (wy - last[1]) * t;
                  if (hitTestElement(el, px, py, vp.zoom)) {
                    removed = true;
                    return false;
                  }
                }
              }
              return true;
            }),
          );
          if (removed) {
            history.setSelection((prev) => prev.filter((id) => elementsRef.current.some((el) => el.id === id)));
          }
          inter.last = [wx, wy];
          break;
        }
        case 'connect': {
          const target = hitTestElements(elementsRef.current, wx, wy, vp.zoom);
          const next = { ...inter, current: [wx, wy] as [number, number], targetId: target && target.id !== inter.fromId ? target.id : null };
          interactionRef.current = next;
          setInteraction(next);
          setHoverId(next.targetId);
          break;
        }
      }
      setCursorWorld([wx, wy]);
    },
    [history, readOnly, spaceDown, worldOf],
  );

  /* ---------------- pointer up ---------------- */
  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const inter = interactionRef.current;
      interactionRef.current = null;
      setInteraction(null);
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      if (!inter) return;
      const [wx, wy] = worldOf(e.clientX, e.clientY);
      const vp = viewportRef.current;
      const finalDraw = inter.kind === 'draw'
        ? inter.tool === 'draw'
          ? (() => {
              const last = inter.points[inter.points.length - 1];
              return !last || Math.hypot(wx - last[0], wy - last[1]) * vp.zoom >= 1.6
                ? { ...inter, current: [wx, wy] as [number, number], points: [...inter.points, [wx, wy] as [number, number]] }
                : inter;
            })()
          : { ...inter, current: [wx, wy] as [number, number] }
        : null;

      switch (inter.kind) {
        case 'pan':
          break;
        case 'draw': {
          const drawState = finalDraw ?? inter;
          const draft = buildDraft(drawState);
          if (!draft || !draft.length) break;
          const toolUsed = inter.tool;
          let created: Element | null = null;
          if (toolUsed === 'draw') {
            const pts = drawState.points;
            if (pts.length < 2) break;
            const xs = pts.map((p) => p[0]);
            const ys = pts.map((p) => p[1]);
            const minX = Math.min(...xs);
            const minY = Math.min(...ys);
            const w = Math.max(...xs) - minX;
            const h = Math.max(...ys) - minY;
            created = {
              id: `draw-${nextSeed()}`,
              type: 'freedraw',
              x: minX,
              y: minY,
              width: w,
              height: h,
              rawWidth: w,
              rawHeight: h,
              angle: 0,
              stroke: styleRef.current.stroke,
              strokeWidth: styleRef.current.strokeWidth,
              strokeStyle: 'solid',
              fill: null,
              fillStyle: styleRef.current.fillStyle,
              opacity: styleRef.current.opacity,
              seed: nextSeed(),
              points: pts.map(([px, py]) => [px - minX, py - minY, 0.5] as [number, number, number]),
              simulatePressure: e.pointerType === 'pen',
            };
          } else {
            const d = draft[0];
            const b = localBounds(d);
            if (toolUsed === 'frame') {
              const frameName = `Frame ${history.elements.filter((x) => x.type === 'frame').length + 1}`;
              if (b.width < 24 || b.height < 24) {
                // A plain click creates a default-sized frame.
                created = { ...(d as FrameEl), id: `frame-${nextSeed()}`, name: frameName, x: inter.start[0] - 200, y: inter.start[1] - 140, width: 400, height: 280, seed: nextSeed() };
              } else {
                created = { ...(d as FrameEl), id: `frame-${nextSeed()}`, name: frameName, seed: nextSeed() };
              }
            } else if (toolUsed === 'arrow' || toolUsed === 'line') {
              if (Math.hypot(b.width, b.height) * vp.zoom < 5) {
                created = {
                  ...(d as LineEl),
                  id: `${toolUsed}-${nextSeed()}`,
                  x: inter.start[0],
                  y: inter.start[1],
                  width: 160,
                  height: 0,
                  points: [
                    [0, 0],
                    [160, 0],
                  ],
                  seed: nextSeed(),
                } as Element;
              } else {
                created = { ...d, id: `${toolUsed}-${nextSeed()}`, seed: nextSeed() };
              }
            } else {
              if (b.width * vp.zoom < 5 && b.height * vp.zoom < 5) {
                // Click without drag: create a default-sized shape.
                const def = toolUsed === 'rect' ? 180 : 160;
                created = {
                  ...d,
                  id: `${toolUsed}-${nextSeed()}`,
                  x: inter.start[0] - def / 2,
                  y: inter.start[1] - def / 2,
                  width: def,
                  height: toolUsed === 'rect' ? 120 : def,
                  seed: nextSeed(),
                } as Element;
              } else {
                created = { ...d, id: `${toolUsed}-${nextSeed()}`, seed: nextSeed() };
              }
            }
          }
          if (created) {
            const el = created;
            history.commit((prev) => [...prev, el], { selection: [el.id] });
            onToolChange('select');
          }
          break;
        }
        case 'move': {
          if (inter.moved) {
            history.transactionCommit();
            onGestureEnd?.();
          } else {
            history.transactionCancel();
            onGestureEnd?.();
          }
          break;
        }
        case 'resize':
        case 'rotate': {
          history.transactionCommit();
          onGestureEnd?.();
          break;
        }
        case 'marquee': {
          const box = normalizeBox(inter.start[0], inter.start[1], wx, wy);
          const hits = elementsInRect(elementsRef.current, box).map((el) => el.id);
          if (hits.length > 0) {
            history.setSelection((prev) => (inter.additive ? Array.from(new Set([...prev, ...hits])) : hits));
          }
          onGestureEnd?.();
          break;
        }
        case 'lasso': {
          if (inter.points.length > 2) {
            const hits = elementsInPolygon(elementsRef.current, inter.points).map((el) => el.id);
            if (hits.length > 0) history.setSelection(hits);
          }
          onGestureEnd?.();
          break;
        }
        case 'erase': {
          history.transactionCommit();
          break;
        }
        case 'connect': {
          if (inter.fromId) {
            const from = elementsRef.current.find((x) => x.id === inter.fromId);
            if (from) {
              const fromBox = localBounds(from);
              const fc: [number, number] = [fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2];
              let target = inter.targetId ? elementsRef.current.find((x) => x.id === inter.targetId) : null;
              const endPoint: [number, number] = target
                ? (() => {
                    const b = localBounds(target!);
                    return [b.x + b.width / 2, b.y + b.height / 2];
                  })()
                : [wx, wy];
              // Clip endpoints to the shape boundaries for a clean connector.
              const start = clipToEdge(from, fc, endPoint);
              const end = target ? clipToEdge(target, endPoint, fc) : endPoint;
              const minX = Math.min(start[0], end[0]);
              const minY = Math.min(start[1], end[1]);
              const arrowEl: Element = {
                id: `arrow-${nextSeed()}`,
                type: 'arrow',
                x: minX,
                y: minY,
                width: Math.abs(end[0] - start[0]),
                height: Math.abs(end[1] - start[1]),
                angle: 0,
                stroke: styleRef.current.stroke,
                strokeWidth: styleRef.current.strokeWidth,
                strokeStyle: styleRef.current.strokeStyle,
                fill: null,
                fillStyle: styleRef.current.fillStyle,
                opacity: styleRef.current.opacity,
                seed: nextSeed(),
                points: [
                  [start[0] - minX, start[1] - minY],
                  [end[0] - minX, end[1] - minY],
                ],
                sketch: true,
                startArrow: 'none',
                endArrow: 'arrow',
              };
              history.commit((prev) => [...prev, arrowEl], { selection: [arrowEl.id] });
            }
          }
          setHoverId(null);
          break;
        }
      }
      setCursorWorld([wx, wy]);
    },
    [buildDraft, history, onGestureEnd, onToolChange, worldOf],
  );

  /* ---------------- double click: edit text / sticky ---------------- */
  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (readOnly) return;
      const [wx, wy] = worldOf(e.clientX, e.clientY);
      const hit = hitTestElements(elementsRef.current, wx, wy, viewportRef.current.zoom);
      if (!hit) return;
      if (hit.type === 'text') {
        history.setSelection([hit.id]);
        beginEditing(hit, false);
      } else if (hit.type === 'sticky') {
        history.setSelection([hit.id]);
        setEditingId(hit.id);
        editingRef.current = { id: hit.id, isNew: false };
        setEditingValue(hit.text);
        const screen = worldToScreen(viewportRef.current, hit.x, hit.y);
        editStartRef.current = { x: screen[0], y: screen[1], width: hit.width, height: hit.height };
        requestAnimationFrame(() => {
          const ta = editTextareaRef.current;
          if (ta) {
            ta.focus();
            ta.select();
          }
        });
      } else if (hit.type === 'frame') {
        const name = window.prompt('Frame name', hit.name);
        if (name !== null && name.trim()) {
          history.commit((prev) => prev.map((el) => (el.id === hit.id && el.type === 'frame' ? { ...el, name: name.trim().slice(0, 40) } : el)));
        }
      }
    },
    [beginEditing, history, readOnly, worldOf],
  );

  /* ---------------- wheel zoom / pan ---------------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const vp = viewportRef.current;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0022);
        const nextZoom = Math.max(0.05, Math.min(8, vp.zoom * factor));
        const wx = (sx - vp.x) / vp.zoom;
        const wy = (sy - vp.y) / vp.zoom;
        setViewport({ zoom: nextZoom, x: sx - wx * nextZoom, y: sy - wy * nextZoom });
      } else if (e.shiftKey) {
        setViewport({ ...vp, x: vp.x - e.deltaY - e.deltaX });
      } else {
        setViewport({ ...vp, x: vp.x - e.deltaX, y: vp.y - e.deltaY });
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  /* ---------------- drop files ---------------- */
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.length) return;
      const [wx, wy] = worldOf(e.clientX, e.clientY);
      for (const file of files) {
        if (file.type.startsWith('image/')) handleImageFile(file, [wx, wy]);
      }
    };
    el.addEventListener('dragover', onDragOver);
    el.addEventListener('drop', onDrop);
    return () => {
      el.removeEventListener('dragover', onDragOver);
      el.removeEventListener('drop', onDrop);
    };
  }, [handleImageFile, worldOf]);

  /* ---------------- space to pan ---------------- */
  useEffect(() => {
    const isEditable = () => isTypingTarget(document.activeElement);
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable()) return;
      if (e.code === 'Space' && !spaceDown) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false);
    };
    const onBlur = () => setSpaceDown(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [spaceDown]);

  /* ---------------- board API ---------------- */
  const zoomAt = useCallback((nextZoom: number, center?: [number, number]) => {
    const vp = viewportRef.current;
    const c = center ?? [size.width / 2, size.height / 2];
    const zoom = Math.max(0.05, Math.min(8, nextZoom));
    const wx = (c[0] - vp.x) / vp.zoom;
    const wy = (c[1] - vp.y) / vp.zoom;
    setViewport({ zoom, x: c[0] - wx * zoom, y: c[1] - wy * zoom });
  }, [size.height, size.width]);

  const api: BoardApi = useMemo(
    () => ({
      getElements: () => elementsRef.current,
      getSelected: () => selectedRef.current,
      setElements: (els, opts) => {
        if (opts?.history === false) history.update(els);
        else history.commit(() => els, { selection: opts?.selection });
        if (opts?.selection) history.setSelection(opts.selection);
      },
      selectAll: () => history.setSelection(elementsRef.current.map((e) => e.id)),
      clearSelection: () => history.setSelection([]),
      zoomBy: (delta) => zoomAt(viewportRef.current.zoom * delta),
      setZoom: (zoom) => zoomAt(zoom),
      resetZoom: () => zoomAt(1),
      fitToContent: () => {
        const els = elementsRef.current;
        if (!els.length) {
          setViewport({ x: size.width / 2, y: size.height / 2, zoom: 1 });
          return;
        }
        const box = aabbOfElements(els.filter((e) => e.type !== 'frame')) ?? aabbOfElements(els);
        if (!box) return;
        const padding = 96;
        const zoom = Math.max(0.05, Math.min(2, Math.min((size.width - padding * 2) / box.width, (size.height - padding * 2) / box.height)));
        setViewport({
          zoom,
          x: size.width / 2 - (box.x + box.width / 2) * zoom,
          y: size.height / 2 - (box.y + box.height / 2) * zoom,
        });
      },
      undo: () => history.undo(),
      redo: () => history.redo(),
      deleteSelection: () => {
        const sel = new Set(selectedRef.current);
        if (!sel.size) return;
        history.commit((prev) => prev.filter((el) => !sel.has(el.id)), { selection: [] });
      },
      duplicateSelection: () => {
        const sel = new Set(selectedRef.current);
        if (!sel.size) return;
        const copies: Element[] = [];
        const newIds: string[] = [];
        for (const el of elementsRef.current) {
          if (!sel.has(el.id)) continue;
          const copy = { ...el, id: `${el.type}-${nextSeed()}`, seed: nextSeed(), x: el.x + 24, y: el.y + 24 } as Element;
          copies.push(copy);
          newIds.push(copy.id);
        }
        history.commit((prev) => [...prev, ...copies], { selection: newIds });
      },
      copySelection: () => {
        const sel = new Set(selectedRef.current);
        clipboardRef.current = elementsRef.current.filter((el) => sel.has(el.id));
        pasteCountRef.current = 0;
        toast.info(`Copied ${clipboardRef.current.length} element${clipboardRef.current.length === 1 ? '' : 's'}`);
      },
      paste: async () => {
        let items = clipboardRef.current;
        if (!items.length) {
          // Try reading an image from the system clipboard.
          try {
            const clip = await navigator.clipboard.read?.();
            const imageItem = clip?.find((it) => it.types.some((t) => t.startsWith('image/')));
            if (imageItem) {
              const type = imageItem.types.find((t) => t.startsWith('image/'))!;
              const blob = await imageItem.getType(type);
              handleImageFile(new File([blob], 'pasted-image.png', { type }));
              return;
            }
          } catch {
            /* clipboard may be blocked */
          }
          return;
        }
        pasteCountRef.current += 1;
        const offset = 24 * pasteCountRef.current;
        const copies = items.map((el) => ({ ...el, id: `${el.type}-${nextSeed()}`, seed: nextSeed(), x: el.x + offset, y: el.y + offset }) as Element);
        history.commit((prev) => [...prev, ...copies], { selection: copies.map((c) => c.id) });
      },
      bringToFront: () => {
        const sel = new Set(selectedRef.current);
        if (!sel.size) return;
        history.commit((prev) => [...prev.filter((el) => !sel.has(el.id)), ...prev.filter((el) => sel.has(el.id))]);
      },
      sendToBack: () => {
        const sel = new Set(selectedRef.current);
        if (!sel.size) return;
        history.commit((prev) => [...prev.filter((el) => sel.has(el.id)), ...prev.filter((el) => !sel.has(el.id))]);
      },
      toggleLockSelection: () => {
        // Lock is represented via opacity=1 + a flag is not modeled; keep no-op for now.
      },
      nudgeSelection: (dx, dy) => {
        const sel = new Set(selectedRef.current);
        if (!sel.size) return;
        history.commitIfChanged((prev) => prev.map((el) => (sel.has(el.id) ? { ...el, x: el.x + dx, y: el.y + dy } : el)));
      },
      commitStyle: (patch) => {
        const selectedIds = new Set(selectedRef.current);
        if (!selectedIds.size) return;
        history.commit((prev) => prev.map((el) => {
          if (!selectedIds.has(el.id)) return el;
          const next: Record<string, unknown> = { ...el };
          for (const [key, value] of Object.entries(patch)) {
            if (key === 'stickyColor' && el.type === 'sticky') next.color = value;
            else if (key === 'fill' && ['rect', 'diamond', 'ellipse'].includes(el.type)) next.fill = value;
            else if (key === 'fillStyle' && ['rect', 'diamond', 'ellipse'].includes(el.type)) next.fillStyle = value;
            else if (key === 'roundness' && el.type === 'rect') next.roundness = value;
            else if (key === 'startArrow' && (el.type === 'line' || el.type === 'arrow')) next.startArrow = value;
            else if (key === 'endArrow' && (el.type === 'line' || el.type === 'arrow')) next.endArrow = value;
            else if (['stroke', 'strokeWidth', 'strokeStyle', 'opacity'].includes(key) && el.type !== 'sticky' && el.type !== 'image') next[key] = value;
            else if (['fontSize', 'fontFamily'].includes(key) && (el.type === 'text' || el.type === 'sticky')) next[key] = value;
          }
          return next as Element;
        }));
      },
      startTextEditing: (el) => beginEditing(el, false),
      addImageAtCenter: importImage,
      getViewport: () => viewportRef.current,
      getCanvasSize: () => size,
      clearBoard: () => history.commit(() => [], { selection: [] }),
      applyTheme: () => undefined,
      canUndo: () => history.canUndo,
      canRedo: () => history.canRedo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [beginEditing, handleImageFile, history, importImage, size.height, size.width, toast, zoomAt],
  );

  useEffect(() => {
    if (apiRef) apiRef.current = api;
  }, [api, apiRef]);

  /* ---------------- style changes applied to selection ---------------- */
  const prevStyleRef = useRef(style);
  useEffect(() => {
    const prev = prevStyleRef.current;
    if (prev === style) return;
    prevStyleRef.current = style;
    const sel = new Set(selectedRef.current);
    if (!sel.size || readOnly) return;
    const keys: (keyof StyleState)[] = ['stroke', 'fill', 'fillStyle', 'strokeWidth', 'strokeStyle', 'opacity', 'fontSize', 'fontFamily', 'stickyColor', 'startArrow', 'endArrow', 'roundness'];
    const changed = keys.filter((k) => prev[k] !== style[k]);
    if (!changed.length) return;
    history.commitIfChanged((els) =>
      els.map((el) => {
        if (!sel.has(el.id)) return el;
        let next: Element = el;
        for (const key of changed) {
          if (key === 'stickyColor' && next.type === 'sticky') {
            const def = STICKY_COLORS.find((c) => c.color === style.stickyColor);
            next = { ...next, color: style.stickyColor, stroke: def?.ink ?? next.stroke };
          } else if (key === 'fontSize' && (next.type === 'text' || next.type === 'sticky')) {
            next = { ...next, fontSize: style.fontSize };
          } else if (key === 'fontFamily' && (next.type === 'text' || next.type === 'sticky')) {
            next = { ...next, fontFamily: style.fontFamily };
          } else if (key === 'stroke' && next.type !== 'sticky') {
            next = { ...next, stroke: style.stroke } as Element;
          } else if (key === 'fill' && next.type !== 'freedraw' && next.type !== 'image' && next.type !== 'sticky') {
            next = { ...next, fill: style.fill } as Element;
          } else if (key === 'fillStyle' && next.type !== 'freedraw' && next.type !== 'image' && next.type !== 'text' && next.type !== 'sticky') {
            next = { ...next, fillStyle: style.fillStyle } as Element;
          } else if (key === 'strokeWidth' && next.type !== 'sticky' && next.type !== 'image') {
            next = { ...next, strokeWidth: style.strokeWidth } as Element;
          } else if (key === 'strokeStyle' && next.type !== 'sticky' && next.type !== 'freedraw' && next.type !== 'image') {
            next = { ...next, strokeStyle: style.strokeStyle } as Element;
          } else if (key === 'opacity') {
            next = { ...next, opacity: style.opacity } as Element;
          } else if (key === 'startArrow' && (next.type === 'line' || next.type === 'arrow')) {
            next = { ...next, startArrow: style.startArrow };
          } else if (key === 'endArrow' && (next.type === 'line' || next.type === 'arrow')) {
            next = { ...next, endArrow: style.endArrow };
          } else if (key === 'roundness' && next.type === 'rect') {
            next = { ...next, roundness: style.roundness };
          }
        }
        return next;
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [style]);

  /* ---------------- render ---------------- */
  const zoomPercent = Math.round(viewport.zoom * 100);
  const editingEl = editingId ? history.elements.find((e) => e.id === editingId) : null;
  const editWorld = editingEl ? worldToScreen(viewport, editingEl.x, editingEl.y) : null;

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden" style={{ touchAction: 'none' }}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        style={{ width: size.width || '100%', height: size.height || '100%', touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* Editing overlay */}
      {editingEl && editWorld && (editingEl.type === 'text' || editingEl.type === 'sticky') ? (
        <div
          className="absolute z-20"
          style={{
            left: editWorld[0],
            top: editWorld[1],
            width: Math.max(40, editingEl.width * viewport.zoom),
            height: Math.max(24, editingEl.height * viewport.zoom),
          }}
        >
          <textarea
            ref={editTextareaRef}
            value={editingValue}
            onChange={(e) => setEditingValue(e.target.value)}
            onBlur={commitEditing}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                if (editingRef.current?.isNew) {
                  const id = editingRef.current.id;
                  editingRef.current = null;
                  setEditingId(null);
                  history.undo();
                  void id;
                } else {
                  commitEditing();
                }
              }
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                commitEditing();
              }
            }}
            spellCheck={false}
            className="h-full w-full resize-none overflow-hidden rounded-md border-0 bg-transparent p-0 outline-none"
            style={{
              color: editingEl.type === 'sticky' ? STICKY_COLORS.find((c) => c.color === editingEl.color)?.ink ?? '#1f1b16' : editingEl.stroke,
              fontFamily: fontFamilyCss(editingEl.fontFamily),
              fontSize: `${editingEl.fontSize * viewport.zoom}px`,
              lineHeight: editingEl.type === 'sticky' ? 1.22 : editingEl.lineHeight,
              fontWeight: editingEl.type === 'text' && editingEl.bold ? 700 : 400,
              fontStyle: editingEl.type === 'text' && editingEl.italic ? 'italic' : 'normal',
              textAlign: editingEl.textAlign === 'center' ? 'center' : editingEl.textAlign === 'right' ? 'right' : 'left',
              padding: editingEl.type === 'sticky' ? `${Math.max(10, Math.min(18, editingEl.width * 0.09)) * viewport.zoom}px` : 0,
              caretColor: selectionColor,
            }}
          />
        </div>
      ) : null}

      {/* Empty state for brand new blank boards */}
      {history.elements.length === 0 && !editingId && !readOnly ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="max-w-md text-center opacity-70">
            <p className="font-serif text-[28px] italic leading-tight text-ink">Start sketching</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
              Pick a tool on the left, drop a sticky on the board, or drag an image in. Everything is saved automatically.
            </p>
          </div>
        </div>
      ) : null}

      {/* Cursor coordinates pill */}
      {cursorWorld ? (
        <div className="pointer-events-none absolute bottom-3 left-1/2 hidden -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-panel/80 px-3 py-1 font-mono text-[10.5px] text-muted shadow-soft backdrop-blur md:flex">
          <span className="inline-flex items-center gap-1 text-accent-deep"><TextCursorInput size={11} /> {Math.round(cursorWorld[0])}, {Math.round(cursorWorld[1])}</span>
          <span className="text-line-strong">|</span>
          <span>{zoomPercent}%</span>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

function drawElementOutline(ctx: Ctx2D, el: Element, zoom: number) {
  const b = localBounds(el);
  ctx.save();
  if (el.angle) {
    const { cx, cy } = elementCenter(el);
    ctx.translate(cx, cy);
    ctx.rotate(el.angle);
    ctx.translate(-cx, -cy);
  }
  ctx.setLineDash([]);
  ctx.lineWidth = 1 / zoom;
  if (el.type === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, Math.max(1, b.width / 2), Math.max(1, b.height / 2), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (el.type === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(b.x + b.width / 2, b.y);
    ctx.lineTo(b.x + b.width, b.y + b.height / 2);
    ctx.lineTo(b.x + b.width / 2, b.y + b.height);
    ctx.lineTo(b.x, b.y + b.height / 2);
    ctx.closePath();
    ctx.stroke();
  } else if (el.type === 'line' || el.type === 'arrow') {
    ctx.beginPath();
    el.points.forEach(([px, py], i) => {
      const x = el.x + px;
      const y = el.y + py;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineWidth = Math.max(ctx.lineWidth, el.strokeWidth + 6 / zoom);
    ctx.stroke();
  } else {
    ctx.strokeRect(b.x - 2 / zoom, b.y - 2 / zoom, b.width + 4 / zoom, b.height + 4 / zoom);
  }
  ctx.restore();
}

function handleCursor(handle: Handle): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    default:
      return 'ew-resize';
  }
}

function fontFamilyCss(family: TextEl['fontFamily']): string {
  switch (family) {
    case 'hand':
      return '"Caveat Variable", "Caveat", "Segoe Print", cursive';
    case 'serif':
      return '"Instrument Serif", Georgia, serif';
    case 'mono':
      return '"JetBrains Mono Variable", ui-monospace, monospace';
    default:
      return '"Inter Variable", ui-sans-serif, system-ui, sans-serif';
  }
}

/** Finds the point where the ray center→toward exits the shape's bounding box. */
function clipToEdge(el: Element, center: [number, number], toward: [number, number]): [number, number] {
  const b = localBounds(el);
  const dx = toward[0] - center[0];
  const dy = toward[1] - center[1];
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return center;
  const halfW = Math.max(1, b.width / 2);
  const halfH = Math.max(1, b.height / 2);
  const tx = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);
  return [center[0] + dx * t, center[1] + dy * t];
}

void GRID_NONE;
void pointInPolygon;
void rotatePoint;
void scaleElement;
void fontForText;
void arrowheadPath;
void STROKE_SWATCHES;
