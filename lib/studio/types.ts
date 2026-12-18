export type StrokePoint = [number, number, number]; // x, y, pressure

export type ArrowHead = 'none' | 'arrow' | 'triangle' | 'bar';

export type ElementType =
  | 'rect'
  | 'diamond'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'freedraw'
  | 'text'
  | 'sticky'
  | 'image'
  | 'frame';

export type FillStyle = 'hachure' | 'solid' | 'cross-hatch' | 'dots' | 'zigzag';

export type BaseElement = {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  stroke: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  fill: string | null;
  fillStyle: FillStyle;
  opacity: number;
  seed: number;
  /** When true, the shape stretches with its anchor (line/arrow) instead of resizing as a box. */
  flipX?: boolean;
  flipY?: boolean;
};

/** @deprecated kept for type-only imports elsewhere */
export type Mirror = 'x' | 'y';

export type RectEl = BaseElement & { type: 'rect'; sketch: boolean; roundness: 'sharp' | 'round' | 'pill' };
export type DiamondEl = BaseElement & { type: 'diamond'; sketch: boolean };
export type EllipseEl = BaseElement & { type: 'ellipse'; sketch: boolean };
export type LineEl = BaseElement & {
  type: 'line' | 'arrow';
  points: [number, number][]; // local coords relative to x/y
  sketch: boolean;
  startArrow: ArrowHead;
  endArrow: ArrowHead;
};
export type ArrowEl = LineEl;
export type FreeDrawEl = BaseElement & {
  type: 'freedraw';
  points: StrokePoint[];
  simulatePressure: boolean;
  /** Bounding box of the raw points (before stroke-width padding). */
  rawWidth: number;
  rawHeight: number;
};
export type TextEl = BaseElement & {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: 'hand' | 'sans' | 'serif' | 'mono';
  textAlign: 'left' | 'center' | 'right';
  bold: boolean;
  italic: boolean;
  lineHeight: number;
};
export type StickyEl = BaseElement & {
  type: 'sticky';
  text: string;
  fontSize: number;
  fontFamily: 'hand' | 'sans' | 'serif' | 'mono';
  textAlign: 'left' | 'center';
  color: string; // paper color
};
export type ImageEl = BaseElement & {
  type: 'image';
  src: string;
  name?: string;
  mime?: string;
};
export type FrameEl = BaseElement & {
  type: 'frame';
  name: string;
};

export type Element =
  | RectEl
  | DiamondEl
  | EllipseEl
  | LineEl
  | ArrowEl
  | FreeDrawEl
  | TextEl
  | StickyEl
  | ImageEl
  | FrameEl;

export type Viewport = { x: number; y: number; zoom: number };

export type SceneFile = {
  type: 'bitfarm-scene';
  version: 1;
  title: string;
  viewport: Viewport;
  background: string;
  elements: Element[];
};
