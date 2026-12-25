// Keeping a comparison, in one press: a pin, which opens it again on the loop, the lens and the selection it stands on
// now, and its page, where the service works the differences out again and holds them.
import { useEffect, useState } from 'react';
import { BookmarkCheck, BookmarkPlus, FileText, Loader2 } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { compareRuns, listComparisons } from '@/lib/studies';
import { NameHere } from './DraftReview';
import { openPin } from './HeldPin';
import { draftPin, pinOfPair } from './keepPin';
import { useSheet, type Comparison } from './state';

export function KeepPair({ c, title }: { c: Comparison; title: string }) {
  const { base, other } = c;
  const scope = useSheet((s) => s.scope);
  const pin = useStore((x) => pinOfPair(x.pins, { base: base.recordId, other: other.recordId }, scope));
  const reviewer = useStore((x) => x.reviewer.trim());
  const [doing, setDoing] = useState<'name' | 'saving' | { problem: string } | null>(null);
  // No page of it is among the project's, as with a pin kept from the held card.
  const [none, setNone] = useState(false);
  const pageable = !!base.runId && !!other.runId;

  /** The page of this pair in this order, once it is known; a pair opened again is asked for among the project's. */
  const page = (id: string) => {
    const now = useSheet.getState().compare;
    if (now?.base === base && now.other === other) useSheet.setState({ compare: { ...now, kept: id } });
  };
  const looked = !!pin && pageable && !c.kept;
  useEffect(() => {
    if (!looked) return;
    setNone(false);
    const ac = new AbortController();
    listComparisons(ac.signal)
      .then((all) => {
        const mine = all.find((x) => x.runIds.length === 2 && x.runIds[0] === base.runId && x.runIds[1] === other.runId);
        if (mine) page(mine.id);
        else setNone(true);
      })
      .catch(() => undefined);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looked, base, other]);

  const keep = async () => {
    if (!reviewer) return setDoing('name');
    if (!pin) {
      const made = draftPin('pin', { title: title.slice(0, 300) });
      if (made) useStore.getState().keepPin(made);
      // The word that it is kept takes the button's place, and the keyboard goes on to it.
      requestAnimationFrame(() => document.activeElement === document.body && document.querySelector<HTMLElement>('[data-testid=compare-kept]')?.focus());
    }
    if (!pageable || c.kept) return setDoing(null);
    setDoing('saving');
    try {
      page((await compareRuns({ runIds: [base.runId!, other.runId!], title: title.slice(0, 200), by: reviewer })).comparison.id);
      setDoing(null);
    } catch (e) {
      setDoing({ problem: e instanceof Error ? e.message : String(e) });
    }
  };
  // Asked for a name, it goes on once it has one.
  useEffect(() => {
    if (doing === 'name' && reviewer) void keep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doing, reviewer]);

  const saving = doing === 'saving';
  return (
    <>
      {pin ? (
        <>
          <button type="button" className="btn btn-sm text-violet" title="Kept with the project. Open it under Pins, where it takes your question." onClick={() => openPin(pin.id)} data-testid="compare-kept">
            <BookmarkCheck size={13} aria-hidden /> Kept
          </button>
          {c.kept ? (
            <a className="btn btn-sm" href={href(`/proforma/comparisons/${c.kept}`)} data-testid="compare-page">
              <FileText size={13} aria-hidden /> Its page
            </a>
          ) : (
            !saving &&
            pageable &&
            (none || doing) && (
              <button type="button" className="btn btn-sm" title="The service works the differences out again and holds them on a page" onClick={() => void keep()} data-testid="compare-write">
                Write its page
              </button>
            )
          )}
        </>
      ) : (
        <button type="button" className="btn btn-sm" disabled={saving} title="Keep it with the project: under Pins, where it opens again as it stands here, and on a page of its own" onClick={() => void keep()} data-testid="compare-keep">
          <BookmarkPlus size={13} aria-hidden /> Keep
        </button>
      )}
      {saving && (
        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-ink-soft" role="status">
          <Loader2 size={13} className="animate-spin" aria-hidden /> Writing its page
        </span>
      )}
      {doing === 'name' && !reviewer && (
        <div className="basis-full mt-1 text-[13px]">
          A comparison is kept in a person’s name.
          <NameHere />
        </div>
      )}
      {typeof doing === 'object' && doing && (
        <p className="basis-full text-[13px] text-signal-error" role="alert">
          Its page was not written: {doing.problem}
        </p>
      )}
    </>
  );
}
