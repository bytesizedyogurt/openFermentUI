// What the page has running, and what has ended since it loaded: an extraction or a simulation that takes more than a
// moment, and anything the service refused to load or save.
import { CheckCircle2, Loader2, TriangleAlert, Trash2, XCircle } from 'lucide-react';
import { useStore, type Job } from '@/store';
import { ComponentTag, type ComponentName } from './ComponentTag';
import { closePopover } from './ui';

/** The tool that owns each kind of job. */
const JOB_COMPONENT: Record<Job['kind'], ComponentName> = {
  extraction: 'Intake',
  simulation: 'Proforma',
};

/** The tool a simulation's engine belongs to (ADR-015). Any other engine's runs are on Proforma's pages. */
const ENGINE_COMPONENT = new Map<string, ComponentName>([
  ['biosteam', 'Proforma'],
  ['kinetics', 'fermOS'],
  ['train', 'pureOS'],
]);
export const componentOf = (j: Pick<Job, 'kind' | 'engine'>): ComponentName => ENGINE_COMPONENT.get(j.engine ?? '') ?? JOB_COMPONENT[j.kind];
/** An engine by its tool's name. An engine from another package keeps its own. */
export const toolOf = (engine: string): string => ENGINE_COMPONENT.get(engine) ?? engine;

const STATE: Record<Job['status'], string> = { running: 'running', done: 'finished', failed: 'failed' };
const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function JobsPanel() {
  const jobs = useStore((s) => s.jobs);
  const notices = useStore((s) => s.notices);
  const clearJobs = useStore((s) => s.clearJobs);
  return (
    <div className="-m-1" data-testid="jobs-panel">
      <div className="flex items-center justify-between px-2 pb-1.5 min-h-[32px] border-b border-line">
        <div className="font-medium">Jobs</div>
        {(notices.length > 0 || jobs.some((j) => j.status !== 'running')) && (
          <button type="button" className="btn btn-sm" onClick={clearJobs}>
            <Trash2 size={12} aria-hidden /> Clear finished
          </button>
        )}
      </div>
      <ul className="max-h-[420px] overflow-y-auto divide-y divide-line">
        {notices.map((n) => (
          <li key={n.id} className="flex items-start gap-2 px-2 py-2 text-[13px] leading-[18px]" data-testid="job-notice">
            <TriangleAlert size={14} className="text-signal-warn shrink-0 mt-0.5" aria-hidden />
            <span className="min-w-0 flex-1 break-words">{n.text}</span>
            <span className="font-num text-[12px] text-ink-soft">{clock(n.at)}</span>
          </li>
        ))}
        {[...jobs].reverse().map((j) => (
          <li key={j.id} className="px-2 py-2">
            <div className="flex items-center gap-2">
              {j.status === 'running' && <Loader2 size={14} className="text-signal-info motion-safe:animate-spin shrink-0" aria-hidden />}
              {j.status === 'done' && <CheckCircle2 size={14} className="text-accent shrink-0" aria-hidden />}
              {j.status === 'failed' && <XCircle size={14} className="text-signal-error shrink-0" aria-hidden />}
              <span className="font-medium text-body flex-1 truncate" title={j.title}>
                {j.title}
              </span>
              {j.href && j.status === 'done' && (
                <a className="btn btn-sm" href={j.href} onClick={closePopover}>
                  View
                </a>
              )}
            </div>
            <div className="pl-6 mt-0.5 flex items-center gap-2 text-[12px] text-ink-soft">
              <ComponentTag component={componentOf(j)} action={STATE[j.status]} />
              <span className="font-num">{clock(j.startedAt)}</span>
            </div>
            {j.status === 'failed' && <p className="pl-6 mt-1 text-caption text-signal-error break-words">{j.failReason}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
