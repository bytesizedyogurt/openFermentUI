import { useStore } from '@/store';
import { PROJECTS } from '@/data/nav';
import { href } from '@/router';

/** Said where a tool needs a project and none is open. */
export function NoProject() {
  const none = useStore((s) => !s.projectId && s.projects !== null);
  if (!none) return null;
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
