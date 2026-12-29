// The way from the sheet onto the scale stage, for the parts of the sheet that offer it: the stage itself where it is up,
// what the service is being asked while it is on its way, and the two buttons alongside the sheet's own zoom.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChevronsLeftRight, ChevronsRightLeft } from 'lucide-react';
import type { FlowsheetSheet } from '@/lib/sheet';
import { useSheet } from '../state';
import { holdEdge, useEdge } from './edge';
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
  if (loading) return <OnItsWay className="absolute z-[14] top-[58px] left-1/2 -translate-x-1/2" />;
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

/** At an end of the sheet's zoom: the view that comes next, filling as a hand goes on towards it. A press goes there too,
 *  and to the other views a thing has. */
function Edge() {
  const edge = useEdge((s) => s.edge);
  if (!edge) return null;
  const Icon = edge.way < 0 ? ChevronsLeftRight : ChevronsRightLeft;
  const words = edge.way < 0 ? 'Wider' : 'Closer';
  return (
    <div
      className="absolute z-[14] left-1/2 bottom-[84px] -translate-x-1/2 of-float overflow-hidden p-1 text-[13px] leading-[18px] flex items-center gap-1 w-max max-w-[92%]"
      role="status"
      data-testid="scale-edge"
      data-near={edge.near.toFixed(2)}
      onPointerEnter={() => holdEdge(true)}
      onPointerLeave={() => holdEdge(false)}
      onFocus={() => holdEdge(true)}
      onBlur={() => holdEdge(false)}
    >
      {edge.next === '' ? (
        <span className="px-2.5 py-1.5">{edge.way < 0 ? 'This is the widest view.' : 'No finer detail in this record.'}</span>
      ) : (
        <button type="button" className="of-tool !h-9 !px-2.5 !gap-2" disabled={edge.next === null} onClick={edge.go} data-testid="scale-edge-go">
          <Icon size={15} className="shrink-0 text-ink-soft" aria-hidden />
          <span className="text-ink-soft">{words}:</span>
          <span className="font-medium">{edge.next ?? 'loading'}</span>
        </button>
      )}
      {edge.others.map((o) => (
        <button key={o.label} type="button" className="of-tool !h-9 !px-2.5" onClick={o.go}>
          {o.label}
        </button>
      ))}
      {edge.next !== '' && <span className="sc-near" style={{ width: `${edge.near * 100}%` }} aria-hidden />}
    </div>
  );
}

/** Wider than the plant, and closer into what is open or selected. */
export function LookButtons({ tight }: { tight: boolean }) {
  const open = useScale((s) => s.open);
  const at = useSheet((s) => {
    const what = homeWords(s);
    return what.ref ? what.words : s.scope.loop ? 'how this loop’s load is calculated' : 'how the product price is calculated';
  });
  return (
    <>
      <button type="button" className="of-tool !gap-1.5 !px-2" title="Wider view: plant boundary and site (W)" aria-keyshortcuts="W" aria-label="Wider view: plant boundary and site" onClick={() => void open({ way: 'out' })} data-testid="look-wider">
        <ChevronsLeftRight size={15} aria-hidden /> {!tight && 'Wider'}
      </button>
      <button type="button" className="of-tool !gap-1.5 !px-2" title={`Closer view: ${at} (D)`} aria-keyshortcuts="D" aria-label={`Closer view: ${at}`} onClick={() => void open({ way: 'in' })} data-testid="look-closer">
        <ChevronsRightLeft size={15} aria-hidden /> {!tight && 'Closer'}
      </button>
    </>
  );
}
