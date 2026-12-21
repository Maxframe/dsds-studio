import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SchemaBundle, effective, nodeOf, propertyOf, type JsonSchema } from '@shared/schema';
import { manageRows, type ManageRow } from '../src/web/form/manageRows';
import { packDir } from './helpers';

const bundle = new SchemaBundle(
  JSON.parse(
    readFileSync(join(packDir(), 'schema/dsds.bundled.schema.json'), 'utf8'),
  ) as JsonSchema,
);
const entryNode = propertyOf(
  bundle,
  effective(bundle, nodeOf(bundle.documentFragment()), {}),
  'entries',
  {},
)!.items!;

const entry = {
  kind: 'component',
  id: 'button',
  name: 'Button',
  description: 'A button.',
  sections: [
    { kind: 'guidelines', for: 'all', title: 'Use', items: [{ level: 'must', statement: 'Do.' }] },
    { kind: 'section', for: 'human', freeform: 'Text' },
  ],
};

function rows(value: object, only: string[]): ManageRow[] {
  const eff = effective(bundle, entryNode, value);
  const items = eff.properties.filter((p) => only.includes(p.key));
  return manageRows(
    bundle,
    items,
    eff.required,
    [value as Record<string, unknown>],
    '',
    'component',
    {},
  );
}
const labels = (r: ManageRow[]) => r.map((x) => x.label);
const find = (r: ManageRow[], label: string) => r.find((x) => x.label === label);

describe('manageRows', () => {
  it('lists the fields of a list item once, for every item', () => {
    const sections = find(rows(entry, ['sections']), 'sections');
    expect(sections?.locked).toBe('value');
    // Fields from both kinds of section appear, each once.
    expect(labels(sections?.children ?? [])).toEqual(
      expect.arrayContaining(['kind', 'for', 'title', 'freeform']),
    );
    expect(new Set(labels(sections?.children ?? [])).size).toBe(sections?.children.length);
  });

  it('locks a field of an item that any item holds, and leaves the rest free', () => {
    const kids = find(rows(entry, ['sections']), 'sections')?.children ?? [];
    expect(find(kids, 'title')?.locked).toBe('value');
    expect(find(kids, 'freeform')?.locked).toBe('value');
    expect(find(kids, 'description')?.locked).toBeUndefined();
  });

  it('keys a choice by place in the schema, not by list position', () => {
    const kids = find(rows(entry, ['sections']), 'sections')?.children ?? [];
    expect(find(kids, 'description')?.key).toBe('component/sections/description');
    const nested = find(find(kids, 'items')?.children ?? [], 'statement');
    expect(nested?.key).toBe('component/sections/items/statement');
  });

  it('does not treat what a hidden group requires as required', () => {
    const eff = effective(bundle, entryNode, {
      kind: 'component',
      id: 'a',
      name: 'A',
      description: 'x',
    });
    const meta = eff.properties.filter((p) => p.key === 'metadata');
    const r = manageRows(bundle, meta, eff.required, [{}], '', 'component', {});
    const preview = find(find(r, 'metadata')?.children ?? [], 'preview');
    expect(find(preview?.children ?? [], 'url')?.locked).toBeUndefined();
  });
});
