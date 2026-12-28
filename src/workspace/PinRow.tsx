// One saved pin or view: what it holds, where it stands, the person's question on it, whose it is, and the ways to open
// it. A pin copies no value, so the number alongside it is read from its record while that one is on the sheet. A pin
// whose record has left the project still says what it says, and one whose scenario ran again names the newer run
// alongside it.
import { useEffect, useRef, useState } from 'react';
import { MessageCircleQuestion, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useStore } from '@/store';
import { cx } from '@/components/ui';
import type { Pin } from '@/lib/projectState';
import type { FlowsheetSheet } from '@/lib/sheet';
import { newerRun, runWords } from './held';
import { readingOf, reopen, scopeOf, whereWords } from './keepPin';
import { titleOfId } from './runNames';
import { useSheet } from './state';

const KIND = (p: Pin) => (p.kind === 'view' ? 'View' : p.turnId ? 'Answer' : p.compareTo ? 'Comparison' : p.probe ? 'Relation' : p.trace ? 'Value' : p.excerpt ? 'Passage' : 'Place');

export function PinRow({ p, sheet, title, gone, day, source, onRemove }: {
  p: Pin;
  sheet: FlowsheetSheet | null;
  /** The record it was saved on, as the project lists it. */
  title: string | null;
  /** The project's list has been read and the record is no longer on it. */
  gone: boolean;
  day: string;
  source: { to: string; words: string } | null;
  onRemove: () => void;
}) {
  const runs = useSheet((s) => s.runs);
  const open = useSheet((s) => s.open);
  const units = useSheet((s) => s.units);
  const [lost, setLost] = useState(false);
  const away = gone || lost;
  const newer = away ? null : newerRun(runs, p.runId);
  const reading = readingOf(p, sheet, units);
  // The two runs of a comparison are named in its title, so their ids are enough here.
  const pair = p.compareTo ? [p.flowsheetId, p.compareTo].map((id) => runs?.find((r) => r.sff?.recordId === id)?.id.slice(0, 6)) : [];
  const named = useSheet((s) => titleOfId(p.runId, s));
  const of = pair[0] && pair[1] ? `runs ${pair[0]} and ${pair[1]}` : p.runId ? `${runWords(p.runId)}${named ? `, ${named}` : ''}` : (title ?? 'an imported record');
  const what = (
    <>
      <span className="block text-[13.5px] leading-[18px] font-medium break-words">
        {p.title}
        {reading && (
          <span className="font-num ml-1.5" data-testid="pin-value">
            {reading}
          </span>
        )}
      </span>
      {p.excerpt && <span className="block text-[12.5px] leading-[17px] mt-1 border-l-2 border-violet pl-2 line-clamp-4">{p.excerpt}</span>}
      <span className="block text-[12px] leading-[17px] text-ink-soft mt-1" data-testid="pin-where">
        {KIND(p)} {whereWords(scopeOf(p), sheet)}, {of}
      </span>
    </>
  );
  return (
    <li id={`pin-${p.id}`} className="rounded-lg border border-line px-3 py-2" data-testid="pin-row" data-pin={p.id}>
      {away ? (
        <div>
          {what}
          <p className="mt-1 text-[12.5px] leading-[17px]" data-testid="pin-gone">
            The record it was kept on is no longer in this project, so it cannot open. What the pin says is kept here.
          </p>
        </div>
      ) : (
        <button type="button" className="block w-full text-left rounded hover:bg-ink/[0.045] -mx-1.5 px-1.5 -my-0.5 py-0.5 box-content" onClick={() => void reopen(p).then((ok) => setLost(!ok && !!useSheet.getState().missing))} title={`Open ${p.title} as it was saved`} data-testid="pin-open">
          {what}
        </button>
      )}
      <Question p={p} />
      {source && (
        <a className="block text-[12.5px] leading-[17px] mt-1 underline decoration-dotted underline-offset-2 break-words" href={source.to}>
          {source.words}
        </a>
      )}
      {newer && (
        <p className="mt-1.5 flex items-start gap-1.5 text-[12.5px] leading-[17px]" data-testid="pin-newer">
          <RefreshCw size={12} className="shrink-0 mt-[3px] text-ink-soft" aria-hidden />
          <span>
            This scenario has a newer run.{' '}
            <button type="button" className="underline decoration-dotted underline-offset-2 hover:decoration-solid min-h-[24px]" onClick={() => void open(newer.sff!.recordId, { sel: p.refs.find((r) => /^(unit|stream):[^:]+$/.test(r)) ?? null, value: p.trace ?? null })}>
              Open {runWords(newer.id)}
            </button>
          </span>
        </p>
      )}
      <div className="flex items-center justify-between text-[12px] text-ink-soft mt-0.5">
        <span>
          {p.by}, {day}
        </span>
        <button type="button" className="w-6 h-6 -mr-1 grid place-items-center rounded hover:text-ink hover:bg-ink/[0.07]" aria-label={`Remove the pin ${p.title}`} title="Remove" onClick={onRemove}>
          <Trash2 size={13} />
        </button>
      </div>
    </li>
  );
}

/** The question a person puts on a pin, written and changed in its own row. */
function Question({ p }: { p: Pin }) {
  const keep = useStore((s) => s.keepPin);
  const [text, setText] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const way = useRef<HTMLButtonElement>(null);
  const editing = text !== null;
  useEffect(() => {
    if (editing) box.current?.select();
  }, [editing]);
  const done = (save: boolean) => {
    const q = (text ?? '').trim();
    if (save && q !== (p.question ?? '')) keep({ ...p, question: q || null });
    setText(null);
    requestAnimationFrame(() => way.current?.focus());
  };
  if (editing)
    return (
      <form
        className="mt-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          done(true);
        }}
      >
        <textarea
          ref={box}
          rows={2}
          autoFocus
          maxLength={2000}
          className="input !text-[12.5px] !leading-[17px] resize-none"
          aria-label={`Your question on ${p.title}`}
          placeholder="What do you want to find out here?"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              done(true);
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              done(false);
            }
          }}
          data-testid="pin-question-box"
        />
        <div className="flex gap-1.5 mt-1">
          <button type="submit" className="btn btn-sm">
            Save the question
          </button>
          <button type="button" className="btn btn-sm" onClick={() => done(false)}>
            Cancel
          </button>
        </div>
      </form>
    );
  const asks = p.question && p.question !== p.title ? p.question : null;
  return (
    <button ref={way} type="button" className={cx('mt-1 flex items-start gap-1.5 min-h-[24px] py-[3px] text-left text-[12.5px] leading-[18px] hover:underline underline-offset-2 decoration-dotted', !asks && 'text-ink-soft hover:text-ink')} onClick={() => setText(p.question ?? '')} title={asks ? 'Change the question' : undefined} data-testid="pin-question">
      {asks ? <Pencil size={12} className="shrink-0 mt-[3px] text-ink-soft" aria-hidden /> : <MessageCircleQuestion size={13} className="shrink-0 mt-[2.5px]" aria-hidden />}
      <span className="break-words min-w-0">{asks ?? 'Add your question'}</span>
    </button>
  );
}
