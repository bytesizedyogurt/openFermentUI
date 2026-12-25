// The way from the sheet onto the scale stage, for the parts of the sheet that offer it: the stage itself where it is up,
// what the service is being asked while it is on its way, and the two buttons beside the sheet's own zoom.
import { useEffect, useRef } from 'react';
import { ChevronsLeftRight, ChevronsRightLeft, Loader2 } from 'lucide-react';
import type { FlowsheetSheet } from '@/lib/sheet';
import { useSheet } from '../state';
import { useEdge } from './edge';
import { homeWords, useScale } from './store';
import { ScaleStage } from './ScaleStage';

export function ScaleDoor({ sheet, right }: { sheet: FlowsheetSheet; /** What stands over the drawing at its right edge, in pixels. */ right: number }) {
  const { stop, loading, problem } = useScale();
  // What it says is about what was open or selected then; going on puts it away.
  const at = useSheet((s) => `${s.sel}|${s.value}|${s.scope.area}|${s.scope.loop}|${s.sheet?.recordId}`);
  const said = useRef({ problem, at });
  useEffect(() => {
    if (problem && said.current.problem === problem && said.current.at !== at) useScale.setState({ problem: null });
    said.current = { problem, at };
  }, [problem, at]);
  if (stop) return <ScaleStage sheet={sheet} right={right} />;
  if (loading)
    return (
      <div className="absolute z-[14] top-3 left-1/2 -translate-x-1/2 of-float px-3 py-1.5 text-[13px] flex items-center gap-2" aria-live="polite" data-testid="scale-loading">
        <Loader2 size={14} className="animate-spin" aria-hidden /> Reading what lies wider and closer
      </div>
    );
  if (!problem) return <Edge />;
  return (
    <div className="absolute z-[14] top-[132px] left-1/2 -translate-x-1/2 of-float px-4 py-3 text-[13px] leading-[19px] w-max max-w-[min(460px,90%)] flex items-start gap-3" role="alert" data-testid="scale-notice">
      <span className="break-words min-w-0">{problem}</span>
      <button type="button" className="btn btn-sm shrink-0" onClick={() => useScale.setState({ problem: null })}>
        Close
      </button>
    </div>
  );
}

/** At an end of the sheet's zoom: the view that comes next, filling as a hand goes on towards it. */
function Edge() {
  const edge = useEdge((s) => s.edge);
  if (!edge) return null;
  const Icon = edge.way < 0 ? ChevronsLeftRight : ChevronsRightLeft;
  return (
    <div className="absolute z-[14] left-1/2 bottom-[84px] -translate-x-1/2 of-float overflow-hidden px-3.5 py-2 text-[13px] leading-[18px] flex items-center gap-2.5 pointer-events-none" role="status" data-testid="scale-edge" data-near={edge.near.toFixed(2)}>
      <Icon size={15} className="shrink-0 text-ink-soft" aria-hidden />
      <span>
        {edge.next === '' ? (
          edge.way < 0 ? 'Nothing wider is held.' : 'Nothing closer is held for this.'
        ) : (
          <>
            <span className="text-ink-soft">{edge.way < 0 ? 'Wider' : 'Closer'}: </span>
            <span className="font-medium">{edge.next ?? 'reading'}</span>
          </>
        )}
      </span>
      {edge.next !== '' && <span className="sc-near" style={{ width: `${edge.near * 100}%` }} aria-hidden />}
    </div>
  );
}

/** Wider than the plant, and closer into what is open or selected. */
export function LookButtons({ tight }: { tight: boolean }) {
  const open = useScale((s) => s.open);
  const at = useSheet((s) => {
    const what = homeWords(s);
    return what.ref ? what.words : 'the plant';
  });
  return (
    <>
      <button type="button" className="of-tool !gap-1.5 !px-2" title="Look wider: past the plant’s fence (W)" aria-keyshortcuts="W" aria-label="Look wider" onClick={() => void open({ way: 'out' })} data-testid="look-wider">
        <ChevronsLeftRight size={15} aria-hidden /> {!tight && 'Wider'}
      </button>
      <button type="button" className="of-tool !gap-1.5 !px-2" title={`Look closer into ${at} (D)`} aria-keyshortcuts="D" aria-label={`Look closer into ${at}`} onClick={() => void open({ way: 'in' })} data-testid="look-closer">
        <ChevronsRightLeft size={15} aria-hidden /> {!tight && 'Closer'}
      </button>
    </>
  );
}
