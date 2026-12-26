// The way from a draft to a run: what is proposed beside the baseline, what stays as it is, what still has to be
// settled, and the one press that runs it. The baseline stays open and readable through all of it.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Info, LocateFixed, Loader2, Lock, Pencil, Play, Redo2, RotateCcw, Trash2, TriangleAlert, Undo2, X } from 'lucide-react';
import { useStore } from '@/store';
import { href } from '@/router';
import { cx } from '@/components/ui';
import { readNumber } from '@/lib/numbers';
import { plantName, type FlowsheetSheet } from '@/lib/sheet';
import type { EngineRun, RunReport } from '@/lib/studies';
import { Section, Tag } from './bits';
import { ChangeEditor, Inputless } from './ChangeEditor';
import { day, runName as nameOf } from './Chrome';
import { useSeconds } from './DraftLine';
import { num, plural } from './format';
import { entryOf, givenBy, impossible, inputName, inputWords, outsideBounds, setValues, settable, writtenIn, type Spec } from './inputs';
import { useKeptFocus } from './keepFocus';
import { parameterTarget } from './lens';
import { draftOf, draftTitle, isFinal, runName, useSheet, type Change, type Draft } from './state';

interface Input {
  spec: Spec;
  value: number;
  name: string;
  at: string | null;
  written: string;
}

/** Every input of the run a scenario may set. */
function inputsOf(report: RunReport | null, sheet: FlowsheetSheet): Input[] {
  return (report?.parameters?.specs ?? []).flatMap((p) => {
    const h = settable(report, p.key);
    return h ? [{ ...h, name: inputName(p.key, p.label, sheet), at: parameterTarget(p.key, sheet), written: writtenIn(p, sheet) }] : [];
  });
}

/** The run's inputs in the order a person looks for them: the feed, what things cost, the money, then the equipment. */
const GROUPS: { title: string; holds: (key: string) => boolean }[] = [
  { title: 'Feed', holds: (k) => k.startsWith('feed.') },
  { title: 'Prices', holds: (k) => k.endsWith('.price') },
  { title: 'Finance and utilities', holds: (k) => k.startsWith('tea.') || k.startsWith('utility.') },
  { title: 'Equipment, reactions and streams', holds: () => true },
];
const groupOf = (key: string) => GROUPS.findIndex((g) => g.holds(key));

/** The run's own inputs by name, unit or stream, each a step from its editor. What the person has selected leads. */
function InputFinder() {
  const s = useSheet();
  const { report, units, trace, sel } = s;
  const sheet = s.sheet!;
  const [q, setQ] = useState('');
  const all = useMemo(() => inputsOf(report, sheet), [report, sheet]);
  if (!report) return <Inputless />;
  if (!all.length) return <p className="text-[13px] text-ink-soft">This run lists no numeric input a scenario may set.</p>;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const found = all.filter((p) => terms.every((t) => `${p.name} ${p.spec.label} ${p.spec.key} ${p.at ?? ''}`.toLowerCase().includes(t)));
  // An open value that a run worked out points at the inputs its trace found for it; a selected object at its own.
  const behind = new Set((trace?.settable ?? []).filter((x) => x.relation === 'input').map((x) => x.key));
  const lead = terms.length ? [] : s.value && behind.size ? all.filter((p) => behind.has(p.spec.key)) : all.filter((p) => p.at !== null && p.at === sel);
  const rest = found.filter((p) => !lead.includes(p));
  const row = (p: Input) => (
    <li key={p.spec.key}>
      <button
        type="button"
        className="of-row !grid-cols-[minmax(0,1fr)_auto]"
        data-testid="input-row"
        data-key={p.spec.key}
        onClick={() => {
          if (p.at && p.at !== sel) s.goTo(p.at, { keepReview: true });
          s.set({ editing: p.spec.key, reviewing: true });
        }}
      >
        <span className="break-words min-w-0">{p.name}</span>
        <span className="font-num text-ink-soft whitespace-nowrap">{inputWords(p.value, { ...p.spec, written: p.written }, units)}</span>
      </button>
    </li>
  );
  return (
    <div data-testid="input-finder">
      <input className="input w-full" placeholder={`Find among ${all.length} you can change`} aria-label="Find an input" value={q} onChange={(e) => setQ(e.target.value)} />
      {lead.length > 0 && (
        <div className="mt-3">
          <div className="of-label">{s.value && behind.size ? `${trace!.label} rests on` : `Inputs of ${lead[0].at!.split(':')[1]}`}</div>
          <ul className="mt-0.5">{lead.map(row)}</ul>
        </div>
      )}
      {terms.length > 0 ? (
        <ul className="mt-2">
          {found.slice(0, 40).map(row)}
          {found.length > 40 && <li className="text-[13px] text-ink-soft py-2">{found.length - 40} more: add a word to narrow them.</li>}
        </ul>
      ) : (
        <div className="mt-3">
          {GROUPS.map((g, i) => {
            const mine = rest.filter((p) => groupOf(p.spec.key) === i);
            return (
              mine.length > 0 && (
                <Section key={g.title} title={g.title} count={mine.length} open={!lead.length && i === 0}>
                  <ul>{mine.map(row)}</ul>
                </Section>
              )
            );
          })}
        </div>
      )}
      {found.length === 0 && <p className="text-[13px] text-ink-soft py-2">No input of this run matches.</p>}
    </div>
  );
}

/** Shares of a feed's dry matter must still make a whole. */
function feedShares(changes: Change[], report: RunReport | null): number | null {
  if (!changes.some((c) => c.key.startsWith('feed.dry.'))) return null;
  const by = new Map(changes.map((c) => [c.key, c.value]));
  return (report?.parameters?.values ?? [])
    .filter((v) => v.key.startsWith('feed.dry.') && typeof v.value === 'number')
    .reduce((n, v) => n + (by.get(v.key) ?? (v.value as number)), 0);
}

/** A kept run that holds exactly these values already, whoever set them. */
function sameRun(draft: Draft, report: RunReport | null, runs: EngineRun[] | null, sheet: FlowsheetSheet): EngineRun | undefined {
  const keys = new Set(report?.parameters?.specs.map((p) => p.key));
  const own = new Map(report?.parameters?.values.map((v) => [v.key, v.libraryDefault]));
  const want = new Map<string, unknown>(setValues(report).map((v) => [v.key, v.value]));
  for (const c of draft.changes) want.set(c.key, c.value);
  const plain = (m: Map<string, unknown>) => JSON.stringify([...m].filter(([k, v]) => v !== own.get(k)).sort());
  return runs?.find((r) => r.status === 'done' && r.sff && r.plant === sheet.plant && r.configuration === sheet.configuration && plain(new Map(r.inputs.filter((i) => keys.has(i.name)).map((i) => [i.name, i.quantity.value]))) === plain(want));
}

/** One proposed value. The row takes the person to its place on the sheet; the pencil opens the value. */
function ChangeRow({ c, sheet, report, locked }: { c: Change; sheet: FlowsheetSheet; report: RunReport | null; locked: boolean }) {
  const s = useSheet();
  const at = parameterTarget(c.key, sheet);
  const spec = settable(report, c.key)?.spec;
  const never = spec && impossible(spec, c.value, s.units);
  const outside = never ? `${c.label} ${never}.` : spec ? outsideBounds(spec, c.value, s.units) : null;
  const origin = report?.parameters?.values.find((v) => v.key === c.key)?.origin ?? '';
  const look = 'block w-full text-left min-w-0';
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[13.5px] leading-[19px] font-medium">
        <span className="break-words min-w-0">{c.label}</span>
        {at && <LocateFixed size={13} className="shrink-0 text-ink-soft" aria-hidden />}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-2 text-[14px] leading-[21px]">
        <span className="font-num text-ink-soft">{inputWords(c.base, c, s.units)}</span>
        <ArrowRight size={12} className="self-center text-ink-soft" aria-label="to" />
        <span className="font-num font-semibold text-violet">{inputWords(c.value, c, s.units)}</span>
      </span>
      <span className="block text-[12px] leading-[17px] text-ink-soft">
        From {givenBy(origin)} to {c.estimate ? 'a model’s estimate' : 'your assumption'}
        {!at && '. It belongs to the whole plant'}.
      </span>
      {c.note && <span className="block text-[12px] leading-[17px] text-ink-soft">Why: {c.note}</span>}
      {outside && <span className="block text-[12px] leading-[17px] text-signal-warn">{outside}</span>}
    </>
  );
  return (
    <li className="flex items-start gap-1 border-b border-line last:border-0 py-2" data-testid="draft-change" data-key={c.key}>
      {at ? (
        <button
          type="button"
          className={cx(look, '-ml-2 pl-2 pr-1 rounded-md hover:bg-ink/[0.04]', s.sel === at && 'bg-ink/[0.05]')}
          title={`Show ${c.label} on the sheet`}
          onClick={() => s.goTo(at, { focus: true, keepReview: true })}
          onMouseEnter={() => s.set({ pointed: [at] })}
          onMouseLeave={() => s.set({ pointed: [] })}
          onFocus={() => s.set({ pointed: [at] })}
          onBlur={() => s.set({ pointed: [] })}
        >
          {body}
        </button>
      ) : (
        <div className={look}>{body}</div>
      )}
      <button type="button" className="w-7 h-7 grid place-items-center shrink-0 text-ink-soft hover:text-ink disabled:opacity-40" disabled={locked} data-again aria-label={`Change the proposed ${c.label}`} title="Change the proposed value" onClick={() => s.set({ editing: c.key })}>
        <Pencil size={14} />
      </button>
      <button type="button" className="w-7 h-7 grid place-items-center shrink-0 text-ink-soft hover:text-ink disabled:opacity-40" disabled={locked} aria-label={`Reset ${c.label} to the baseline`} title="Reset this one to the baseline" onClick={() => s.resetChange(c.key)}>
        <RotateCcw size={14} />
      </button>
    </li>
  );
}

/** What stays as it is, in words: the plant, its configuration, what the baseline set and what the package holds. */
function HeldFixed({ draft, sheet, report }: { draft: Draft; sheet: FlowsheetSheet; report: RunReport | null }) {
  const units = useSheet((s) => s.units);
  const values = report?.parameters?.values ?? [];
  if (!values.length) return null;
  const moving = new Set(draft.changes.map((c) => c.key));
  const set = setValues(report).filter((v) => !moving.has(v.key));
  const rest = values.length - set.length - draft.changes.length;
  const name = (key: string) => {
    const spec = report!.parameters!.specs.find((p) => p.key === key)!;
    return { spec, words: inputName(key, spec.label, sheet) };
  };
  return (
    <section data-testid="draft-fixed">
      <h3 className="of-label flex items-center gap-1.5">
        <Lock size={12} aria-hidden /> Stays fixed
      </h3>
      <ul className="mt-1 text-[12.5px] leading-[18px] space-y-1">
        <li>
          The plant, {plantName(sheet.title)}
          {sheet.configuration && `, and its configuration, ${sheet.configuration}`}.
        </li>
        {set.length > 0 && (
          <li>
            {set.length === 1 ? 'One other input' : `${set.length} other inputs`} that {runName(sheet.runId)} set:{' '}
            {set.slice(0, 4).map((v, i) => {
              const n = name(v.key);
              return (
                <span key={v.key}>
                  {i > 0 && '; '}
                  {n.words} at <span className="font-num">{inputWords(v.value, { ...n.spec, written: writtenIn(n.spec, sheet) }, units)}</span>, {givenBy(v.origin)}
                  {v.overriddenBy && ` by ${v.overriddenBy}`}
                </span>
              );
            })}
            {set.length > 4 && `; and ${set.length - 4} more`}.
          </li>
        )}
        <li>
          The other {plural(rest, 'input')}, prices among them, {rest === 1 ? 'is' : 'are'} the package’s own.
        </li>
      </ul>
    </section>
  );
}

/** The signature a scenario is made with, typed where it is missing. `lead`: giving it is the page's next step. */
export function NameHere({ lead = false }: { lead?: boolean }) {
  const [name, setName] = useState('');
  const keep = useStore((x) => x.setReviewerName);
  return (
    <form
      className={cx('mt-1.5 flex', lead ? 'gap-2' : 'gap-1.5')}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) keep(name.trim());
      }}
    >
      <input className={cx('input flex-1 min-w-0', lead && 'min-h-[36px]')} autoFocus={lead} autoComplete="name" value={name} maxLength={200} placeholder="Your name" aria-label="Your name, kept as the reviewer name" onChange={(e) => setName(e.target.value)} data-testid="draft-name" />
      <button type="submit" className={cx('btn', lead ? 'of-lime' : 'btn-sm')} disabled={!name.trim()} title={name.trim() ? undefined : 'Type your name first'}>
        {lead ? 'Use this name' : 'Use it'}
      </button>
    </form>
  );
}

/** What became of the run, or of the asking for it, in words. A refusal and a failure bring the service's own, with the units and the proposals they bear on. */
function Diagnostic({ draft, sheet }: { draft: Draft; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const card = useRef<HTMLDivElement>(null);
  // The press that ran it stands at the foot of the panel; what came of it is brought into view.
  useEffect(() => {
    card.current?.scrollIntoView({ block: 'nearest' });
  }, [draft.problem]);
  // The service's first line says what happened; what an engine printed on the way comes after it, coloured for a terminal.
  const [said, ...rest] = draft.problem!.replace(/\p{Cc}?\[\d+(?:;\d+)*m/gu, '').split('\n');
  const named = sheet.units.filter((u) => new RegExp(`\\b${u.id.replace(/[^\w]/g, '\\$&')}\\b`).test(said)).slice(0, 4);
  const more = rest.length > 0 && (
    <details className="mt-1.5 text-[12px] leading-[17px]">
      <summary className="cursor-pointer text-ink-soft hover:text-ink">What the engine printed</summary>
      <pre className="mt-1 max-h-[160px] overflow-auto whitespace-pre-wrap break-words font-num">{rest.join('\n')}</pre>
    </details>
  );
  const about = draft.changes.filter((c) => said.includes(c.key) || (c.key.startsWith('feed.') && /\bfeed\b/.test(said)) || named.some((u) => c.key.split('.')[1] === u.id));
  const suspects = about.length ? about : draft.changes;
  const kept = (
    <p className="mt-1.5 text-ink-soft">
      Your proposed values are kept, and {runName(sheet.runId)} is as it was.
    </p>
  );
  if (draft.status !== 'refused')
    return (
      <div className="rounded-lg border border-line p-3 text-[13px] leading-[19px]" role="status" data-testid="draft-problem" data-kind={draft.kind ?? 'note'} ref={card}>
        <p>{said}</p>
        {(draft.kind ?? 'note') !== 'note' && kept}
      </div>
    );
  const failed = draft.kind === 'failed';
  return (
    <div className="rounded-lg border border-signal-warn/60 p-3 text-[13px] leading-[19px]" role="alert" data-testid="draft-problem" data-kind="refused" ref={card}>
      <h3 className="font-semibold flex items-center gap-1.5">
        <TriangleAlert size={14} className="text-signal-warn shrink-0" aria-hidden /> {failed ? 'The run failed' : 'The run did not go through'}
      </h3>
      <p className="mt-1">
        {failed && 'The calculation stopped before it had a result, and running it again is safe. '}
        {about.length
          ? `The service’s words bear on ${about.map((c) => c.label).join(' and ')}.`
          : `${named.length ? `The service stopped at ${named.map((u) => u.id).join(' and ')}. ` : ''}${draft.changes.length > 1 ? 'Any of the proposed inputs may be behind it.' : `${draft.changes[0]?.label ?? 'The draft'} is the one input proposed.`}`}
      </p>
      <p className="mt-1.5 font-num text-[12.5px] leading-[18px] break-words border-l-2 border-signal-warn/60 pl-2.5">{said}</p>
      {more}
      {named.length > 0 && (
        <p className="mt-1.5 text-[12.5px] text-ink-soft flex flex-wrap items-center gap-1">
          Show on the sheet:
          {named.map((u) => (
            <Tag key={u.id} to={`unit:${u.id}`} quiet keepReview>
              {u.id}
            </Tag>
          ))}
        </p>
      )}
      {kept}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {suspects.slice(0, 3).map((c, i) => (
          <button key={c.key} type="button" className={cx('btn btn-sm !whitespace-normal text-left', i === 0 && isFinal(draft) && !s.editing && 'of-lime')} onClick={() => s.set({ editing: c.key })} data-testid={i === 0 ? 'draft-correct' : undefined}>
            <Pencil size={12} className="shrink-0" aria-hidden /> Correct {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface Issue {
  key: string;
  words: ReactNode;
  fix?: ReactNode;
  /** The run waits for it. */
  stops: boolean;
}

/** What still has to be settled before the run, each with its way out; a warning lets the run go on. */
function issuesOf(draft: Draft, report: RunReport | null, sheet: FlowsheetSheet, s: ReturnType<typeof useSheet.getState>, reviewer: string): Issue[] {
  const out: Issue[] = [];
  const edit = (key: string, label: string) => (
    <button type="button" className="btn btn-sm mt-1.5" onClick={() => s.set({ editing: key })}>
      <Pencil size={12} aria-hidden /> {label}
    </button>
  );
  for (const p of inputsOf(report, sheet)) {
    const typed = s.typed[`${sheet.runId}/${p.spec.key}`];
    if (!typed) continue;
    const entry = entryOf(p.spec, p.value, typed.in ?? s.units, p.written);
    const n = readNumber(typed.value);
    const now = draft.changes.find((c) => c.key === p.spec.key)?.value ?? p.value;
    if (Number.isFinite(n) && entry.from(n) === now) continue;
    const never = Number.isFinite(n) ? impossible(p.spec, entry.from(n), typed.in ?? s.units) : 'has to be a number to join the draft';
    out.push({
      key: `typed/${p.spec.key}`,
      stops: true,
      words: never ? `“${`${typed.value} ${Number.isFinite(n) ? entry.unit : ''}`.trim()}” is typed for ${p.name}, which ${never}.` : `“${typed.value}” is typed for ${p.name} and waits to join the draft.`,
      fix: s.editing === p.spec.key ? undefined : edit(p.spec.key, 'Finish it'),
    });
  }
  const sum = feedShares(draft.changes, report);
  if (sum !== null && Math.abs(sum - 1) > 1e-6)
    out.push({
      key: 'shares',
      stops: true,
      words: `The dry feed’s shares add to ${num(sum, 6)} and must add to 1. ${sum > 1 ? 'Take' : 'Give'} ${num(Math.abs(1 - sum), 4)} ${sum > 1 ? 'from' : 'to'} another share.`,
      fix: (
        <span className="mt-1.5 flex flex-wrap gap-1.5">
          {inputsOf(report, sheet)
            .filter((p) => p.spec.key.startsWith('feed.dry.') && !draft.changes.some((c) => c.key === p.spec.key))
            .sort((a, b) => b.value - a.value)
            .slice(0, 4)
            .map((p) => (
              <button key={p.spec.key} type="button" className="btn btn-sm" onClick={() => s.set({ editing: p.spec.key })}>
                {p.spec.key.split('.')[2]}
              </button>
            ))}
        </span>
      ),
    });
  if (!reviewer && draft.changes.length) out.push({ key: 'name', stops: true, words: 'A scenario is made in a person’s name, and this window has none.', fix: <NameHere /> });
  const never = draft.changes.flatMap((c) => {
    const spec = settable(report, c.key)?.spec;
    const why = spec && impossible(spec, c.value, s.units);
    return why ? [{ c, why }] : [];
  });
  for (const { c, why } of never) out.push({ key: `never/${c.key}`, stops: true, words: `${c.label} is ${inputWords(c.value, c, s.units)}, and it ${why}.`, fix: edit(c.key, 'Correct it') });
  // What the baseline was given goes in too, so an input it holds at a value no unit can have is corrected here.
  for (const [key, why] of Object.entries(report?.parameters?.impossible ?? {}))
    if (!draft.changes.some((c) => c.key === key))
      out.push({ key: `held/${key}`, stops: true, words: `The run this starts from holds an input at a value no unit can have, and the alternative would take it over. ${why}`, fix: edit(key, 'Change it too') });
  const past = draft.changes.filter((c) => {
    const spec = settable(report, c.key)?.spec;
    return spec && !impossible(spec, c.value) && outsideBounds(spec, c.value);
  });
  if (past.length)
    out.push({
      key: 'bounds',
      stops: false,
      words: `${past.map((c) => c.label).join(' and ')} ${past.length === 1 ? 'lies outside its' : 'lie outside their'} stated bounds. The model may still accept it; read the result with that in mind.`,
      fix: past.length === 1 ? edit(past[0].key, 'Correct it') : undefined,
    });
  const same = draft.status === 'editing' && draft.changes.length ? sameRun(draft, report, s.runs, sheet) : undefined;
  if (same)
    out.push({
      key: 'same',
      stops: false,
      words: `${runName(same.id).replace(/^r/, 'R')}, made by ${same.by || 'this project'} on ${day(same.at)}, holds these same values already.`,
      fix: (
        <button type="button" className="btn btn-sm mt-1.5" onClick={() => void s.startCompare(sheet.recordId, same.sff!.recordId)}>
          Compare it with {runName(sheet.runId)}
        </button>
      ),
    });
  return out;
}

/** The run every proposal starts from. It is read here and written nowhere. */
function Baseline({ sheet, report }: { sheet: FlowsheetSheet; report: RunReport | null }) {
  const runs = useSheet((s) => s.runs);
  const run = runs?.find((r) => r.id === sheet.runId);
  const set = setValues(report).length;
  return (
    <div className="rounded-lg border border-line bg-surface-0 px-3 py-2.5" data-testid="draft-baseline">
      <div className="flex items-baseline justify-between gap-2 text-[12px] leading-[16px] text-ink-soft">
        <span>Baseline</span>
        <span>
          <span className="font-num">{sheet.runId?.slice(0, 6)}</span>
          {run && `, ${day(run.at)}`}
        </span>
      </div>
      <div className="text-[14px] leading-[20px] font-medium break-words">{nameOf(sheet)}</div>
      <p className="text-[12px] leading-[17px] text-ink-soft">
        {report && (set ? `A finished run with ${plural(set, 'input')} set for it. ` : 'A finished run on the package’s own inputs. ')}
        It stays as it is.
      </p>
    </div>
  );
}

function Steps({ draft }: { draft: Draft }) {
  const s = useSheet();
  const [dropping, setDropping] = useState(false);
  const running = draft.status === 'running';
  const discard = () => {
    const what = draft.changes.map((c) => c.label);
    s.discardDraft();
    useStore.getState().toast({ kind: 'info', text: `Draft discarded${what.length ? `: ${what.slice(0, 3).join(', ')}${what.length > 3 ? ` and ${what.length - 3} more` : ''}` : ''}. ${runName(draft.baseRunId).replace(/^r/, 'R')} is as it was.` });
  };
  if (dropping)
    return (
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Discard the draft">
        <span className="text-[13px] mr-auto">Discard {draft.changes.length ? plural(draft.changes.length, 'proposed value') : 'this draft'}?</span>
        <button type="button" className="btn btn-sm text-signal-error" autoFocus onClick={discard} data-testid="draft-discard">
          Discard
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setDropping(false)}>
          Keep it
        </button>
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className="btn btn-sm" disabled={!draft.past.length || running} onClick={s.undo} title="Undo the last edit (⌘Z)" data-testid="draft-undo">
        <Undo2 size={13} aria-hidden /> Undo
      </button>
      <button type="button" className="btn btn-sm" disabled={!draft.future.length || running} onClick={s.redo} title="Redo (⇧⌘Z)" data-testid="draft-redo">
        <Redo2 size={13} aria-hidden /> Redo
      </button>
      <button type="button" className="btn btn-sm" disabled={!draft.changes.length || running} onClick={s.resetAll} title="Every input back to the baseline, as one step Undo takes back" data-testid="draft-reset">
        <RotateCcw size={13} aria-hidden /> Reset all
      </button>
      <button type="button" className="btn btn-sm ml-auto" disabled={running} onClick={() => setDropping(true)}>
        <Trash2 size={13} aria-hidden /> Discard…
      </button>
    </div>
  );
}

function Head({ title }: { title: string }) {
  const set = useSheet((s) => s.set);
  return (
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-[19px] leading-[25px] font-semibold" tabIndex={-1}>
        {title}
      </h2>
      <button type="button" className="w-7 h-7 grid place-items-center -mr-1.5 text-ink-soft hover:text-ink" aria-label="Close; the draft stays" title="Close; the draft stays" onClick={() => set({ reviewing: false, editing: null })}>
        <X size={16} />
      </button>
    </div>
  );
}

/** A record with no model behind it: why, and the ways to one that has. */
function NoModel({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const runs = (s.runs ?? []).filter((r) => r.sff);
  return (
    <div className="p-4 space-y-3" data-testid="no-model">
      <Head title="This record cannot be run" />
      <p className="text-[13.5px] leading-[20px]">{sheet.notRunnable ?? 'It is a drawing with no model behind it.'}</p>
      <p className="text-[13px] leading-[19px] text-ink-soft">A change needs a run whose engine can solve the plant again.</p>
      <div className="flex flex-wrap gap-1.5">
        {runs.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => s.set({ drawer: 'runs', choosing: false })}>
            Open one of {plural(runs.length, 'run')}
          </button>
        )}
        <a className="btn btn-sm" href={href('/proforma/studies')}>
          Run a plant
        </a>
      </div>
    </div>
  );
}

/** A cold service takes about half a minute; past this a person may want the draft back. */
const LONG_S = 60;

const FOCUS = {
  first: ['[data-testid=change-value]', '[data-testid=draft-start] [aria-label="Find an input"]'],
  next: {
    'draft-run': '[data-testid=draft-compare], [data-testid=draft-correct]',
    'draft-undo': '[data-testid=draft-redo]',
    'draft-redo': '[data-testid=draft-undo]',
    'draft-reset': '[data-testid=draft-undo]',
    'draft-name': '[data-testid=draft-title]',
    'draft-issues': '[data-testid=draft-title]',
  },
  home: ['[data-testid=new-scenario-draft]'],
};

export function DraftReview() {
  const s = useSheet();
  const { report, runs, editing } = s;
  const sheet = s.sheet!;
  const draft = useSheet(draftOf);
  const reviewer = useStore((x) => x.reviewer.trim());
  const seconds = useSeconds(draft?.startedAt);
  const panel = useRef<HTMLDivElement>(null);
  useKeptFocus(panel, FOCUS);
  if (!sheet.runnable) return <NoModel sheet={sheet} />;
  const editor = editing && <ChangeEditor key={editing} paramKey={editing} onDone={() => s.set({ editing: null })} />;
  if (!draft || (!draft.changes.length && !draft.past.length && !draft.future.length))
    return (
      <div className="p-4 space-y-3" data-testid="draft-start" ref={panel}>
        <Head title="New scenario" />
        <p className="text-[13px] leading-[19px] text-ink-soft">
          Choose an input to change. {runName(sheet.runId).replace(/^r/, 'R')} stays as it is, and nothing runs until you say so.
        </p>
        {editor || <InputFinder />}
      </div>
    );

  const running = draft.status === 'running';
  const done = draft.status === 'done';
  const final = isFinal(draft);
  const issues = done || running ? [] : issuesOf(draft, report, sheet, s, reviewer);
  const stops = issues.filter((i) => i.stops).length;
  const result = done ? runs?.find((r) => r.id === draft.resultRunId) : null;
  const versions = report?.run.versions ?? {};
  const engine = report?.run.engine === 'biosteam' ? `BioSTEAM ${versions.biosteam ?? ''}`.trim() : (report?.run.engine ?? 'The engine');
  const inList = draft.changes.some((c) => c.key === editing);
  return (
    <div className="flex flex-col min-h-full" data-testid="draft-review" ref={panel}>
      <div className="p-4 pb-5 space-y-4 flex-1">
        <Head title={done ? 'The draft has run' : 'Review the draft'} />
        <Baseline sheet={sheet} report={report} />
        {draft.problem && <Diagnostic draft={draft} sheet={sheet} />}

        <section>
          <h3 className="of-label">
            Changed inputs <span className="font-num text-[12px] text-ink-soft font-normal">{draft.changes.length}</span>
          </h3>
          {draft.changes.length > 0 ? (
            <ul className="mt-0.5">{draft.changes.map((c) => (editing === c.key ? <li key={c.key} className="py-2">{editor}</li> : <ChangeRow key={c.key} c={c} sheet={sheet} report={report} locked={running} />))}</ul>
          ) : (
            <p className="mt-1 text-[13px] leading-[19px] text-ink-soft">Every input is back at the baseline.</p>
          )}
          <div className="mt-2">
            <Steps key={draft.changes.length} draft={draft} />
          </div>
        </section>

        {editing && !inList ? (
          editor
        ) : !running && !done ? (
          <details className="text-[13px] group" open={!draft.changes.length}>
            <summary className="cursor-pointer text-ink-soft hover:text-ink py-1">Change another input</summary>
            <div className="mt-2">
              <InputFinder />
            </div>
          </details>
        ) : null}

        {draft.changes.length > 0 && !done && (
          <>
            {issues.length > 0 && (
              <section data-testid="draft-issues">
                <h3 className="of-label">{stops ? 'To settle first' : 'Worth knowing'}</h3>
                <ul className="mt-1 space-y-2.5">
                  {issues.map((i) => (
                    <li key={i.key} className="flex gap-2 text-[13px] leading-[19px]">
                      {i.stops ? <TriangleAlert size={14} className="shrink-0 mt-[3px] text-signal-warn" aria-label="The run waits for this" /> : <Info size={14} className="shrink-0 mt-[3px] text-ink-soft" aria-hidden />}
                      <div className="min-w-0 flex-1">
                        {i.words}
                        {i.fix && <div>{i.fix}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <HeldFixed draft={draft} sheet={sheet} report={report} />
            <div className="space-y-2.5">
              <label className="block">
                <span className="text-[12px] text-ink-soft">Name of the alternative</span>
                <input className="input w-full mt-0.5" data-testid="draft-title" maxLength={200} disabled={running} placeholder={draftTitle(draft.changes, s.units)} value={draft.title} onChange={(e) => s.patchDraft({ title: e.target.value })} />
              </label>
              <label className="block">
                <span className="text-[12px] text-ink-soft">What this is meant to show (optional)</span>
                <textarea className="input w-full mt-0.5 min-h-[52px] font-sans" maxLength={1800} disabled={running} value={draft.note} onChange={(e) => s.patchDraft({ note: e.target.value })} />
              </label>
            </div>
          </>
        )}
      </div>

      {(draft.changes.length > 0 || running) && (
        <div className="sticky bottom-0 bg-surface-1 border-t border-line px-4 py-3 space-y-2">
          {done ? (
            <div data-testid="draft-done">
              <p className="text-[13px] leading-[19px] flex gap-1.5">
                <Check size={15} className="text-accent shrink-0 mt-[2px]" aria-hidden />
                <span>
                  It finished as run <span className="font-num">{draft.resultRunId?.slice(0, 6)}</span>, {draft.title.trim() || draftTitle(draft.changes, s.units)}.
                </span>
              </p>
              {result?.sff ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" className="btn of-lime flex-1 justify-center" onClick={() => void s.startCompare(sheet.recordId, result.sff!.recordId)} data-testid="draft-compare">
                    Compare with {runName(sheet.runId)} <ArrowRight size={14} aria-hidden />
                  </button>
                  <button type="button" className="btn" onClick={() => void s.open(result.sff!.recordId)}>
                    Open it
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-[13px] text-ink-soft">
                  {result ? 'It wrote no drawing.' : 'The project keeps it, and its list of runs has yet to be read here.'}{' '}
                  {!result && (
                    <>
                      <button type="button" className="underline" onClick={() => void s.refreshLists()}>
                        Read the list
                      </button>
                      {', or '}
                    </>
                  )}
                  <a className="underline" href={href(`/proforma/runs/${draft.resultRunId}`)}>{result ? 'Read' : 'read'} its report</a>.
                </p>
              )}
            </div>
          ) : (
            <>
              <button type="button" className={cx('btn w-full justify-center !py-2 !text-[14px]', !final && 'of-lime', running && 'opacity-60 cursor-default')} disabled={stops > 0 || !draft.changes.length || final} aria-disabled={running} onClick={() => !running && void s.runDraft()} data-testid="draft-run">
                {running ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Play size={15} aria-hidden />}
                {running ? (
                  <span className="tabular-nums">
                    {draft.kind === 'unreachable' ? 'Waiting for the service' : draft.kind === 'unknown' ? 'Looking for the run' : 'Running'}, {seconds} s
                  </span>
                ) : draft.status === 'refused' || draft.kind === 'unknown' ? (
                  'Run it again'
                ) : (
                  'Run this scenario'
                )}
              </button>
              <p className="text-[12px] leading-[17px] text-ink-soft" aria-live="polite" data-testid="draft-will">
                {running
                  ? draft.kind
                    ? 'This page goes on asking, and the draft shows its run as soon as the service says what became of it. You can go anywhere meanwhile.'
                    : `${runName(sheet.runId).replace(/^r/, 'R')} stays open to read, and you can go anywhere while this runs. The first run after the service starts takes about half a minute.`
                  : stops
                    ? `${plural(stops, 'thing')} above ${stops === 1 ? 'has' : 'have'} to be settled first.`
                    : final
                      ? 'The same values get the same answer. Change one of them first.'
                      : `One run: ${engine} solves the whole plant with ${draft.changes.length === 1 ? 'this value' : `these ${draft.changes.length} values`}. Pressing twice, or reloading the page, still makes one run.`}
                {running && (
                  <>
                    {' '}
                    <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-ink" onClick={() => s.set({ reviewing: false })}>
                      Back to the sheet
                    </button>
                    {(seconds > LONG_S || draft.kind) && (
                      <>
                        {' '}
                        <button type="button" className="underline decoration-dotted underline-offset-2 hover:text-ink" onClick={s.stopWaiting}>
                          Stop waiting
                        </button>
                      </>
                    )}
                  </>
                )}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
