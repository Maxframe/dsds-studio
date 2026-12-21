import { useEffect } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Button } from '@web/components/ui/button';
import { setBlockOpen, useBlockChoice } from './blockState';

/**
 * One block of an entry's fields: a card under a header that opens and closes it. What the viewer
 * chose is remembered for every entry of the same kind; until they choose, a block is open when
 * it holds something (or the viewer is working inside it) and closed when it is empty. The
 * content stays mounted while closed, so nothing inside loses its state.
 */
export function Block(props: {
  id: string;
  title: string;
  /** Entry kind, so a choice on one kind does not close the block on another. */
  scope: string;
  /** Shown beside the title, e.g. how many sections there are. */
  count?: number;
  /** The default when the viewer has not chosen: has something in it, or is always open. */
  filled: boolean;
  /** A field inside the block has the focus, so it must be visible. */
  working: boolean;
  /** Sits at the right of the header, beside Manage (e.g. adding the block's one optional field). */
  action?: React.ReactNode;
  /** Opens the dialog that picks which fields the block shows. */
  onManage?: () => void;
  /** No field is shown, so the body says how to get some. */
  empty?: boolean;
  /** The block is one list: its items are the blocks' cards, with no card around them. */
  plain?: boolean;
  children: React.ReactNode;
}) {
  const key = `${props.scope}/${props.id}`;
  const choice = useBlockChoice(key);
  const open = props.working || (choice ?? props.filled);
  // Something inside took the focus while closed (a clicked finding): keep it open from then on.
  useEffect(() => {
    if (props.working && choice !== true) setBlockOpen(key, true);
  }, [props.working, choice, key]);
  const Chevron = open ? ChevronDown : ChevronRight;
  const bodyId = `block-${props.id}`;
  return (
    <section className="block" aria-label={props.title}>
      <div className="block-head">
        <h2 className="block-title">
          <button
            type="button"
            className="block-toggle"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setBlockOpen(key, !open)}
          >
            <Chevron aria-hidden className="size-4" />
            <span>{props.title}</span>
            {props.count !== undefined ? <span className="block-count">{props.count}</span> : null}
          </button>
        </h2>
        <div className="flex items-center gap-1">
          {props.onManage ? (
            <Button variant="ghost" size="xs" onClick={props.onManage}>
              Manage
            </Button>
          ) : null}
          {props.action}
        </div>
      </div>
      <div
        id={bodyId}
        className={props.plain ? 'block-body block-body--plain' : 'block-body'}
        hidden={!open}
      >
        {props.empty ? <p className="muted">No fields shown. Use Manage to choose some.</p> : null}
        {props.children}
      </div>
    </section>
  );
}
