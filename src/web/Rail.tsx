import { Box, Files, PanelLeft, Shapes, SlidersHorizontal } from 'lucide-react';
import { IconButton } from './IconButton';

export const SIDEBAR_VIEWS = ['project', 'files', 'entries'] as const;
export type SidebarView = (typeof SIDEBAR_VIEWS)[number];

const VIEWS = {
  files: { label: 'Files', Icon: Files },
  entries: { label: 'Entries', Icon: Shapes },
  project: { label: 'Project settings', Icon: SlidersHorizontal },
} as const;

/** The narrow bar at the window's left edge: what the sidebar shows, and app-wide controls. */
export function Rail(props: {
  view: SidebarView;
  open: boolean;
  /** Marked on the sidebar toggle while the sidebar, with its save button, is hidden. */
  unsaved: boolean;
  onBack(): void;
  onToggle(): void;
  onView(view: SidebarView): void;
  /** Sits at the bottom of the rail. */
  children: React.ReactNode;
}) {
  const hidden = !props.open && props.unsaved;
  return (
    <nav className="rail" aria-label="Main">
      <IconButton size="icon" label="Back to projects" tooltipSide="right" onClick={props.onBack}>
        <Box />
      </IconButton>
      <span className="rail-item">
        <IconButton
          variant="ghost"
          size="icon"
          label={
            props.open ? 'Hide sidebar' : hidden ? 'Show sidebar (unsaved changes)' : 'Show sidebar'
          }
          tooltipSide="right"
          onClick={props.onToggle}
        >
          <PanelLeft />
        </IconButton>
        {hidden ? <span className="rail-dot" aria-hidden /> : null}
      </span>
      {SIDEBAR_VIEWS.map((view) => {
        const { label, Icon } = VIEWS[view];
        return (
          <IconButton
            key={view}
            variant="ghost"
            size="icon"
            label={label}
            tooltipSide="right"
            aria-pressed={props.open && props.view === view}
            onClick={() => props.onView(view)}
          >
            <Icon />
          </IconButton>
        );
      })}
      <div className="rail-end">{props.children}</div>
    </nav>
  );
}
