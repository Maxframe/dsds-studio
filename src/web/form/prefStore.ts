import { useSyncExternalStore } from 'react';

/**
 * A small per-viewer store of `string -> boolean`, kept in localStorage and shared by every
 * component that reads it. Layout choices (which block is open, which empty field is shown) live
 * here and never in the document.
 */
export function createPrefStore(storageKey: string) {
  let state: Record<string, boolean> | null = null;
  const listeners = new Set<() => void>();

  const load = (): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) ?? '{}') as Record<string, unknown>;
      for (const [k, v] of Object.entries(raw)) if (typeof v === 'boolean') out[k] = v;
    } catch {
      /* per-viewer convenience only */
    }
    return out;
  };
  const current = () => (state ??= load());
  const save = (next: Record<string, boolean>) => {
    state = next;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* per-viewer convenience only */
    }
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };

  return {
    set: (key: string, value: boolean) => save({ ...current(), [key]: value }),
    /** Forget a choice, so the default applies again. */
    unset: (key: string) => {
      const rest = { ...current() };
      delete rest[key];
      save(rest);
    },
    reset: () => {
      state = {};
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* per-viewer convenience only */
      }
      listeners.forEach((l) => l());
    },
    /** The whole map; a new object whenever something changes. */
    useAll: () => useSyncExternalStore(subscribe, current),
  };
}
