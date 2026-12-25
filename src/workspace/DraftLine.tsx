// While a draft stands, every number on the sheet still belongs to the run it started from. This line says so over the
// drawing and at the head of the panel, and opens the draft.
import { useEffect, useState } from 'react';
import { cx } from '@/components/ui';
import { draftOf, runName, stageOf, useSheet } from './state';

/** The seconds since a run was asked for. */
export function useSeconds(since: string | null | undefined): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((now - Date.parse(since ?? '')) / 1000));
  return Number.isFinite(s) ? s : 0;
}
const Elapsed = ({ since }: { since: string | null | undefined }) => <span className="tabular-nums whitespace-nowrap">{useSeconds(since)} s</span>;

const STANDS = { draft: 'The draft has not run.', refused: 'The draft did not run through.' };

export function DraftLine({ panel }: { panel?: boolean }) {
  const stage = useSheet(stageOf);
  const draft = useSheet(draftOf);
  const set = useSheet((s) => s.set);
  if (!draft || (stage !== 'draft' && stage !== 'running' && stage !== 'refused' && stage !== 'done')) return null;
  return (
    <button
      type="button"
      className={cx(
        'text-left text-[12.5px] leading-[18px] text-violet bg-violet-wash hover:underline decoration-dotted underline-offset-2',
        panel ? 'w-full px-4 py-1.5 border-b border-violet/25' : 'rounded-md px-2 py-0.5',
      )}
      title="Open the draft"
      onClick={() => set({ reviewing: true, sideOpen: true, side: 'inspector' })}
      data-testid={panel ? 'draft-line' : 'draft-chip'}
    >
      {panel ? 'Values here' : 'Results'} are {runName(draft.baseRunId)}’s.{' '}
      <span className="font-medium">
        {stage === 'running' ? (
          <>
            The draft’s are pending, <Elapsed since={draft.startedAt} />.
          </>
        ) : stage === 'done' ? (
          `The draft ran as ${runName(draft.resultRunId)}.`
        ) : (
          STANDS[stage]
        )}
      </span>
    </button>
  );
}
