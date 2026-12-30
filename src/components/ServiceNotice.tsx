// What a page says when it cannot show the project: the service is away, no project is open, or the project's rows are
// unread. The frame (App.tsx) draws each once, in one place, for every screen.
import type { ReactNode } from 'react';
import { PROJECTS } from '@/data/nav';
import { NOT_RESPONDING, START_AGAIN } from '@/lib/postdoc';
import { href } from '@/router';
import { useStore, type OFState } from '@/store';
import { StateBlock } from './ui';

/** Whether the service left the page's last request for the projects or their records unanswered. */
export const useAway = () => useStore((s) => s.projectsProblem !== null || s.serviceUp === false);
/** Whether the page has had nothing from the service since it loaded. */
export const useNeverReached = () => useStore((s) => s.projects === null && s.projectsProblem !== null);

/** The one notice of a stopped service. It floats over a page that has data, and stands `alone` in place of one that has none. */
export function ServiceNotice({ alone = false }: { alone?: boolean }) {
  const away = useAway();
  const problem = useStore((s) => s.projectsProblem) ?? NOT_RESPONDING;
  if (!away) return null;
  return (
    <p
      className={alone ? 'mb-4 text-body leading-[21px]' : 'fixed z-[35] bottom-[104px] left-1/2 -translate-x-1/2 w-max max-w-[min(560px,calc(100vw-24px))] of-float px-3.5 py-2 text-table-dense leading-[19px]'}
      role="status"
      data-testid="service-away"
    >
      {problem} {alone ? 'This page retries every few seconds. Changes not yet sent are saved in this browser.' : 'This page shows the last data loaded, and retries every few seconds.'}
      {problem === NOT_RESPONDING && ` If the service does not return, ${START_AGAIN[0].toLowerCase()}${START_AGAIN.slice(1)}`}
    </p>
  );
}

/** Said where a tool needs a project and none is open. */
export function NoProject() {
  const none = useStore((s) => !s.projectId && s.projects !== null);
  if (!none) return null;
  return (
    <p className="mb-4 text-body leading-[21px]" data-testid="no-project">
      No project is open. Open or create one in{' '}
      <a className="text-accent underline underline-offset-2" href={href(PROJECTS)}>
        Projects
      </a>
      .
    </p>
  );
}

/** Each part of a project the page loads: its name, and null once it is read, else why it is unread ('' while it loads). */
const PARTS = {
  rows: { name: 'runs, scenarios and runbooks', unread: (s: OFState) => (s.stateSeen ? null : (s.stateProblem ?? '')) },
  records: { name: 'documents and records', unread: (s: OFState) => (s.overlay ? null : (s.overlayProblem ?? '')) },
  catalogues: { name: 'strains, products, skills and lessons', unread: (s: OFState) => (s.cataloguesRead ? null : (s.cataloguesProblem ?? '')) },
  protocols: { name: 'protocols', unread: (s: OFState) => (s.protocolsRead ? null : (s.protocolsProblem ?? '')) },
};
export type ProjectPart = keyof typeof PARTS;

/** A screen that lists part of the project, drawn once those parts are read, so it says “none yet” only when there is none. */
export function ProjectRead({ parts, children }: { parts: ProjectPart[]; children: ReactNode }) {
  const part = useStore((s) => (s.projectId ? parts.find((p) => PARTS[p].unread(s) !== null) : undefined));
  const unread = useStore((s) => part && PARTS[part].unread(s));
  const away = useAway();
  if (!part) return <>{children}</>;
  const title = `The project’s ${PARTS[part].name}`;
  if (away) return <StateBlock state="unavailable" title={`${title} have not loaded.`} />;
  if (unread) return <StateBlock state="failed" title={`${title} did not load.`} body={unread} />;
  return <StateBlock state="loading" title={`Loading ${title[0].toLowerCase()}${title.slice(1)}.`} />;
}
