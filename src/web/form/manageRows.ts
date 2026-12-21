import { effective, type SchemaBundle, type SchemaNode } from '@shared/schema';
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

const MAX_DEPTH = 3;

/**
 * The fields of an object, as rows. A field is locked on when the schema requires it or the
 * document already holds a value (hiding it would hide data); otherwise it is on when pinned.
 */
export function manageRows(
  bundle: SchemaBundle,
  items: { key: string; node: SchemaNode }[],
  required: string[],
  obj: Record<string, unknown>,
  pointer: string,
  scope: string,
  pins: Record<string, boolean>,
  depth = 0,
  /** The object these fields sit in is shown, so what it requires is shown too. */
  parentOn = true,
): ManageRow[] {
  return items.map(({ key, node }) => {
    const at = `${pointer}${buildPointer([key])}`;
    const value = obj[key];
    const locked: ManageRow['locked'] =
      parentOn && required.includes(key) ? 'required' : key in obj ? 'value' : undefined;
    const k = pinKey(scope, at);
    const eff = effective(bundle, node, value);
    const isObject =
      eff.properties.length > 0 &&
      !eff.keyPattern &&
      !Array.isArray(value) &&
      (eff.type === 'object' || (value !== null && typeof value === 'object'));
    const checked = !!locked || !!pins[k];
    return {
      key: k,
      label: key,
      checked,
      locked,
      children:
        isObject && depth < MAX_DEPTH
          ? manageRows(
              bundle,
              eff.properties,
              eff.required,
              value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {},
              at,
              scope,
              pins,
              depth + 1,
              checked,
            )
          : [],
    };
  });
}
