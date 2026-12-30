import { useStore } from '@/store';
import { PROJECTS } from '@/data/nav';
import { href } from '@/router';
import { EmptyState } from '@/components/ui';

/** Said where a tool needs a project and none is open. */
export function NoProject() {
  const says = useStore((s) => (s.projectId ? null : s.projects ? 'none' : s.projectsProblem ? 'unread' : null));
  if (!says) return null;
  if (says === 'unread')
    return (
      <p className="mb-4 text-[14px] leading-[21px]" role="status" data-testid="no-project">
        The projects could not be loaded because the openFerment service is not responding. This page retries every few seconds.
      </p>
    );
  return (
    <p className="mb-4 text-[14px] leading-[21px]" data-testid="no-project">
      No project is open. Open or create one in{' '}
      <a className="text-accent underline underline-offset-2" href={href(PROJECTS)}>
        Projects
      </a>
      .
    </p>
  );
}

/** Whether the open project's documents and records are still to be read: loading, refused, or the service is away. */
export const useUnread = () => useStore((s) => !!s.projectId && s.overlay === null);

/** What a page with nothing to show says until the open project has been read. */
export function Unread() {
  const down = useStore((s) => s.serviceUp === false);
  const problem = useStore((s) => s.overlayProblem);
  if (down) return <EmptyState title="The service is not responding" body="This page retries every few seconds." />;
  if (problem) return <EmptyState title="The project's documents and records did not load" body={`${problem} See the service log for details.`} />;
  return <p className="p-6 text-body text-ink-soft">Loading…</p>;
}
