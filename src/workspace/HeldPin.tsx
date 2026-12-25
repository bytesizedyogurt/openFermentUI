// The held result, over the drawing under its title. It says what was read, where, and of which run, and stays as it was
// while the person goes on looking. The next thing they choose becomes the other end of a question about it, in one
// line; the inspector stays on what they chose.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { BookmarkCheck, BookmarkPlus, CornerUpLeft, GitCompareArrows, MessageSquareText, Pin, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { useStore } from '@/store';
import { cx } from '@/components/ui';
import { parseRef, targetOf, type FlowsheetSheet, type ProbeResult } from '@/lib/sheet';
import { askHere, useAsking } from './asking';
import { inSight, type Insets } from './camera';
import { goPlace, inSentence, movedOn, named, newerRun, otherEnd, owned, relationOf, resultOn, runWords, toSheet, useHeld, type Held } from './held';
import { Influence } from './InfluencePanel';
import { keepHeld } from './keepPin';
import { titleOfId } from './runNames';
import { RULER } from './scale/Ruler';
import { useScale } from './scale/store';
import { scopeKey, useSheet, type SheetState } from './state';

/** The card's width. */
export const WIDTH = 344;
/** Where the card stands on the scale stage: right of the ruler, under the view's title. */
const ON_STAGE = { left: RULER + 14, top: 104 };

/** The foot of the stage's own title, which takes one line or three. */
function useUnderTitle(root: RefObject<HTMLElement>, staged: boolean): number {
  const [top, setTop] = useState(ON_STAGE.top);
  useLayoutEffect(() => {
    if (!staged) return;
    let raf = 0;
    const o = new ResizeObserver(([e]) => setTop(Math.max(ON_STAGE.top, Math.round(e.target.getBoundingClientRect().bottom - e.target.closest('[data-testid=scale-stage]')!.getBoundingClientRect().top) + 8)));
    // The stage measures its glass before it draws a title, so the title comes a frame or two after the stage.
    const find = () => {
      const title = root.current?.parentElement?.querySelector('[data-testid=scale-stage] .sc-plate');
      if (title) o.observe(title);
      else raf = requestAnimationFrame(find);
    };
    find();
    return () => {
      cancelAnimationFrame(raf);
      o.disconnect();
    };
  }, [root, staged]);
  return top;
}

export function HeldPin({ sheet, free, height }: { sheet: FlowsheetSheet; free: Insets; height: number }) {
  const held = useHeld((h) => h.held);
  const answer = useAsking((a) => a.answer);
  const arrived = useAsking((a) => a.arrived);
  const staged = useScale((x) => x.stop !== null);
  const root = useRef<HTMLDivElement>(null);
  const under = useUnderTitle(root, staged);
  useEffect(() => {
    const card = staged ? null : root.current?.querySelector('[data-testid=held]');
    if (!card) return;
    const o = new ResizeObserver(() => useHeld.setState({ tall: Math.round(card.getBoundingClientRect().height) }));
    o.observe(card);
    return () => o.disconnect();
  }, [held, staged]);
  // On a narrow window the side panel lies over the stage's right part.
  const over = staged && free.right > 200 ? free.right : 0;
  if (!held && !answer && !arrived.length) return null;
  const { left, top } = staged ? { left: ON_STAGE.left, top: under } : { left: free.left + 16, top: free.top + 2 };
  return (
    <div ref={root} className={cx('absolute flex flex-col items-start gap-2 pointer-events-none', staged ? 'z-[17]' : 'z-[11]')} style={{ left, top, width: staged ? 'max-content' : WIDTH, maxWidth: `calc(100% - ${left + 16 + over}px)` }} data-over-scale>
      {held && <Card held={held} sheet={sheet} room={Math.max(220, height - top - free.bottom)} top={top} staged={staged} />}
      <p className="sr-only" role="status">
        {held && `Held: ${held.label}${held.reading ? `, ${held.reading}` : ''}, ${runWords(held.runId)}.`}
      </p>
      {answer && <BackToAnswer />}
      {arrived.length > 0 && <Arrived />}
    </div>
  );
}

/** Whether the pin it was kept as is still under Pins: a removed one leaves the card to be kept again. */
const useKept = (held: Held) => useStore((x) => !!held.pinId && x.pins.some((p) => p.id === held.pinId));

function Card({ held, sheet, room, top, staged }: { held: Held; sheet: FlowsheetSheet; room: number; top: number; staged: boolean }) {
  const s = useSheet();
  const h = useHeld();
  const kept = useKept(held);
  const mine = sheet.recordId === held.recordId;
  const other = otherEnd(s, held);
  const [problem, setProblem] = useState<string | null>(null);
  const moved = movedOn(s, held);
  const newer = newerRun(s.runs, held.runId);
  const title = titleOfId(held.runId, s) ?? held.runTitle;
  const box = useRef<HTMLElement>(null);
  // On another run the card says whose result it is, and what the person is reading there stays in sight as well.
  const reading = other ?? (mine ? null : (s.value ?? s.sel));
  useClearOf(box, reading ? targetOf(reading) : null, held);
  useClearAtHold(box, held, top);
  useEffect(() => setProblem(null), [held, sheet.recordId]);

  const giveBack = async () => {
    setProblem(null);
    if (!(await h.giveBack())) setProblem(`${cap(runWords(held.runId))} did not open. ${useSheet.getState().missing ? 'Its record is no longer in this project.' : 'Try again in a moment.'}`);
  };
  if (staged) return <OneLine held={held} mine={mine} problem={problem} />;
  return (
    <section ref={box} className="of-float !rounded-[10px] pointer-events-auto w-full flex flex-col !border-violet/50 overflow-hidden" style={{ maxHeight: room }} aria-label={`Held: ${held.label}`} data-testid="held" data-record={held.recordId} data-here={mine}>
      <div className="px-3 pt-2 pb-1 border-l-[3px] border-violet">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 leading-[22px]">
          <p className="text-[13.5px] font-semibold break-words min-w-0" data-testid="held-label">
            <Pin size={13} className="inline text-violet mr-1.5 -mt-0.5" aria-hidden />
            {held.label}
          </p>
          {held.reading && (
            <p className={cx('font-num font-semibold break-words min-w-0', held.reading.length > 24 ? 'text-[13.5px]' : 'text-[17px] tracking-[-0.01em]')} data-testid="held-value">
              {held.reading}
            </p>
          )}
        </div>
        <p className="text-[12px] leading-[17px] text-ink-soft truncate" title={`${title}, ${runWords(held.runId)}`} data-testid="held-run">
          <span className="font-num text-ink">{runWords(held.runId)}</span>, {title}
        </p>
        <div className="flex items-center gap-0.5 mt-0.5 -ml-2">
          <Do icon={<CornerUpLeft size={13} aria-hidden />} run={() => void giveBack()} off={moved ? null : 'You are where it was read'} says="Back to where it was read: the same view, lens and selection" id="held-return">
            Return
          </Do>
          <Do icon={<MessageSquareText size={13} aria-hidden />} run={() => askHere(!mine)} says="Ask Postdoc about this" id="held-ask">
            Ask
          </Do>
          {kept ? (
            <Do icon={<BookmarkCheck size={13} aria-hidden />} run={() => openPin(held.pinId!)} says="Kept with the project. Open it under Pins, where it takes your question." id="held-kept" lit>
              Kept
            </Do>
          ) : (
            <Do icon={<BookmarkPlus size={13} aria-hidden />} run={() => void keepHeld()} says="Keep it with the project, under Pins" id="held-keep">
              Keep
            </Do>
          )}
          <Do icon={<X size={13} aria-hidden />} run={letGo} says={kept ? 'Put the card away. It stays under Pins.' : 'Put the card away'} id="held-drop">
            Let go
          </Do>
        </div>
      </div>
      {h.naming && !kept && <Name />}
      {problem && (
        <p className="px-3 py-2 border-t border-line text-[12.5px] leading-[18px]" role="alert">
          {problem}
        </p>
      )}
      {!mine ? <Elsewhere held={held} sheet={sheet} s={s} other={other} newer={newer?.sff?.recordId === sheet.recordId} /> : other && <Other held={held} sheet={sheet} other={other} asking={h.asking} />}
      {newer && newer.sff!.recordId !== sheet.recordId && <Newer runId={newer.id} recordId={newer.sff!.recordId} held={held} />}
    </section>
  );
}

/** The held result over a view of another scale: one line under the view's title, so the drawing keeps its room. The way
 *  back is the stage's own button. */
function OneLine({ held, mine, problem }: { held: Held; mine: boolean; problem: string | null }) {
  const h = useHeld();
  const kept = useKept(held);
  const title = useSheet((s) => titleOfId(held.runId, s)) ?? held.runTitle;
  const quiet = (words: string) => <span className="sr-only">{words}</span>;
  return (
    <section className="of-float !rounded-[8px] pointer-events-auto max-w-full !border-violet/50 overflow-hidden" aria-label={`Held: ${held.label}`} data-testid="held" data-record={held.recordId} data-here={mine}>
      <div className="flex items-center gap-2 h-[34px] pl-2.5 pr-1 border-l-[3px] border-violet text-[13px] leading-[18px]">
        <Pin size={13} className="text-violet shrink-0" aria-hidden />
        <span className="font-semibold truncate" title={held.label} data-testid="held-label">
          {held.label}
        </span>
        {held.reading && (
          <span className="font-num font-semibold whitespace-nowrap truncate shrink-0 max-w-[60%]" title={held.reading} data-testid="held-value">
            {held.reading}
          </span>
        )}
        <span className="font-num text-[12px] text-ink-soft whitespace-nowrap max-[900px]:hidden" title={title} data-testid="held-run">
          {runWords(held.runId)}
        </span>
        <span className="flex items-center shrink-0">
          <Do icon={<MessageSquareText size={14} aria-hidden />} run={() => askHere(!mine)} says="Ask Postdoc about this" id="held-ask">
            {quiet('Ask')}
          </Do>
          {kept ? (
            <Do icon={<BookmarkCheck size={14} aria-hidden />} run={() => openPin(held.pinId!)} says="Kept with the project. Open it under Pins, where it takes your question." id="held-kept" lit>
              {quiet('Kept')}
            </Do>
          ) : (
            <Do icon={<BookmarkPlus size={14} aria-hidden />} run={() => void keepHeld()} says="Keep it with the project, under Pins" id="held-keep">
              {quiet('Keep')}
            </Do>
          )}
          <Do icon={<X size={14} aria-hidden />} run={letGo} says={kept ? 'Put the card away. It stays under Pins.' : 'Put the card away'} id="held-drop">
            {quiet('Let go')}
          </Do>
        </span>
      </div>
      {h.naming && !kept && <Name />}
      {problem && (
        <p className="px-3 py-2 border-t border-line text-[12.5px] leading-[18px]" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

/** The card comes down over the drawing it was read from. Where it would cover the thing, or a number on the sheet that
 *  the value rests on, the drawing moves aside by the least that shows them, and that is the place kept for Return. */
function useClearAtHold(box: RefObject<HTMLElement>, held: Held, top: number) {
  const cleared = useRef<{ place: Held['place']; top: number } | null>(null);
  useEffect(() => {
    if (cleared.current?.place === held.place && cleared.current.top === top) return;
    const s = useSheet.getState();
    const key = scopeKey(s.scope);
    const cam = s.cams[key];
    const card = box.current?.getBoundingClientRect();
    const stage = box.current?.closest('[data-testid=sheet-screen]')?.querySelector('[data-testid=sheet-canvas]');
    if (!card || !stage || !cam || movedOn(s, held)) return;
    const thing = held.target ? [...stage.querySelectorAll(`[data-pick="${CSS.escape(held.target)}"]:not([data-pipe])`)] : [];
    const all = [...thing, ...stage.querySelectorAll('[data-testid=sheet-callout]')].map((x) => x.getBoundingClientRect());
    const under = all.filter((b) => b.left < card.right && b.right > card.left && b.top < card.bottom && b.bottom > card.top);
    if (!under.length) return;
    const glass = stage.getBoundingClientRect();
    const right = card.right + 12 - Math.min(...under.map((b) => b.left));
    const down = card.bottom + 12 - Math.min(...under.map((b) => b.top));
    const fits = { right: Math.max(...all.map((b) => b.right)) + right < glass.right - 16, down: Math.max(...all.map((b) => b.bottom)) + down < glass.bottom - 84 };
    if (!fits.right && !fits.down) return;
    const across = fits.right && (right <= down || !fits.down);
    const to = { ...cam, x: cam.x + (across ? right : 0), y: cam.y + (across ? 0 : down), whole: false };
    s.setCam(to);
    const place = { ...held.place, view: { ...held.place.view, cam: to }, sight: inSight(to) };
    cleared.current = { place, top };
    useHeld.getState().set({ held: { ...held, place } });
    // Asked once for each result, as it is taken up, and again when a line over the card moves it down.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held.place, top]);
}

/** When the card grows over the thing it is asking about, the drawing moves aside by the least that shows it. */
function useClearOf(box: RefObject<HTMLElement>, target: string | null, held: Held) {
  useEffect(() => {
    const el = box.current;
    if (!el || !target) return;
    let tall = 0;
    const o = new ResizeObserver(() => {
      const card = el.getBoundingClientRect();
      const grew = card.height > tall + 1;
      tall = card.height;
      const thing = grew ? el.closest('[data-testid=sheet-screen]')?.querySelector(`[data-testid=sheet-canvas] [data-pick="${CSS.escape(target)}"]`) : null;
      if (!thing) return;
      const t = thing.getBoundingClientRect();
      // The marks round a selection stand a little outside the thing.
      const across = Math.min(t.right, card.right + 10) - Math.max(t.left, card.left);
      const down = Math.min(t.bottom, card.bottom + 10) - Math.max(t.top, card.top);
      // A long pipe may run under the card and still be seen; a unit is wanted whole.
      const covered = across > 0 && down > 0 && (!thing.hasAttribute('data-pipe') || across * down > 0.4 * t.width * t.height);
      if (covered) useSheet.setState((s) => ({ ask: { n: s.ask.n + 1, frame: 'reveal', refs: [target] } }));
    });
    o.observe(el);
    return () => o.disconnect();
  }, [box, target, held]);
}

/** The pin's own row under Pins, with the keyboard on its question. */
export function openPin(id: string) {
  useSheet.getState().set({ drawer: 'pins', choosing: false });
  requestAnimationFrame(() => {
    const row = document.getElementById(`pin-${id}`);
    row?.scrollIntoView({ block: 'nearest' });
    row?.querySelector<HTMLElement>('[data-testid=pin-question]')?.focus();
  });
}

/** The card goes, and the keyboard goes to the sheet it stood over. */
function letGo() {
  useHeld.getState().drop();
  toSheet();
}
/** The keyboard on one of the card's buttons, once it is drawn. */
const toButton = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid=${id}]`)?.focus());

/** One of the card's actions: a small button that says what it does on hover and to a screen reader. */
function Do({ icon, run, says, off, lit, id, children }: { icon: ReactNode; run: () => void; says: string; off?: string | null; lit?: boolean; id: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className={cx('inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[12.5px] font-medium', off ? 'text-ink-soft cursor-default' : 'hover:bg-ink/[0.07]', lit && 'text-violet')}
      aria-disabled={!!off}
      title={off ?? says}
      onClick={off ? undefined : run}
      data-testid={id}
    >
      {icon}
      {children}
    </button>
  );
}

/** Asked once, where the pin is: whose name it is kept in. */
function Name() {
  const [name, setName] = useState('');
  const setReviewerName = useStore((x) => x.setReviewerName);
  const setHeld = useHeld((h) => h.set);
  const id = useId();
  return (
    <form
      className="px-3 py-2.5 border-t border-line"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setReviewerName(name.trim());
        keepHeld();
        toButton('held-kept');
      }}
    >
      <label htmlFor={id} className="block text-[12.5px] leading-[18px]">
        A pin is kept in your name, so the project shows who kept it.
      </label>
      <div className="flex gap-1.5 mt-1.5">
        <input id={id} className="input !text-[13px]" autoFocus autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setHeld({ naming: false }), toButton('held-keep'))} data-testid="held-name" />
        <button type="submit" className="btn btn-sm btn-violet" disabled={!name.trim()}>
          Keep
        </button>
      </div>
    </form>
  );
}

/** What was chosen after it, as the other end: how the two are tied in one line, and whether it mattered. */
function Other({ held, sheet, other, asking }: { held: Held; sheet: FlowsheetSheet; other: string; asking: boolean }) {
  const s = useSheet();
  const set = useHeld((h) => h.set);
  const key = `${held.recordId}/${held.ref}/${other}`;
  const [got, setGot] = useState<{ key: string; r: ProbeResult | null }>({ key: '', r: null });
  useEffect(() => {
    let live = true;
    // The arrow keys walk past many things; the one the person stops on is asked about.
    const wait = setTimeout(() => {
      relationOf(held.project, held.recordId, held.ref, other)
        .then((r) => live && setGot({ key, r }))
        .catch(() => live && setGot({ key, r: null }));
    }, 160);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [key, held.project, held.recordId, held.ref, other]);
  const r = got.key === key ? got.r : undefined;
  const name = named(sheet, other);
  const read = asking && s.sideOpen && s.side === 'inspector' && !s.reviewing;
  return (
    <div className="border-t border-line min-h-0 flex flex-col" data-testid="held-other">
      <div className="px-3 pt-2 pb-2.5">
        <p className="text-[13px] leading-[19px]" aria-live="polite">
          and <span className="font-semibold">{name}</span>
          {r ? `: ${relationWords(r, held, sheet)}` : r === null ? ': the service did not answer how they are tied' : <span className="text-ink-soft">: reading how they are tied</span>}
        </p>
        <div className="flex flex-wrap gap-1.5 mt-1.5">
          <button type="button" className="btn btn-sm" aria-expanded={read} onClick={() => (read ? set({ asking: false }) : askMatter())} data-testid="held-matter">
            {read ? 'Close the answer' : 'Did it matter to this run?'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              s.probeFrom(held.ref);
              void s.probeTo(other);
              // The answer takes this button's place, and the keyboard goes on to it.
              requestAnimationFrame(() => document.activeElement === document.body && document.getElementById('sheet-panel')?.focus({ preventScroll: true }));
            }}
            title={`Show how ${held.label} and ${name} are related`}
            data-testid="held-relate"
          >
            How are they tied?
          </button>
        </div>
      </div>
    </div>
  );
}

/** The answer is asked for: it opens at the head of the side panel, and the keyboard goes to it. */
function askMatter() {
  useHeld.getState().set({ asking: true });
  useSheet.getState().set({ side: 'inspector', sideOpen: true, reviewing: false });
  requestAnimationFrame(() => {
    document.getElementById('sheet-panel')?.scrollTo({ top: 0 });
    document.querySelector<HTMLElement>('[data-testid=held-answer] h2')?.focus({ preventScroll: true });
  });
}

/** Whether what is chosen now mattered to the held result, read in the side panel, so the two stay in sight on the drawing. */
export function HeldAnswer({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const { held, asking, set } = useHeld();
  const other = otherEnd(s, held);
  if (!held || !asking || !other || sheet.recordId !== held.recordId) return null;
  const close = () => {
    set({ asking: false });
    toButton('held-matter');
  };
  return (
    <section className="p-4 border-b border-line" data-testid="held-answer">
      <div className="flex items-start gap-2 mb-2">
        <h2 className="flex-1 min-w-0 text-[13px] leading-[19px] font-semibold break-words" tabIndex={-1}>
          Did {owned(sheet, other)} matter to {owned(sheet, held.ref)}?
        </h2>
        <button type="button" className="shrink-0 w-7 h-7 -mt-1 -mr-1.5 grid place-items-center rounded text-ink-soft hover:text-ink hover:bg-ink/[0.07]" aria-label="Close the answer" title="Close the answer" onClick={close}>
          <X size={15} aria-hidden />
        </button>
      </div>
      <Influence of={other} on={resultOn(sheet, held.ref) ?? held.ref} recordId={held.recordId} dense />
    </section>
  );
}

/** How the two are tied, short enough for one line: the loop they share first, then the way the material runs. */
function relationWords(r: ProbeResult, held: Held, sheet: FlowsheetSheet): string {
  // A tag stands by itself; a loop and a result of the plant are called by their names.
  const thing = held.target ? named(sheet, held.target) : held.label;
  const a = held.target && !held.target.startsWith('loop:') ? thing : `the ${inSentence(thing)}`;
  const runs = r.paths[0]?.direction;
  const way = r.relation === 'series' ? (runs === 'b-to-a' ? `upstream of ${a}` : `downstream of ${a}`) : r.relation === 'recycle' ? `in a recycle with ${a}` : r.relation === 'parallel' ? `on a branch beside ${a}` : null;
  if (r.loop) return `on the same ${r.loop.label.toLowerCase()}${way ? `, and ${way}` : ''}`;
  if (way) return way;
  if (r.relation === 'same') return `also on ${a}`;
  return r.title.charAt(0).toLowerCase() === r.title.charAt(0) || /^[A-Z][a-z]/.test(r.title) ? r.title.charAt(0).toLowerCase() + r.title.slice(1) : r.title;
}

/** On another record's sheet the card names both, and a relation across the two waits until the person is back. */
function Elsewhere({ held, sheet, s, other, newer }: { held: Held; sheet: FlowsheetSheet; s: SheetState; other: string | null; newer: boolean }) {
  const c = s.compare;
  const paired = c && [c.base.recordId, c.other.recordId].includes(held.recordId);
  const canCompare = !c && held.runId && sheet.runId;
  return (
    <div className="border-t border-line px-3 pt-2 pb-2.5 text-[12.5px] leading-[18px]" data-testid="held-elsewhere">
      <p className="flex gap-2" aria-live="polite">
        <TriangleAlert size={14} className="shrink-0 mt-[2px]" aria-hidden />
        <span>
          This sheet shows {runWords(sheet.runId)}
          {newer && ', a newer run of the same scenario'}. The held result belongs to {runWords(held.runId)}
          {paired ? `, the ${c.base.recordId === held.recordId ? 'baseline' : 'alternative'} here` : ''}.
          {other && ` How ${named(sheet, other)} is tied to it can be read inside one record: return to ${held.runId ? runWords(held.runId) : 'the imported one'} to ask.`}
        </span>
      </p>
      {canCompare && (
        <button type="button" className="btn btn-sm mt-1.5" onClick={() => void s.startCompare(held.recordId, sheet.recordId)} data-testid="held-compare">
          <GitCompareArrows size={13} aria-hidden /> Compare the two runs
        </button>
      )}
    </div>
  );
}

/** The scenario ran again after this result was read. Both runs stay open to the person, and the result stays as it was. */
function Newer({ runId, recordId, held }: { runId: string; recordId: string; held: Held }) {
  const open = useSheet((s) => s.open);
  const sel = targetOf(held.ref);
  return (
    <div className="border-t border-line px-3 py-2 text-[12.5px] leading-[18px] flex items-start gap-2" data-testid="held-newer">
      <RefreshCw size={13} className="shrink-0 mt-[6px] text-ink-soft" aria-hidden />
      <p>
        This scenario has a newer run.{' '}
        <button type="button" className="underline underline-offset-2 decoration-dotted hover:decoration-solid min-h-[24px]" onClick={() => void open(recordId, { sel, value: parseRef(held.ref)?.rest ? held.ref : null })}>
          Open {runWords(runId)}
        </button>
      </p>
    </div>
  );
}

/** Back from a reference followed out of a reply: the view as it was, and the reply where it was being read. */
function BackToAnswer() {
  const { answer, set } = useAsking();
  if (!answer) return null;
  const back = async () => {
    set({ answer: null });
    await goPlace(answer.place);
    useSheet.getState().set({ side: 'postdoc', sideOpen: true, pointed: [] });
    requestAnimationFrame(() => {
      const turn = document.getElementById(`turn-${answer.turnId}`);
      const at = turn?.querySelector<HTMLElement>(`[data-ref="${CSS.escape(answer.ref)}"]`) ?? turn;
      at?.scrollIntoView({ block: 'nearest' });
      at?.focus({ preventScroll: true });
    });
  };
  return (
    <div className="of-float pointer-events-auto inline-flex items-center" data-testid="back-to-answer">
      <button type="button" className="inline-flex items-center gap-1.5 h-8 pl-3 pr-2 text-[13px] font-medium rounded-l-[8px] hover:bg-ink/[0.06]" onClick={() => void back()}>
        <CornerUpLeft size={14} aria-hidden /> Back to the answer
      </button>
      <button type="button" className="h-8 w-7 grid place-items-center text-ink-soft hover:text-ink rounded-r-[8px] hover:bg-ink/[0.06]" aria-label="Stay here" title="Stay here" onClick={() => set({ answer: null })}>
        <X size={13} aria-hidden />
      </button>
    </div>
  );
}

/** An answer came while the person looked at something else: whose question it is under, and the way to read it. */
function Arrived() {
  const arrived = useAsking((a) => a.arrived);
  const last = arrived[arrived.length - 1];
  const read = () => {
    const s = useSheet.getState();
    if (!s.sheet) return;
    s.set({ side: 'postdoc', sideOpen: true, reviewing: false, talks: { ...s.talks, [s.sheet.recordId]: last.conversationId } });
    requestAnimationFrame(() => document.getElementById(`turn-${last.turnId}`)?.focus());
  };
  return (
    <div className="of-float pointer-events-auto max-w-full flex items-center pl-3 pr-1 py-1 gap-2 text-[13px] leading-[18px]" role="status" data-testid="answer-arrived">
      <MessageSquareText size={14} className="text-violet shrink-0" aria-hidden />
      <span className="min-w-0">Postdoc answered about {last.about}</span>
      <button type="button" className="shrink-0 h-7 px-2 rounded-md font-medium text-violet hover:bg-violet-wash" onClick={read}>
        Read it
      </button>
      <button type="button" className="shrink-0 h-7 w-6 grid place-items-center rounded-md text-ink-soft hover:text-ink hover:bg-ink/[0.06]" aria-label="Put this notice away" title="Put this notice away" onClick={() => useAsking.setState({ arrived: [] })}>
        <X size={13} aria-hidden />
      </button>
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

