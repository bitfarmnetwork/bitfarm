import type { SceneFile } from './types';

export type StoredBoard = {
  id: string;
  title: string;
  updatedAt: number;
  createdAt: number;
  background: string;
  elementCount: number;
  viewport: SceneFile['viewport'];
  elements: SceneFile['elements'];
};

const KEY = 'bitfarm.studio.boards.v1';
const ACTIVE_KEY = 'bitfarm.studio.activeBoard.v1';

export const MAX_BOARDS = 24;

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadBoards(): StoredBoard[] {
  if (typeof window === 'undefined') return [];
  const list = safeParse<StoredBoard[]>(window.localStorage.getItem(KEY), []);
  if (!Array.isArray(list)) return [];
  return list.filter((b) => b && typeof b.id === 'string' && Array.isArray(b.elements));
}

export function saveBoards(boards: StoredBoard[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(boards.slice(0, MAX_BOARDS)));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveBoardId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ACTIVE_KEY);
}

export function saveActiveBoardId(id: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.localStorage.setItem(ACTIVE_KEY, id);
    else window.localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* ignore */
  }
}

export function makeId(prefix = 'board'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Lightweight summary used by the "My boards" picker. */
export function boardToScene(board: StoredBoard): SceneFile {
  return {
    type: 'bitfarm-scene',
    version: 1,
    title: board.title,
    viewport: board.viewport ?? { x: 0, y: 0, zoom: 1 },
    background: board.background || '#faf7f2',
    elements: board.elements,
  };
}
