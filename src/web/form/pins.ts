import { createContext, useContext } from 'react';
import { createPrefStore } from './prefStore';

/**
 * Fields the viewer asked to see even while they are empty. A field is shown when it has a value,
 * is required, or is pinned here. Stored per viewer, by entry kind and the field's place in the
 * schema (list positions dropped, so every section or relation shares one choice).
 */
const store = createPrefStore('dsds-studio.fields');

export const setPinned = (key: string, pinned: boolean) =>
  pinned ? store.set(key, true) : store.unset(key);
export const resetPins = store.reset;
export const usePins = store.useAll;

/** The entry kind the fields below belong to; part of every pin's key. */
export const PinScope = createContext('document');
export const usePinScope = () => useContext(PinScope);

/** `component/metadata/origin/note` for `/entries/3/metadata/origin/note` in a component. */
export function pinKey(scope: string, pointer: string): string {
  return `${scope}${pointer.replace(/^\/(entries|shared)\/\d+/, '').replace(/\/\d+/g, '')}`;
}

/** True below an entry's (or the document's) blocks: nested groups follow the same conventions. */
export const InBlocks = createContext(false);
export const useInBlocks = () => useContext(InBlocks);
