import { Braces, Check, ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@web/components/ui/dropdown-menu';
import { IconButton } from './IconButton';

/** Where the code is shown: beside the form, or in the main panel in place of it. */
export type CodePlacement = 'aside' | 'main';

/** A split button: the toggle shows or hides the code, the menu picks where it appears. */
export function CodeControls(props: {
  id?: string;
  open: boolean;
  placement: CodePlacement;
  onToggle(): void;
  onPlacement(placement: CodePlacement): void;
}) {
  return (
    <div className="flex">
      <IconButton
        id={props.id}
        variant={props.open ? 'secondary' : 'outline'}
        size="icon"
        className="rounded-r-none"
        label={props.open ? 'Hide code' : 'Show code'}
        aria-pressed={props.open}
        onClick={props.onToggle}
      >
        <Braces />
      </IconButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton
            variant="outline"
            size="icon"
            className="w-6 rounded-l-none border-l-0"
            label="Code options"
          >
            <ChevronDown />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem
            role="menuitemcheckbox"
            aria-checked={props.placement === 'aside'}
            onSelect={() => props.onPlacement(props.placement === 'aside' ? 'main' : 'aside')}
          >
            {props.placement === 'aside' ? <Check /> : <span className="size-4" aria-hidden />}
            Show code beside the form
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
