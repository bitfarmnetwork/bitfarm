'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpDown,
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  Download,
  Eraser,
  FileJson,
  FileImage,
  FolderOpen,
  Grid2x2,
  Grid3x3,
  Image as ImageIcon,
  LayoutTemplate,
  Lock,
  MoreHorizontal,
  Plus,
  Redo2,
  RotateCw,
  Save,
  Scissors,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  Upload,
  X,
  Minus,
  Maximize,
  FolderClosed,
  Frame,
  Type,
  StickyNote,
  ArrowUpToLine,
  ArrowDownToLine as ArrowDownToLineIcon,
  CopyPlus,
  Palette,
  Pencil,
  SlidersHorizontal,
  MousePointer2,
} from 'lucide-react';
import { cn, debounce, formatRelativeTime, safeFileName } from '@/lib/utils';
import {
  FILL_SWATCHES,
  STICKY_COLORS,
  STROKE_SWATCHES,
  type ArrowHead,
} from '@/lib/studio/draw';
import {
  SCENE_BACKGROUNDS,
  createEmptyScene,
  downloadBlob,
  downloadText,
  parseScene,
  sceneToPngBlob,
  sceneToSvg,
  serializeScene,
} from '@/lib/studio/export';
import { buildStarterScene, STARTERS } from '@/lib/studio/starters';
import type { Element, SceneFile } from '@/lib/studio/types';
import { Button, EmptyState, IconButton, Kbd, Menu, MenuItem, Modal, Segmented, Spinner, Switch, useToast } from '@/components/ui/kit';
import Board, { DEFAULT_STYLE, type BoardApi, type StyleState } from './Board';
import { DRAW_TOOLS, SHORTCUT_TO_TOOL, TOOLS, TOOL_BY_ID, type Tool } from './tools';
import { boardToScene, loadActiveBoardId, loadBoards, makeId, saveActiveBoardId, saveBoards, type StoredBoard } from '@/lib/studio/store';

/* ------------------------------------------------------------------ */
/* Style helpers                                                       */
/* ------------------------------------------------------------------ */

function styleFromElement(el: Element, base: StyleState): StyleState {
  if (el.type === 'sticky') {
    return { ...base, stickyColor: el.color, fontSize: el.fontSize, fontFamily: el.fontFamily, stroke: '#1f1b16' };
  }
  if (el.type === 'text') {
    return { ...base, stroke: el.stroke, fontSize: el.fontSize, fontFamily: el.fontFamily };
  }
  if (el.type === 'freedraw') {
    return { ...base, stroke: el.stroke, strokeWidth: el.strokeWidth, opacity: el.opacity };
  }
  if (el.type === 'line' || el.type === 'arrow') {
    return {
      ...base,
      stroke: el.stroke,
      strokeWidth: el.strokeWidth,
      strokeStyle: el.strokeStyle,
      opacity: el.opacity,
      startArrow: el.startArrow,
      endArrow: el.endArrow,
    };
  }
  return {
    ...base,
    stroke: el.stroke,
    fill: el.fill,
    fillStyle: el.fillStyle,
    strokeWidth: el.strokeWidth,
    strokeStyle: el.strokeStyle,
    opacity: el.opacity,
    roundness: el.type === 'rect' ? el.roundness : base.roundness,
  };
}

/* ------------------------------------------------------------------ */
/* Studio                                                              */
/* ------------------------------------------------------------------ */

export default function WhiteboardStudio() {
  const toast = useToast();
  const boardApi = useRef<BoardApi | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [boards, setBoards] = useState<StoredBoard[]>([]);
  const boardsRef = useRef<StoredBoard[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const existingCreatedRef = useRef<Record<string, number>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('Untitled board');
  const [scene, setScene] = useState<SceneFile | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [style, setStyle] = useState<StyleState>(DEFAULT_STYLE);
  const [grid, setGrid] = useState<'none' | 'dots' | 'grid'>('dots');
  const [elements, setElements] = useState<Element[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const sceneRef = useRef<SceneFile | null>(null);
  const styleRef = useRef(style);
  styleRef.current = style;
  const refreshHistory = useCallback(() => {
    setCanUndo(Boolean(boardApi.current?.canUndo?.()));
    setCanRedo(Boolean(boardApi.current?.canRedo?.()));
  }, []);
  const titleRef = useRef(title);
  sceneRef.current = scene;
  titleRef.current = title;

  /* ---------------- persistence ---------------- */
  const persist = useMemo(
    () =>
      debounce((nextScene: SceneFile, nextTitle: string) => {
        try {
          setSaveState('saving');
          const id = activeIdRef.current ?? makeId();
          if (!activeIdRef.current) {
            activeIdRef.current = id;
            setActiveId(id);
            saveActiveBoardId(id);
          }
          const board: StoredBoard = {
            id,
            title: nextTitle || 'Untitled board',
            updatedAt: Date.now(),
            createdAt: existingCreatedRef.current[id] ?? Date.now(),
            background: nextScene.background,
            elementCount: nextScene.elements.length,
            viewport: nextScene.viewport,
            elements: nextScene.elements,
          };
          const nextBoards = [board, ...boardsRef.current.filter((b) => b.id !== id)].slice(0, 24);
          boardsRef.current = nextBoards;
          existingCreatedRef.current[id] = board.createdAt;
          setBoards(nextBoards);
          if (!saveBoards(nextBoards)) {
            setSaveState('idle');
            toast.error('Could not save locally', 'Browser storage is full. Remove large images or export this board as a backup.');
          } else {
            window.setTimeout(() => setSaveState('saved'), 220);
          }
        } catch {
          setSaveState('idle');
          toast.error('Could not save locally', 'Your browser storage may be full. Export the board to keep it.');
        }
      }, 600),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    boardsRef.current = boards;
  }, [boards]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const scheduleSave = useCallback(
    (nextScene: SceneFile, nextTitle?: string) => {
      persist(nextScene, nextTitle ?? titleRef.current);
    },
    [persist],
  );

  /* ---------------- hydrate ---------------- */
  useEffect(() => {
    const stored = loadBoards();
    for (const b of stored) existingCreatedRef.current[b.id] = b.createdAt;
    setBoards(stored);
    boardsRef.current = stored;
    const wantedId = loadActiveBoardId();
    const active = stored.find((b) => b.id === wantedId) ?? stored[0];
    if (active) {
      const loaded = boardToScene(active);
      setScene(loaded);
      setTitle(loaded.title);
      setGrid('dots');
      setActiveId(active.id);
      activeIdRef.current = active.id;
    } else {
      const starter = buildStarterScene('blank', { width: 1400, height: 900 });
      setScene(starter);
      setTitle(starter.title);
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- scene updates ---------------- */
  const onElementsChange = useCallback(
    (els: Element[], sel: string[]) => {
      setElements(els);
      setSelected(sel);
      setCanUndo(Boolean(boardApi.current?.canUndo?.()));
      setCanRedo(Boolean(boardApi.current?.canRedo?.()));
      setCanUndo(Boolean(boardApi.current?.canUndo?.()));
      setCanRedo(Boolean(boardApi.current?.canRedo?.()));
      if (!sceneRef.current) return;
      if (sceneRef.current.elements === els) return;
      setScene((prev) => (prev ? { ...prev, elements: els } : prev));
      setSaveState('saving');
      scheduleSave({ ...sceneRef.current, elements: els });
      // Reflect selection style in the style panel
      if (sel.length === 1) {
        const el = els.find((e) => e.id === sel[0]);
        if (el) setStyle((prev) => styleFromElement(el, prev));
      }
    },
    [scheduleSave],
  );

  const onViewportChange = useCallback(
    (next: SceneFile) => {
      setScene((prev) => (prev ? { ...prev, viewport: next.viewport } : prev));
      scheduleSave(next);
    },
    [scheduleSave],
  );

  const commitScene = useCallback(
    (next: SceneFile) => {
      setScene(next);
      setTitle(next.title);
      titleRef.current = next.title;
      scheduleSave(next, next.title);
    },
    [scheduleSave],
  );

  /* ---------------- board management ---------------- */
  const newBoard = useCallback(
    (starterId = 'blank') => {
      const starter = buildStarterScene(starterId, { width: 1400, height: 900 });
      const board: StoredBoard = {
        id: makeId(),
        title: starter.title === 'Untitled board' ? 'Untitled board' : starter.title,
        updatedAt: Date.now(),
        createdAt: Date.now(),
        background: starter.background,
        elementCount: starter.elements.length,
        viewport: starter.viewport,
        elements: starter.elements,
      };
      existingCreatedRef.current[board.id] = board.createdAt;
      const nextBoards = [board, ...boards].slice(0, 24);
      setBoards(nextBoards);
      boardsRef.current = nextBoards;
      saveBoards(nextBoards);
      setActiveId(board.id);
      activeIdRef.current = board.id;
      saveActiveBoardId(board.id);
      setScene(starter);
      setTitle(board.title);
      titleRef.current = board.title;
      setTool('select');
      setStyle(DEFAULT_STYLE);
      setBoardsOpen(false);
      setTemplatesOpen(false);
      setSaveState('saved');
    },
    [boards],
  );

  const openBoard = useCallback(
    (board: StoredBoard) => {
      const next = boardToScene(board);
      setScene(next);
      setTitle(next.title);
      titleRef.current = next.title;
      setActiveId(board.id);
      activeIdRef.current = board.id;
      saveActiveBoardId(board.id);
      setBoardsOpen(false);
      setTool('select');
      setSaveState('saved');
    },
    [],
  );

  const deleteBoard = useCallback(
    (id: string) => {
      const next = boards.filter((b) => b.id !== id);
      setBoards(next);
      boardsRef.current = next;
      saveBoards(next);
      delete existingCreatedRef.current[id];
      if (id === activeId) {
        if (next.length) openBoard(next[0]);
        else newBoard('blank');
      }
    },
    [activeId, boards, newBoard, openBoard],
  );

  const duplicateBoard = useCallback(
    (board: StoredBoard) => {
      const copy: StoredBoard = {
        ...board,
        id: makeId(),
        title: `${board.title} copy`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      existingCreatedRef.current[copy.id] = copy.createdAt;
      const next = [copy, ...boards].slice(0, 24);
      setBoards(next);
      boardsRef.current = next;
      saveBoards(next);
      toast.success('Board duplicated');
    },
    [boards, toast],
  );

  /* ---------------- export / import ---------------- */
  const doExportPng = useCallback(
    async (withBackground: boolean) => {
      if (!scene) return;
      setExportBusy(withBackground ? 'png-bg' : 'png');
      try {
        const blob = await sceneToPngBlob(scene.elements, {
          background: withBackground ? scene.background : '#faf7f2',
          backgroundBase: scene.background,
          grid: false,
          scale: 2,
        });
        downloadBlob(blob, `${safeFileName(title)}.png`);
        toast.success('PNG exported');
      } catch {
        toast.error('PNG export failed', 'Try exporting SVG instead.');
      } finally {
        setExportBusy(null);
        setExportOpen(false);
      }
    },
    [scene, title, toast],
  );

  const doExportSvg = useCallback(
    (withBackground: boolean) => {
      if (!scene) return;
      const svg = sceneToSvg(scene.elements, { background: withBackground ? scene.background : null });
      downloadText(svg, `${safeFileName(title)}.svg`, 'image/svg+xml');
      toast.success('SVG exported');
      setExportOpen(false);
    },
    [scene, title, toast],
  );

  const doExportJson = useCallback(() => {
    if (!scene) return;
    downloadText(serializeScene({ ...scene, title }), `${safeFileName(title)}.bitfarm.json`);
    toast.success('Scene file saved');
    setExportOpen(false);
  }, [scene, title, toast]);

  const importFile = useCallback(
    async (file: File) => {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const src = String(reader.result);
          const img = new Image();
          img.onload = () => {
            boardApi.current?.addImageAtCenter(src, img.naturalWidth, img.naturalHeight, file.name);
            toast.success('Image added to board');
          };
          img.src = src;
        };
        reader.readAsDataURL(file);
        return;
      }
      if (!/\.json$/i.test(file.name) && file.type !== 'application/json') {
        toast.error('Unsupported file', 'Import a .bitfarm.json scene or an image.');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        toast.error('That file is too large', 'Scene files should be under 15 MB.');
        return;
      }
      try {
        const text = await file.text();
        const parsed = parseScene(JSON.parse(text));
        if (!parsed) {
          toast.error('Not a Bitfarm scene', 'The JSON file is missing the bitfarm-scene marker.');
          return;
        }
        parsed.title = parsed.title || file.name.replace(/\.[^.]+$/, '');
        commitScene(parsed);
        setScene({ ...parsed });
        setGrid('dots');
        toast.success('Scene imported');
      } catch {
        toast.error('Could not read that file', 'Make sure it is valid JSON exported from Bitfarm Studio.');
      }
    },
    [commitScene, toast],
  );

  /* ---------------- global shortcuts ---------------- */
  useEffect(() => {
    const editable = (t: EventTarget | null) => {
      if (!(t instanceof HTMLElement)) return false;
      return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if (editable(e.target)) return;
      if (editingOpenRef.current) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) boardApi.current?.redo();
        else boardApi.current?.undo();
        refreshHistory();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        boardApi.current?.redo();
        refreshHistory();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        boardApi.current?.selectAll();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        boardApi.current?.duplicateSelection();
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        boardApi.current?.copySelection();
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        void boardApi.current?.paste();
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        doExportJson();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        boardApi.current?.zoomBy(1.2);
        return;
      }
      if (mod && key === '-') {
        e.preventDefault();
        boardApi.current?.zoomBy(1 / 1.2);
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        boardApi.current?.setZoom(1);
        return;
      }
      if (mod && key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (mod) return;

      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        boardApi.current?.deleteSelection();
        return;
      }
      if (key === 'escape') {
        boardApi.current?.clearSelection();
        setTool('select');
        setBoardsOpen(false);
        setTemplatesOpen(false);
        return;
      }
      if (key === '?' || (key === '/' && e.shiftKey)) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }
      if (key === '[') {
        boardApi.current?.sendToBack();
        return;
      }
      if (key === ']') {
        boardApi.current?.bringToFront();
        return;
      }
      if (key === '+' || key === '=') {
        boardApi.current?.zoomBy(1.2);
        return;
      }
      if (key === '-') {
        boardApi.current?.zoomBy(1 / 1.2);
        return;
      }
      if (key === '0') {
        boardApi.current?.setZoom(1);
        return;
      }
      if (key === '1') {
        boardApi.current?.fitToContent();
        return;
      }
      if (e.altKey) return;
      const mapped = SHORTCUT_TO_TOOL[key];
      if (mapped) {
        e.preventDefault();
        if (mapped === 'image') {
          setTool('image');
        } else {
          setTool(mapped);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (editable(e.target)) return;
      if (e.key === 'Alt') setAltPanning(false);
    };
    const onKeyDownAlt = (e: KeyboardEvent) => {
      if (e.key === 'Alt' && !editable(e.target) && !editingOpenRef.current) {
        e.preventDefault();
        setAltPanning(true);
      }
    };
    // Alt held temporarily enables panning (Alt+drag), matching common canvas tools.
    const onMove = (e: PointerEvent) => {
      if (e.altKey && !editable(e.target as EventTarget | null)) setAltPanning(true);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onKeyDownAlt);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onKeyDownAlt);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onMove);
    };
  }, [doExportJson]);

  const [altPanning, setAltPanning] = useState(false);
  const editingOpenRef = useRef(false);

  /* ---------------- title rename ---------------- */
  const renameBoard = useCallback(
    (next: string) => {
      const clean = next.trim().slice(0, 80) || 'Untitled board';
      setTitle(clean);
      titleRef.current = clean;
      if (sceneRef.current) {
        const nextScene = { ...sceneRef.current, title: clean };
        setScene(nextScene);
        scheduleSave(nextScene, clean);
      }
      setRenaming(false);
    },
    [scheduleSave],
  );

  /* ---------------- derived state ---------------- */
  const activeToolDef = TOOL_BY_ID[tool];
  const updateStyle = useCallback((action: React.SetStateAction<StyleState>) => {
    const previous = styleRef.current;
    const next = typeof action === 'function' ? action(previous) : action;
    const patch: Partial<StyleState> = {};
    for (const key of Object.keys(next) as (keyof StyleState)[]) {
      if (next[key] !== previous[key]) (patch as Record<string, unknown>)[key] = next[key];
    }
    styleRef.current = next;
    setStyle(next);
    if (selected.length && Object.keys(patch).length) boardApi.current?.commitStyle(patch);
  }, [selected]);
  const selectedElements = useMemo(() => elements.filter((e) => selected.includes(e.id)), [elements, selected]);
  const selectedTypes = useMemo(() => new Set(selectedElements.map((e) => e.type)), [selectedElements]);
  const hasSelection = selectedElements.length > 0;
  const showStroke = !(selectedElements.length > 0 && [...selectedTypes].every((t) => t === 'sticky'));
  const showFill = selectedElements.length === 0 ? !['draw', 'text', 'sticky', 'arrow', 'line', 'image', 'eraser', 'hand', 'select', 'frame'].includes(tool) : selectedElements.some((e) => ['rect', 'diamond', 'ellipse'].includes(e.type));
  const showStrokeWidth = selectedElements.length === 0 ? tool !== 'select' && tool !== 'hand' && tool !== 'text' && tool !== 'image' : selectedElements.some((e) => e.type !== 'sticky' && e.type !== 'image');
  const showTextOptions = selectedElements.length === 0 ? tool === 'text' || tool === 'sticky' : selectedElements.some((e) => e.type === 'text' || e.type === 'sticky');
  const showStickyColors = selectedElements.length === 0 ? tool === 'sticky' : selectedElements.some((e) => e.type === 'sticky');
  const showArrowOptions = selectedElements.length > 0 && selectedElements.some((e) => e.type === 'line' || e.type === 'arrow');
  const isPanMode = tool === 'hand' || altPanning;

  /* ---------------- loading ---------------- */
  if (!hydrated || !scene) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner size={16} /> Loading studio…
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel/90 px-3 backdrop-blur">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setBoardsOpen(true)}
            className="flex h-9 items-center gap-2 rounded-xl border border-line bg-panel px-2.5 text-[13px] font-medium text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            title="Open boards"
          >
            <FolderOpen size={15} />
            <span className="hidden sm:inline max-w-[120px] truncate">{title}</span>
            <ChevronDown size={13} className="opacity-60" />
          </button>
          <div className="hidden items-center gap-1 md:flex">
            <IconButton
              label="Undo (⌘Z)"
              disabled={!canUndo}
              onClick={() => {
                boardApi.current?.undo();
                refreshHistory();
              }}
            >
              <Undo2 size={16} />
            </IconButton>
            <IconButton
              label="Redo (⇧⌘Z)"
              disabled={!canRedo}
              onClick={() => {
                boardApi.current?.redo();
                refreshHistory();
              }}
            >
              <Redo2 size={16} />
            </IconButton>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center gap-1.5">
          {renaming ? (
            <input
              autoFocus
              defaultValue={title}
              onBlur={(e) => renameBoard(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') renameBoard((e.target as HTMLInputElement).value);
                if (e.key === 'Escape') setRenaming(false);
              }}
              maxLength={80}
              className="h-9 w-56 rounded-lg border border-accent/50 bg-panel px-2.5 text-center text-sm font-medium outline-none ring-2 ring-accent/15"
            />
          ) : (
            <button
              type="button"
              onDoubleClick={() => setRenaming(true)}
              onClick={() => setRenaming(true)}
              className="group flex h-9 max-w-[45vw] items-center gap-1.5 rounded-lg px-2 text-sm font-semibold tracking-tight text-ink transition-colors hover:bg-paper-deep"
              title="Click to rename"
            >
              <span className="truncate">{title}</span>
              <Pencil size={12} className="opacity-0 transition-opacity group-hover:opacity-50" />
            </button>
          )}
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-paper px-2 py-0.5 text-[11px] font-medium text-muted sm:inline-flex">
            {saveState === 'saving' ? (
              <>
                <Spinner size={11} /> Saving
              </>
            ) : (
              <>
                <Check size={11} className="text-sage" /> Saved locally
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={() => setTemplatesOpen(true)}>
            <Sparkles size={14} /> Templates
          </Button>
          <Button variant="secondary" size="sm" className="hidden sm:inline-flex" onClick={() => setExportOpen(true)}>
            <Download size={14} /> Export
          </Button>
          <IconButton label="Import scene or image" onClick={() => importInputRef.current?.click()}>
            <Upload size={16} />
          </IconButton>
          <IconButton label={rightPanelOpen ? 'Hide settings panel' : 'Show settings panel'} active={rightPanelOpen} onClick={() => setRightPanelOpen((v) => !v)}>
            <SlidersHorizontal size={16} />
          </IconButton>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* Left tool rail */}
        <aside className="z-30 flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-line bg-panel/95 py-2.5 backdrop-blur">
          {TOOLS.map((t, i) => {
            const prevGroup = i > 0 ? TOOLS[i - 1].group : t.group;
            const newGroup = i > 0 && t.group !== prevGroup;
            const isSelectedShape = tool === 'select' && selectedTypes.size > 0 && DRAW_TOOLS.includes(t.id as Tool) === false;
            void isSelectedShape;
            return (
              <div key={t.id} className={cn('flex flex-col items-center', newGroup && 'mt-1 border-t border-line pt-1.5')}>
                <IconButton
                  label={`${t.label} — ${t.hint} (${t.shortcut})`}
                  active={tool === t.id}
                  onClick={() => setTool(t.id)}
                >
                  <t.icon size={18} strokeWidth={2} />
                </IconButton>
              </div>
            );
          })}
          <div className="mt-auto flex flex-col items-center gap-1 pt-2">
            <IconButton label="Grid & canvas settings" active={gridOpen} onClick={() => setGridOpen((v) => !v)}>
              <Settings2 size={17} />
            </IconButton>
            <IconButton label="Keyboard shortcuts (?)" onClick={() => setShortcutsOpen(true)}>
              <span className="text-[13px] font-semibold">?</span>
            </IconButton>
          </div>
        </aside>

        {/* Grid settings popover */}
        {gridOpen ? (
          <div className="absolute left-[60px] bottom-14 z-40 w-64 rounded-2xl border border-line bg-panel p-3.5 shadow-lift animate-pop-in">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-ink">Canvas background</span>
              <button type="button" className="tool-btn h-7 w-7" onClick={() => setGridOpen(false)} aria-label="Close">
                <X size={14} />
              </button>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {SCENE_BACKGROUNDS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => {
                    if (!sceneRef.current) return;
                    const next = { ...sceneRef.current, background: color };
                    setScene(next);
                    scheduleSave(next);
                  }}
                  aria-label={`Background ${color}`}
                  className={cn(
                    'h-7 w-7 rounded-lg border transition-transform hover:scale-105',
                    scene.background === color ? 'border-accent ring-2 ring-accent/30' : 'border-line-strong',
                  )}
                  style={{ background: color }}
                />
              ))}
            </div>
            <span className="mb-1.5 block text-[12.5px] font-semibold text-ink">Grid</span>
            <Segmented
              size="sm"
              value={grid}
              onChange={(v) => setGrid(v)}
              options={[
                { value: 'none', label: <Minus size={13} />, title: 'No grid' },
                { value: 'dots', label: <Grid2x2 size={13} />, title: 'Dot grid' },
                { value: 'grid', label: <Grid3x3 size={13} />, title: 'Line grid' },
              ]}
              className="w-full [&>button]:flex-1"
            />
          </div>
        ) : null}

        {/* Canvas */}
        <main
          className={cn(
            'relative min-w-0 flex-1',
            tool === 'hand' || altPanning ? 'cursor-grab active:cursor-grabbing' : '',
          )}
        >
          <Board
            scene={scene}
            onSceneChange={onViewportChange}
            tool={tool}
            onToolChange={setTool}
            style={style}
            grid={grid}
            apiRef={boardApi}
            onElementsChange={onElementsChange}
          />

          {/* Bottom zoom controls */}
          <div className="pointer-events-auto absolute bottom-3 left-3 z-30 flex items-center gap-0.5 rounded-xl border border-line bg-panel/90 p-1 shadow-soft backdrop-blur">
            <IconButton label="Zoom out (⌘−)" onClick={() => boardApi.current?.zoomBy(1 / 1.2)} className="h-8 w-8">
              <Minus size={15} />
            </IconButton>
            <button
              type="button"
              onClick={() => boardApi.current?.setZoom(1)}
              className="h-8 min-w-[52px] rounded-lg px-1.5 text-center font-mono text-[11.5px] font-medium text-ink-soft transition-colors hover:bg-paper-deep"
              title="Reset to 100% (⌘0)"
            >
              {Math.round((scene.viewport.zoom || 1) * 100)}%
            </button>
            <IconButton label="Zoom in (⌘+)" onClick={() => boardApi.current?.zoomBy(1.2)} className="h-8 w-8">
              <Plus size={15} />
            </IconButton>
            <div className="mx-0.5 h-5 w-px bg-line" />
            <IconButton label="Fit to content (1)" onClick={() => boardApi.current?.fitToContent()} className="h-8 w-8">
              <Maximize size={14} />
            </IconButton>
          </div>

          {/* Active tool hint */}
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2">
            <div className="flex items-center gap-2 rounded-full border border-line bg-panel/85 px-3 py-1.5 text-[11.5px] font-medium text-ink-soft shadow-soft backdrop-blur">
              <activeToolDef.icon size={13} className="text-accent-deep" />
              <span>{activeToolDef.label}</span>
              <span className="hidden text-muted sm:inline">· {activeToolDef.hint}</span>
              <Kbd>{activeToolDef.shortcut}</Kbd>
            </div>
          </div>
        </main>

        {/* Right properties panel */}
        {rightPanelOpen ? (
          <aside className="z-20 hidden w-[272px] shrink-0 overflow-y-auto border-l border-line bg-panel/95 p-4 thin-scrollbar lg:block">
            <StylePanel
              style={style}
              setStyle={updateStyle}
              hasSelection={hasSelection}
              showStroke={showStroke}
              showFill={showFill}
              showStrokeWidth={showStrokeWidth}
              showTextOptions={showTextOptions}
              showStickyColors={showStickyColors}
              showArrowOptions={showArrowOptions}
              selectedTypes={selectedTypes}
              tool={tool}
            />

            {hasSelection ? (
              <div className="mt-5 border-t border-line pt-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Arrange</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => boardApi.current?.bringToFront()}>
                    <ArrowUpToLine size={13} /> Front
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => boardApi.current?.sendToBack()}>
                    <ArrowDownToLineIcon size={13} /> Back
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => boardApi.current?.duplicateSelection()}>
                    <CopyPlus size={13} /> Duplicate
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => boardApi.current?.deleteSelection()}>
                    <Trash2 size={13} /> Delete
                  </Button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  {selected.length} selected · hold <Kbd>Shift</Kbd> to add, <Kbd>Alt</Kbd>+drag a selected shape to connect it with an arrow.
                </p>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>

      {/* Boards modal */}
      <Modal
        open={boardsOpen}
        onClose={() => setBoardsOpen(false)}
        title="Your boards"
        description="Saved in this browser. Export any board as .bitfarm.json to back it up."
        width="max-w-2xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBoardsOpen(false)}>
              Close
            </Button>
            <Button variant="primary" onClick={() => newBoard('blank')}>
              <Plus size={15} /> New blank board
            </Button>
          </>
        }
      >
        {boards.length === 0 ? (
          <EmptyState icon={<FolderClosed size={22} />} title="No boards yet" description="Your current canvas will appear here once you draw something." />
        ) : (
          <div className="grid gap-2">
            {boards.map((b) => (
              <div
                key={b.id}
                className={cn(
                  'group flex items-center gap-3 rounded-xl border p-3 transition-colors',
                  b.id === activeId ? 'border-accent/40 bg-accent-soft/40' : 'border-line bg-panel hover:border-line-strong',
                )}
              >
                <button type="button" onClick={() => openBoard(b)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line"
                    style={{ background: b.background || '#faf7f2' }}
                  >
                    <LayoutTemplate size={16} className="text-muted" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-semibold text-ink">{b.title}</span>
                    <span className="block text-[11.5px] text-muted">
                      {b.elements.length} element{b.elements.length === 1 ? '' : 's'} · edited {formatRelativeTime(b.updatedAt)}
                    </span>
                  </span>
                </button>
                <div className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100">
                  <IconButton label="Duplicate board" className="h-8 w-8" onClick={() => duplicateBoard(b)}>
                    <Copy size={14} />
                  </IconButton>
                  <IconButton label="Delete board" className="h-8 w-8 text-danger hover:bg-danger-soft" onClick={() => deleteBoard(b.id)}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Templates modal */}
      <Modal
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        title="Start from a template"
        description="Opens as a new board — your current canvas stays untouched."
        width="max-w-2xl"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {STARTERS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => newBoard(s.id)}
              className="group flex flex-col items-start gap-1.5 rounded-2xl border border-line bg-panel p-4 text-left transition-all hover:-translate-y-0.5 hover:border-line-strong hover:shadow-soft"
            >
              <span className="mb-1 inline-flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: `${s.accent}1f`, color: s.accent }}>
                {s.id === 'flow' ? <Sparkles size={17} /> : s.id === 'retro' ? <Square size={17} /> : s.id === 'mindmap' ? <RotateCw size={17} /> : <Plus size={17} />}
              </span>
              <span className="text-[14px] font-semibold text-ink">{s.name}</span>
              <span className="text-[12.5px] leading-relaxed text-muted">{s.description}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Export modal */}
      <Modal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Export board"
        description="Everything is rendered from your board at high resolution."
        width="max-w-md"
      >
        <div className="grid gap-2">
          <ExportRow
            icon={<FileImage size={17} />}
            title="PNG image"
            description="2× resolution, transparent background"
            loading={exportBusy === 'png'}
            onClick={() => doExportPng(false)}
          />
          <ExportRow
            icon={<FileImage size={17} />}
            title="PNG with background"
            description="Includes your canvas color"
            loading={exportBusy === 'png-bg'}
            onClick={() => doExportPng(true)}
          />
          <ExportRow icon={<ArrowDownToLine size={17} />} title="SVG vector" description="Transparent · editable in design tools" onClick={() => doExportSvg(false)} />
          <ExportRow icon={<ArrowDownToLine size={17} />} title="SVG with background" description="Includes your canvas color" onClick={() => doExportSvg(true)} />
          <ExportRow icon={<FileJson size={17} />} title="Bitfarm scene (.json)" description="Re-importable backup of all elements" onClick={doExportJson} />
        </div>
      </Modal>

      {/* Shortcuts modal */}
      <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Keyboard shortcuts" width="max-w-lg">
        <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
          {[
            ['Tools', TOOLS.map((t) => [t.label, t.shortcut] as const)],
            ['Canvas', [['Pan', 'Space + drag'], ['Zoom', '⌘ / Ctrl + scroll'], ['Reset zoom', '0'], ['Zoom in / out', '+ / −'], ['Fit content', '1']]],
            ['Edit', [['Undo', '⌘Z'], ['Redo', '⇧⌘Z'], ['Select all', '⌘A'], ['Duplicate', '⌘D'], ['Copy / paste', '⌘C / ⌘V'], ['Delete', 'Delete'], ['Bring front / back', '] / [']]],
          ].map(([section, rows]) => (
            <div key={section as string} className="mb-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{section as string}</p>
              <div className="grid gap-1.5">
                {(rows as (readonly [string, string])[]).map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-3 text-[12.5px] text-ink-soft">
                    <span>{label}</span>
                    <span className="font-mono text-[10.5px] text-muted">{keys}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-1 rounded-lg bg-paper-deep px-3 py-2 text-[12px] leading-relaxed text-muted">
          Tip: hold <Kbd>Alt</Kbd> and drag from a selected shape to connect it to another shape with an arrow. Hold <Kbd>Shift</Kbd> while resizing to keep proportions.
        </p>
      </Modal>

      {/* Alt panning hint handled inside Board via style; we just reflect the cursor. */}
      <span className="hidden">{String(altPanning)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Style panel                                                         */
/* ------------------------------------------------------------------ */

function StylePanel({
  style,
  setStyle,
  hasSelection,
  showStroke,
  showFill,
  showStrokeWidth,
  showTextOptions,
  showStickyColors,
  showArrowOptions,
  selectedTypes,
  tool,
}: {
  style: StyleState;
  setStyle: React.Dispatch<React.SetStateAction<StyleState>>;
  hasSelection: boolean;
  showStroke: boolean;
  showFill: boolean;
  showStrokeWidth: boolean;
  showTextOptions: boolean;
  showStickyColors: boolean;
  showArrowOptions: boolean;
  selectedTypes: Set<string>;
  tool: Tool;
}) {
  const update = (patch: Partial<StyleState>) => setStyle((prev) => ({ ...prev, ...patch }));
  const isLine = [...selectedTypes].some((t) => t === 'line' || t === 'arrow');

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Style</p>
          {hasSelection ? (
            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10.5px] font-semibold text-accent-deep">editing selection</span>
          ) : (
            <span className="text-[10.5px] text-muted">for new elements</span>
          )}
        </div>
      </div>

      {showStickyColors ? (
        <Section title="Sticky color">
          <div className="flex flex-wrap gap-2">
            {STICKY_COLORS.map((c) => (
              <button
                key={c.color}
                type="button"
                onClick={() => update({ stickyColor: c.color })}
                aria-label={c.name}
                title={c.name}
                className={cn(
                  'h-7 w-7 rounded-lg border transition-transform hover:scale-110',
                  style.stickyColor === c.color ? 'border-ink ring-2 ring-accent/40' : 'border-line-strong',
                )}
                style={{ background: c.color }}
              />
            ))}
          </div>
        </Section>
      ) : null}

      {showStroke ? (
        <Section title="Stroke">
          <div className="flex flex-wrap gap-2">
            {STROKE_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => update({ stroke: c })}
                aria-label={`Stroke ${c}`}
                title={c}
                className={cn(
                  'relative h-7 w-7 rounded-full border-2 transition-transform hover:scale-110',
                  style.stroke === c ? 'border-accent ring-2 ring-accent/25' : 'border-line',
                )}
                style={{ background: c }}
              />
            ))}
            <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border-2 border-line bg-[conic-gradient(from_0deg,#d97757,#e8c07d,#8bd0a0,#6fb2e8,#b48ae8,#d97757)]">
              <input
                type="color"
                value={style.stroke}
                onChange={(e) => update({ stroke: e.target.value })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                aria-label="Custom stroke color"
              />
            </label>
          </div>
        </Section>
      ) : null}

      {showFill ? (
        <Section title="Fill">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => update({ fill: null })}
              title="No fill"
              className={cn(
                'flex h-7 w-7 items-center justify-center rounded-full border-2 bg-panel transition-transform hover:scale-110',
                style.fill === null ? 'border-accent ring-2 ring-accent/25' : 'border-line',
              )}
            >
              <span className="h-3 w-3 rounded-full border border-ink/30 bg-[linear-gradient(135deg,transparent_45%,#c2453c_46%,#c2453c_54%,transparent_55%)]" />
            </button>
            {FILL_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => update({ fill: c })}
                aria-label={`Fill ${c}`}
                title={c}
                className={cn(
                  'h-7 w-7 rounded-full border-2 transition-transform hover:scale-110',
                  style.fill === c ? 'border-accent ring-2 ring-accent/25' : 'border-line',
                )}
                style={{ background: c }}
              />
            ))}
            <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border-2 border-line bg-[conic-gradient(from_0deg,#f9e9e2,#f9e6a6,#d3e4cf,#cfe0f4,#e0d4f2,#f9e9e2)]">
              <input
                type="color"
                value={style.fill ?? '#f9e9e2'}
                onChange={(e) => update({ fill: e.target.value })}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                aria-label="Custom fill color"
              />
            </label>
          </div>
        </Section>
      ) : null}

      {showFill ? (
        <Section title="Fill style">
          <div className="grid grid-cols-3 gap-1.5">
            {(['hachure', 'cross-hatch', 'solid'] as const).map((fs) => (
              <button
                key={fs}
                type="button"
                onClick={() => update({ fillStyle: fs })}
                className={cn(
                  'rounded-lg border px-2 py-1.5 text-[11.5px] font-medium capitalize transition-colors',
                  style.fillStyle === fs ? 'border-accent bg-accent-soft text-accent-deep' : 'border-line text-ink-soft hover:border-line-strong',
                )}
              >
                {fs.replace('-', ' ')}
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {showStrokeWidth ? (
        <Section title="Stroke width">
          <div className="grid grid-cols-3 gap-1.5">
            {[1.5, 2.5, 4.5].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => update({ strokeWidth: w })}
                className={cn(
                  'flex h-8 items-center justify-center rounded-lg border transition-colors',
                  Math.abs(style.strokeWidth - w) < 0.4 ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong',
                )}
                aria-label={`Stroke width ${w}`}
              >
                <span className="block rounded-full bg-ink" style={{ height: w, width: w > 3 ? 22 : 16 }} />
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {showStrokeWidth ? (
        <Section title="Stroke style">
          <div className="grid grid-cols-3 gap-1.5">
            {(['solid', 'dashed', 'dotted'] as const).map((ss) => (
              <button
                key={ss}
                type="button"
                onClick={() => update({ strokeStyle: ss })}
                className={cn(
                  'flex h-8 items-center justify-center rounded-lg border transition-colors',
                  style.strokeStyle === ss ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong',
                )}
                aria-label={`${ss} stroke`}
                title={ss}
              >
                <svg width="28" height="6" viewBox="0 0 28 6">
                  <line
                    x1="2"
                    y1="3"
                    x2="26"
                    y2="3"
                    stroke="#1f1b16"
                    strokeWidth="2"
                    strokeLinecap={ss === 'dotted' ? 'round' : 'butt'}
                    strokeDasharray={ss === 'dashed' ? '6 4' : ss === 'dotted' ? '0.1 4' : undefined}
                  />
                </svg>
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {showArrowOptions ? (
        <Section title="Arrowheads">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted">Start</span>
              <select
                value={style.startArrow}
                onChange={(e) => update({ startArrow: e.target.value as ArrowHead })}
                className="field h-8 py-1 text-[12px]"
              >
                {(['none', 'arrow', 'triangle', 'bar'] as const).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-muted">End</span>
              <select
                value={style.endArrow}
                onChange={(e) => update({ endArrow: e.target.value as ArrowHead })}
                className="field h-8 py-1 text-[12px]"
              >
                {(['none', 'arrow', 'triangle', 'bar'] as const).map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </label>
          </div>
        </Section>
      ) : null}

      {showTextOptions ? (
        <>
          <Section title="Font">
            <div className="grid grid-cols-4 gap-1.5">
              {(['hand', 'sans', 'serif', 'mono'] as const).map((fam) => (
                <button
                  key={fam}
                  type="button"
                  onClick={() => update({ fontFamily: fam })}
                  className={cn(
                    'flex h-9 items-center justify-center rounded-lg border text-[15px] transition-colors',
                    style.fontFamily === fam ? 'border-accent bg-accent-soft text-accent-deep' : 'border-line text-ink-soft hover:border-line-strong',
                  )}
                  title={fam}
                  style={{
                    fontFamily:
                      fam === 'hand'
                        ? '"Caveat Variable", cursive'
                        : fam === 'serif'
                          ? '"Instrument Serif", serif'
                          : fam === 'mono'
                            ? '"JetBrains Mono Variable", monospace'
                            : '"Inter Variable", sans-serif',
                  }}
                >
                  Aa
                </button>
              ))}
            </div>
          </Section>
          <Section title="Font size">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={12}
                max={72}
                step={1}
                value={style.fontSize}
                onChange={(e) => update({ fontSize: Number(e.target.value) })}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-line accent-[#d97757]"
                aria-label="Font size"
              />
              <span className="w-9 text-right font-mono text-[12px] text-ink-soft">{Math.round(style.fontSize)}</span>
            </div>
          </Section>
          {selectedTypes.has('text') ? (
            <Section title="Style">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => update({ roundness: style.roundness })}
                  disabled
                  className="hidden"
                />
              </div>
            </Section>
          ) : null}
        </>
      ) : null}

      <Section title="Opacity">
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={Math.round(style.opacity * 100)}
            onChange={(e) => update({ opacity: Number(e.target.value) / 100 })}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-line accent-[#d97757]"
            aria-label="Opacity"
          />
          <span className="w-9 text-right font-mono text-[12px] text-ink-soft">{Math.round(style.opacity * 100)}%</span>
        </div>
      </Section>

      {tool === 'rect' || [...selectedTypes].includes('rect') ? (
        <Section title="Corners">
          <Segmented
            size="sm"
            value={style.roundness}
            onChange={(v) => update({ roundness: v })}
            options={[
              { value: 'sharp', label: 'Sharp' },
              { value: 'round', label: 'Round' },
              { value: 'pill', label: 'Pill' },
            ]}
            className="w-full [&>button]:flex-1"
          />
        </Section>
      ) : null}

      {isLine ? (
        <p className="rounded-lg bg-paper-deep px-2.5 py-2 text-[11px] leading-relaxed text-muted">
          Tip: hold <Kbd>Shift</Kbd> while drawing or resizing lines to snap to 45° angles.
        </p>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[12px] font-semibold text-ink">{title}</p>
      {children}
    </div>
  );
}

function ExportRow({
  icon,
  title,
  description,
  onClick,
  loading,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="flex items-center gap-3 rounded-xl border border-line bg-panel px-3.5 py-3 text-left transition-colors hover:border-line-strong hover:bg-paper disabled:opacity-60"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink-soft">{loading ? <Spinner size={15} /> : icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-ink">{title}</span>
        <span className="block text-[11.5px] text-muted">{description}</span>
      </span>
    </button>
  );
}

void FileJson;
void ArrowUpDown;
void CircleCheck;
void Eraser;
void ImageIcon;
void Lock;
void MoreHorizontal;
void Save;
void Scissors;
void Frame;
void Type;
void StickyNote;
void Palette;
void MousePointer2;
void SlidersHorizontal;
