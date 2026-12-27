// The answer to one question: how are these two related? Read from the record's connections and values; the process
// is as it was before and after.
import { useState } from 'react';
import { ArrowLeftRight, ArrowRight, Loader2, Maximize, Pin as PinIcon, X } from 'lucide-react';
import { cx } from '@/components/ui';
import { loopOf, streamName, streamRef, targetOf, unitRef, type FlowsheetSheet, type ProbeResult } from '@/lib/sheet';
import { askHere } from './asking';
import { Actions, Reading, Section, Tag } from './bits';
import { inUnits, unsaid } from './format';
import { outside, streamByKey, wholeFor } from './graph';
import { TITLE } from './Head';
import { named, owned, resultOn } from './held';
import { Influence, OwnInputs } from './InfluencePanel';
import { openLoop } from './LoopPanel';
import { keepNow } from './keepPin';
import { useSheet } from './state';

export function ProbePanel({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const p = s.probing;
  if (!p)
    return (
      <div className="p-4" data-testid="probe-panel">
        <div className="flex items-start justify-between gap-2">
          <h2 className={TITLE}>How are two things related?</h2>
          <PutAway />
        </div>
        <p className="mt-2 text-[13.5px] leading-[20px]" aria-live="polite">
          Choose the first one: a unit or a stream. Click it, or press on it and drag to the second one.
        </p>
        <p className="mt-2 text-[12.5px] leading-[18px] text-ink-soft">
          From the keyboard, move with the arrow keys and press Enter, or look it up with Find. <span className="kbd">Esc</span> puts the question away.
        </p>
      </div>
    );
  const r = p.result;
  const swap = () => {
    if (!p.b) return;
    const [a, b] = [p.a, p.b];
    s.probeFrom(b);
    void s.probeTo(a);
  };
  return (
    <div className="p-4" data-testid="probe-panel">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1 text-[13px] leading-[20px]">
          <End letter="A" at={p.a} sheet={sheet} />
          {p.b ? (
            <End letter="B" at={p.b} sheet={sheet} />
          ) : (
            <span className="flex items-center gap-2 text-ink-soft">
              <span className="w-[18px] h-[18px] rounded-full border border-dashed border-violet text-violet grid place-items-center text-[11px] font-semibold shrink-0">B</span>
              choose the second one
            </span>
          )}
        </div>
        <PutAway />
      </div>
      {!p.b && (
        <>
          <h2 className={cx(TITLE, 'mt-3')}>What is {named(sheet, p.a)} related to?</h2>
          <p className="mt-1.5 text-[13.5px] leading-[20px]" aria-live="polite">
            Click another unit or a stream, or drag to it from the first one. From the keyboard, move with the arrow keys and press Enter. <span className="kbd">Esc</span> puts the question away.
          </p>
        </>
      )}
      {!p.b && p.same && (
        <p className="mt-3 rounded-md border border-violet/40 px-3 py-2 text-[13px] leading-[19px]" role="status" data-testid="probe-same">
          That is the first one again. Choose another unit or a stream.
        </p>
      )}
      {!p.b && <OwnInputs at={p.a} sheet={sheet} open={!!p.same} key={`${p.a}/${!!p.same}`} />}
      {p.b && !r && !p.problem && (
        <p className="mt-3 text-[13px] text-ink-soft flex items-center gap-2" aria-live="polite">
          <Loader2 size={14} className="animate-spin" aria-hidden /> Reading the connections
        </p>
      )}
      {p.problem && (
        <div className="mt-3" role="alert">
          <p className="text-[13px] leading-[19px]">{p.problem}</p>
          <button type="button" className="btn btn-sm mt-2" onClick={() => void s.probeTo(p.b!)}>
            Try again
          </button>
        </div>
      )}
      {r && <Answer r={r} sheet={sheet} swap={swap} />}
    </div>
  );
}

function PutAway() {
  const clear = useSheet((s) => s.clearProbe);
  return (
    <button type="button" className="w-7 h-7 -m-1 grid place-items-center rounded-md text-ink-soft hover:text-ink hover:bg-ink/[0.07] shrink-0" aria-label="Put the question away" title="Put the question away (Esc)" onClick={clear}>
      <X size={16} />
    </button>
  );
}

function End({ letter, at, sheet }: { letter: string; at: string; sheet: FlowsheetSheet }) {
  const goTo = useSheet((s) => s.goTo);
  const words = named(sheet, at);
  return (
    <span className="flex items-center gap-2 min-w-0">
      <span className="w-[18px] h-[18px] rounded-full bg-violet text-surface-1 grid place-items-center text-[11px] font-semibold shrink-0">{letter}</span>
      <button type="button" className="truncate font-medium hover:underline underline-offset-2 decoration-dotted min-h-[24px]" onClick={() => goTo(at, { keepProbe: true })} title={`Show ${words} on the sheet`}>
        {words}
      </button>
    </span>
  );
}

/** Brings a part of the answer into sight and gives the keyboard to it. */
const bring = (id: string) => {
  const at = document.getElementById(id);
  at?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  at?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
};

/** The question a follow-up asks, said of these very two things. */
function followWords(id: ProbeResult['followUps'][number]['id'], label: string, r: ProbeResult): string {
  if (id === 'rejoin') return 'Where do they rejoin?';
  if (id === 'shared-assumption' || id === 'first-common-supply') return r.shared.length ? 'What do both rest on?' : label;
  return label;
}

function Answer({ r, sheet, swap }: { r: ProbeResult; sheet: FlowsheetSheet; swap: () => void }) {
  const s = useSheet();
  const shown = s.pathShown;
  const path = r.paths[shown];
  const off = (ref: string) => outside(sheet, s.scope, targetOf(ref)).length > 0;
  const endOff = off(r.a.ref) || off(r.b.ref);
  const pathOff = !!path?.unitIds.some((u) => off(unitRef(u)));
  const showAll = () => {
    const ends = [r.a.ref, r.b.ref].map((ref) => targetOf(ref) ?? ref);
    s.goScope(wholeFor(sheet, ends), { frame: 'keep' });
    useSheet.setState((x) => ({ ask: { n: x.ask.n + 1, frame: 'focus', refs: ends } }));
  };
  const follow: Record<ProbeResult['followUps'][number]['id'], () => void> = {
    rejoin: () => r.join && s.goTo(r.join, { keepProbe: true }),
    reverse: swap,
    'compare-branches': () => bring('probe-branches'),
    'shared-assumption': () => bring('probe-shared'),
    'first-common-supply': () => bring('probe-shared'),
    'why-no-path': () => bring('probe-limits'),
  };
  // The way back has a button of its own above.
  const next = r.followUps.filter((f) => f.id !== 'reverse');
  const [a, b] = [named(sheet, r.a.ref), named(sheet, r.b.ref)];
  const loop = loopOf(sheet, r.loop?.id);
  const lead = inUnits(r.words, s.units);
  // What the paragraph above says is read once, there.
  const more = r.loop ? unsaid(inUnits(r.loop.words, s.units), lead) : '';
  const supply = loop?.supplier ? `${unitRef(loop.supplier)}:utility.${loop.id}` : null;
  return (
    <>
      <h2 className={cx(TITLE, 'mt-3')}>{r.title}</h2>
      <p className="mt-1.5 text-[13.5px] leading-[20px]" aria-live="polite">
        {lead}
      </p>
      <div className="mt-3">
        <Actions
          first={[
            { label: 'Pin', icon: <PinIcon size={13} aria-hidden />, run: () => void keepNow('pin') },
            { label: 'Ask Postdoc about this', run: () => askHere() },
            { label: 'Swap', icon: <ArrowLeftRight size={13} aria-hidden />, run: swap },
          ]}
        />
      </div>
      {(endOff || pathOff) && (
        <button type="button" className="btn btn-sm mt-2" onClick={showAll} data-testid="probe-whole">
          <Maximize size={13} aria-hidden /> {endOff ? 'Show both on the whole plant' : 'Show the way on the whole plant'}
        </button>
      )}
      {r.loop && loop && (
        <div className="mt-4 rounded-lg border border-line p-3" data-testid="probe-loop">
          <div className="of-label">{r.loop.label}</div>
          {more && <p className="mt-0.5 text-[13px] leading-[19px]">{more}</p>}
          <button type="button" className="btn btn-sm mt-2" onClick={() => openLoop(loop, targetOf(r.a.ref))} data-testid="probe-open-loop">
            Open the {r.loop.label.charAt(0).toLowerCase() + r.loop.label.slice(1)}
          </button>
        </div>
      )}
      {r.paths.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-1" role="group" aria-label="Ways found">
          {r.paths.map((p, i) => (
            <button key={i} type="button" className="of-tool !h-8 border border-line !text-[12.5px]" aria-pressed={i === shown} onClick={() => s.set({ pathShown: i })}>
              {p.direction === 'a-to-b' ? 'A to B' : 'B to A'}, {p.unitIds.length} units
            </button>
          ))}
        </div>
      )}
      {path && (
        <div className="mt-3">
          <p className="text-[12.5px] leading-[18px] text-ink-soft">{path.words}</p>
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 mt-1.5">
            {path.unitIds.map((u, i) => (
              <span key={`${u}${i}`} className="inline-flex items-center gap-1">
                {i > 0 && <ArrowRight size={11} className="text-ink-soft" aria-hidden />}
                <Tag to={unitRef(u)} quiet keepProbe>
                  {u}
                </Tag>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="mt-3">
        {next.length > 0 && (
          <Section title="Ask next">
            <div className="flex flex-wrap gap-1.5">
              {next.map((f) => (
                <button key={f.id} type="button" className="btn btn-sm !whitespace-normal text-left" onClick={follow[f.id]}>
                  {followWords(f.id, f.label, r)}
                </button>
              ))}
            </div>
          </Section>
        )}
        <Mattered key={`${r.a.ref}/${r.b.ref}`} a={a} b={b} r={r} sheet={sheet} />
        {r.branches.length > 0 && (
          <Section title="The branches, on one basis" id="probe-branches">
            {r.branchWords && <p className="text-[12.5px] leading-[18px] text-ink-soft mb-2">{r.branchWords}</p>}
            {r.branches.map((x) => (
              <div key={x.ref} className="mb-3">
                <div className="flex items-center gap-1.5 text-[13px] font-medium">
                  {x.label}
                  <span className="flex gap-1 flex-wrap">
                    {x.streamKeys.slice(0, 3).map((k) => (
                      <Tag key={k} to={streamRef(k)} quiet keepProbe>
                        {streamName(streamByKey(sheet, k)!)}
                      </Tag>
                    ))}
                  </span>
                </div>
                {x.quantities.map((q) => (
                  <button key={q.label} type="button" className="of-row" disabled={!q.ref} onClick={() => q.ref && void s.investigate(q.ref)}>
                    <span className="text-ink-soft">{q.label}</span>
                    <Reading v={q} />
                  </button>
                ))}
              </div>
            ))}
          </Section>
        )}
        {r.shared.length > 0 && (
          <Section title="What both rest on" count={r.shared.length} id="probe-shared">
            <ul className="space-y-2">
              {r.shared.map((x, i) => (
                <li key={i} className="text-[12.5px] leading-[18px]">
                  <div className="flex justify-between gap-2 text-[13px]">
                    <span className="font-medium">{x.label}</span>
                    {x.value !== null && <Reading v={x} />}
                  </div>
                  {x.ref !== supply && <div className="text-ink-soft">{inUnits(x.words, s.units)}</div>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {r.limits.length > 0 && (
          <Section title="What the record leaves open" id="probe-limits" open={r.relation === 'none'}>
            <ul className="space-y-1.5 text-[12.5px] leading-[18px]">
              {r.limits.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </>
  );
}

/** "Did A matter to B?" in either direction, answered when a person asks it. */
function Mattered({ a, b, r, sheet }: { a: string; b: string; r: ProbeResult; sheet: FlowsheetSheet }) {
  const [asked, setAsked] = useState<{ of: string; on: string } | null>(null);
  const ways = [
    { of: r.a.ref, on: resultOn(sheet, r.b.ref), name: a },
    { of: r.b.ref, on: resultOn(sheet, r.a.ref), name: b },
  ].filter((w): w is { of: string; on: string; name: string } => !!w.on && w.on !== w.of);
  if (!ways.length) return null;
  return (
    <Section title="Did one matter to the other?" id="probe-influence">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which way to ask">
        {ways.map((w) => {
          const is = asked?.of === w.of && asked.on === w.on;
          return (
            <button key={w.of} type="button" className={cx('btn btn-sm !whitespace-normal text-left', is && '!border-violet !text-violet')} aria-pressed={is} onClick={() => setAsked(is ? null : { of: w.of, on: w.on })} data-testid="probe-matter">
              Did {owned(sheet, w.of)} matter to {owned(sheet, w.on)}?
            </button>
          );
        })}
      </div>
      {asked && (
        <div className="mt-3">
          <Influence of={asked.of} on={asked.on} recordId={sheet.recordId} dense />
        </div>
      )}
    </Section>
  );
}
