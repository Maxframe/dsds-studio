import { useState } from 'react';
import { ChevronDown, GitCompare, History, Tag, Undo2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@web/components/ui/dropdown-menu';
import { IconButton } from './IconButton';

/**
 * The second half of the save split button: what the draft holds and what else can be done with it.
 * Discarding needs a second click, like removing an entry.
 */
export function SaveMenu(props: {
  status: string;
  /** Something differs from the last version. */
  changed: boolean;
  /** There is a version to compare with and go back to. */
  hasVersion: boolean;
  onSaveVersion(): void;
  onHistory(): void;
  onReview(): void;
  onDiscard(): void;
}) {
  const [armed, setArmed] = useState(false);
  const comparable = props.changed && props.hasVersion;
  return (
    <DropdownMenu onOpenChange={() => setArmed(false)}>
      <DropdownMenuTrigger asChild>
        <IconButton
          variant="outline"
          size="icon-sm"
          className="w-6 rounded-l-none border-l-0"
          label="More save actions"
        >
          <ChevronDown />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="font-normal text-muted-foreground">
          {props.status}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!props.changed} onSelect={props.onSaveVersion}>
          <Tag /> Save version…
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={props.onHistory}>
          <History /> History
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!comparable} onSelect={props.onReview}>
          <GitCompare /> Review changes
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {armed ? (
          <DropdownMenuLabel className="font-normal">
            Returns the files to the last version. A copy of the changes is kept in the history.
          </DropdownMenuLabel>
        ) : null}
        <DropdownMenuItem
          variant="destructive"
          disabled={!comparable}
          onSelect={(e) => {
            if (!armed) {
              e.preventDefault();
              setArmed(true);
            } else props.onDiscard();
          }}
        >
          <Undo2 /> {armed ? 'Confirm discard' : 'Discard changes'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
