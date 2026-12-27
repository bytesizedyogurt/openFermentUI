// A case as it stood on a day: the days its documents came out on a line, a hand that moves along it, and what each part of
// the page holds back.
import { ChevronLeft, ChevronRight, Clock, Link2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { plural } from '@/workspace/format';
import { endOf, sift, type Dated, type Document, type Kept } from '../chain/asof';
import { EDITION, dateWord } from '../sites';
import { addressOn, isDay, setDay, useDay } from './day';

const DAY = 86_400_000;
const TODAY = EDITION.slice(0, 10);
const n = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY);
const dayOf = (at: number) => new Date(at * DAY).toISOString().slice(0, 10);

/** The way to the control, at the foot of a page. */
export function AsOfOpener() {
  const shut = useDay((s) => !s.open && !s.day);
  return shut ? (
    <button type="button" className="ch-asof-open" onClick={() => useDay.setState({ open: true })} data-testid="asof-open">
      <Clock size={14} aria-hidden /> See this as it stood on an earlier day
    </button>
  ) : null;
}
/** The control, at the head of a page while it is open or a day is chosen. It opens at today, and nothing is held back until
 *  the hand moves. */
export function AsOf({ documents }: { documents: () => Document[] }) {
  const { day, open } = useDay();
  return open || day ? <Control documents={documents()} day={day} asked={open} /> : null;
}
function Control({ documents, day, asked }: { documents: Document[]; day: string | null; asked: boolean }) {
  const box = useRef<HTMLElement>(null);
  // Asked for at the foot of a page, it comes into sight at the head.
  useEffect(() => {
    if (!asked) return;
    box.current?.scrollIntoView({ block: 'center' });
    box.current?.querySelector<HTMLElement>('input[type=range]')?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [copied, setCopied] = useState(false);
  const dated = documents.flatMap((d) => (d.date ? [{ ...d, end: endOf(d.date) }] : []));
  if (!dated.length) return null;
  const now = day ?? TODAY;
  // One old book would press every other document to the far end of the line, so the line starts where nine in ten do.
  const from = Math.min(n(dated[Math.floor(dated.length / 10)].end), n(now)) - 60;
  const to = n(TODAY);
  const share = (at: number) => Math.max(0, Math.min(1, (at - from) / (to - from)));
  const move = (d: string) => (setCopied(false), setDay(d >= TODAY ? null : d));
  const days = [...new Set(dated.map((d) => d.end))].filter((d) => d <= TODAY);
  const before = days.filter((d) => d < now).pop();
  const after = days.find((d) => d > now);
  const out = dated.filter((d) => d.end <= now);
  const last = out[out.length - 1];
  const undated = documents.length - dated.length;
  return (
    <section ref={box} className="ch-asof" data-testid="asof" data-day={day ?? 'today'} data-on={!!day || undefined} aria-label="The case as of a day">
      <div className="ch-asof-head">
        <Clock size={14} aria-hidden />
        <b role="status">{day ? `As of ${dateWord(day)}` : 'As of today'}</b>
        <button type="button" className="ch-rests" onClick={() => (setDay(null), useDay.setState({ open: false }))} data-testid="asof-today">
          {day ? 'Back to today' : 'Close'}
        </button>
      </div>
      <div className="ch-asof-line">
        <span aria-hidden>
          {dated.map((d, i) => (
            <i key={i} data-out={d.end <= now || undefined} style={{ left: `${share(n(d.end)) * 100}%` }} />
          ))}
        </span>
        <input type="range" min={from} max={to} value={n(now)} onChange={(e) => move(dayOf(Number(e.target.value)))} aria-label="Day" aria-valuetext={dateWord(now)} data-testid="asof-range" />
      </div>
      <div className="ch-asof-steps">
        <button type="button" className="of-tool" onClick={() => move(before!)} disabled={!before} aria-label="To the day the document before came out" data-testid="asof-before">
          <ChevronLeft size={15} aria-hidden />
        </button>
        <input type="date" value={now} min="1900-01-01" max={TODAY} onChange={(e) => isDay(e.target.value) && move(e.target.value)} aria-label="Day" data-testid="asof-day" />
        <button type="button" className="of-tool" onClick={() => move(after ?? TODAY)} disabled={!day} aria-label="To the day the next document came out" data-testid="asof-after">
          <ChevronRight size={15} aria-hidden />
        </button>
        {day && (
          <button
            type="button"
            className="of-tool"
            onClick={() =>
              void navigator.clipboard?.writeText(addressOn(day)).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
            data-testid="asof-link"
          >
            <Link2 size={14} aria-hidden /> {copied ? 'Copied' : 'Copy link'}
          </button>
        )}
      </div>
      <p className="ch-soft" data-testid="asof-count">
        {out.length} of {plural(documents.length, 'document')} had come out{undated ? `, and ${undated} ${undated === 1 ? 'carries' : 'carry'} no date` : ''}.{last ? ` The newest then: ${last.title}, ${dateWord(last.date)}.` : ''}
      </p>
      {day && <p className="ch-soft">What came later is held back until you ask for it. The ground, the process board and the general model stay as they are today.</p>}
    </section>
  );
}

/** What one part keeps back, and the way to it. */
export function Held({ of, what = 'sentence', onShow }: { of: Pick<Kept<unknown>, 'later' | 'undated'>; what?: string; onShow?: () => void }) {
  if (!of.later && !of.undated) return null;
  return (
    <p className="ch-held" data-testid="held" data-later={of.later} data-undated={of.undated}>
      <Clock size={13} aria-hidden />
      <span>
        Held back: {[of.later && `${plural(of.later, what)} from later evidence`, of.undated && `${of.later ? of.undated : plural(of.undated, what)} from pages without a date`].filter(Boolean).join(', ')}.{' '}
        {onShow && (
          <button type="button" className="ch-rests" onClick={onShow} data-testid="held-show">
            Show
          </button>
        )}
      </span>
    </p>
  );
}
/** Whether a person has asked for what one part holds back on this day. Another day holds it back again. */
export function useAsked(): { day: string | null; ask: () => void } {
  const day = useDay((s) => s.day);
  const [asked, setAsked] = useState<string | null>(null);
  return { day: asked === day ? null : day, ask: () => setAsked(day) };
}
/** Said on what a person opened, where it came out after the day. */
export const After = ({ day, date, children }: { day: string; date: string | null; children?: ReactNode }) => (
  <p className="ch-supposes" data-testid="came-after">
    <b>{date ? `It came out after ${dateWord(day)}.` : 'It rests on a page without a date.'}</b> {date ? `The newest thing it rests on is of ${dateWord(date)}.` : 'Nobody can say whether it stood on the day you chose.'} {children}
  </p>
);
/** A list as of the day, with what it holds back under it. */
export function AsOfDay<T>({ all, of, what, children }: { all: T[]; of: (x: T) => Dated; what?: string; children: (shown: T[]) => ReactNode }) {
  const { day, ask } = useAsked();
  const { shown, ...held } = sift(all, of, day);
  return (
    <>
      {shown.length > 0 && children(shown)}
      <Held of={held} what={what} onShow={ask} />
    </>
  );
}
