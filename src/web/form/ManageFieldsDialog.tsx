import { useState } from 'react';
import { Button } from '@web/components/ui/button';
import { Checkbox } from '@web/components/ui/checkbox';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { sentenceCase } from './labels';
import type { ManageRow } from './manageRows';

const LOCK_HINT = {
  required: 'Required, always shown',
  value: 'Has a value, always shown',
} as const;

const matches = (row: ManageRow, q: string): boolean =>
  row.label.toLowerCase().includes(q) || row.children.some((c) => matches(c, q));

function Rows(props: {
  rows: ManageRow[];
  query: string;
  depth: number;
  onToggle(key: string, shown: boolean): void;
}) {
  return props.rows
    .filter((r) => !props.query || matches(r, props.query))
    .map((r) => (
      <div key={r.key}>
        <label
          className="flex min-h-(--control-height) items-center gap-2"
          style={{ paddingInlineStart: `calc(${props.depth} * var(--space-lg))` }}
        >
          <Checkbox
            checked={r.checked}
            disabled={!!r.locked}
            onCheckedChange={(v) => props.onToggle(r.key, v === true)}
          />
          <span>{sentenceCase(r.label)}</span>
          {r.locked ? <span className="muted">{LOCK_HINT[r.locked]}</span> : null}
        </label>
        <Rows
          rows={r.children}
          query={props.query}
          depth={props.depth + 1}
          onToggle={props.onToggle}
        />
      </div>
    ));
}

/**
 * Which fields of a block are shown. A choice applies to every entry of the same kind and is
 * kept per viewer; it never changes the document. Fields that hold data cannot be hidden here.
 */
export function ManageFieldsDialog(props: {
  open: boolean;
  title: string;
  rows: ManageRow[];
  onToggle(key: string, shown: boolean): void;
  onReset(): void;
  onClose(): void;
}) {
  const [query, setQuery] = useState('');
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Manage fields: {props.title}</DialogTitle>
          <DialogDescription>
            Choose which fields this block shows, for every entry of the same kind and every item of
            a list. Fields that already hold a value stay visible.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <Input
            aria-label="Search fields"
            placeholder="Search fields"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div role="group" aria-label="Fields">
            <Rows
              rows={props.rows}
              query={query.trim().toLowerCase()}
              depth={0}
              onToggle={props.onToggle}
            />
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={props.onReset}>
            Reset
          </Button>
          <Button onClick={props.onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
