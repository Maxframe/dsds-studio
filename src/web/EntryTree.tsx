import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { cn } from '@web/lib/utils';
import { Button } from '@web/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@web/components/ui/collapsible';
import { EntryMenu } from './EntryMenu';
import { IdNodes } from './IdGroup';
import { TreeSearch } from './TreeSearch';
import { IconButton } from './IconButton';
import { buildIdTree, matchesQuery, pathTo } from '@shared/idTree';
import { kindLabels } from '@shared/namespaced';
import { insertOps, listRanker } from '@shared/order';
import { NewEntryForm, type NewEntry } from './NewEntry';
import { baseDocument, documentText } from '@shared/documents';
import type { SchemaBundle, SchemaNode } from '@shared/schema';
import { defaultValueFor, effective, kindOptions, propertyOf } from '@shared/schema';
import type { EditOp, EntrySummary, ProjectOverview, ValidationResult } from '@shared/types';

export type Selection =
  | { type: 'document'; file: string }
  /** A file edited as text: not a DSDS document, or one with nothing in it yet. */
  | { type: 'text'; file: string }
  | { type: 'entry'; file: string; pointer: string; origin: EntrySummary['origin'] };

export const sameSelection = (a: Selection | null, b: Selection | null) =>
  !!a &&
  !!b &&
  a.type === b.type &&
  a.file === b.file &&
  (a.type !== 'entry' || (b.type === 'entry' && a.pointer === b.pointer));

/** Count findings that belong to an entry (their pointer sits under the entry's). */
function counts(result: ValidationResult | undefined, pointer: string) {
  let errors = 0;
  let warnings = 0;
  for (const f of result?.findings ?? []) {
    if (pointer === '' || f.pointer === pointer || f.pointer.startsWith(`${pointer}/`)) {
      if (f.severity === 'error') errors++;
      else warnings++;
    }
  }
  return { errors, warnings };
}

export const removeHint = (e: EntrySummary) =>
  e.origin === 'standalone'
    ? `Moves ${e.file} to .dsds-trash`
    : 'Removes this entry from the document';

/** Group entries by their `kind` (read from the data), system first, shared last. */
function groupEntries(entries: EntrySummary[]): Array<[string, EntrySummary[]]> {
  const groups = new Map<string, EntrySummary[]>();
  for (const e of entries) {
    const key = e.origin === 'shared' ? 'shared' : (e.kind ?? 'entry');
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const rank = (k: string) => (k === 'system' ? 0 : k === 'shared' ? 2 : 1);
  return [...groups].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
}

/** The list index at the end of an entry's pointer (`/entries/3` is 3). */
const indexOf = (pointer: string) => Number(pointer.slice(pointer.lastIndexOf('/') + 1));

/** The "+" in a group title row, shown with the row's other actions on hover. */
function AddButton(props: { label: string; open: boolean; onClick(): void }) {
  return (
    <IconButton
      variant="ghost"
      size="icon-xs"
      // The row behind it already has the accent background, so hover needs a step beyond it.
      className="hover:bg-foreground/10 data-[state=open]:bg-foreground/10"
      aria-expanded={props.open}
      label={props.label}
      onClick={props.onClick}
    >
      <Plus />
    </IconButton>
  );
}

/** The button of a tree row: ghost, and it truncates its label so nothing wraps or grows the sidebar. */
function TreeButton(props: {
  active: boolean;
  expanded?: boolean;
  title?: string;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      className={cn(
        // The row draws the hover and selected background, so the button itself stays flat.
        'tree-button w-full min-w-0 shrink justify-between gap-1 px-2 font-normal hover:bg-transparent',
      )}
      aria-current={props.active ? 'true' : undefined}
      aria-expanded={props.expanded}
      title={props.title}
      onClick={props.onClick}
    >
      {props.children}
    </Button>
  );
}

export function EntryTree(props: {
  overview: ProjectOverview;
  selection: Selection | null;
  onSelect(s: Selection): void;
  bundle: SchemaBundle | null;
  /** The schema node for items of a base document's `entries`, to offer kinds and defaults. */
  entryItems: SchemaNode | null;
  /** The schema node for items of the base document's `shared` list. */
  sharedItems: SchemaNode | null;
  /** The schema node of a document that lists entries, for the defaults of a new one. */
  docNode: SchemaNode | null;
  /** The namespace a new custom kind gets, so nobody has to type it. */
  namespace: string;
  apply(file: string, ops: EditOp[]): Promise<void>;
  /** Write a new document (`create`), or fill one that is still empty. */
  writeFile(file: string, text: string, create: boolean, single: boolean): Promise<void>;
  onRemove(entry: EntrySummary): void;
  onDuplicate(entry: EntrySummary): void;
}) {
  const { overview, selection, onSelect, bundle, entryItems, sharedItems } = props;
  const baseFile = baseDocument(overview);
  // Which "add" is open: a group's form, or the general one for any kind.
  const [adding, setAdding] = useState<string | 'panel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kinds = bundle && entryItems ? kindOptions(bundle, entryItems) : [];
  // The schema's pattern for a custom kind, so what is typed can be made valid.
  const kindPattern =
    bundle && entryItems
      ? propertyOf(bundle, effective(bundle, entryItems, {}), 'kind', undefined)?.namespacePattern
      : undefined;
  const canAdd = !!bundle && !!entryItems;
  const kindsInUse = new Map<string, number>();
  for (const e of overview.entries) {
    if (e.origin === 'shared' || !e.kind) continue;
    kindsInUse.set(e.kind, (kindsInUse.get(e.kind) ?? 0) + 1);
  }

  /**
   * Write a new entry where the form says, then open it. In a list it goes where the style guide puts
   * its kind (after what it is built on); a shared entry goes last.
   */
  const create = async ({ kind, name, id, to }: NewEntry) => {
    const shared = kind === 'shared';
    const node = shared ? sharedItems : entryItems;
    if (!bundle || !node) return;
    const value = {
      ...(defaultValueFor(bundle, node, shared ? {} : { kind }) as object),
      id,
      name,
    };
    const list = shared ? '/shared' : '/entries';
    const origin = shared ? 'shared' : 'entries';
    try {
      setError(null);
      const empty =
        to.type === 'existing' && overview.documents.some((d) => d.path === to.file && d.empty);
      if (empty || (to.type === 'new' && to.holds === 'one')) {
        await props.writeFile(to.file, documentText(to.file, value), !empty, true);
        onSelect({ type: 'entry', file: to.file, pointer: '', origin: 'standalone' });
      } else if (to.type === 'new') {
        const document = {
          ...(props.docNode ? (defaultValueFor(bundle, props.docNode, {}) as object) : {}),
          schemaVersion: overview.schemaVersion,
          name: overview.title ?? name,
          entries: shared ? undefined : [value],
          shared: shared ? [value] : undefined,
        };
        await props.writeFile(to.file, documentText(to.file, document), true, false);
        onSelect({ type: 'entry', file: to.file, pointer: `${list}/0`, origin });
      } else {
        const existing = overview.entries
          .filter((e) => e.file === to.file && e.origin === origin)
          .sort((a, b) => indexOf(a.pointer) - indexOf(b.pointer))
          .map((e) => ({ kind: e.kind ?? undefined }));
        const rank = !shared && entryItems ? listRanker(bundle, 'entries', entryItems) : null;
        const { ops, index } = insertOps(list, existing, value, rank);
        await props.apply(to.file, ops);
        onSelect({ type: 'entry', file: to.file, pointer: `${list}/${index}`, origin });
      }
      setAdding(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const form = (kind?: string) => (
    <NewEntryForm
      overview={overview}
      kind={kind}
      standard={kinds}
      namespace={props.namespace}
      pattern={kindPattern}
      inUse={kindsInUse}
      onCreate={(entry) => void create(entry)}
      onCancel={() => setAdding(null)}
      error={error}
    />
  );

  const startAdding = (what: string | 'panel') => {
    setError(null);
    setAdding(adding === what ? null : what);
  };

  // A custom kind is shown by its own name, without the namespace the schema requires.
  const labels = kindLabels(groupEntries(overview.entries).map(([g]) => g));
  const labelOf = (group: string) => labels.get(group) ?? group;

  // The filter narrows the entries; while it is set every group is open so the matches show.
  const [query, setQuery] = useState('');
  const filtering = query.trim() !== '';
  const shown = filtering
    ? overview.entries.filter((e) => matchesQuery(e, query))
    : overview.entries;
  const groups = groupEntries(shown).map(
    ([kind, entries]) => [kind, entries, buildIdTree(entries, (e) => e.id)] as const,
  );

  // Id groups start closed; a kind group starts open. What the user toggled is kept here.
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const [closedKinds, setClosedKinds] = useState<ReadonlySet<string>>(new Set());
  const toggle = (set: ReadonlySet<string>, key: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(key);
    else next.delete(key);
    return next;
  };

  // Selecting an entry (from a link, a search or the code panel) opens the groups that hold it.
  const selectedKey = selection?.type === 'entry' ? `${selection.file}${selection.pointer}` : null;
  // Adjusted while rendering, once per selection, so a group the user closes afterwards stays closed.
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (selectedKey !== openedFor) {
    setOpenedFor(selectedKey);
    const entry = selectedKey
      ? overview.entries.find((e) => `${e.file}${e.pointer}` === selectedKey)
      : undefined;
    if (entry) {
      const kindOf = (e: EntrySummary) => (e.origin === 'shared' ? 'shared' : (e.kind ?? 'entry'));
      const same = overview.entries.filter((e) => kindOf(e) === kindOf(entry));
      const path = pathTo(
        buildIdTree(same, (e) => e.id),
        (e) => e === entry,
      );
      if (path?.length) setOpenIds(new Set([...openIds, ...path]));
      if (closedKinds.has(kindOf(entry))) setClosedKinds(toggle(closedKinds, kindOf(entry), false));
    }
  }

  const findingsOf = (entries: EntrySummary[]) =>
    entries.reduce(
      (sum, e) => {
        const c = counts(overview.validation[e.file], e.pointer);
        return { errors: sum.errors + c.errors, warnings: sum.warnings + c.warnings };
      },
      { errors: 0, warnings: 0 },
    );

  const renderEntry = (e: EntrySummary) => {
    const sel: Selection = { type: 'entry', file: e.file, pointer: e.pointer, origin: e.origin };
    const c = counts(overview.validation[e.file], e.pointer);
    return (
      <div
        key={`${e.file}${e.pointer}`}
        className={cn('tree-row', sameSelection(selection, sel) && 'tree-row--active')}
      >
        <TreeButton
          active={sameSelection(selection, sel)}
          title={e.id}
          onClick={() => onSelect(sel)}
        >
          <span className="truncate">{e.name ?? e.id}</span>
          {c.errors ? <span className="badge badge--error">{c.errors}</span> : null}
          {!c.errors && c.warnings ? (
            <span className="badge badge--warning">{c.warnings}</span>
          ) : null}
        </TreeButton>
        <span className="tree-row-actions">
          <EntryMenu
            name={e.name ?? e.id}
            removeHint={removeHint(e)}
            onDuplicate={() => props.onDuplicate(e)}
            onRemove={() => props.onRemove(e)}
          />
        </span>
      </div>
    );
  };

  return (
    <div>
      <TreeSearch value={query} onChange={setQuery} />
      <div className="tree-group tree-rows">
        {canAdd ? (
          <div className={cn('tree-row', adding === 'panel' && 'tree-row--open')}>
            <TreeButton
              active={false}
              expanded={adding === 'panel'}
              onClick={() => startAdding('panel')}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Plus aria-hidden className="size-4 shrink-0" />
                <span className="truncate">New entry</span>
              </span>
            </TreeButton>
          </div>
        ) : null}
        {adding === 'panel' ? form() : null}
      </div>

      {filtering && groups.length === 0 ? (
        <p className="tree-empty" role="status">
          No entries match “{query.trim()}”.
        </p>
      ) : null}

      {groups.map(([group, , nodes]) => (
        <Collapsible
          key={group}
          open={filtering || !closedKinds.has(group)}
          onOpenChange={(o) => setClosedKinds((prev) => toggle(prev, group, !o))}
          className="tree-group"
          role="group"
          aria-labelledby={`tree-group-${group}`}
        >
          <div className={cn('tree-row tree-heading', adding === group && 'tree-row--open')}>
            <h2 id={`tree-group-${group}`} className="pane-title">
              <CollapsibleTrigger className="group flex min-h-(--control-height) w-full cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1 text-inherit [font:inherit] outline-none hover:bg-transparent focus-visible:ring-3 focus-visible:ring-ring/50">
                <ChevronRight
                  aria-hidden
                  className="size-4 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
                />
                <span className="inline-block first-letter:uppercase">{labelOf(group)}</span>
              </CollapsibleTrigger>
            </h2>
            {canAdd && (group !== 'shared' || (sharedItems && baseFile)) ? (
              <span className="tree-row-actions">
                <AddButton
                  label={`Add ${labelOf(group)} entry`}
                  open={adding === group}
                  onClick={() => startAdding(group)}
                />
              </span>
            ) : null}
          </div>
          {adding === group ? form(group) : null}
          <CollapsibleContent>
            <div className="tree-rows">
              <IdNodes
                nodes={nodes}
                open={openIds}
                forceOpen={filtering}
                onToggle={(key, on) => setOpenIds((prev) => toggle(prev, key, on))}
                findings={findingsOf}
                renderEntry={renderEntry}
              />
            </div>
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}
