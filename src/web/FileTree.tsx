import { useState } from 'react';
import { ChevronRight, File, FilePlus, FileText, Folder, FolderPlus, Link2 } from 'lucide-react';
import { Button } from '@web/components/ui/button';
import { cn } from '@web/lib/utils';
import type { FileNode, PathChanges, ProjectOverview } from '@shared/types';
import { FileMenu } from './FileMenu';
import { IconButton } from './IconButton';
import { PathInput } from './PathInput';
import { PathReport } from './PathReport';

type Editing =
  { type: 'file' | 'folder'; in: string } | { type: 'rename'; path: string; folder: boolean };

/**
 * The documentation folder as it is on disk, with creating, renaming, moving and deleting. A
 * symbolic link (a linked token folder) is shown but not opened or changed.
 */
export function FileTree(props: {
  tree: FileNode[];
  overview: ProjectOverview;
  /** The path of the open file. */
  selected: string | null;
  onOpen(path: string): void;
  onCreate(type: 'file' | 'folder', path: string): Promise<void>;
  onMove(from: string, to: string): Promise<PathChanges>;
  onDelete(path: string): Promise<PathChanges>;
}) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);

  // What the last move or delete did to paths written in documents.
  const [changes, setChanges] = useState<PathChanges | null>(null);

  const run = async (work: Promise<PathChanges | void>) => {
    try {
      setError(null);
      setChanges(null);
      setChanges((await work) ?? null);
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const start = (next: Editing) => {
    setError(null);
    if (next.type !== 'rename' && next.in) {
      setClosed((prev) => new Set([...prev].filter((p) => p !== next.in)));
    }
    setEditing(next);
  };
  const toggle = (path: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const errorsOf = (path: string) =>
    props.overview.validation[path]?.findings.filter((f) => f.severity === 'error').length ?? 0;

  const newInput = (folder: string) =>
    editing && editing.type !== 'rename' && editing.in === folder ? (
      <PathInput
        label={editing.type === 'file' ? 'New file name' : 'New folder name'}
        start=""
        onSubmit={(name) =>
          void run(props.onCreate(editing.type, folder ? `${folder}/${name}` : name))
        }
        onCancel={() => setEditing(null)}
      />
    ) : null;

  const row = (node: FileNode) => {
    if (editing?.type === 'rename' && editing.path === node.path) {
      return (
        <PathInput
          label={`New path for ${node.path}`}
          start={node.path}
          onSubmit={(to) => void run(props.onMove(node.path, to))}
          onCancel={() => setEditing(null)}
        />
      );
    }
    const folder = node.type === 'folder';
    const isOpen = folder && !closed.has(node.path);
    const active = props.selected === node.path;
    const Icon = folder
      ? Folder
      : node.type === 'link'
        ? Link2
        : props.overview.documents.some((d) => d.path === node.path)
          ? FileText
          : File;
    const errors = errorsOf(node.path);
    return (
      <div className={cn('tree-row', active && 'tree-row--active')}>
        <Button
          variant="ghost"
          className="tree-button w-full min-w-0 shrink justify-between gap-1 px-2 font-normal hover:bg-transparent"
          aria-current={active ? 'true' : undefined}
          aria-expanded={folder ? isOpen : undefined}
          disabled={node.type === 'link'}
          title={node.type === 'link' ? `${node.path} (link to a folder elsewhere)` : node.path}
          onClick={() => (folder ? toggle(node.path) : props.onOpen(node.path))}
        >
          <span className="flex min-w-0 items-center gap-1">
            <ChevronRight
              aria-hidden
              className={cn('size-4 shrink-0', isOpen && 'rotate-90', !folder && 'invisible')}
            />
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{node.name}</span>
          </span>
          {errors ? <span className="badge badge--error">{errors}</span> : null}
        </Button>
        {node.type === 'link' ? null : (
          <span className="tree-row-actions">
            <FileMenu
              path={node.path}
              folder={folder}
              onNew={(type) => start({ type, in: node.path })}
              onRename={() => start({ type: 'rename', path: node.path, folder })}
              onDelete={() => void run(props.onDelete(node.path))}
            />
          </span>
        )}
      </div>
    );
  };

  const list = (nodes: FileNode[]) => (
    <ul className="file-tree">
      {nodes.map((node) => (
        <li key={node.path}>
          {row(node)}
          {node.type === 'folder' && !closed.has(node.path) ? (
            <div className="file-tree-children">
              {newInput(node.path)}
              {list(node.children ?? [])}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="tree-group">
      <div className="tree-heading flex items-center">
        <h2 className="pane-title">Files</h2>
        <IconButton
          variant="ghost"
          size="icon-xs"
          label="New file"
          onClick={() => start({ type: 'file', in: '' })}
        >
          <FilePlus />
        </IconButton>
        <IconButton
          variant="ghost"
          size="icon-xs"
          label="New folder"
          onClick={() => start({ type: 'folder', in: '' })}
        >
          <FolderPlus />
        </IconButton>
      </div>
      {error ? (
        <p className="field-note field-note--error" role="alert">
          {error}
        </p>
      ) : null}
      {changes ? <PathReport changes={changes} /> : null}
      {newInput('')}
      {list(props.tree)}
    </div>
  );
}
