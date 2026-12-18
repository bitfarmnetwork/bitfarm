'use client';

import {
  Circle,
  Diamond,
  Eraser,
  Hand,
  Image as ImageIcon,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Square,
  StickyNote,
  Type,
  Frame,
  type LucideIcon,
} from 'lucide-react';

export type Tool =
  | 'select'
  | 'hand'
  | 'rect'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'draw'
  | 'text'
  | 'sticky'
  | 'image'
  | 'eraser'
  | 'frame';

export type ToolDef = {
  id: Tool;
  label: string;
  icon: LucideIcon;
  shortcut: string;
  hint: string;
  group: number;
};

export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Selection', icon: MousePointer2, shortcut: 'V', hint: 'Select, move, resize and rotate', group: 0 },
  { id: 'hand', label: 'Pan', icon: Hand, shortcut: 'H', hint: 'Drag to pan the canvas', group: 0 },
  { id: 'rect', label: 'Rectangle', icon: Square, shortcut: 'R', hint: 'Drag to draw a rectangle · Shift for square', group: 1 },
  { id: 'diamond', label: 'Diamond', icon: Diamond, shortcut: 'D', hint: 'Drag to draw a diamond', group: 1 },
  { id: 'ellipse', label: 'Ellipse', icon: Circle, shortcut: 'O', hint: 'Drag to draw an ellipse · Shift for circle', group: 1 },
  { id: 'arrow', label: 'Arrow', icon: MoveUpRight, shortcut: 'A', hint: 'Drag to draw an arrow · Shift to snap angle', group: 2 },
  { id: 'line', label: 'Line', icon: Minus, shortcut: 'L', hint: 'Drag to draw a line · Shift to snap angle', group: 2 },
  { id: 'draw', label: 'Draw', icon: Pencil, shortcut: 'P', hint: 'Draw freehand · works with mouse, pen and touch', group: 2 },
  { id: 'text', label: 'Text', icon: Type, shortcut: 'T', hint: 'Click anywhere to add text', group: 3 },
  { id: 'sticky', label: 'Sticky note', icon: StickyNote, shortcut: 'S', hint: 'Click to drop a sticky note', group: 3 },
  { id: 'frame', label: 'Frame', icon: Frame, shortcut: 'F', hint: 'Drag to outline a section', group: 3 },
  { id: 'image', label: 'Image', icon: ImageIcon, shortcut: 'I', hint: 'Insert an image · or just drop a file', group: 4 },
  { id: 'eraser', label: 'Eraser', icon: Eraser, shortcut: 'E', hint: 'Click or drag over elements to erase them', group: 5 },
];

export const TOOL_BY_ID: Record<Tool, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.id, t])) as Record<Tool, ToolDef>;

export const SHORTCUT_TO_TOOL: Record<string, Tool> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  d: 'diamond',
  o: 'ellipse',
  a: 'arrow',
  l: 'line',
  p: 'draw',
  t: 'text',
  s: 'sticky',
  f: 'frame',
  i: 'image',
  e: 'eraser',
};

/** Tools that create a new element by dragging on the canvas. */
export const DRAW_TOOLS: Tool[] = ['rect', 'diamond', 'ellipse', 'arrow', 'line', 'draw', 'frame'];
