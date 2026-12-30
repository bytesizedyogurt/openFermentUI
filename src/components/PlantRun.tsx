// What a plant's run is doing and what came of it, in the same words on the empty sheet and on Proforma.
import { Loader2, TriangleAlert } from 'lucide-react';
import { usePlantRun, type RunProblem } from '@/lib/plantRun';
import { useSeconds } from '@/workspace/DraftLine';

/** A run that takes longer than this is told as a long one. */
const LONG_S = 180;

const clock = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);

/** The run being waited for: what is happening, for how long, and what a person may do meanwhile. `after` says what comes next; without the plant's `title` it goes by its id. */
export function RunProgress({ after, title }: { after: string; title?: string | null }) {
  const asked = usePlantRun((s) => s.asked);
  const silent = usePlantRun((s) => s.silent);
  const seconds = useSeconds(asked ? new Date(asked.at).toISOString() : null);
  if (!asked) return null;
  return (
    <div className="flex gap-3 text-control leading-[20px]" data-testid="run-progress">
      <Loader2 size={18} className="shrink-0 mt-px motion-safe:animate-spin" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">
          <span role="status">{silent ? 'Waiting for the service' : `BioSTEAM is running ${title ?? asked.plant}`}</span>
          <span className="font-num font-normal text-ink-soft tabular-nums" data-testid="run-seconds">
            {' '}· {clock(seconds)}
          </span>
        </p>
        <p className="mt-0.5 text-ink-soft">
          {silent
            ? 'The service stopped responding. If openFerment was closed, start it again. This page will then reconnect to the same run.'
            : seconds > LONG_S
              ? 'This run is taking longer than usual. The page is still connected and waiting.'
              : 'A first run takes about a minute while the simulator loads and solves the whole plant.'}{' '}
          {after} You can leave or reload this page without starting another run.
        </p>
      </div>
    </div>
  );
}

/** Why no run came, in the service's words, and what to do about it. What an engine printed on the way is folded. */
export function RunTrouble({ problem, title }: { problem: RunProblem; title?: string | null }) {
  const [said, ...rest] = problem.words.replace(/\p{Cc}?\[\d+(?:;\d+)*m/gu, '').trim().split('\n');
  return (
    <div className="flex gap-2 text-table-dense leading-[19px]" role="alert" data-testid="run-plant-problem">
      <TriangleAlert size={15} className="shrink-0 mt-[2px] text-signal-warn" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">{problem.kind === 'refused' ? 'The engine rejected this run' : 'The run did not finish'}</p>
        <p className="break-words">
          {said.includes(problem.plant) ? said : `${title ?? problem.plant}: ${said}`}
        </p>
        {rest.length > 0 && (
          <details className="mt-1">
            <summary className="cursor-pointer text-ink-soft hover:text-ink">Engine output</summary>
            <pre className="mt-1 max-h-[160px] overflow-auto whitespace-pre-wrap font-num text-caption">{rest.join('\n').trim()}</pre>
          </details>
        )}
        <p className="mt-1">
          {problem.kind === 'refused'
            ? 'The engine would reject the same request again. Choose another plant or configuration.'
            : 'Run it again. If it stops again, close and restart openFerment to restart the simulator.'}
        </p>
      </div>
    </div>
  );
}
