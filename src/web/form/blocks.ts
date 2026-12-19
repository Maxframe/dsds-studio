import type { EffectiveSchema } from '@shared/schema';

/**
 * The blocks an entry's (or the document's) top-level fields are grouped into, in the order they
 * are shown. A field's block comes from what its schema says it is, never from its name, so a new
 * schema version lands its fields in a sensible block without any change here. The titles are
 * written for people and borrow the schema's words where they fit.
 */
export const BLOCKS = [
  { id: 'basics', title: 'Basics' },
  { id: 'metadata', title: 'Metadata' },
  { id: 'content', title: 'Content' },
  { id: 'relations', title: 'Relations' },
  { id: 'extensions', title: 'Extensions' },
] as const;
export type BlockId = (typeof BLOCKS)[number]['id'];

/**
 * - extensions: the tool-specific escape hatch (`common/extensions`)
 * - relations: pointers to other entries and resources (`common/ref`)
 * - basics: single values (text, choices, numbers, switches)
 * - metadata: grouped values (an object; `metadata` is the only one in DSDS 0.23.1)
 * - content: everything list-shaped that is not a pointer: sections, traits, specs
 */
export function blockOf(eff: EffectiveSchema, widget: string): BlockId {
  if (eff.refNames.some((n) => n.startsWith('common/extensions'))) return 'extensions';
  if (eff.refNames.some((n) => n.startsWith('common/ref'))) return 'relations';
  if (widget === 'object') return 'metadata';
  if (widget === 'list' || widget === 'raw') return 'content';
  return 'basics';
}
