import { createPrefStore } from './prefStore';

/** Whether each block is open, by `<entry kind>/<block>`. A block with no entry has no choice yet. */
const store = createPrefStore('dsds-studio.blocks');

/** Remember that a block was opened or closed. A per-viewer convenience, never part of the document. */
export const setBlockOpen = store.set;
/** Forget what was remembered (tests, and the day there is a "reset layout"). */
export const resetBlocks = store.reset;
/** What the viewer chose for a block: undefined until they have clicked it. */
export const useBlockChoice = (key: string): boolean | undefined => store.useAll()[key];

/** Has a value that says something: not unset, blank, or an empty list or object. */
export function hasInfo(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.some(hasInfo);
  if (typeof v === 'object') return Object.values(v).some(hasInfo);
  return true;
}
