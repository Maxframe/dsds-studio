import { escapePointerSegment } from '../pointer';
import type { SchemaBundle } from './bundle';
import { effective, nodeOf, propertyOf, type SchemaNode } from './effective';

export interface NamespacedValue {
  /** JSON Pointer of the field in its document. */
  pointer: string;
  /** What it holds, e.g. `acme.widget`. */
  value: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Every field of a document that holds a namespaced custom value (`acme.widget`), found by what the
 * schema says about the field (an open set that accepts a namespaced pattern), not by its name. A
 * well-known value in the same field (`component`) is not one. `isBase` tells a base document, a
 * list of entries, from a document that is one entry.
 */
export function namespacedValues(
  bundle: SchemaBundle,
  value: unknown,
  isBase: boolean,
): NamespacedValue[] {
  const out: NamespacedValue[] = [];
  const walk = (node: SchemaNode, v: unknown, pointer: string, depth: number): void => {
    if (depth > 40) return;
    const eff = effective(bundle, node, v);
    if (typeof v === 'string') {
      if (eff.namespacePattern && new RegExp(eff.namespacePattern).test(v) && v.includes('.'))
        out.push({ pointer, value: v });
    } else if (Array.isArray(v)) {
      if (eff.items)
        v.forEach((item, i) => walk(eff.items as SchemaNode, item, `${pointer}/${i}`, depth + 1));
    } else if (isRecord(v)) {
      for (const [key, child] of Object.entries(v)) {
        const prop = eff.properties.find((p) => p.key === key);
        if (prop) walk(prop.node, child, `${pointer}/${escapePointerSegment(key)}`, depth + 1);
      }
    }
  };

  const root = nodeOf(bundle.documentFragment());
  if (isBase) {
    walk(root, value, '', 0);
  } else {
    const entries = propertyOf(bundle, effective(bundle, root, {}), 'entries', {});
    if (entries?.items) walk(entries.items, value, '', 0);
  }
  return out;
}

/** The namespace of a value: everything before its last dot (`acme.ui.chart` is in `acme.ui`). */
export const namespaceOf = (value: string): string => value.slice(0, value.lastIndexOf('.'));
