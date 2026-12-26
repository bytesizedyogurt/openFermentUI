// The way from the sheet onto the scale stage, for the parts of the sheet that offer it: the stage itself where it is up,
// what the service is being asked while it is on its way, and the two buttons beside the sheet's own zoom.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronsLeftRight, ChevronsRightLeft } from 'lucide-react';
import type { FlowsheetSheet } from '@/lib/sheet';
import { useSheet } from '../state';
import { useEdge } from './edge';
import { OnItsWay } from './OnItsWay';
import { homeWords, useScale } from './store';
import { ScaleStage } from './ScaleStage';

/** What had the keyboard as the stage came up, and where the sheet stood. A panel is built anew on the way home, so a
 *  control in it is known again by its words. */
interface Opener {
  el: Element | null;
  words: string;
  at: string;
}
const wordsOf = (e: Element | null) => e?.getAttribute('aria-label') ?? e?.textContent ?? '';
const standing = () => {
  const s = useSheet.getState();
  return `${s.sheet?.recordId}|${s.sel}|${s.value}`;
};
function giveBack({ el, words, at }: Opener) {
  if (document.activeElement && document.activeElement !== document.body) return;
  const own = el?.isConnected && el !== document.body ? el : el?.tagName === 'BUTTON' ? [...document.querySelectorAll('#sheet-panel button')].find((b) => wordsOf(b) === words) : null;
  const home = at === standing() ? own : null;
  ((home ?? document.querySelector('[data-testid=sheet-canvas]')) as HTMLElement | null)?.focus({ preventScroll: true });
}

export function ScaleDoor({ sheet, right }: { sheet: FlowsheetSheet; /** What stands over the drawing at its right edge, in pixels. */ right: number }) {
  const { stop, loading, problem } = useScale();
  // What it says is about what was open or selected then; going on puts it away.
  const at = useSheet((s) => `${s.sel}|${s.value}|${s.scope.area}|${s.scope.loop}|${s.sheet?.recordId}`);
  const said = useRef({ problem, at });
  useEffect(() => {
    if (problem && said.current.problem === problem && said.current.at !== at) useScale.setState({ problem: null });
    said.current = { problem, at };
  }, [problem, at]);
  // The stage takes the keyboard while it is up, and gives it back to what opened it.
  const opener = useRef<Opener | null>(null);
  if (stop && !opener.current) opener.current = { el: document.activeElement, words: wordsOf(document.activeElement), at: standing() };
  useLayoutEffect(() => {
    if (stop || !opener.current) return;
    giveBack(opener.current);
    opener.current = null;
  }, [stop]);
  if (stop) return <ScaleStage sheet={sheet} right={right} />;
  // Over the row of tools, where it covers neither the lenses nor the title.
  if (loading) return <OnItsWay className="absolute z-[14] bottom-[72px] left-1/2 -translate-x-1/2" />;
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
