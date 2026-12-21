import {
  effective,
  type EffectiveSchema,
  type SchemaBundle,
  type SchemaNode,
} from '@shared/schema';
import { buildPointer } from '@shared/pointer';
import { pinKey } from './pins';

/** One line of the Manage dialog: a field, whether it is shown, and the fields inside it. */
export interface ManageRow {
  /** Where the choice is stored (see `pinKey`). */
  key: string;
  label: string;
  checked: boolean;
  /** Shown whatever the viewer picks: why. */
  locked?: 'required' | 'value';
  children: ManageRow[];
}

type Obj = Record<string, unknown>;
const MAX_DEPTH = 3;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The fields every one of these (one per list item, or just one object) can have. */
function fieldsOf(
  bundle: SchemaBundle,
  node: SchemaNode,
  values: unknown[],
): { items: { key: string; node: SchemaNode }[]; required: string[] } {
  const effs: EffectiveSchema[] = (values.length ? values : [undefined]).map((v) =>
    effective(bundle, node, v),
  );
  const items = new Map<string, { key: string; node: SchemaNode }>();
  for (const e of effs) for (const p of e.properties) if (!items.has(p.key)) items.set(p.key, p);
  // Required only if every item says so: an item of another kind may not have the field at all.
  const required = [...items.keys()].filter((k) => effs.every((e) => e.required.includes(k)));
  return { items: [...items.values()], required };
}

/**
 * The fields of an object, or of every item of a list (they share one choice), as rows. A field
 * is locked on when the schema requires it or any of the documents' objects already holds a
 * value (hiding it would hide data); otherwise it is on when pinned.
 */
export function manageRows(
  bundle: SchemaBundle,
  items: { key: string; node: SchemaNode }[],
  required: string[],
  objs: Obj[],
  pointer: string,
  scope: string,
  pins: Record<string, boolean>,
  depth = 0,
  /** The object these fields sit in is shown, so what it requires is shown too. */
  parentOn = true,
  /** Rows at this level count as shown (a group the block always draws). */
  forceOn = false,
): ManageRow[] {
  return items.map(({ key, node }) => {
    const at = `${pointer}${buildPointer([key])}`;
    const holders = objs.filter((o) => key in o);
    const value = holders[0]?.[key];
    const locked: ManageRow['locked'] =
      parentOn && required.includes(key) ? 'required' : holders.length > 0 ? 'value' : undefined;
    const k = pinKey(scope, at);
    const checked = forceOn || !!locked || !!pins[k];
    const eff = effective(bundle, node, value);

    let children: ManageRow[] = [];
    if (depth < MAX_DEPTH) {
      const kids = objs.flatMap((o) => (isObj(o[key]) ? [o[key]] : []));
      const listed = objs.flatMap((o) => (Array.isArray(o[key]) ? (o[key] as unknown[]) : []));
      const isGroup = eff.properties.length > 0 && !eff.keyPattern && !Array.isArray(value);
      if (isGroup && (eff.type === 'object' || kids.length > 0)) {
        children = manageRows(
          bundle,
          eff.properties,
          eff.required,
          kids,
          at,
          scope,
          pins,
          depth + 1,
          checked,
        );
      } else if (eff.items && (eff.type === 'array' || Array.isArray(value))) {
        // A list: every item shows the same fields, so one set of rows stands for all of them.
        const f = fieldsOf(bundle, eff.items, listed.filter(isObj));
        if (f.items.length > 0)
          children = manageRows(
            bundle,
            f.items,
            f.required,
            listed.filter(isObj),
            `${at}/0`,
            scope,
            pins,
            depth + 1,
            checked,
          );
      }
    }
    return { key: k, label: key, checked, locked, children };
  });
}
