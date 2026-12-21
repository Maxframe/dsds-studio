import { Plus } from 'lucide-react';
import { Button } from '@web/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@web/components/ui/dropdown-menu';

/** A ghost button that opens a menu of what can be added: a section kind, a kind of relation. */
export function AddMenu(props: {
  label: string;
  options: { key: string; label: string }[];
  onPick(key: string): void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="xs">
          <Plus aria-hidden />
          {props.label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {props.options.map((o) => (
          <DropdownMenuItem key={o.key} onSelect={() => props.onPick(o.key)}>
            {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
