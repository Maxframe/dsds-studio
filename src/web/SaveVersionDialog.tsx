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

export interface SaveInput {
  label: string;
  tag: string;
  /** Set `metadata.updated` on the entries that changed (named versions only). */
  stamp: boolean;
}

/** A named version: a label, and an optional tag (the system's version, suggested). */
export function SaveVersionDialog(props: {
  open: boolean;
  suggestedTag: string | null;
  /** Rejects with a message fit to show when the version can't be saved (e.g. a taken tag). */
  onSave(input: SaveInput): Promise<void>;
  onClose(): void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent>
        {/* Mounted only while open, so it starts empty with the current suggestion each time. */}
        <SaveVersionForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function SaveVersionForm(props: {
  suggestedTag: string | null;
  onSave(input: SaveInput): Promise<void>;
  onClose(): void;
}) {
  const [label, setLabel] = useState('');
  const [tag, setTag] = useState(props.suggestedTag ?? '');
  const [stamp, setStamp] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onSave({ label: label.trim(), tag: tag.trim(), stamp });
      props.onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault();
        if (label.trim()) void submit();
      }}
    >
      <DialogHeader>
        <DialogTitle>Save version</DialogTitle>
        <DialogDescription>A named version you can compare with and restore.</DialogDescription>
      </DialogHeader>
      <DialogBody className="grid content-start gap-3">
        <label className="grid gap-1.5 text-sm font-medium">
          Version label
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="What changed"
            autoFocus
          />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Tag (optional)
          <Input
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder={props.suggestedTag ?? 'for example 1.4.0'}
          />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={stamp}
            onCheckedChange={(v) => setStamp(v === true)}
            className="mt-0.5"
          />
          <span>
            Stamp changed entries with today’s date
            <span className="block text-xs text-muted-foreground">
              Sets <code>metadata.updated</code>, which readers use to know when to re-fetch.
            </span>
          </span>
        </label>
        {error ? <p className="field-note field-note--error">{error}</p> : null}
      </DialogBody>
      <DialogFooter>
        <Button type="submit" disabled={!label.trim() || busy}>
          Save version
        </Button>
      </DialogFooter>
    </form>
  );
}
