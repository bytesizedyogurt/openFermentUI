// The answer to one question: how are these two related? Read from the record's connections and values; the process
// is as it was before and after.
import { ArrowLeftRight, ArrowRight, Loader2, Maximize, Pin as PinIcon, X } from 'lucide-react';
import { streamName, streamRef, targetOf, unitRef, type FlowsheetSheet, type ProbeResult } from '@/lib/sheet';
import { Actions, Reading, Section, Tag, refWords } from './bits';
import { outside, streamByKey, wholeFor } from './graph';
import { keepNow } from './keepPin';
import { useSheet } from './state';

export function ProbePanel({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const p = s.probing;
  if (!p)
    return (
      <div className="p-4" data-testid="probe-panel">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-[19px] leading-[25px] font-semibold text-balance">How are two things related?</h2>
          <PutAway />
        </div>
        <p className="mt-2 text-[13.5px] leading-[20px]" aria-live="polite">
          Choose the first one: a unit or a stream. Click it on the sheet, look it up with Find, or move to a unit with the arrow keys and press Enter.
        </p>
        <p className="mt-2 text-[12.5px] leading-[18px] text-ink-soft">Then choose the second one, and the record’s connections answer. Esc puts the question away.</p>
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
        <div className="flex items-center gap-2 text-[12.5px] flex-wrap">
          <End letter="A" at={p.a} sheet={sheet} />
          <span className="text-violet" aria-hidden>
            · · ·
          </span>
          {p.b ? <End letter="B" at={p.b} sheet={sheet} /> : <span className="text-ink-soft">choose the second one</span>}
        </div>
        <PutAway />
      </div>
      {!p.b && (
        <p className="mt-3 text-[13.5px] leading-[20px]">
          How is this related to something else? Pick a unit or a stream on the sheet, or drag to it. From the keyboard, move with the arrow keys and press Enter. Esc puts the question away.
        </p>
      )}
      {p.b && !r && !p.problem && (
        <p className="mt-3 text-[13px] text-ink-soft flex items-center gap-2" aria-live="polite">
          <Loader2 size={14} className="animate-spin" aria-hidden /> Reading the connections
        </p>
      )}
      {p.problem && (
        <div className="mt-3" role="alert">
          <p className="text-[13px]">{p.problem}</p>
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
    <button type="button" className="p-1 -m-1 text-ink-soft hover:text-ink" aria-label="Put the question away" onClick={clear}>
      <X size={16} />
    </button>
  );
}

function End({ letter, at, sheet }: { letter: string; at: string; sheet: FlowsheetSheet }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span className="w-[18px] h-[18px] rounded-full bg-violet text-surface-1 grid place-items-center text-[11px] font-semibold shrink-0">{letter}</span>
      <span className="truncate max-w-[190px]">{refWords(sheet, at)}</span>
    </span>
  );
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
    'compare-branches': () => document.getElementById('probe-branches')?.scrollIntoView({ block: 'nearest' }),
    'shared-assumption': () => document.getElementById('probe-shared')?.scrollIntoView({ block: 'nearest' }),
    'first-common-supply': () => document.getElementById('probe-shared')?.scrollIntoView({ block: 'nearest' }),
    'why-no-path': () => document.getElementById('probe-limits')?.scrollIntoView({ block: 'nearest' }),
  };
  return (
    <>
      <h2 className="text-[19px] leading-[25px] font-semibold mt-3 text-balance">{r.title}</h2>
      <p className="mt-1.5 text-[13.5px] leading-[20px]" aria-live="polite">
        {r.words}
      </p>
      <div className="mt-3">
        <Actions
          first={[
            { label: 'Pin', icon: <PinIcon size={13} aria-hidden />, run: () => void keepNow('pin', { question: `How are ${refWords(sheet, r.a.ref)} and ${refWords(sheet, r.b.ref)} related?`, title: r.title }) },
            { label: 'Swap A and B', icon: <ArrowLeftRight size={13} aria-hidden />, run: swap },
          ]}
        />
      </div>
      {(endOff || pathOff) && (
        <button type="button" className="btn btn-sm mt-2" onClick={showAll} data-testid="probe-whole">
          <Maximize size={13} aria-hidden /> {endOff ? 'Show both on the whole plant' : 'Show the way on the whole plant'}
        </button>
      )}
      {r.paths.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-1" role="group" aria-label="Paths found">
          {r.paths.map((p, i) => (
            <button
              key={i}
              type="button"
              className="of-tool !h-8 border border-line"
              aria-pressed={i === shown}
              onClick={() => s.set({ pathShown: i })}
            >
              {p.direction === 'a-to-b' ? 'A → B' : 'B → A'}, {p.unitIds.length} units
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
        {r.branches.length > 0 && (
          <Section title="The branches, on one basis" id="probe-branches">
            {r.branchWords && <p className="text-[12.5px] leading-[18px] text-ink-soft mb-2">{r.branchWords}</p>}
            {r.branches.map((b) => (
              <div key={b.ref} className="mb-3">
                <div className="flex items-center gap-1.5 text-[13px] font-medium">
                  {b.label}
                  <span className="flex gap-1 flex-wrap">
                    {b.streamKeys.slice(0, 3).map((k) => (
                      <Tag key={k} to={streamRef(k)} quiet keepProbe>
                        {streamName(streamByKey(sheet, k)!)}
                      </Tag>
                    ))}
                  </span>
                </div>
                {b.quantities.map((q) => (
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
                  <div className="text-ink-soft">{x.words}</div>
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
        {r.followUps.length > 0 && (
          <Section title="Ask next">
            <div className="flex flex-wrap gap-1.5">
              {r.followUps.map((f) => (
                <button key={f.id} type="button" className="btn btn-sm !whitespace-normal text-left" onClick={follow[f.id]}>
                  {f.label}
                </button>
              ))}
            </div>
          </Section>
        )}
      </div>
    </>
  );
}
