import { useStore } from '@/store';
import { PROJECTS } from '@/data/nav';
import { href } from '@/router';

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
