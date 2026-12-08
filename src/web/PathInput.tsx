import { useState } from 'react';
import { Input } from '@web/components/ui/input';

/** A path typed in the tree: Enter confirms, Escape or leaving the field cancels. */
export function PathInput(props: {
  label: string;
  start: string;
  onSubmit(path: string): void;
  onCancel(): void;
}) {
  const [path, setPath] = useState(props.start);
  return (
    <Input
      autoFocus
      value={path}
      aria-label={props.label}
      placeholder={props.label}
      onChange={(e) => setPath(e.target.value)}
      onKeyDown={(e) => {
        const clean = path.trim().replace(/\/+$/, '');
        if (e.key === 'Enter' && clean) props.onSubmit(clean);
        if (e.key === 'Escape') props.onCancel();
      }}
      onBlur={props.onCancel}
    />
  );
}
