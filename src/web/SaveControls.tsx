import { useState } from 'react';
import { Save } from 'lucide-react';
import type { DraftState, VersionInfo } from '@shared/types';
import { ChangesDialog, type CompareTarget } from './ChangesDialog';
import { HistoryPanel } from './HistoryPanel';
import { IconButton } from './IconButton';
import { RestoreDialog, type RestoreMode } from './RestoreDialog';
import { SaveMenu } from './SaveMenu';
import { SaveVersionDialog, type SaveInput } from './SaveVersionDialog';

const count = (n: number) => `${n} file${n === 1 ? '' : 's'}`;

/**
 * Saving and history, in the sidebar's header. The draft is what has changed since the last saved
 * version: edits already save to the project's files (ADR 0005). The save button quicksaves; its
 * menu holds the named version, the review and the discard.
 */
export function SaveControls(props: {
  slug: string;
  draft: DraftState | null;
  onDiscard(): void;
  onQuicksave(): Promise<void>;
  /** Rejects with a message fit to show when the version can't be saved (e.g. a taken tag). */
  onSaveVersion(input: SaveInput): Promise<void>;
  onRestore(version: VersionInfo, how: RestoreMode): Promise<void>;
}) {
  const { draft } = props;
  const [compare, setCompare] = useState<CompareTarget | null>(null);
  const [restoring, setRestoring] = useState<VersionInfo | null>(null);
  const [naming, setNaming] = useState(false);
  const [history, setHistory] = useState(false);
  if (!draft) return null;
  const changed = draft.changed.length;
  const names = draft.changed.map((c) => `${c.path} (${c.status})`).join(', ');
  const status = !draft.hasVersion
    ? 'No version saved yet'
    : changed === 0
      ? 'No unsaved changes'
      : `Draft: ${count(changed)} changed`;
  return (
    <div className="flex flex-none items-center gap-1">
      <span role="status" className="sr-only" title={names}>
        {status}
      </span>
      <HistoryPanel
        slug={props.slug}
        refreshKey={draft}
        open={history}
        onOpenChange={setHistory}
        onCompare={(v) => setCompare({ from: v.id, label: v.label })}
        onRestore={setRestoring}
      >
        <div className="relative flex">
          <IconButton
            variant="outline"
            size="icon-sm"
            className="rounded-r-none"
            label="Quicksave"
            disabled={changed === 0}
            onClick={() => void props.onQuicksave()}
          >
            <Save />
          </IconButton>
          <SaveMenu
            status={status}
            changed={changed > 0}
            hasVersion={draft.hasVersion}
            onSaveVersion={() => setNaming(true)}
            // After the menu has closed and given its focus back, or the popover would dismiss itself.
            onHistory={() => setTimeout(() => setHistory(true), 0)}
            onReview={() => setCompare({ from: 'HEAD', label: 'the last version' })}
            onDiscard={props.onDiscard}
          />
          {changed > 0 ? <span className="save-dot" aria-hidden /> : null}
        </div>
      </HistoryPanel>
      <SaveVersionDialog
        open={naming}
        suggestedTag={draft.suggestedTag}
        onSave={props.onSaveVersion}
        onClose={() => setNaming(false)}
      />
      <ChangesDialog slug={props.slug} target={compare} onClose={() => setCompare(null)} />
      <RestoreDialog
        version={restoring}
        draft={draft}
        onRestore={props.onRestore}
        onClose={() => setRestoring(null)}
      />
    </div>
  );
}
