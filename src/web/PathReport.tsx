import type { PathChanges } from '@shared/types';

/** Says which documents were rewritten after a move or delete, and what now points at nothing. */
export function PathReport({ changes }: { changes: PathChanges }) {
  const { updated, broken = [] } = changes;
  if (updated.length === 0 && broken.length === 0) return null;
  return (
    <div role="status">
      {updated.length > 0 ? (
        <p className="field-note">Updated paths in {updated.join(', ')}.</p>
      ) : null}
      {broken.map((b) => (
        <p key={`${b.file} ${b.href}`} className="field-note field-note--error">
          {b.file} still points at {b.href}.
        </p>
      ))}
    </div>
  );
}
