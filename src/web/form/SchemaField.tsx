import { Button } from '@web/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@web/components/ui/select';
import { MarkdownWidget } from './MarkdownWidget';
import { OpenSetWidget } from './OpenSetWidget';
import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, X } from 'lucide-react';
import {
  defaultValueFor,
  effective,
  kindOptions,
  containsChoices,
  variantChoices,
  type EffectiveSchema,
  type VariantChoice,
  type SchemaNode,
} from '@shared/schema';
import { insertOps, listRanker, sortMoves } from '@shared/order';
import { buildPointer } from '@shared/pointer';
import type { ResolvedItem, Succession } from '@shared/types';
import { BLOCKS, blockOf, type BlockId } from './blocks';
import { Block } from './Block';
import { ManageFieldsDialog } from './ManageFieldsDialog';
import { manageRows, type ManageRow } from './manageRows';
import { PinScope, pinKey, setPinned, usePinScope, usePins } from './pins';
import { hasInfo, setBlockOpen } from './blockState';
import { findingsAt, useForm } from './context';
import { IconButton } from '../IconButton';
import { RemoveField } from './RemoveField';
import { FieldLabel } from './FieldLabel';
import { useHelpMode } from '../settings';
import {
  BooleanWidget,
  NumberWidget,
  RawYamlWidget,
  EntryIdWidget,
  RefTargetWidget,
  SelectWidget,
  TextWidget,
} from './widgets';

interface FieldProps {
  node: SchemaNode;
  value: unknown;
  /** JSON Pointer of this field in the open file. */
  pointer: string;
  label?: string;
  required?: boolean;
  /** Show a control to remove this field from its parent (optional object fields only). */
  removable?: boolean;
  /** Keys not to show (the caller edits them elsewhere). */
  hide?: string[];
  /** The caller already shows this field's name as a heading. */
  bare?: boolean;
  /** Group this object's fields into titled blocks (an entry, or the document). */
  blocks?: boolean;
}

type Widget =
  'ref' | 'select' | 'boolean' | 'number' | 'markdown' | 'text' | 'object' | 'list' | 'raw';

/** Pick a widget from what the schema says the field is, never from its name. */
function pickWidget(eff: EffectiveSchema, value: unknown): Widget {
  if (eff.refNames.some((n) => n.startsWith('common/ref#/$defs/to'))) return 'ref';
  if (eff.enum && eff.enum.length) return 'select';
  const type =
    eff.type ??
    (Array.isArray(value)
      ? 'array'
      : value !== null && typeof value === 'object'
        ? 'object'
        : typeof value);
  switch (type) {
    case 'boolean':
      return 'boolean';
    case 'integer':
    case 'number':
      return 'number';
    case 'string':
      return eff.refNames.includes('common/markdown') ? 'markdown' : 'text';
    case 'object':
      return eff.properties.length > 0 && !eff.keyPattern ? 'object' : 'raw';
    case 'array':
      return eff.items ? 'list' : 'raw';
    default:
      return 'raw';
  }
}

/** Plain-text first line of a (possibly Markdown) schema description. */
const brief = (text?: string) => text?.replace(/`/g, '').split('\n')[0];

export function SchemaField({
  node,
  value,
  pointer,
  label,
  required,
  removable,
  hide,
  bare,
  blocks,
}: FieldProps) {
  const ctx = useForm();
  const eff = effective(ctx.bundle, node, value);
  const widget = pickWidget(eff, value);
  const [error, setError] = useState<string | null>(null);

  const commit = (v: unknown) => {
    setError(null);
    ctx
      .apply([v === undefined ? { op: 'remove', pointer } : { op: 'set', pointer, value: v }])
      .catch((e: Error) => setError(e.message));
  };
  const common = { pointer, value, onCommit: commit, required };

  let body;
  switch (widget) {
    case 'ref':
      body = <RefTargetWidget {...common} />;
      break;
    case 'select':
      body = <SelectWidget {...common} options={eff.enum ?? []} />;
      break;
    case 'boolean':
      body = <BooleanWidget {...common} />;
      break;
    case 'number':
      body = <NumberWidget {...common} />;
      break;
    case 'markdown':
      body = <MarkdownWidget {...common} />;
      break;
    case 'text': {
      const standard = eff.suggestions?.filter((s): s is string => typeof s === 'string') ?? [];
      const placeholder = typeof eff.example === 'string' ? eff.example : undefined;
      body = isEntryId(pointer) ? (
        <EntryIdWidget {...common} />
      ) : standard.length ? (
        <OpenSetWidget
          {...common}
          standard={standard}
          usage={ctx.usage(pointer)}
          namespacePattern={eff.namespacePattern}
          namespace={ctx.namespace}
        />
      ) : (
        <TextWidget {...common} placeholder={placeholder} />
      );
      break;
    }
    case 'object':
      body = <ObjectFields eff={eff} value={value} pointer={pointer} hide={hide} blocks={blocks} />;
      break;
    case 'list':
      body = <ListField eff={eff} value={value} pointer={pointer} label={label} />;
      break;
    default:
      body = <RawYamlWidget {...common} />;
  }

  const grouped = widget === 'object' || widget === 'list';
  return (
    <FieldShell
      pointer={pointer}
      label={label}
      required={required}
      removable={removable && value !== undefined}
      value={value}
      description={brief(eff.description)}
      grouped={grouped}
      bare={bare}
      error={error}
      inline={widget === 'boolean'}
    >
      {body}
    </FieldShell>
  );
}

function FieldShell(props: {
  pointer: string;
  label?: string;
  required?: boolean;
  removable?: boolean;
  value?: unknown;
  description?: string;
  grouped: boolean;
  bare?: boolean;
  inline?: boolean;
  error: string | null;
  children: React.ReactNode;
}) {
  const ctx = useForm();
  const helpMode = useHelpMode();
  const help = props.grouped ? undefined : props.description;
  const findings = findingsAt(ctx, props.pointer);
  // A leaf field also lights up when the focus is somewhere inside it (e.g. inside raw YAML).
  const focused =
    ctx.focus === props.pointer ||
    (!props.grouped && (ctx.focus?.startsWith(`${props.pointer}/`) ?? false));
  const classes = [
    'field',
    props.grouped && 'field--group',
    props.inline && 'field--inline',
    focused && 'field--focus',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} data-pointer={props.pointer}>
      {props.label && !props.bare ? (
        <div className="field-head">
          <FieldLabel
            pointer={props.pointer}
            label={props.label}
            required={props.required}
            help={help}
          />
          {props.removable ? (
            <RemoveField pointer={props.pointer} label={props.label} value={props.value} />
          ) : null}
        </div>
      ) : null}
      {help ? (
        // Outside `inline` mode the label carries the text as a tooltip; it stays here for
        // screen readers. A field without a label has nowhere else to show it.
        <div
          className={helpMode === 'inline' || !props.label ? 'field-help' : 'field-help sr-only'}
        >
          {help}
        </div>
      ) : null}
      {props.children}
      {props.error ? <div className="field-note field-note--error">{props.error}</div> : null}
      {findings.map((f, i) => (
        <div key={i} className={`field-note field-note--${f.severity}`}>
          {f.rule ? <strong>{f.rule}: </strong> : null}
          {f.message}
          {f.fix ? <div className="muted">{f.fix}</div> : null}
        </div>
      ))}
    </div>
  );
}

function ObjectFields({
  eff,
  value,
  pointer,
  hide = [],
  blocks,
}: {
  eff: EffectiveSchema;
  value: unknown;
  pointer: string;
  hide?: string[];
  blocks?: boolean;
}) {
  const ctx = useForm();
  const obj = (value !== null && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const pins = usePins();
  const inherited = usePinScope();
  const [managing, setManaging] = useState<BlockId | null>(null);
  // The entry kind scopes what the viewer chose to see; nested objects inherit it.
  const scope = blocks ? (typeof obj.kind === 'string' ? obj.kind : 'document') : inherited;
  const at = (key: string) => `${pointer}${buildPointer([key])}`;
  const declared = eff.properties.filter((p) => !hide.includes(p.key));
  // Shown: it has a value, the schema requires it, or the viewer asked for it.
  const isShown = (p: (typeof declared)[number]) =>
    p.key in obj || eff.required.includes(p.key) || !!pins[pinKey(scope, at(p.key))];
  const shown = declared.filter(isShown);
  const addable = declared.filter((p) => !shown.includes(p));
  const known = new Set(eff.properties.map((p) => p.key));
  const unknown = Object.keys(obj).filter((k) => !known.has(k) && !hide.includes(k));

  const field = (p: (typeof declared)[number], bare = false) => (
    <SchemaField
      key={p.key}
      bare={bare}
      node={p.node}
      value={obj[p.key]}
      pointer={`${pointer}${buildPointer([p.key])}`}
      label={p.key}
      required={eff.required.includes(p.key)}
      removable={!bare && !eff.required.includes(p.key)}
    />
  );
  // Blocks keep the schema's own order inside each; an empty block is not drawn.
  const byBlock = new Map<BlockId, typeof declared>();
  if (blocks)
    for (const p of declared) {
      const e = effective(ctx.bundle, p.node, obj[p.key]);
      const id = blockOf(e, pickWidget(e, obj[p.key]));
      byBlock.set(id, [...(byBlock.get(id) ?? []), p]);
    }

  const managed = managing ? (byBlock.get(managing) ?? []) : [];
  const allRows = manageRows(ctx.bundle, managed, eff.required, obj, pointer, scope, pins);
  // A block that is one group (metadata) lists the group's fields, not the group above them.
  const only = allRows.length === 1 ? allRows[0] : undefined;
  const rows = only?.locked && only.children.length > 0 ? only.children : allRows;
  const keysOf = (rs: ManageRow[]): string[] => rs.flatMap((r) => [r.key, ...keysOf(r.children)]);

  return (
    <PinScope.Provider value={scope}>
      <div className="object">
        {blocks
          ? BLOCKS.filter((b) => byBlock.has(b.id)).map((b) => {
              const candidates = byBlock.get(b.id) ?? [];
              const props = candidates.filter(isShown);
              const pointerOf = (p: (typeof declared)[number]) => at(p.key);
              const only = props.length === 1 ? props[0] : undefined;
              const list = only ? obj[only.key] : undefined;
              // Alone in the block, a list is what the block is about: it takes the field's name.
              const title =
                only && b.id === 'content'
                  ? only.key.charAt(0).toUpperCase() + only.key.slice(1)
                  : b.title;
              // A block that holds just the field it is named after would say it twice: the
              // heading stands for the field, and its remove button moves up beside it.
              const bare =
                !!only && only.key.replace(/^\$/, '').toLowerCase() === title.toLowerCase();
              const removable =
                bare && only && !eff.required.includes(only.key) && list !== undefined;
              return (
                <Block
                  key={b.id}
                  id={b.id}
                  title={title}
                  scope={scope}
                  count={Array.isArray(list) ? list.length : undefined}
                  filled={b.id === 'basics' || props.some((p) => hasInfo(obj[p.key]))}
                  working={props.some(
                    (p) => ctx.focus === pointerOf(p) || ctx.focus?.startsWith(`${pointerOf(p)}/`),
                  )}
                  empty={props.length === 0}
                  onManage={() => setManaging(b.id)}
                  action={
                    removable ? (
                      <RemoveField pointer={pointerOf(only)} label={only.key} value={list} />
                    ) : undefined
                  }
                >
                  {props.map((p) => field(p, bare))}
                </Block>
              );
            })
          : shown.map((p) => field(p))}
        {unknown.map((k) => (
          <div key={k} className="field" data-pointer={`${pointer}${buildPointer([k])}`}>
            <div className="field-head">
              <label className="field-label" htmlFor={`${pointer}${buildPointer([k])}`}>
                {k} <span className="badge">not in schema</span>
              </label>
              <RemoveField pointer={`${pointer}${buildPointer([k])}`} label={k} value={obj[k]} />
            </div>
            <RawYamlWidget
              pointer={`${pointer}${buildPointer([k])}`}
              value={obj[k]}
              onCommit={(v) =>
                void ctx.apply([
                  v === undefined
                    ? { op: 'remove', pointer: `${pointer}${buildPointer([k])}` }
                    : { op: 'set', pointer: `${pointer}${buildPointer([k])}`, value: v },
                ])
              }
            />
          </div>
        ))}
        {!blocks && addable.length > 0 ? (
          <Select
            value=""
            onValueChange={(key) => {
              const prop = addable.find((p) => p.key === key);
              if (!prop) return;
              void ctx.apply([
                {
                  op: 'set',
                  pointer: `${pointer}${buildPointer([prop.key])}`,
                  value: defaultValueFor(ctx.bundle, prop.node),
                },
              ]);
            }}
          >
            <SelectTrigger aria-label="Add field" className="w-auto">
              <SelectValue placeholder="+ Add field…" />
            </SelectTrigger>
            <SelectContent>
              {addable.map((p) => (
                <SelectItem key={p.key} value={p.key}>
                  {p.key}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {blocks ? (
          <ManageFieldsDialog
            open={managing !== null}
            title={BLOCKS.find((b) => b.id === managing)?.title ?? ''}
            rows={rows}
            onToggle={(key, on) => {
              setPinned(key, on);
              // A field the viewer just asked for must not appear in a closed block.
              if (on && managing) setBlockOpen(`${scope}/${managing}`, true);
            }}
            onReset={() => keysOf(rows).forEach((k) => setPinned(k, false))}
            onClose={() => setManaging(null)}
          />
        ) : null}
      </div>
    </PinScope.Provider>
  );
}

/** An entry's own id (`/entries/3/id`, `/shared/0/id`, or `/id` in a standalone entry file). */
const isEntryId = (pointer: string) => /^(\/(entries|shared)\/\d+)?\/id$/.test(pointer);

const LABEL_MAX = 120;

/** An item that only points elsewhere has no text of its own: say where, like `same-as shared-a11y#x`. */
function pointerText(refs: unknown): string | undefined {
  const first = (Array.isArray(refs) ? refs : []).find(
    (r): r is Record<string, unknown> =>
      typeof r === 'object' &&
      r !== null &&
      (typeof r.to === 'string' || typeof r.href === 'string'),
  );
  if (!first) return undefined;
  return [first.rel, first.to ?? first.href].filter((v) => typeof v === 'string').join(' ');
}

/**
 * A short human label for a list item, read from whatever identifying text it has. An item with a
 * requirement `level` (a guideline) gets it as a prefix, like "SHOULD", so a collapsed item still
 * says how strongly it is meant.
 */
function itemParts(
  item: unknown,
  index: number,
  reused?: Record<string, unknown>,
): { prefix: string; text: string } {
  if (typeof item === 'string') return { prefix: '', text: item };
  if (item && typeof item === 'object') {
    // An item that reuses another is read as its effective content (§4): its own fields over the
    // reused ones.
    const o = { ...reused, ...(item as Record<string, unknown>) };
    const level = typeof o.level === 'string' ? o.level.replace(/-/g, ' ').toUpperCase() : '';
    const kind = typeof o.kind === 'string' ? o.kind : '';
    const found =
      ['title', 'name', 'term', 'statement', 'id', 'to', 'href', 'subject']
        .map((k) => o[k])
        .find((v): v is string => typeof v === 'string' && v !== '') ?? pointerText(o.refs);
    const text = [kind, found].filter(Boolean).join(': ');
    if (text || level) {
      return {
        prefix: level,
        text: text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text,
      };
    }
  }
  return { prefix: '', text: `#${index + 1}` };
}

function ListField({
  eff,
  value,
  pointer,
  label,
}: {
  eff: EffectiveSchema;
  value: unknown;
  pointer: string;
  label?: string;
}) {
  const ctx = useForm();
  const items = Array.isArray(value) ? value : [];
  const reusing = (i: number) => ctx.reused(`${pointer}/${i}`);
  const itemNode = eff.items as SchemaNode;
  const itemEff = effective(ctx.bundle, itemNode, undefined);

  // Lists of plain strings (tags, aliases) are one line each in a textarea.
  if (itemEff.type === 'string' && !itemEff.variantNodes) {
    return (
      <TextWidget
        pointer={pointer}
        value={items.join('\n')}
        multiline
        onCommit={(v) => {
          const list =
            typeof v === 'string'
              ? v
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [];
          void ctx.apply([
            list.length ? { op: 'set', pointer, value: list } : { op: 'remove', pointer },
          ]);
        }}
        placeholder="One per line"
      />
    );
  }

  // Sections, and guideline items by level, have an order the style guide asks for.
  const rank = label ? listRanker(ctx.bundle, label, itemNode) : null;
  /**
   * Put a ready item in the list (making the list, if the field was empty): at the end, or where the
   * style guide puts it, when the list has an order.
   */
  const put = (item: unknown) =>
    void ctx.apply(
      Array.isArray(value)
        ? insertOps(pointer, value, item, rank).ops
        : [{ op: 'set', pointer, value: [item] }],
    );
  // Guideline items out of order can be sorted by level. Only when every item states a level: one
  // that points elsewhere takes its target's, which is not known here.
  const sorting =
    label === 'items' &&
    rank &&
    items.length > 1 &&
    items.every((i) => typeof (i as { level?: unknown })?.level === 'string')
      ? sortMoves(items, rank)
      : null;
  const add = (seed: unknown, node: SchemaNode) => put(defaultValueFor(ctx.bundle, node, seed));
  /**
   * The new item for a variant: its required fields, then whatever the item schema adds because of
   * them (an item that states its own rule needs a `level`; one that points elsewhere does not). If
   * the item schema cannot use that start, the variant begins it on its own: a pointer starts from
   * its own `rel` and `to`.
   */
  const startOf = (choice: VariantChoice): [unknown, SchemaNode] => {
    if (choice.text) return [undefined, choice.node];
    const viaItem = defaultValueFor(ctx.bundle, itemNode, choice.seed);
    return typeof viaItem === 'object' && viaItem !== null
      ? [choice.seed, itemNode]
      : [choice.seed, choice.node];
  };
  // What this list must hold at least one of (a pointing guideline item: a same-as pointer or a
  // relates-to link). Offered first, with `rel` already set, until one is there.
  const required = containsChoices(ctx.bundle, eff);
  const needed = required.length > 0 && !required.some((c) => items.some((i) => c.satisfiedBy(i)));
  const kinds = kindOptions(ctx.bundle, itemNode);
  const variants =
    !kinds.length && itemEff.variantNodes && itemEff.variantNodes.length > 1
      ? itemEff.variantNodes
      : [];

  return (
    <div className="list">
      {items.map((item, i) => (
        <ListItem
          key={i}
          pointer={`${pointer}/${i}`}
          listPointer={pointer}
          index={i}
          count={items.length}
          {...itemParts(item, i, reusing(i)?.content)}
          reused={reusing(i)}
          succession={ctx.succession(`${pointer}/${i}`)}
          startOpen={items.length <= 3}
        >
          <SchemaField node={itemNode} value={item} pointer={`${pointer}/${i}`} hide={undefined} />
        </ListItem>
      ))}
      {sorting ? (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          title="Order the items as the style guide asks: the strongest requirement first."
          onClick={() =>
            void ctx.apply(sorting.map((m) => ({ op: 'move' as const, pointer, ...m })))
          }
        >
          Sort by level
        </Button>
      ) : null}
      {kinds.length > 0 ? (
        <Select value="" onValueChange={(k) => add({ kind: k }, itemNode)}>
          <SelectTrigger aria-label={`Add ${label ?? 'item'}`} className="w-auto">
            <SelectValue placeholder={`+ Add ${label ?? 'item'}…`} />
          </SelectTrigger>
          <SelectContent>
            {kinds.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : variants.length ? (
        <div className="list-add">
          {needed
            ? required.map((choice) => (
                <Button
                  key={choice.label}
                  variant="outline"
                  onClick={() => put(structuredClone(choice.seed))}
                >
                  + Add {choice.label}
                </Button>
              ))
            : null}
          {variantChoices(ctx.bundle, variants, itemNode).map((choice, i) => (
            <Button
              key={i}
              variant="outline"
              title={choice.description}
              onClick={() => add(...startOf(choice))}
            >
              + Add {choice.label}
            </Button>
          ))}
        </div>
      ) : (
        <Button variant="outline" onClick={() => add(undefined, itemNode)}>
          + Add {label ?? 'item'}
        </Button>
      )}
    </div>
  );
}

/** What replaces a deprecated trait or value (§7). With several, none is chosen here. */
function ReplacedNote({ succession }: { succession: Succession }) {
  return (
    <p className="field-note">
      Replaced by {succession.replacedBy.join(', ')}.
      {succession.choose
        ? ' There is more than one successor: the deprecation notice says which to use when.'
        : ''}
    </p>
  );
}

/** What a reader sees for an item that reuses another: the content it takes from what it reuses. */
function ReusedContent({ item }: { item: ResolvedItem }) {
  const fields = Object.entries(item.content ?? {}).filter(([, v]) => typeof v === 'string');
  return (
    <div className="reused-content">
      <p className="field-note">
        Reuses {item.reuses}
        {item.origin && item.origin !== item.reuses ? `, which takes it from ${item.origin}` : ''}.
        Edit the content there; this is what a reader sees here.
      </p>
      <dl>
        {fields.map(([field, value]) => (
          <div key={field}>
            <dt>{field}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ListItem(props: {
  pointer: string;
  listPointer: string;
  index: number;
  count: number;
  /** The resolver's view of an item that reuses another (§4): its effective content and source. */
  reused?: ResolvedItem;
  /** What replaces a deprecated trait or trait value (§7). */
  succession?: Succession;
  /** A requirement level shown in front of the text, like `SHOULD`. */
  prefix: string;
  text: string;
  startOpen: boolean;
  children: React.ReactNode;
}) {
  const ctx = useForm();
  // The user's own toggle wins; otherwise open small lists and the item holding the focused field.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open =
    toggled ?? (props.startOpen || (ctx.focus?.startsWith(`${props.pointer}/`) ?? false));
  const move = (to: number) =>
    void ctx.apply([{ op: 'move', pointer: props.listPointer, from: props.index, to }]);
  return (
    <div className="item-card" data-pointer={`${props.pointer}#item`}>
      <div className="list-item-head">
        <button
          type="button"
          className="link-button"
          onClick={() => setToggled(!open)}
          aria-expanded={open}
        >
          {open ? (
            <ChevronDown aria-hidden className="inline size-4 align-text-bottom" />
          ) : (
            <ChevronRight aria-hidden className="inline size-4 align-text-bottom" />
          )}{' '}
          {props.prefix ? <span className="list-item-prefix">{props.prefix}</span> : null}
          {props.prefix && props.text ? ': ' : null}
          {props.text}
          {props.reused ? (
            <>
              {' '}
              <span className="badge" title={`Reuses ${props.reused.reuses}`}>
                reused
              </span>
            </>
          ) : null}
          {props.succession ? (
            <>
              {' '}
              <span
                className="badge"
                title={`Replaced by ${props.succession.replacedBy.join(', ')}`}
              >
                replaced
              </span>
            </>
          ) : null}
        </button>
        <span className="list-item-actions">
          <IconButton
            variant="ghost"
            size="icon-xs"
            disabled={props.index === 0}
            onClick={() => move(props.index - 1)}
            label="Move up"
          >
            <ArrowUp className="text-muted-foreground" />
          </IconButton>
          <IconButton
            variant="ghost"
            size="icon-xs"
            disabled={props.index === props.count - 1}
            onClick={() => move(props.index + 1)}
            label="Move down"
          >
            <ArrowDown className="text-muted-foreground" />
          </IconButton>
          <IconButton
            variant="ghost"
            size="icon-xs"
            onClick={() => void ctx.apply([{ op: 'remove', pointer: props.pointer }])}
            label="Remove"
          >
            <X className="text-muted-foreground" />
          </IconButton>
        </span>
      </div>
      {open ? (
        <div className="list-item-body">
          {props.succession ? <ReplacedNote succession={props.succession} /> : null}
          {props.reused ? <ReusedContent item={props.reused} /> : null}
          {props.children}
        </div>
      ) : null}
    </div>
  );
}
