import { useState } from 'react';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@web/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@web/components/ui/toggle-group';
import { DOCUMENT_FILE, baseDocument, oneFilePerEntry } from '@shared/documents';
import { fileNameForId } from '@shared/filename';
import { kindLabels, normalizeCustom } from '@shared/namespaced';
import type { ProjectOverview } from '@shared/types';
import { ComboboxField, type ComboOption } from './form/ComboboxField';

/** Where a new entry is written. */
export type Destination =
  { type: 'existing'; file: string } | { type: 'new'; file: string; holds: 'one' | 'many' };

export interface NewEntry {
  /** An entry kind, or `shared` for the shared list. */
  kind: string;
  name: string;
  id: string;
  to: Destination;
}

const NEW_FILE = ':new';

const idFrom = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');

/**
 * The "add entry" form: kind, name, id and the file it goes in. The id follows the name and the file
 * follows the project's layout until the person sets them.
 */
export function NewEntryForm(props: {
  overview: ProjectOverview;
  /** Set when the form was opened from a group: the kind is that group's. */
  kind?: string;
  standard: string[];
  inUse: Map<string, number>;
  /** What a new custom kind gets in front of its name, and the schema's pattern for it. */
  namespace: string;
  pattern?: string;
  onCreate(entry: NewEntry): void;
  onCancel(): void;
  error: string | null;
}) {
  const { overview } = props;
  const [chosenKind, setKind] = useState('');
  const [name, setName] = useState('');
  const [typedId, setId] = useState<string | null>(null);
  const [chosenFile, setChosenFile] = useState<string | null>(null);
  const [typedPath, setPath] = useState<string | null>(null);
  const [chosenHolds, setHolds] = useState<'one' | 'many' | null>(null);

  const kind = props.kind ?? chosenKind;
  const shared = kind === 'shared';

  // A free id from the name; a number is added until it collides with nothing.
  const taken = new Set(overview.entries.map((e) => e.id));
  const stem = idFrom(name) || 'entry';
  let free = stem;
  for (let n = 2; taken.has(free); n++) free = `${stem}-${n}`;
  const id = typedId ?? (name.trim() ? free : '');

  // Only a list of entries (or a file with nothing in it) can take one more.
  const targets = overview.documents.filter((d) => d.base || (!shared && d.empty));
  const perFile = shared ? null : oneFilePerEntry(overview, kind);
  const suggested = perFile ? NEW_FILE : (baseDocument(overview) ?? NEW_FILE);
  const file =
    chosenFile && (chosenFile === NEW_FILE ? !shared : targets.some((d) => d.path === chosenFile))
      ? chosenFile
      : suggested;
  const path =
    typedPath ??
    `${perFile?.folder ?? ''}${fileNameForId(id || 'entry')}${perFile?.extension ?? '.dsds.yaml'}`;
  const holds = chosenHolds ?? 'one';

  const problem =
    id && taken.has(id)
      ? `The id "${id}" is already in use.`
      : file === NEW_FILE && !DOCUMENT_FILE.test(path)
        ? 'The file name must end in .dsds.yaml or .dsds.json.'
        : file === NEW_FILE && overview.documents.some((d) => d.path === path)
          ? `${path} exists already.`
          : null;
  const ready = kind !== '' && name.trim() !== '' && id !== '' && !problem;

  const used = (v: string): ComboOption => {
    const n = props.inUse.get(v) ?? 0;
    return { value: v, hint: n > 0 ? `${n} in use` : undefined };
  };
  const custom = [...props.inUse.keys()].filter((v) => !props.standard.includes(v)).sort();
  // People type a plain name and see plain names; the namespace the schema needs is added for them.
  const labels = kindLabels([...props.standard, ...custom]);

  return (
    <form
      className="new-entry grid gap-2"
      aria-label="Add entry"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        props.onCreate({
          kind,
          name: name.trim(),
          id,
          to:
            file === NEW_FILE
              ? { type: 'new', file: path, holds: shared ? 'many' : holds }
              : { type: 'existing', file },
        });
      }}
      onKeyDown={(e) => e.key === 'Escape' && props.onCancel()}
    >
      {props.kind ? null : (
        <ComboboxField
          pointer="new-entry-kind"
          value={chosenKind}
          required
          onCommit={(v) => setKind(typeof v === 'string' ? v : '')}
          placeholder="Select or type a kind"
          display={(v) => labels.get(v) ?? v}
          normalize={(typed) => normalizeCustom(typed, props.namespace, props.pattern)}
          groups={[
            { heading: 'Standard', options: props.standard.map(used) },
            { heading: 'Custom, in use', options: custom.map(used) },
          ]}
        />
      )}
      <Input
        autoFocus={!!props.kind}
        value={name}
        placeholder="Name"
        aria-label="Entry name"
        onChange={(e) => setName(e.target.value)}
      />
      <label className="new-entry-field">
        Id
        <Input value={id} aria-label="Entry id" onChange={(e) => setId(e.target.value)} />
      </label>
      <div className="new-entry-field">
        Save to
        <Select value={file} onValueChange={setChosenFile}>
          <SelectTrigger aria-label="Save to" className="w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {targets.map((d) => (
              <SelectItem key={d.path} value={d.path}>
                {d.path}
              </SelectItem>
            ))}
            {shared ? null : <SelectItem value={NEW_FILE}>New file…</SelectItem>}
          </SelectContent>
        </Select>
      </div>
      {file === NEW_FILE ? (
        <>
          <label className="new-entry-field">
            New file (folders are created)
            <Input
              value={path}
              aria-label="New file path"
              onChange={(e) => setPath(e.target.value)}
            />
          </label>
          <div className="new-entry-field">
            The file holds
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={holds}
              aria-label="The file holds"
              onValueChange={(v) => v && setHolds(v as 'one' | 'many')}
            >
              <ToggleGroupItem value="one">This entry</ToggleGroupItem>
              <ToggleGroupItem value="many">A list</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!ready}>
          Create
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
      {(problem ?? props.error) ? (
        <div className="field-note field-note--error">{problem ?? props.error}</div>
      ) : null}
    </form>
  );
}
