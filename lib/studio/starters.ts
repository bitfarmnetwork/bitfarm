import type { Element, SceneFile } from './types';

type Starter = {
  id: string;
  name: string;
  description: string;
  accent: string;
  build: (center: [number, number]) => SceneFile;
};

function base(id: string): Pick<Element, 'angle' | 'opacity' | 'strokeStyle' | 'fillStyle' | 'seed'> {
  return {
    angle: 0,
    opacity: 1,
    strokeStyle: 'solid',
    fillStyle: 'hachure',
    seed: Math.floor(Math.random() * 1_000_000) + 1,
  };
}

const INK = '#1f1b16';
const SOFT = '#4d463d';
const ACCENT = '#d97757';

const STICKY_STYLES: Record<string, { color: string; ink: string }> = {
  butter: { color: '#f9e6a6', ink: '#3d3418' },
  peach: { color: '#fbd9c8', ink: '#44261a' },
  rose: { color: '#f8cfd6', ink: '#471c25' },
  sage: { color: '#d3e4cf', ink: '#1f3520' },
  sky: { color: '#cfe0f4', ink: '#182c44' },
  lilac: { color: '#e0d4f2', ink: '#2c2145' },
};

function sticky(id: string, x: number, y: number, text: string, tone: keyof typeof STICKY_STYLES, angle = 0, size = 220): Element {
  const t = STICKY_STYLES[tone];
  return {
    ...base(id),
    id,
    type: 'sticky',
    x,
    y,
    width: size,
    height: size,
    stroke: t.ink,
    strokeWidth: 2,
    fill: null,
    text,
    fontSize: 27,
    fontFamily: 'hand',
    textAlign: 'left',
    color: t.color,
    angle,
  };
}

function heading(id: string, x: number, y: number, text: string, size = 54): Element {
  return {
    ...base(id),
    id,
    type: 'text',
    x,
    y,
    width: 640,
    height: size * 1.15,
    stroke: INK,
    strokeWidth: 2,
    fill: null,
    text,
    fontSize: size,
    fontFamily: 'serif',
    textAlign: 'left',
    bold: false,
    italic: true,
    lineHeight: 1.1,
  };
}

function label(id: string, x: number, y: number, text: string, size = 22, color = SOFT): Element {
  return {
    ...base(id),
    id,
    type: 'text',
    x,
    y,
    width: 420,
    height: size * 1.3,
    stroke: color,
    strokeWidth: 2,
    fill: null,
    text,
    fontSize: size,
    fontFamily: 'hand',
    textAlign: 'left',
    bold: false,
    italic: false,
    lineHeight: 1.25,
  };
}

function box(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: Partial<{
    stroke: string;
    fill: string | null;
    fillStyle: Element['fillStyle'];
    strokeWidth: number;
    roundness: 'sharp' | 'round' | 'pill';
    strokeStyle: Element['strokeStyle'];
    angle: number;
  }> = {},
): Element {
  return {
    ...base(id),
    id,
    type: 'rect',
    x,
    y,
    width: w,
    height: h,
    stroke: opts.stroke ?? INK,
    strokeWidth: opts.strokeWidth ?? 2.2,
    fill: opts.fill ?? null,
    fillStyle: opts.fillStyle ?? 'hachure',
    sketch: true,
    roundness: opts.roundness ?? 'round',
    strokeStyle: opts.strokeStyle ?? 'solid',
    angle: opts.angle ?? 0,
  };
}

function diamond(id: string, x: number, y: number, w: number, h: number, fill: string | null, stroke = INK): Element {
  return {
    ...base(id),
    id,
    type: 'diamond',
    x,
    y,
    width: w,
    height: h,
    stroke,
    strokeWidth: 2.2,
    fill,
    fillStyle: 'hachure',
    sketch: true,
  };
}

function ellipse(id: string, x: number, y: number, w: number, h: number, fill: string | null, stroke = INK, fillStyle: Element['fillStyle'] = 'hachure'): Element {
  return {
    ...base(id),
    id,
    type: 'ellipse',
    x,
    y,
    width: w,
    height: h,
    stroke,
    strokeWidth: 2.2,
    fill,
    fillStyle,
    sketch: true,
  };
}

function arrow(id: string, x1: number, y1: number, x2: number, y2: number, opts: Partial<{ stroke: string; strokeWidth: number; startArrow: Element['type'] extends never ? never : 'none' | 'arrow' | 'triangle' | 'bar'; endArrow: 'none' | 'arrow' | 'triangle' | 'bar'; strokeStyle: Element['strokeStyle'] }> = {}): Element {
  const minX = Math.min(x1, x2);
  const minY = Math.min(y1, y2);
  return {
    ...base(id),
    id,
    type: 'arrow',
    x: minX,
    y: minY,
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
    stroke: opts.stroke ?? INK,
    strokeWidth: opts.strokeWidth ?? 2.2,
    fill: null,
    points: [
      [x1 - minX, y1 - minY],
      [x2 - minX, y2 - minY],
    ],
    sketch: true,
    startArrow: opts.startArrow ?? 'none',
    endArrow: opts.endArrow ?? 'arrow',
    strokeStyle: opts.strokeStyle ?? 'solid',
  };
}

function squiggle(id: string, x: number, y: number, w: number, h: number, stroke: string, sw = 3): Element {
  const pts: [number, number, number][] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push([t * w, Math.sin(t * Math.PI * 4) * (h / 2) + h / 2, 0.55]);
  }
  return {
    ...base(id),
    id,
    type: 'freedraw',
    x,
    y,
    width: w,
    height: h,
    stroke,
    strokeWidth: sw,
    fill: null,
    points: pts,
    simulatePressure: false,
    rawWidth: w,
    rawHeight: h,
  };
}

/* ------------------------------------------------------------------ */
/* Starter scenes                                                      */
/* ------------------------------------------------------------------ */

export const STARTERS: Starter[] = [
  {
    id: 'blank',
    name: 'Blank canvas',
    description: 'A clean dotted board. Start sketching.',
    accent: '#8b8378',
    build: () => ({
      type: 'bitfarm-scene',
      version: 1,
      title: 'Untitled board',
      viewport: { x: 0, y: 0, zoom: 1 },
      background: '#faf7f2',
      elements: [],
    }),
  },
  {
    id: 'flow',
    name: 'Product flow',
    description: 'A sketchy user-journey diagram with stickies and arrows.',
    accent: ACCENT,
    build: () => {
      const elements: Element[] = [
        heading('h1', 0, -60, 'How does someone go from idea → launch?'),
        label('l1', 0, 24, 'a quick diagram to think on paper', 24),
        box('b1', 0, 130, 230, 120, { fill: '#f9e9e2', fillStyle: 'hachure' }),
        label('t1', 48, 168, 'Capture\nthe idea', 30, INK),
        diamond('d1', 330, 120, 210, 140, '#f9e6a6', '#b8862d'),
        label('t2', 398, 172, 'Worth\nbuilding?', 28, '#3d3418'),
        box('b2', 650, 130, 230, 120, { fill: '#d3e4cf', fillStyle: 'hachure', stroke: '#5c7a6b' }),
        label('t3', 700, 168, 'Sketch\nthe flow', 30, '#1f3520'),
        ellipse('e1', 980, 120, 220, 140, '#cfe0f4', '#4c6fa5', 'cross-hatch'),
        label('t4', 1030, 172, 'Ship it\n🚀', 30, '#182c44'),
        arrow('a1', 234, 190, 326, 190, { stroke: ACCENT, strokeWidth: 2.6 }),
        arrow('a2', 544, 190, 646, 190, { stroke: ACCENT, strokeWidth: 2.6 }),
        arrow('a3', 884, 190, 976, 190, { stroke: ACCENT, strokeWidth: 2.6 }),
        arrow('a4', 430, 262, 430, 360, { stroke: '#8b8378', strokeWidth: 2, strokeStyle: 'dashed', endArrow: 'none' }),
        sticky('s1', 320, 370, 'Not sure yet?\nPark it with a date and move on.', 'rose', -0.05, 250),
        sticky('s2', 640, 370, 'Keep the first sketch ugly. Ugly ships faster.', 'butter', 0.04, 250),
        squiggle('f1', 0, 340, 250, 60, ACCENT, 3.2),
        label('l2', 30, 420, '(yes, that is a hand-drawn squiggle)', 20, '#8b8378'),
      ];
      return {
        type: 'bitfarm-scene',
        version: 1,
        title: 'Product flow',
        viewport: { x: 0, y: 0, zoom: 1 },
        background: '#faf7f2',
        elements,
      };
    },
  },
  {
    id: 'retro',
    name: 'Sprint retro',
    description: 'Went well / to improve / actions columns.',
    accent: '#5c7a6b',
    build: () => {
      const elements: Element[] = [
        heading('h1', 0, -70, 'Sprint retro', 60),
        label('l1', 0, 12, 'Sprint 14 · 3 wins, 2 fixes, 1 bet', 24),
        box('c1', 0, 110, 330, 560, { fill: '#e6efe9', fillStyle: 'solid', stroke: '#5c7a6b', roundness: 'round' }),
        box('c2', 370, 110, 330, 560, { fill: '#f7eeda', fillStyle: 'solid', stroke: '#b8862d', roundness: 'round' }),
        box('c3', 740, 110, 330, 560, { fill: '#f9e9e2', fillStyle: 'solid', stroke: ACCENT, roundness: 'round' }),
        label('ct1', 22, 126, 'Went well', 30, '#1f3520'),
        label('ct2', 392, 126, 'To improve', 30, '#3d3418'),
        label('ct3', 762, 126, 'Actions', 30, '#44261a'),
        sticky('s1', 24, 190, 'Pairing sessions unblocked the hard bugs', 'sage', -0.03, 190),
        sticky('s2', 130, 400, 'The new onboarding copy landed', 'sage', 0.03, 190),
        sticky('s3', 396, 190, 'Too many meetings on Thursday', 'butter', 0.04, 190),
        sticky('s4', 500, 400, 'Staging drifted from prod again', 'rose', -0.03, 190),
        sticky('s5', 766, 190, 'Freeze Thursday afternoons for focus', 'peach', 0.02, 190),
        sticky('s6', 870, 400, 'Add a staging refresh cron', 'sky', -0.02, 190),
      ];
      return {
        type: 'bitfarm-scene',
        version: 1,
        title: 'Sprint retro',
        viewport: { x: 0, y: 0, zoom: 1 },
        background: '#faf7f2',
        elements,
      };
    },
  },
  {
    id: 'mindmap',
    name: 'Mind map',
    description: 'A central idea with branching thoughts.',
    accent: '#4c6fa5',
    build: () => {
      const elements: Element[] = [
        ellipse('e1', 380, 300, 280, 150, '#f9e9e2', ACCENT, 'hachure'),
        label('t1', 440, 348, 'Launch plan', 36, INK),
        box('b1', 0, 120, 220, 92, { fill: '#cfe0f4', fillStyle: 'hachure', stroke: '#4c6fa5' }),
        label('b1t', 34, 146, 'Landing page', 26, '#182c44'),
        box('b2', 0, 540, 220, 92, { fill: '#d3e4cf', fillStyle: 'hachure', stroke: '#5c7a6b' }),
        label('b2t', 40, 566, 'Docs + demo', 26, '#1f3520'),
        box('b3', 820, 120, 220, 92, { fill: '#e0d4f2', fillStyle: 'hachure', stroke: '#7a5aa6' }),
        label('b3t', 856, 146, 'Early access', 26, '#2c2145'),
        box('b4', 820, 540, 220, 92, { fill: '#f9e6a6', fillStyle: 'hachure', stroke: '#b8862d' }),
        label('b4t', 862, 566, 'Pricing', 26, '#3d3418'),
        ellipse('e2', 410, 540, 220, 92, '#f8cfd6', '#c2453c', 'cross-hatch'),
        label('e2t', 462, 566, 'Feedback loop', 24, '#471c25'),
        arrow('a1', 224, 166, 384, 330, { stroke: '#4c6fa5', strokeWidth: 2 }),
        arrow('a2', 224, 586, 384, 420, { stroke: '#5c7a6b', strokeWidth: 2 }),
        arrow('a3', 816, 166, 656, 330, { stroke: '#7a5aa6', strokeWidth: 2 }),
        arrow('a4', 816, 586, 656, 420, { stroke: '#b8862d', strokeWidth: 2 }),
        arrow('a5', 520, 456, 520, 536, { stroke: '#c2453c', strokeWidth: 2 }),
        sticky('s1', 330, 760, 'Pick one metric to watch during launch week.', 'sky', 0.02, 230),
        sticky('s2', 640, 760, 'Ship the smallest lovable version first.', 'peach', -0.03, 230),
      ];
      return {
        type: 'bitfarm-scene',
        version: 1,
        title: 'Mind map',
        viewport: { x: 0, y: 0, zoom: 1 },
        background: '#faf7f2',
        elements,
      };
    },
  },
];

export function getStarter(id: string): Starter | undefined {
  return STARTERS.find((s) => s.id === id);
}

/** Builds a starter scene with its top-left anchored at the viewport center. */
export function buildStarterScene(id: string, viewport: { width: number; height: number }): SceneFile {
  const starter = getStarter(id) ?? STARTERS[0];
  const scene = starter.build([viewport.width / 2, viewport.height / 2]);
  if (id !== 'blank' && scene.elements.length) {
    // Center the scene around the origin (starter coordinates are roughly 0..1100 x 0..1000).
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const e of scene.elements) {
      minX = Math.min(minX, e.x);
      minY = Math.min(minY, e.y);
      maxX = Math.max(maxX, e.x + (e.width || 240));
      maxY = Math.max(maxY, e.y + (e.height || 160));
    }
    const zoom = Math.max(0.5, Math.min(1, Math.min((viewport.width - 120) / (maxX - minX), (viewport.height - 140) / (maxY - minY))));
    scene.viewport = {
      x: viewport.width / 2 - ((minX + maxX) / 2) * zoom,
      y: viewport.height / 2 - ((minY + maxY) / 2) * zoom,
      zoom,
    };
  } else {
    scene.viewport = { x: viewport.width / 2, y: viewport.height / 2, zoom: 1 };
  }
  return scene;
}
