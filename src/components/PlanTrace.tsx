// Postdoc's loop, one line a step.
//
// Every line is written by code in postdoc_agent.py from the tool's name, its
// input and what it returned; the model writes none of it. A line opens to the
// exact input the tool was given, so what was searched is checkable, and a
// refused call reads as refused. The first line is the coverage pass: code
// searching every tool for what the question names, opening to one line a
// tool.
import { AlertTriangle, CheckCircle2, Database, FileSearch, LayoutGrid, RefreshCw, Repeat, Wrench } from 'lucide-react';
import type { StopReason, TraceStep } from '@/lib/postdoc';
import { href } from '@/router';

const ICON: Record<string, typeof Database> = {
  search_records: Database,
  search_passages: FileSearch,
};

/** Why the loop stopped, with the reason. */
export const STOPPED_WORDS: Record<StopReason, string> = {
  done: 'completed',
  rounds: 'reached the step limit and answered with the evidence found',
  calls: 'reached the tool-call limit and answered with the evidence found',
  cost: 'reached the cost limit and answered with the evidence found',
  time: 'reached the time limit and answered with the evidence found',
};

function duration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Where a step's kept thing opens: a run's page, a comparison's page, or All runs for a scenario; null for a step that has none. */
export function keptLink(step: TraceStep): { to: string; words: string } | null {
  if (!step.ok || step.kind !== 'tool') return null;
  const run = /kept run ([0-9a-f]{16})\b/.exec(step.summary);
  if (run && step.tool === 'engine_run') return { to: `/proforma/runs/${run[1]}`, words: 'Open the run' };
  const comparison = /kept comparison ([0-9a-f]{16})\b/.exec(step.summary);
  if (comparison) return { to: `/proforma/comparisons/${comparison[1]}`, words: 'Open the comparison' };
  if (step.tool === 'study_scenario') return { to: '/proforma/studies', words: 'Open All runs' };
  return null;
}

/**
 * A step's line as the page shows it: the application's word for its tools, a scenario without its id, a run by the
 * first six characters of its id, and no id where the link after the line opens the kept thing.
 */
function stepWords(step: TraceStep, linked: boolean): string {
  const line = step.summary
    .replace(/^Swept the modules for what the (\w+) names · searched (\w+), /, 'Searched $2 tools for what the $1 names: ')
    .replace(/^Could not sweep the modules/, 'Could not search the tools')
    .replace(/^Kept /, 'Saved ')
    .replace(/ (values?) of yours$/, ' $1 set')
    .replace(/^(Answered: \d+ claims?) kept(?:, 0 dropped|, (\d+) dropped)$/, (_, answered, dropped) => (dropped ? `${answered}, ${dropped} removed` : answered))
    .replace(/\bssc-[0-9a-f]+\b/g, 'the scenario');
  return (linked ? line.replace(/ · kept (?:run|comparison) [0-9a-f]{16}(?:, )?/, ' · ').replace(/ · $/, '') : line).replace(/\b[0-9a-f]{16}\b/g, (id) => id.slice(0, 6));
}

function StepLine({ step }: { step: TraceStep }) {
  const kept = keptLink(step);
  const Icon =
    step.kind === 'coverage'
      ? step.ok
        ? LayoutGrid
        : AlertTriangle
      : step.kind === 'restart'
      ? Repeat
      : step.kind === 'final'
        ? step.ok
          ? CheckCircle2
          : AlertTriangle
        : !step.ok
          ? AlertTriangle
          : (ICON[step.tool ?? ''] ?? Wrench);
  const tone = step.ok ? 'text-ink-soft' : 'text-signal-warn';
  const line = (
    <span className="flex items-baseline gap-2 min-w-0">
      <Icon size={13} className={`${tone} shrink-0 translate-y-0.5`} aria-hidden />
      <span className="text-body text-ink min-w-0 break-words">
        {stepWords(step, kept !== null)}
        {kept && (
          <>
            {' '}
            <a className="text-caption text-accent hover:underline" href={href(kept.to)} onClick={(e) => e.stopPropagation()}>
              {kept.words}
            </a>
          </>
        )}
      </span>
      {(step.kind === 'tool' || step.kind === 'coverage') && <span className="font-num text-caption text-ink-soft shrink-0 ml-auto">{duration(step.ms)}</span>}
    </span>
  );
  const modules = step.kind === 'coverage' ? (step.input?.modules as string[] | undefined) : undefined;
  if (modules) {
    return (
      <li className="py-1" data-testid="trace-step">
        <details>
          <summary className="cursor-pointer list-none">{line}</summary>
          <ul className="mt-1 ml-5 text-caption text-ink-soft" data-testid="trace-coverage">
            {modules.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </details>
      </li>
    );
  }
  if (step.kind !== 'tool' || !step.input) {
    return (
      <li className="py-1" data-testid="trace-step">
        {line}
      </li>
    );
  }
  return (
    <li className="py-1" data-testid="trace-step">
      <details>
        <summary className="cursor-pointer list-none">{line}</summary>
        <pre className="mt-1 ml-5 p-2 rounded-input bg-surface-1 text-caption font-num overflow-x-auto" data-testid="trace-input">
          {step.tool}
          {' '}
          {JSON.stringify(step.input, null, 2)}
        </pre>
      </details>
    </li>
  );
}

export function PlanTrace({ steps, running }: { steps: TraceStep[]; running: boolean }) {
  if (steps.length === 0 && !running) return null;
  return (
    <section aria-label="Postdoc activity" data-testid="plan-trace">
      <ol className="divide-y divide-line/60">
        {steps.map((s) => (
          <StepLine key={s.n} step={s} />
        ))}
        {running && (
          <li className="py-1 flex items-center gap-2 text-body text-ink-soft">
            <RefreshCw size={13} className="animate-spin shrink-0" aria-hidden />
            {steps.length === 0 ? 'Reading the question…' : 'Working…'}
          </li>
        )}
      </ol>
    </section>
  );
}
