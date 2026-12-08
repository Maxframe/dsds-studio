import type { ProjectOverview } from '@shared/types';

/** What is fixed about the open project. */
export function ProjectFacts({ overview }: { overview: ProjectOverview }) {
  const { pack } = overview;
  return (
    <dl className="project-facts">
      <dt>Name</dt>
      <dd>{overview.title ?? overview.slug}</dd>
      <dt>Project id</dt>
      <dd>{overview.slug}</dd>
      <dt>Schema version</dt>
      <dd>{overview.schemaVersion ?? '?'}</dd>
      <dt>Schema pack</dt>
      <dd>{pack ? `${pack.version}${pack.exact ? '' : ' (closest match)'}` : 'None'}</dd>
    </dl>
  );
}
