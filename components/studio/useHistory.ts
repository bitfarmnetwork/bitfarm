'use client';

import { useCallback, useRef, useState } from 'react';
import type { Element } from '@/lib/studio/types';

type Snapshot = { elements: Element[]; selected: string[] };

const MAX_HISTORY = 80;

function cloneElements(elements: Element[]): Element[] {
  // Elements are treated as immutable; shallow array copy is enough because
  // every mutation produces new element objects.
  return elements.slice();
}

/**
 * Snapshot based undo/redo. Call `commit(nextElements, nextSelection)` after
 * every user-visible change. `history` entries store the state *before* the
 * change so `undo` can restore it.
 */
export function useHistory(initial: Element[] = []) {
  const [elements, setElements] = useState<Element[]>(initial);
  const [selected, setSelectedState] = useState<string[]>([]);
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const latest = useRef<Snapshot>({ elements: initial, selected: [] });
  const [, force] = useState(0);

  const bump = useCallback(() => force((v) => v + 1), []);
  const txSnapshot = useRef<Snapshot | null>(null);

  /** Captures the current state before a live drag; pair with transactionCommit(). */
  const transactionStart = useCallback(() => {
    txSnapshot.current = { elements: cloneElements(latest.current.elements), selected: latest.current.selected.slice() };
  }, []);

  /** Pushes the captured snapshot onto the undo stack if the state changed. */
  const transactionCommit = useCallback(() => {
    const snap = txSnapshot.current;
    txSnapshot.current = null;
    if (!snap) return;
    const now = latest.current.elements;
    const same = now.length === snap.elements.length && now.every((el, i) => el === snap.elements[i]);
    if (same) return;
    past.current.push(snap);
    if (past.current.length > MAX_HISTORY) past.current.shift();
    future.current = [];
    bump();
  }, [bump]);

  const transactionCancel = useCallback(() => {
    const snap = txSnapshot.current;
    txSnapshot.current = null;
    if (!snap) return;
    latest.current = snap;
    setElements(snap.elements);
    setSelectedState(snap.selected);
    bump();
  }, [bump]);

  const setSelection = useCallback((next: string[] | ((prev: string[]) => string[])) => {
    setSelectedState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      latest.current = { elements: latest.current.elements, selected: value };
      return value;
    });
  }, []);

  /** Replace elements without recording history (use for live drag frames). */
  const update = useCallback((updater: Element[] | ((prev: Element[]) => Element[])) => {
    setElements((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      latest.current = { elements: next, selected: latest.current.selected };
      return next;
    });
  }, []);

  /** Record current state on the undo stack and apply the new state. */
  const commit = useCallback(
    (updater: Element[] | ((prev: Element[]) => Element[]), opts?: { selection?: string[] }) => {
      past.current.push({ elements: cloneElements(latest.current.elements), selected: latest.current.selected.slice() });
      if (past.current.length > MAX_HISTORY) past.current.shift();
      future.current = [];
      setElements((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        latest.current = { elements: next, selected: opts?.selection ?? latest.current.selected };
        return next;
      });
      if (opts?.selection) setSelectedState(opts.selection);
      bump();
    },
    [bump],
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return false;
    future.current.push({ elements: cloneElements(latest.current.elements), selected: latest.current.selected.slice() });
    latest.current = prev;
    setElements(prev.elements);
    setSelectedState(prev.selected);
    bump();
    return true;
  }, [bump]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return false;
    past.current.push({ elements: cloneElements(latest.current.elements), selected: latest.current.selected.slice() });
    latest.current = next;
    setElements(next.elements);
    setSelectedState(next.selected);
    bump();
    return true;
  }, [bump]);

  /** Load a whole scene: resets history. */
  const reset = useCallback((next: Element[], selection: string[] = []) => {
    past.current = [];
    future.current = [];
    latest.current = { elements: next, selected: selection };
    setElements(next);
    setSelectedState(selection);
    bump();
  }, [bump]);

  /** Commit a change that only records history when something actually differs. */
  const commitIfChanged = useCallback(
    (updater: (prev: Element[]) => Element[], opts?: { selection?: string[] }) => {
      const before = latest.current.elements;
      const after = updater(before);
      if (after === before || (after.length === before.length && after.every((el, i) => el === before[i]))) return;
      commit(after, opts);
    },
    [commit],
  );

  return {
    elements,
    selected,
    setSelection,
    update,
    commit,
    commitIfChanged,
    undo,
    redo,
    reset,
    transactionStart,
    transactionCommit,
    transactionCancel,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
