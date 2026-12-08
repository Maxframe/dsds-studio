import { useState } from 'react';
import { FilePlus, FolderPlus, MoreHorizontal, PencilLine, Trash2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@web/components/ui/dropdown-menu';
import { IconButton } from './IconButton';

/** The "more" menu of a file or folder row. Deleting needs a second click, like removing an entry. */
export function FileMenu(props: {
  path: string;
  folder: boolean;
  onNew(type: 'file' | 'folder'): void;
  onRename(): void;
  onDelete(): void;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <DropdownMenu onOpenChange={() => setArmed(false)}>
      <DropdownMenuTrigger asChild>
        <IconButton
          variant="ghost"
          size="icon-xs"
          className="hover:bg-foreground/10 data-[state=open]:bg-foreground/10"
          label={`More actions for ${props.path}`}
        >
          <MoreHorizontal />
        </IconButton>
      </DropdownMenuTrigger>
      {/* The input that follows takes the focus, so the menu must not take it back. */}
      <DropdownMenuContent
        align="start"
        className="w-56"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {props.folder ? (
          <>
            <DropdownMenuItem onSelect={() => props.onNew('file')}>
              <FilePlus /> New file here
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => props.onNew('folder')}>
              <FolderPlus /> New folder here
            </DropdownMenuItem>
          </>
        ) : null}
        <DropdownMenuItem onSelect={props.onRename}>
          <PencilLine /> Rename or move
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {armed ? (
          <DropdownMenuLabel className="font-normal">
            Moves {props.path} to .dsds-trash
          </DropdownMenuLabel>
        ) : null}
        <DropdownMenuItem
          variant="destructive"
          onSelect={(e) => {
            if (!armed) {
              e.preventDefault();
              setArmed(true);
            } else props.onDelete();
          }}
        >
          <Trash2 /> {armed ? 'Confirm delete' : 'Delete'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
