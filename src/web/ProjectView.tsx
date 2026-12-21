import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SchemaBundle, effective, nodeOf, propertyOf, type SchemaNode } from '@shared/schema';
import { fieldUsage } from '@shared/field-usage';
import { fileNameForId } from '@shared/filename';
import { DOCUMENT_FILE, baseDocument, folderOf, relativeHref } from '@shared/documents';
import { projectNamespace } from '@shared/namespaced';
import { insertOps, listRanker } from '@shared/order';
import { getAtPointer } from '@shared/pointer';
import type {
  EditOp,
  EntrySummary,
  DraftState,
  FileState,
  FileNode,
  Finding,
  ProjectOverview,
  RefTarget,
  ResolvedProject,
  Succession,
  VersionInfo,
} from '@shared/types';
import { api } from './api';
import { cn } from '@web/lib/utils';
import { Button } from '@web/components/ui/button';
import { SettingsMenu } from './SettingsMenu';
import { IdChangeDialog, type IdChange } from './IdChangeDialog';
import { Successors } from './Successors';
import { UsedBy } from './UsedBy';
import { HelpContext, useSettings } from './settings';
import { IconButton } from './IconButton';
import { SaveControls } from './SaveControls';
import type { SaveInput } from './SaveVersionDialog';
import type { RestoreMode } from './RestoreDialog';
import { EntryTree, sameSelection, type Selection } from './EntryTree';
import { ValidationPanel } from './ValidationPanel';
import { FileTree } from './FileTree';
import { NamespaceSetting } from './NamespaceSetting';
import { ProjectFacts } from './ProjectFacts';
import { Rail, SIDEBAR_VIEWS, type SidebarView } from './Rail';
import { Resizer } from './Resizer';
import { CodePanel } from './CodePanel';
import { CodeControls, type CodePlacement } from './CodeControls';
import { useYamlAutosave } from './useYamlAutosave';
import { FormProvider, type FormContext } from './form/context';
import { SchemaField } from './form/SchemaField';

/** What to do with each answer to "change this id?". */
interface IdChangeActions {
  cancel(): void;
  only(): void;
  update(): Promise<void>;
}

/** The field both views are looking at. `source` is the view it came from. */
interface Focus {
  pointer: string;
  source: 'form' | 'yaml' | 'jump';
}

/** Scroll the form to a field; if the exact one isn't drawn, to the nearest drawn ancestor. */
function scrollFormTo(pointer: string) {
  const els = [...document.querySelectorAll<HTMLElement>('[data-pointer]')];
  for (let p = pointer; ; p = p.slice(0, p.lastIndexOf('/'))) {
    const el = els.find((e) => e.dataset.pointer === p);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (p === '') return;
  }
}

const PANEL_KEY = 'dsds-studio.panel-open';

/** The code panel is open unless the viewer collapsed it. */
function loadPanelOpen(): boolean {
  try {
    return localStorage.getItem(PANEL_KEY) !== 'false';
  } catch {
    return true;
  }
}

const PLACEMENT_KEY = 'dsds-studio.code-placement';

function loadPlacement(): CodePlacement {
  try {
    return localStorage.getItem(PLACEMENT_KEY) === 'main' ? 'main' : 'aside';
  } catch {
    return 'aside';
  }
}

const SIDEBAR_KEY = 'dsds-studio.sidebar';
type Sidebar = { view: SidebarView; open: boolean };

function loadSidebar(): Sidebar {
  try {
    const s = JSON.parse(localStorage.getItem(SIDEBAR_KEY) ?? '{}') as Partial<Sidebar>;
    return {
      view: SIDEBAR_VIEWS.find((v) => v === s.view) ?? 'entries',
      open: s.open !== false,
    };
  } catch {
    return { view: 'entries', open: true };
  }
}

const WIDTHS_KEY = 'dsds-studio.pane-widths';
type Widths = { sidebar?: number; panel?: number };

function loadWidths(): Widths {
  try {
    const w = JSON.parse(localStorage.getItem(WIDTHS_KEY) ?? '{}') as Widths;
    return {
      sidebar: typeof w.sidebar === 'number' ? w.sidebar : undefined,
      panel: typeof w.panel === 'number' ? w.panel : undefined,
    };
  } catch {
    return {};
  }
}

export function ProjectView({ slug, onBack }: { slug: string; onBack(): void }) {
  const [overview, setOverview] = useState<ProjectOverview | null>(null);
  const [bundle, setBundle] = useState<SchemaBundle | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [file, setFile] = useState<{ path: string; raw: boolean; state: FileState } | null>(null);
  const [tree, setTree] = useState<FileNode[]>([]);
  // Why the selected file cannot be shown as text (a picture, for example).
  const [unreadable, setUnreadable] = useState<{ path: string; why: string } | null>(null);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [reload, setReload] = useState(0);
  const [targets, setTargets] = useState<RefTarget[]>([]);
  const [resolved, setResolved] = useState<ResolvedProject | null>(null);
  // An entry id waiting for a yes: what changes, and what to do with each answer.
  const [idChange, setIdChange] = useState<(IdChange & IdChangeActions) | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [settings, updateSettings] = useSettings();
  const [widths, setWidths] = useState<Widths>(loadWidths);
  const [sidebar, setSidebar] = useState<Sidebar>(loadSidebar);
  const showSidebar = (next: Sidebar) => {
    setSidebar(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, JSON.stringify(next));
    } catch {
      /* per-viewer convenience only */
    }
  };
  const [panelOpen, setPanelOpen] = useState(loadPanelOpen);
  const [placement, setPlacement] = useState(loadPlacement);
  const [validationOpen, setValidationOpen] = useState(false);
  // The two buttons sit at the window's right edge: in the right panel's toolbar while it is open,
  // in the main toolbar when it is not. They are different elements then, so focus follows the click.
  const refocus = useRef<string | null>(null);
  const rememberPanel = (open: boolean) => {
    setPanelOpen(open);
    try {
      localStorage.setItem(PANEL_KEY, String(open));
    } catch {
      /* per-viewer convenience only */
    }
  };
  const togglePanel = () => {
    refocus.current = 'panel-toggle';
    // The right panel shows one thing at a time: the code button takes it back from validation.
    if (validationOpen && placement === 'aside') {
      setValidationOpen(false);
      rememberPanel(true);
    } else rememberPanel(!panelOpen);
  };
  const toggleValidation = () => {
    refocus.current = 'validation-toggle';
    if (validationOpen) {
      setValidationOpen(false);
      if (placement === 'aside') rememberPanel(false);
    } else setValidationOpen(true);
  };
  const choosePlacement = (next: CodePlacement) => {
    setPlacement(next);
    setValidationOpen(false);
    rememberPanel(true);
    try {
      localStorage.setItem(PLACEMENT_KEY, next);
    } catch {
      /* per-viewer convenience only */
    }
  };
  const resize = (key: keyof Widths) => (px: number) =>
    setWidths((cur) => {
      const next = { ...cur, [key]: Math.round(px) };
      try {
        localStorage.setItem(WIDTHS_KEY, JSON.stringify(next));
      } catch {
        /* per-viewer convenience only */
      }
      return next;
    });
  const refresh = useCallback(
    () =>
      api.project(slug).then((o) => {
        setOverview(o);
        // Every save goes through refresh, so the draft stays current without its own polling.
        api
          .draft(slug)
          .then(setDraft)
          .catch(() => setDraft(null));
        api
          .tree(slug)
          .then(setTree)
          .catch(() => setTree([]));
        api
          .targets(slug)
          .then(setTargets)
          .catch(() => setTargets([]));
        api
          .resolved(slug)
          .then(setResolved)
          .catch(() => setResolved(null));
      }),
    [slug],
  );

  useEffect(() => {
    void refresh().catch((e: Error) => setError(e.message));
  }, [refresh]);

  const packVersion = overview?.pack?.version;
  useEffect(() => {
    if (!packVersion) return;
    api
      .schema(packVersion)
      .then((s) => setBundle(new SchemaBundle(s)))
      .catch((e: Error) => setError(e.message));
  }, [packVersion]);

  // Until the user picks something, show the first entry.
  const first = overview?.entries[0];
  const selection: Selection | null =
    selected ??
    (first
      ? { type: 'entry', file: first.file, pointer: first.pointer, origin: first.origin }
      : null);
  const selFile = selection?.file;

  const asText = selection?.type === 'text';
  const codeAside = panelOpen && placement === 'aside' && !asText;
  const rightOpen = codeAside || validationOpen;
  useEffect(() => {
    if (!refocus.current) return;
    document.getElementById(refocus.current)?.focus();
    refocus.current = null;
  }, [rightOpen]);
  useEffect(() => {
    if (!selFile) return;
    if (asText) {
      api
        .fileText(slug, selFile)
        .then(({ text }) => {
          setUnreadable(null);
          setFile({ path: selFile, raw: true, state: { format: 'yaml', value: null, text } });
        })
        .catch((e: Error) => setUnreadable({ path: selFile, why: e.message }));
      return;
    }
    api
      .file(slug, selFile)
      .then((state) => setFile({ path: selFile, raw: false, state }))
      .catch((e: Error) => setError(e.message));
  }, [slug, selFile, asText, reload]);

  const open = file && file.path === selFile && file.raw === asText ? file : null;

  const yaml = useYamlAutosave(slug, async (path, state) => {
    setFile((cur) => (cur && cur.path === path ? { ...cur, state } : cur));
    await refresh();
  });
  const flushYaml = yaml.flush;
  const markYamlSaved = yaml.markSaved;

  const applyTo = useCallback(
    async (path: string, ops: EditOp[]) => {
      await flushYaml();
      const state = await api.applyOps(slug, path, ops);
      setFile((cur) => (cur && cur.path === path ? { ...cur, state } : cur));
      markYamlSaved();
      await refresh();
    },
    [slug, refresh, flushYaml, markYamlSaved],
  );

  // Schema nodes: the base document, and the item schemas of its `entries` and `shared`.
  const nodes = useMemo(() => {
    if (!bundle) return null;
    const docNode: SchemaNode = nodeOf(bundle.documentFragment());
    const docEff = effective(bundle, docNode, {});
    return {
      docNode,
      entryItems: propertyOf(bundle, docEff, 'entries', {})?.items ?? null,
      sharedItems: propertyOf(bundle, docEff, 'shared', {})?.items ?? null,
    };
  }, [bundle]);

  const validation =
    open?.state.validation ?? (selFile ? overview?.validation[selFile] : undefined);
  // The form highlights what the YAML cursor (or a clicked finding) points at, not its own focus.
  const formFocus = focus && focus.source !== 'form' ? focus.pointer : null;
  const yamlFocus = focus && focus.source !== 'yaml' ? focus.pointer : null;

  // New custom kinds get the namespace the documents already use (or the one defined in the project
  // settings), else the project's own id.
  const defaultNamespace = useMemo(() => projectNamespace([], slug), [slug]);
  const namespace = overview?.namespace ?? defaultNamespace;

  // What the resolver works out for an item of the open entry that reuses another (§4), by pointer.
  const reusedAt = useCallback(
    (pointer: string) => {
      const entry =
        selection?.type === 'entry'
          ? overview?.entries.find(
              (e) => e.file === selection.file && e.pointer === selection.pointer,
            )
          : undefined;
      if (!entry || !resolved || (entry.pointer && !pointer.startsWith(`${entry.pointer}/`))) {
        return undefined;
      }
      const relative = pointer.slice(entry.pointer.length);
      return resolved.entries[entry.id]?.items.find((i) => i.pointer === relative && i.reuses);
    },
    [selection, overview, resolved],
  );
  // The resolver's view of any addressable thing in the open entry, by its pointer in the document.
  const resolvedItemAt = useCallback(
    (pointer: string) => {
      const entry =
        selection?.type === 'entry'
          ? overview?.entries.find(
              (e) => e.file === selection.file && e.pointer === selection.pointer,
            )
          : undefined;
      if (!entry || !resolved || (entry.pointer && !pointer.startsWith(`${entry.pointer}/`))) {
        return undefined;
      }
      return resolved.entries[entry.id]?.items.find(
        (i) => i.pointer === pointer.slice(entry.pointer.length),
      );
    },
    [selection, overview, resolved],
  );

  /**
   * An entry's id is about to change. If nothing points at it, go ahead. Otherwise ask: what
   * points at it would break (Specification §3.1), and the pointers can be updated with it.
   */
  const requestIdChange = useCallback<FormContext['requestIdChange']>(
    (from, to, done) => {
      const incoming = resolved?.entries[from]?.incoming ?? [];
      if (incoming.length === 0) {
        done.commit();
        return;
      }
      setIdChange({
        from,
        to,
        count: incoming.length,
        cancel: done.cancel,
        only: done.commit,
        update: async () => {
          // Every pointer to the old id, written as a `set` of its `to` in the entry that holds it,
          // keeping an item address (`old#rule` becomes `new#rule`). The id change itself rides in
          // the same request as the changes to the open file, so that file is written once.
          const byFile = new Map<string, EditOp[]>([
            [open?.path ?? '', [{ op: 'set', pointer: done.pointer, value: to }]],
          ]);
          for (const i of incoming) {
            const holder = overview?.entries.find((e) => e.id === i.from.split('#')[0]);
            if (!holder) continue;
            const ops = byFile.get(holder.file) ?? [];
            ops.push({
              op: 'set',
              pointer: `${holder.pointer}${i.pointer.slice(holder.id.length)}/to`,
              value: `${to}${i.at ? `#${i.at}` : ''}`,
            });
            byFile.set(holder.file, ops);
          }
          for (const [file, ops] of byFile) await applyTo(file, ops);
        },
      });
    },
    [resolved, overview, open, applyTo],
  );

  const ctx: FormContext | null = useMemo(
    () =>
      bundle && open
        ? {
            bundle,
            apply: (ops) => applyTo(open.path, ops),
            findings: validation?.findings ?? [],
            targets,
            usage: (pointer) =>
              fieldUsage(open.state.value, pointer, open.path, overview?.entries ?? []),
            namespace,
            valueAt: (pointer) => getAtPointer(open.state.value, pointer),
            reused: (pointer) => reusedAt(pointer),
            succession: (pointer) => resolvedItemAt(pointer)?.succession,
            requestIdChange,
            focus: formFocus,
          }
        : null,
    [
      bundle,
      open,
      applyTo,
      validation,
      targets,
      overview,
      formFocus,
      namespace,
      reusedAt,
      resolvedItemAt,
      requestIdChange,
    ],
  );

  // Bring the form to a field the other view pointed at.
  useEffect(() => {
    if (focus && focus.source !== 'form') scrollFormTo(focus.pointer);
  }, [focus, open]);

  /** The entry whose part of the file contains `pointer` (the deepest one), if any. */
  const ownerOf = useCallback(
    (pointer: string): EntrySummary | undefined =>
      overview?.entries
        .filter(
          (e) =>
            e.file === selFile &&
            pointer !== '' &&
            e.pointer !== '' &&
            (pointer === e.pointer || pointer.startsWith(`${e.pointer}/`)),
        )
        .sort((a, b) => b.pointer.length - a.pointer.length)[0] ??
      overview?.entries.find((e) => e.file === selFile && e.pointer === ''),
    [overview, selFile],
  );

  /** Open an entry, or an address inside it (`entry#address`): a replacement named by a successor. */
  const openTarget = (target: string) => {
    const [id = '', address] = target.split('#');
    const entry = overview?.entries.find((e) => e.id === id);
    if (!entry) return;
    const item = address
      ? resolved?.entries[id]?.items.find((i) => i.address === address)
      : undefined;
    goToPointer(entry, item?.pointer ?? '');
  };

  /** Open the entry that holds a pointer, at that pointer: the "Used by" rows. */
  const goToPointer = (entry: EntrySummary, relative: string) => {
    void flushYaml();
    setSelected({ type: 'entry', file: entry.file, pointer: entry.pointer, origin: entry.origin });
    setFocus({ pointer: `${entry.pointer}${relative}`, source: 'jump' });
  };

  const select = (s: Selection) => {
    void flushYaml();
    setSelected(s);
    setFocus(null);
  };

  const jump = (f: Finding) => {
    if (!selFile) return;
    const owner = ownerOf(f.pointer);
    setSelected(
      owner
        ? { type: 'entry', file: owner.file, pointer: owner.pointer, origin: owner.origin }
        : { type: 'document', file: selFile },
    );
    setFocus({ pointer: f.pointer, source: 'jump' });
  };

  const value = open?.state.value;
  const isBaseFile = typeof value === 'object' && value !== null && 'schemaVersion' in value;

  // The YAML cursor moved: follow it in the form, switching entry when it crosses into another.
  const onYamlCursor = (pointer: string) => {
    setFocus({ pointer, source: 'yaml' });
    if (!selFile) return;
    const owner = ownerOf(pointer);
    const target: Selection | null = owner
      ? { type: 'entry', file: owner.file, pointer: owner.pointer, origin: owner.origin }
      : isBaseFile
        ? { type: 'document', file: selFile }
        : null;
    if (target && !sameSelection(selection, target)) setSelected(target);
  };

  const onYamlEdit = (text: string) => {
    if (selFile) yaml.schedule(selFile, text);
  };

  const removeEntry = async (e: Pick<EntrySummary, 'file' | 'pointer' | 'origin'>) => {
    setNotice(null);
    try {
      await flushYaml();
      if (e.origin === 'standalone') {
        await api.deleteFile(slug, e.file);
        setFile(null);
      } else {
        await applyTo(e.file, [{ op: 'remove', pointer: e.pointer }]);
      }
      setSelected(null);
      setFocus(null);
      await refresh();
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  /** Save the draft as a version. Pending YAML text is saved first so the version includes it. */
  const saveVersion = async (input: SaveInput) => {
    await flushYaml();
    setDraft(await api.saveVersion(slug, input));
    // A stamp changes the files, so what is on screen is read again from them.
    if (input.stamp) {
      setReload((n) => n + 1);
      await refresh();
    }
  };
  const quicksave = async () => {
    setNotice(null);
    try {
      await saveVersion({ label: '', tag: '', stamp: false });
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  // Ctrl/Cmd+S quicksaves instead of the browser's "save page".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (draft && draft.changed.length > 0) void quicksave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /**
   * Restore an earlier version. Unsaved changes are first quicksaved or discarded, as chosen, so
   * the restore itself never overwrites work. Reloads what is on screen from the files afterwards.
   */
  const restoreVersion = async (version: VersionInfo, how: RestoreMode) => {
    await flushYaml();
    if (how === 'quicksave') await saveVersion({ label: '', tag: '', stamp: false });
    if (how === 'discard') await api.discardDraft(slug);
    setDraft(await api.restoreVersion(slug, version.id));
    markYamlSaved();
    setSelected(null);
    setFocus(null);
    setReload((n) => n + 1);
    await refresh();
  };

  /** Go back to the last version: drop the draft, then reload what is on screen from the files. */
  const discardDraft = async () => {
    setNotice(null);
    try {
      await flushYaml();
      await api.discardDraft(slug);
      markYamlSaved();
      setSelected(null);
      setFocus(null);
      setReload((n) => n + 1);
      await refresh();
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  /**
   * A base document that lists its entry files (`rel: file`) gets the new one listed too, so a
   * reader that follows the list finds it.
   */
  const listEntryFile = async (path: string) => {
    const base = overview && baseDocument(overview);
    if (!base || base === path) return;
    const value = (await api.file(slug, base)).value as { refs?: unknown };
    const refs = Array.isArray(value.refs) ? (value.refs as unknown[]) : [];
    const entryFiles = new Set(
      overview?.entries
        .filter((e) => e.origin === 'standalone')
        .map((e) => relativeHref(base, e.file)),
    );
    const listsThem = refs.some((r) => {
      const ref = r as { rel?: unknown; href?: unknown };
      return ref.rel === 'file' && typeof ref.href === 'string' && entryFiles.has(ref.href);
    });
    if (!listsThem) return;
    await applyTo(base, [
      { op: 'append', pointer: '/refs', value: { href: relativeHref(base, path), rel: 'file' } },
    ]);
  };

  /** Write a new document, or fill an empty one. */
  const writeDocument = async (path: string, text: string, create: boolean, single: boolean) => {
    await flushYaml();
    if (create) await api.createPath(slug, 'file', path, text);
    else await api.saveText(slug, path, text);
    // A file that holds a single entry is listed like the others.
    if (single) await listEntryFile(path);
    setFile(null);
    setReload((n) => n + 1);
    await refresh();
  };

  const openPath = (path: string) => {
    const document = overview?.documents.find((d) => d.path === path);
    const entry = overview?.entries.find((e) => e.file === path && e.origin === 'standalone');
    if (!document || document.empty) select({ type: 'text', file: path });
    else if (entry) select({ type: 'entry', file: path, pointer: '', origin: 'standalone' });
    else select({ type: 'document', file: path });
  };

  const createInTree = async (type: 'file' | 'folder', path: string) => {
    await api.createPath(slug, type, path);
    await refresh();
    if (type === 'file') select({ type: 'text', file: path });
  };

  /** Rename, move or delete. Pending text is saved first, so it cannot bring the old file back. */
  const changePath = async (from: string, to: string | null) => {
    await flushYaml();
    const changes =
      to === null ? await api.trashPath(slug, from) : await api.movePath(slug, from, to);
    const hit = selFile === from || selFile?.startsWith(`${from}/`);
    if (hit && selection) {
      setSelected(
        to === null ? null : { ...selection, file: `${to}${selection.file.slice(from.length)}` },
      );
      setFile(null);
      setFocus(null);
    } else if (selection) {
      // Keep what is open open, even if it was only the default choice.
      setSelected(selection);
    }
    if (changes.updated.length > 0) setReload((n) => n + 1);
    await refresh();
    return changes;
  };

  /** Copy an entry next to the original, with a free id and a "(copy)" name, and open the copy. */
  const duplicateEntry = async (e: EntrySummary) => {
    setNotice(null);
    try {
      await flushYaml();
      const state = await api.file(slug, e.file);
      const original = getAtPointer(state.value, e.pointer);
      if (typeof original !== 'object' || original === null) throw new Error('Entry not found');
      const taken = new Set(overview?.entries.map((x) => x.id));
      let id = `${e.id}-copy`;
      for (let n = 2; taken.has(id); n++) id = `${e.id}-copy-${n}`;
      const copy: Record<string, unknown> = { ...(original as Record<string, unknown>), id };
      // A `uuid` is one entry's stable key (Specification §3.1): the copy gets none, not a duplicate.
      delete copy.uuid;
      if (typeof copy.name === 'string') copy.name = `${copy.name} (copy)`;

      if (e.origin === 'standalone') {
        // The copy is in the same folder and the same format as the original.
        const extension = DOCUMENT_FILE.exec(e.file)?.[0] ?? '.dsds.yaml';
        const path = `${folderOf(e.file)}${fileNameForId(id)}${extension}`;
        await api.createPath(slug, 'file', path, state.text);
        await api.applyOps(slug, path, [
          ...Object.entries(copy)
            .filter(([k]) => k === 'id' || k === 'name')
            .map(([k, value]) => ({ op: 'set' as const, pointer: `/${k}`, value })),
          ...('uuid' in original ? [{ op: 'remove' as const, pointer: '/uuid' }] : []),
        ]);
        await listEntryFile(path);
        await refresh();
        select({ type: 'entry', file: path, pointer: '', origin: 'standalone' });
      } else {
        const list = e.origin === 'shared' ? '/shared' : '/entries';
        const items = getAtPointer(state.value, list) as unknown[];
        // The copy joins the other entries of its kind, as a new entry of that kind would.
        const rank =
          e.origin === 'shared' || !bundle || !nodes?.entryItems
            ? null
            : listRanker(bundle, 'entries', nodes.entryItems);
        const { ops, index } = insertOps(list, items, copy, rank);
        await applyTo(e.file, ops);
        select({ type: 'entry', file: e.file, pointer: `${list}/${index}`, origin: e.origin });
      }
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  const answerIdChange = async (how: 'cancel' | 'only' | 'update') => {
    const pending = idChange;
    setIdChange(null);
    if (!pending) return;
    try {
      if (how === 'cancel') pending.cancel();
      else if (how === 'only') pending.only();
      else await pending.update();
    } catch (err) {
      setNotice((err as Error).message);
      pending.cancel();
    }
  };

  if (error) {
    return (
      <div className="picker">
        <p className="field-note field-note--error">{error}</p>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
      </div>
    );
  }
  if (!overview) return <p className="muted pane">Loading…</p>;

  let toolbarMain: React.ReactNode = null;
  let codeInMainShown = false;
  let editor: React.ReactNode = <p className="muted">Select an entry.</p>;
  if (!overview.pack) {
    editor = (
      <p className="field-note field-note--error">
        No schema pack covers schemaVersion {overview.schemaVersion ?? '(none)'}. Add one with{' '}
        <code>npm run pack:add</code>.
      </p>
    );
  } else if (selection?.type === 'text') {
    toolbarMain = (
      <h1 className="toolbar-title" title={selection.file}>
        {selection.file}
      </h1>
    );
    if (unreadable?.path === selection.file) {
      editor = <p className="muted">{unreadable.why}</p>;
    } else if (open) {
      editor = (
        <CodePanel
          key={`text:${open.path}`}
          text={open.state.text}
          plain={!/\.(ya?ml|json)$/i.test(open.path)}
          highlightPointer={null}
          targets={targets}
          onEdit={(text) => yaml.schedule(open.path, text, true)}
          onCursorPointer={() => {}}
          onBlur={() => void flushYaml()}
          status={yaml.status}
        />
      );
    }
  } else if (ctx && nodes && selection && open) {
    const entryNode =
      selection.type === 'entry' && selection.origin === 'shared'
        ? nodes.sharedItems
        : nodes.entryItems;
    const showDocument = selection.type === 'document' && isBaseFile;
    const codeInMain = panelOpen && placement === 'main';
    codeInMainShown = codeInMain;
    const pointer = selection.type === 'entry' ? selection.pointer : '';
    const node = showDocument ? nodes.docNode : entryNode;
    const current = showDocument ? value : getAtPointer(value, pointer);
    const title =
      (typeof (current as { name?: unknown })?.name === 'string' &&
        (current as { name: string }).name) ||
      selection.file;
    const summary = overview.entries.find(
      (e) =>
        selection.type === 'entry' && e.file === selection.file && e.pointer === selection.pointer,
    );
    toolbarMain = (
      <>
        <h1 className="toolbar-title" title={title}>
          {title}
        </h1>
      </>
    );
    editor = codeInMain ? (
      <CodePanel
        key={open.path}
        text={open.state.text}
        highlightPointer={yamlFocus}
        targets={targets}
        onEdit={onYamlEdit}
        onCursorPointer={onYamlCursor}
        onBlur={() => void flushYaml()}
        status={yaml.status}
      />
    ) : (
      <FormProvider value={ctx}>
        {summary && resolved?.entries[summary.id]?.succession ? (
          <Successors
            succession={resolved.entries[summary.id]?.succession as Succession}
            entries={overview.entries}
            onOpen={openTarget}
          />
        ) : null}
        {notice ? <p className="field-note field-note--error">{notice}</p> : null}
        {node ? (
          <div
            // Which field has the browser focus? Tell the YAML view so it can highlight it.
            onFocus={(e) => {
              const el = (e.target as HTMLElement).closest<HTMLElement>('[data-pointer]');
              if (el?.dataset.pointer) {
                setFocus({ pointer: el.dataset.pointer.replace(/#item$/, ''), source: 'form' });
              }
            }}
          >
            <SchemaField
              node={node}
              value={current}
              pointer={pointer}
              hide={showDocument ? ['entries', 'shared'] : undefined}
              blocks
            />
          </div>
        ) : null}
        {summary && resolved?.entries[summary.id]?.incoming ? (
          <UsedBy
            incoming={resolved.entries[summary.id]?.incoming ?? []}
            entries={overview.entries}
            onGo={goToPointer}
          />
        ) : null}
      </FormProvider>
    );
  }

  const toolbarActions = (
    <div className="ml-auto flex items-center gap-1">
      {asText ? null : (
        <CodeControls
          id="panel-toggle"
          open={panelOpen && !(validationOpen && placement === 'aside')}
          placement={placement}
          onToggle={togglePanel}
          onPlacement={choosePlacement}
        />
      )}
      <div className="rail-item">
        <IconButton
          variant={validationOpen ? 'secondary' : 'outline'}
          size="icon"
          id="validation-toggle"
          label={validationOpen ? 'Hide validation' : 'Show validation'}
          aria-pressed={validationOpen}
          onClick={toggleValidation}
        >
          <ShieldCheck />
        </IconButton>
        {validation && validation.errors > 0 ? <span className="error-dot" aria-hidden /> : null}
      </div>
    </div>
  );

  return (
    <HelpContext.Provider value={settings.help}>
      <div
        className={cn(
          'project-shell',
          !rightOpen && 'project-shell--no-panel',
          !sidebar.open && 'project-shell--no-sidebar',
        )}
        style={
          {
            ...(widths.sidebar ? { '--layout-sidebar-width': `${widths.sidebar}px` } : {}),
            ...(widths.panel ? { '--layout-panel-width': `${widths.panel}px` } : {}),
          } as React.CSSProperties
        }
      >
        <Rail
          view={sidebar.view}
          open={sidebar.open}
          unsaved={!!draft && draft.changed.length > 0}
          onBack={onBack}
          onToggle={() => showSidebar({ ...sidebar, open: !sidebar.open })}
          onView={(view) => showSidebar({ view, open: true })}
        >
          <SettingsMenu settings={settings} onChange={updateSettings} />
        </Rail>
        <aside className="column column--sidebar">
          <header className="toolbar">
            <strong className="toolbar-title" title={slug}>
              {overview.title ?? slug}
            </strong>
            <SaveControls
              slug={slug}
              draft={draft}
              onDiscard={() => void discardDraft()}
              onQuicksave={quicksave}
              onSaveVersion={saveVersion}
              onRestore={restoreVersion}
            />
          </header>
          {/* All views stay mounted, so each keeps its own state while another is shown. */}
          <div className="pane">
            <div hidden={sidebar.view !== 'files'}>
              <FileTree
                tree={tree}
                overview={overview}
                selected={selFile ?? null}
                onOpen={openPath}
                onCreate={createInTree}
                onMove={(from, to) => changePath(from, to)}
                onDelete={(path) => changePath(path, null)}
              />
            </div>
            <div hidden={sidebar.view !== 'entries'}>
              <EntryTree
                overview={overview}
                selection={selection}
                onSelect={select}
                bundle={bundle}
                entryItems={nodes?.entryItems ?? null}
                sharedItems={nodes?.sharedItems ?? null}
                docNode={nodes?.docNode ?? null}
                namespace={namespace}
                apply={applyTo}
                writeFile={writeDocument}
                onRemove={(e) => void removeEntry(e)}
                onDuplicate={(e) => void duplicateEntry(e)}
              />
            </div>
            <div hidden={sidebar.view !== 'project'}>
              <ProjectFacts overview={overview} />
              <NamespaceSetting
                key={overview.namespace ?? ''}
                value={overview.namespace}
                fallback={defaultNamespace}
                uses={overview.namespaceUses}
                onSave={async (next) => {
                  // Values change in the files, so pending text goes first and open files reload.
                  await flushYaml();
                  const { renamed } = await api.saveSettings(slug, { namespace: next });
                  if (renamed > 0) setReload((n) => n + 1);
                  await refresh();
                }}
              />
            </div>
          </div>
        </aside>
        <IdChangeDialog
          change={idChange}
          onCancel={() => void answerIdChange('cancel')}
          onOnly={() => void answerIdChange('only')}
          onUpdate={() => void answerIdChange('update')}
        />
        <Resizer side="left" label="Resize sidebar" onResize={resize('sidebar')} />
        <main className="column">
          <header className="toolbar">
            {toolbarMain}
            {rightOpen ? null : toolbarActions}
          </header>
          <div className={cn('pane', (asText || codeInMainShown) && 'pane--text')}>{editor}</div>
        </main>
        <Resizer side="right" label="Resize code panel" onResize={resize('panel')} />
        <aside className="column column--right">
          <header className="toolbar">
            {rightOpen ? (
              <>
                <h2 className="toolbar-title">{validationOpen ? 'Validation' : 'Code'}</h2>
                {toolbarActions}
              </>
            ) : null}
          </header>
          {codeAside && !validationOpen && open ? (
            <CodePanel
              key={open.path}
              text={open.state.text}
              highlightPointer={yamlFocus}
              targets={targets}
              onEdit={onYamlEdit}
              onCursorPointer={onYamlCursor}
              onBlur={() => void flushYaml()}
              status={yaml.status}
            />
          ) : null}
          {validationOpen ? (
            <div className="validation-panel validation-panel--alone">
              <ValidationPanel
                result={validation}
                onJump={jump}
                duplicates={overview?.duplicates}
                onOpen={(entry) => goToPointer(entry, '')}
              />
            </div>
          ) : null}
        </aside>
      </div>
    </HelpContext.Provider>
  );
}
