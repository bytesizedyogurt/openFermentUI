// What the selection is, what the record says about it, and what can be done from here. Every value is a row that
// asks where it comes from; every tag goes to its object.
import { Fragment } from 'react';
import { ArrowRight, ChevronsLeftRight, ChevronsRightLeft, Crosshair, LogIn, Spline, TriangleAlert, X } from 'lucide-react';
import { useStore } from '@/store';
import { cx } from '@/components/ui';
import { href } from '@/router';
import { isImpossible, loopOf, parseRef, streamName, streamRef, unitRef, type FlowsheetSheet, type SheetStream, type SheetUnit, type SheetValue } from '@/lib/sheet';
import { Actions, Reading, Section, Tag, ValueRow, ValueRows, askAbout, type Act } from './bits';
import { ChangeEditor } from './ChangeEditor';
import { EquipmentMark, EQUIPMENT } from './Equipment';
import { columnsOf, midway, num, phaseOf, phaseWords, plural, show, showValue, words } from './format';
import { constituentWalk, follow, inletsOf, neighbours, outletsOf, recycleWalk, routeWalk } from './graph';
import { PanelHead, TITLE } from './Head';
import { inputName, settable } from './inputs';
import { WHOLE, originsOn } from './lens';
import { LoopLines, LoopPanel } from './LoopPanel';
import type { Plan } from './plan';
import { useScale } from './scale/store';
import { draftOf, useSheet } from './state';
import { flowColumn, unitSays } from './unitSays';
import { TracePanel } from './TracePanel';
import { ProbePanel } from './ProbePanel';

export function Inspector({ sheet, plan }: { sheet: FlowsheetSheet; plan: Plan }) {
  const s = useSheet();
  if (s.probing || s.tool === 'probe') return <ProbePanel sheet={sheet} />;
  if (s.value)
    return (
      <>
        <WalkStrip />
        <TracePanel sheet={sheet} />
      </>
    );
  const p = s.sel ? parseRef(s.sel) : null;
  const unit = p?.kind === 'unit' ? sheet.units.find((u) => u.id === p.id) : undefined;
  const stream = p?.kind === 'stream' ? sheet.streams.find((x) => x.key === p.id) : undefined;
  // On the drawing of one area or one loop, that is what stands open until something on it is chosen.
  const area = sheet.areas.find((a) => a.id === (p?.kind === 'area' ? p.id : s.sel ? null : s.scope.area));
  const loop = loopOf(sheet, p?.kind === 'loop' ? p.id : s.sel ? null : s.scope.loop);
  const bundle = s.sel && !p ? (plan.pipes.find((x) => x.id === s.sel)?.streams ?? plan.nodes.find((n) => `ends:${n.id}` === s.sel)?.streams) : undefined;
  return (
    <>
      <WalkStrip />
      {s.region.length > 0 ? (
        <RegionView sheet={sheet} />
      ) : unit ? (
        <UnitView key={unit.id} u={unit} sheet={sheet} />
      ) : stream ? (
        <StreamView key={stream.key} st={stream} sheet={sheet} />
      ) : area ? (
        <AreaView id={area.id} sheet={sheet} />
      ) : bundle ? (
        <BundleView streams={bundle} sheet={sheet} />
      ) : loop ? (
        <LoopPanel key={loop.id} loop={loop} sheet={sheet} />
      ) : (
        <PlantView sheet={sheet} />
      )}
    </>
  );
}

/** A way lit on the sheet for a moment: what it is, where it stopped, and how to go on or put it away. */
function WalkStrip() {
  const s = useSheet();
  const w = s.walk;
  if (!w || !s.sheet) return null;
  const sheet = s.sheet;
  const through = (w.open.length && (w.kind === 'upstream' || w.kind === 'downstream')) || false;
  return (
    <div className="px-4 py-3 border-b border-line bg-surface-0" data-testid="walk-strip" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <div className="of-label">{w.title}</div>
        <button type="button" className="p-1 -m-1 text-ink-soft hover:text-ink" aria-label="Put the highlight away" onClick={() => s.set({ walk: null })}>
          <X size={14} />
        </button>
      </div>
      <p className="text-[12.5px] leading-[18px] text-ink-soft mt-0.5">{w.words}</p>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {through && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => s.set({ walk: follow(sheet, w.from, w.kind as 'upstream' | 'downstream', w.unitIds) })}
          >
            Go on past {w.open.slice(0, 2).join(', ')}
            {w.open.length > 2 && ' and others'}
          </button>
        )}
        {w.kind === 'neighbours' && w.open.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => s.set({ walk: neighbours(sheet, w.unitIds, w.from) })}>
            One step further
          </button>
        )}
        <button type="button" className="btn btn-sm" onClick={() => s.set({ ask: { n: s.ask.n + 1, frame: 'focus', refs: w.unitIds.map(unitRef) } })}>
          Frame it
        </button>
      </div>
    </div>
  );
}

function copyLink(ref: string | null) {
  const s = useSheet.getState();
  const at = `${window.location.origin}${window.location.pathname}${href(`/sheet/${encodeURIComponent(s.sheet!.recordId)}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`)}`;
  navigator.clipboard?.writeText(at).then(
    () => useStore.getState().toast({ kind: 'success', text: 'Link copied. It opens this record at this place.' }),
    () => useStore.getState().toast({ kind: 'info', text: `The clipboard is closed to this page. The link is ${at}` }),
  );
}

function shared(sheet: FlowsheetSheet, ref: string): { first: Act[]; more: Act[] } {
  const s = useSheet.getState();
  const loop = recycleWalk(sheet, ref);
  const name = ref.split(':')[1];
  return {
    first: [
      { label: 'Related to…', keys: 'P', icon: <Spline size={13} aria-hidden />, run: () => s.setTool('probe') },
      { label: 'Look inside', keys: 'D', icon: <ChevronsRightLeft size={13} aria-hidden />, run: () => void useScale.getState().open({ ref, way: 'in' }) },
    ],
    more: [
      { label: 'Look outward from here', keys: 'W', run: () => void useScale.getState().open({ ref, way: 'out' }) },
      ...(ref.startsWith('unit:') ? [{ label: 'Neighbours', keys: 'N', run: () => s.set({ walk: neighbours(sheet, [name], ref) }) }] : []),
      { label: 'Follow upstream', keys: '[', run: () => s.set({ walk: follow(sheet, ref, 'upstream') }) },
      { label: 'Follow downstream', keys: ']', run: () => s.set({ walk: follow(sheet, ref, 'downstream') }) },
      { label: 'Show its recycle', blocked: loop ? null : 'It is not on a recycle in this record.', run: () => s.set({ walk: loop }) },
      { label: 'Find it in the stream table', keys: 'S', run: () => s.set({ drawer: 'streams' }) },
      { label: 'Ask Postdoc about it', run: askAbout },
      { label: 'Copy a link to it', run: () => copyLink(ref) },
    ],
  };
}

const isShown = (v: SheetValue | null | undefined): v is SheetValue => !!v && v.value !== null;

/** A name by its letters only, so "SeedHoldTank" and "Seed hold tank" are one. */
const letters = (name: string) => name.replace(/[^a-z]/gi, '').toLowerCase();

function UnitView({ u, sheet }: { u: SheetUnit; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const report = s.report;
  const ref = unitRef(u.id);
  const acts = shared(sheet, ref);
  const lead = [u.duty, u.costs.installed].filter((v): v is SheetValue => isShown(v) && v.value !== 0);
  const of = (g: SheetValue['group']) => u.values.filter((v) => v.group === g);
  const inputs = of('input');
  const results = [...of('result'), ...of('derived').filter((v) => v.ref !== u.duty?.ref)];
  const area = sheet.areas.find((a) => a.id === u.area);
  const set = originsOn(sheet, report).get(ref);
  const free = (report?.parameters?.specs ?? []).filter((p) => (p.key.startsWith(`unit.${u.id}.`) || p.key.startsWith(`rxn.${u.id}.`)) && settable(report, p.key));
  const kind = EQUIPMENT[u.symbol].name;
  const does = unitSays(u, sheet, s.units);
  // How the drawing and the model name it, once each, for a person who looks for it under that name.
  const known = [
    u.symbol === 'unknown' ? 'Drawn as a plain block: this unit type has no symbol here.' : kind.toLowerCase() !== u.type.toLowerCase() && `Drawn as: ${kind.toLowerCase()}.`,
    u.method && letters(u.method) !== letters(u.type) && `Worked out by the model ${u.method}.`,
  ].filter(Boolean);
  return (
    <div className="p-4" data-testid="unit-panel" data-unit={u.id}>
      <PanelHead
        tag={u.id}
        kind={
          area && (
            <button type="button" className="min-h-6 -my-0.5 hover:text-ink underline decoration-dotted underline-offset-2" onClick={() => s.goScope({ area: area.id, grouped: s.scope.grouped }, { sel: ref, frame: 'focus' })} title={area.basisWords}>
              {area.label}
            </button>
          )
        }
        pin={u.id}
      />
      <h2 className={TITLE}>{u.type}</h2>
      {does && (
        <p className="mt-1.5 text-[13.5px] leading-[20px] break-words" data-testid="unit-says">
          {does}
        </p>
      )}
      <Impossible sheet={sheet} unitId={u.id} />

      {lead.length > 0 && (
        <div className="mt-2">
          {lead.map((v) => (
            <ValueRow key={v.ref} v={v} />
          ))}
        </div>
      )}
      <div className="mt-3">
        <Actions first={acts.first} more={acts.more} />
      </div>
      <LoopLines u={u} sheet={sheet} />
      {(u.note || !u.connected) && (
        <p className="mt-3 text-[12.5px] text-ink-soft">{u.note ?? 'The record lists no streams for this unit, so nothing on the sheet connects to it.'}</p>
      )}

      <div className="mt-3">
        <Connections u={u} sheet={sheet} />
        {inputs.length > 0 && (
          <Section title="Design inputs" count={inputs.length}>
            {inputs.map((v) => (
              <ValueRow key={v.ref} v={v} />
            ))}
          </Section>
        )}
        {results.length > 0 && (
          <Section title="Results" count={results.length} open={inputs.length === 0}>
            {results.map((v) => (
              <ValueRow key={v.ref} v={v} />
            ))}
          </Section>
        )}
        {of('utility').length > 0 && (
          <Section title="Utilities" count={of('utility').length} open={false}>
            <ValueRows list={of('utility')} />
          </Section>
        )}
        {of('cost').length > 0 && (
          <Section title="Cost by item" count={of('cost').length} open={false}>
            <ValueRows list={of('cost')} />
          </Section>
        )}
        {u.reactions.length > 0 && (
          <Section title="Reactions" count={u.reactions.length} open={false}>
            <ul className="space-y-2">
              {u.reactions.map((r, i) => (
                <li key={i} className="text-[12.5px] leading-[18px]">
                  <div className="font-num break-words">{r.equation}</div>
                  <div className="text-ink-soft">
                    {r.conversion === null ? 'No conversion stated' : `${num(r.conversion * 100, 4)} % of the ${r.reactant ?? 'reactant'} reaching it converts`}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {sheet.runnable && free.length > 0 && (
          <Section title="Inputs you can change" id="try-a-change" count={free.length} open={!!s.editing && free.some((f) => f.key === s.editing)}>
            <SettableList keys={free.map((f) => f.key)} />
          </Section>
        )}
        {u.thermo.length > 0 && (
          <Section title="Properties behind it" open={false}>
            {u.thermo.map((t) => (
              <div key={t.label} className="of-row">
                <span className="text-ink-soft">{t.label}</span>
                <span className="text-right">{t.value}</span>
              </div>
            ))}
          </Section>
        )}
        <Findings sheet={sheet} at={u.findings} />
        {set && set.tones.length > 0 && (
          <p className="text-[12px] text-ink-soft border-t border-line pt-2">
            {plural(set.tones.length, 'input')} of {set.total} here {set.tones.length === 1 ? 'was' : 'were'} set for this run; the others are the package’s own.
          </p>
        )}
        {known.length > 0 && <p className={cx('text-[12px] leading-[17px] text-ink-soft break-words', !set?.tones.length && 'border-t border-line pt-2')}>{known.join(' ')}</p>}
      </div>
    </div>
  );
}

function SettableList({ keys }: { keys: string[] }) {
  const s = useSheet();
  const d = useSheet(draftOf);
  return (
    <>
      {keys.map((k) => {
        const h = settable(s.report, k)!;
        const now = d?.changes.find((c) => c.key === k);
        if (s.editing === k)
          return (
            <div key={k} className="my-2">
              <ChangeEditor paramKey={k} onDone={() => s.set({ editing: null })} />
            </div>
          );
        return (
          <button key={k} type="button" className="of-row" onClick={() => s.set({ editing: k })} data-testid="settable">
            <span className="text-ink-soft break-words">{inputName(k, h.spec.label, s.sheet!)}</span>
            <span className="text-right">
              <Reading v={{ value: h.value, unit: h.spec.unit, key: k, label: h.spec.label }} />
              {now && (
                <span className="block text-violet">
                  → <Reading v={now} />
                </span>
              )}
            </span>
          </button>
        );
      })}
      {!!d?.changes.length && (
        <button type="button" className="btn btn-sm btn-violet mt-2" onClick={() => s.set({ reviewing: true })} data-testid="review-draft-here">
          Review the draft ({d.changes.length})
        </button>
      )}
    </>
  );
}

function Connections({ u, sheet }: { u: SheetUnit; sheet: FlowsheetSheet }) {
  const ins = inletsOf(sheet, u.id);
  const outs = outletsOf(sheet, u.id);
  const write = flowColumn([...ins, ...outs], useSheet((s) => s.units));
  if (!ins.length && !outs.length) return null;
  return (
    <Section title="Streams in and out" count={ins.length + outs.length}>
      {ins.map((x) => (
        <StreamRow key={`i${x.key}`} st={x} way="in" write={write} />
      ))}
      {outs.map((x) => (
        <StreamRow key={`o${x.key}`} st={x} way="out" write={write} />
      ))}
    </Section>
  );
}

/** `write`: how the flows of the list it is in are written. */
function StreamRow({ st, way, write }: { st: SheetStream; way?: 'in' | 'out'; write?: ReturnType<typeof flowColumn> }) {
  const select = useSheet((s) => s.select);
  const set = useSheet((s) => s.set);
  const flow = st.values.find((v) => v.ref.endsWith(':massFlow')) ?? st.values[0];
  const other = way === 'in' ? (st.from ?? st.suppliedBy) : st.to;
  const ref = streamRef(st.key);
  return (
    <button
      type="button"
      className="of-row !grid-cols-[34px_minmax(0,1fr)_auto]"
      onClick={() => select(ref, { reveal: true })}
      onMouseEnter={() => set({ pointed: [ref] })}
      onMouseLeave={() => set({ pointed: [] })}
      onFocus={() => set({ pointed: [ref] })}
      onBlur={() => set({ pointed: [] })}
      data-testid="stream-row"
    >
      <span className="text-[12px] text-ink-soft">{way ?? ''}</span>
      <span className="min-w-0 break-words">
        <span className="font-num">{streamName(st)}</span>
        <span className="text-ink-soft">
          {way ? (other ? ` ${way === 'in' ? 'from' : 'to'} ${other}` : way === 'in' ? ' from outside' : ' leaves the plant') : ` ${st.from ?? st.suppliedBy ?? 'outside'} → ${st.to ?? 'outside'}`}
        </span>
      </span>
      {flow ? <Reading v={flow} as={typeof flow.value === 'number' ? write?.(flow.value) : undefined} /> : <span className="text-ink-soft italic">no flow</span>}
    </button>
  );
}

function StreamView({ st, sheet }: { st: SheetStream; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const ref = streamRef(st.key);
  const acts = shared(sheet, ref);
  const from = st.from ?? st.suppliedBy;
  const plain = st.values.filter((v) => !v.ref.includes(':component.'));
  const basis = st.compositionBasis === 'mol' || !st.composition.some((c) => c.massFraction !== null) ? 'molFraction' : 'massFraction';
  // The file may give each phase's shares by themselves and no phase's flow; then each phase adds up to one, and is
  // listed only.
  const sum = (phase: string) => st.composition.reduce((n, c) => n + (c.phase === phase ? (c[basis] ?? 0) : 0), 0);
  const apart = st.compositionBasis === null && st.phases.length > 1 && st.phases.every((p) => Math.abs(sum(p) - 1) < 0.02);
  const turn = (c: (typeof st.composition)[number]) => (apart ? st.phases.indexOf(c.phase ?? '') : 0);
  const parts = [...st.composition].sort((a, b) => turn(a) - turn(b) || (b[basis] ?? 0) - (a[basis] ?? 0));
  const free = (s.report?.parameters?.specs ?? []).filter((p) => (p.key.startsWith(`stream.${st.id}.`) || (p.key.startsWith('feed.') && sheet.mainRoute?.streamKeys[0] === st.key)) && settable(s.report, p.key));
  return (
    <div className="p-4" data-testid="stream-panel" data-stream={st.key}>
      <PanelHead
        kind={
          <span className="flex flex-wrap items-center gap-1.5">
            {from ? <Tag to={unitRef(from)}>{from}</Tag> : 'Outside'}
            <ArrowRight size={13} aria-label="to" />
            {st.to ? <Tag to={unitRef(st.to)}>{st.to}</Tag> : 'Outside'}
          </span>
        }
        pin={`stream ${streamName(st)}`}
      />
      <h2 className={TITLE}>Stream {streamName(st)}</h2>
      <p className="text-[12.5px] text-ink-soft mt-0.5">
        {st.suppliedBy ? `Utility from ${st.suppliedBy}` : st.role === 'feed' ? 'Feed' : st.role === 'product' ? 'Leaves the plant' : st.role === 'unresolved' ? 'Unresolved' : 'Between units'}
        {st.phases.length > 0 && `, ${phaseOf(st)}`}
        {sheet.recycles.some((r) => r.closing.includes(st.key)) && ', closes a recycle'}
      </p>
      {st.unresolved && <p className="text-[13px] mt-2 text-signal-warn">{st.unresolved}</p>}
      <div className="mt-3">
        <Actions first={acts.first} more={acts.more} />
      </div>
      <div className="mt-3">
        {plain.length ? plain.map((v) => <ValueRow key={v.ref} v={v} />) : <p className="text-[13px] text-ink-soft">The record states no condition for this stream.</p>}
      </div>
      <div className="mt-3">
        <Section title={`Composition, ${basis === 'molFraction' ? 'by amount' : 'by mass'}`} count={parts.length}>
          {parts.length === 0 && <p className="text-[12.5px] text-ink-soft">The record states none.</p>}
          {apart && parts.length > 0 && (
            <p className="text-[12.5px] leading-[18px] text-ink-soft" data-testid="phases-apart">
              The file states the shares of each phase by itself and no phase’s flow, so each phase adds up to 100 % and the split between them is open.
            </p>
          )}
          {parts.map((c, i) => {
            const f = c[basis];
            const head = apart && c.phase && c.phase !== parts[i - 1]?.phase ? phaseWords([c.phase]) : null;
            return (
              <Fragment key={`${c.component}${c.phase}`}>
                {head && <h4 className="text-[12.5px] font-semibold pt-2 pb-0.5">In the {head}</h4>}
                <button
                  type="button"
                  className="of-row relative"
                  title={`Light every stream that reports ${c.component}`}
                  onClick={() => s.set({ walk: constituentWalk(sheet, c.component, ref) })}
                  data-testid="component-row"
                >
                  <span className="truncate">
                    {c.component}
                    {/* One phase is said once, under the stream's name. */}
                    {c.phase && st.phases.length > 1 && !apart && <span className="text-ink-soft"> {phaseWords([c.phase])}</span>}
                  </span>
                  <span className="font-num">{f === null ? '—' : `${num(f * 100, 3)} %`}</span>
                  {f !== null && <span className="absolute left-2 bottom-[1px] h-[2px] bg-ink/45 rounded" style={{ width: `calc((100% - 16px) * ${Math.min(1, f)})` }} aria-hidden />}
                </button>
              </Fragment>
            );
          })}
        </Section>
        {sheet.runnable && free.length > 0 && (
          <Section title="Inputs you can change" id="try-a-change" count={free.length} open={!!s.editing}>
            <SettableList keys={free.map((f) => f.key)} />
          </Section>
        )}
        <Findings sheet={sheet} at={st.findings} />
      </div>
    </div>
  );
}

/** The inputs a record has at a value no unit can have, said before any result that came of them. */
function Impossible({ sheet, unitId }: { sheet: FlowsheetSheet; unitId?: string }) {
  const list = sheet.findings.filter((f) => isImpossible(f) && (!unitId || f.unitIds.includes(unitId)));
  if (!list.length) return null;
  return (
    <div className="mt-3 rounded-lg border border-signal-error/50 p-3 text-[13px] leading-[19px]" role="note" data-testid="impossible-input">
      <h3 className="font-semibold flex items-center gap-1.5">
        <TriangleAlert size={14} className="text-signal-error shrink-0" aria-hidden /> {list.length === 1 ? 'An impossible input' : `${list.length} impossible inputs`}
      </h3>
      {list.map((f) => (
        <p key={f.message} className="mt-1 break-words">
          {f.message}
        </p>
      ))}
      <p className="mt-1 text-ink-soft">The solver answered it before this was checked, so the results of this run describe no real plant.</p>
    </div>
  );
}

function Findings({ sheet, at }: { sheet: FlowsheetSheet; at?: number[] }) {
  const list = (at ? at.map((i) => sheet.findings[i]) : sheet.findings).filter((f) => f && f.status !== 'pass' && !isImpossible(f));
  if (!list.length) return null;
  return (
    <Section title="What the format check found" count={list.length} open={!!at}>
      <ul className="space-y-2">
        {list.slice(0, 12).map((f, i) => (
          <li key={i} className="text-[12.5px] leading-[18px]">
            <span className="font-medium">{f.severity}: </span>
            {f.message}
            {!at && (f.unitIds.length > 0 || f.streamKeys.length > 0) && (
              <span className="ml-1 inline-flex gap-1 flex-wrap">
                {f.unitIds.slice(0, 3).map((u) => (
                  <Tag key={u} to={unitRef(u)} quiet>
                    {u}
                  </Tag>
                ))}
              </span>
            )}
          </li>
        ))}
        {list.length > 12 && <li className="text-[12.5px] text-ink-soft">{list.length - 12} more in the record’s own page.</li>}
      </ul>
    </Section>
  );
}

const installedOf = (u: SheetUnit) => (typeof u.costs.installed?.value === 'number' ? u.costs.installed.value : 0);

function UnitRows({ units }: { units: SheetUnit[] }) {
  const units_ = [...units].sort((a, b) => installedOf(b) - installedOf(a));
  const s = useSheet();
  const write = columnsOf(units.flatMap((u) => (u.costs.installed ? [u.costs.installed] : [])), s.units);
  return (
    <>
      {units_.map((u) => (
        <button
          key={u.id}
          type="button"
          className="of-row !grid-cols-[24px_minmax(0,1fr)_auto] items-center"
          onClick={() => s.goTo(unitRef(u.id))}
          onMouseEnter={() => s.set({ pointed: [unitRef(u.id)] })}
          onMouseLeave={() => s.set({ pointed: [] })}
          data-testid="unit-row"
        >
          <EquipmentMark symbol={u.symbol} size={18} />
          <span className="min-w-0 break-words">
            <span className="font-num">{u.id}</span> <span className="text-ink-soft">{u.type}</span>
          </span>
          {u.costs.installed && installedOf(u) > 0 ? <Reading v={u.costs.installed} as={write(u.costs.installed)} /> : <span className="text-ink-soft text-[12px]">no cost</span>}
        </button>
      ))}
    </>
  );
}

function AreaView({ id, sheet }: { id: string; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const a = sheet.areas.find((x) => x.id === id)!;
  const units = sheet.units.filter((u) => u.area === id);
  const costed = units.filter((u) => installedOf(u) > 0);
  const total = costed.reduce((n, u) => n + installedOf(u), 0);
  const plant = sheet.units.reduce((n, u) => n + installedOf(u), 0);
  return (
    <div className="p-4" data-testid="area-panel">
      <PanelHead kind="Area of the plant" pin={s.sel ? a.label : undefined} />
      <h2 className={TITLE}>{a.label}</h2>
      <p className="text-[13px] text-ink-soft mt-0.5">
        {plural(units.length, 'unit')}
        {a.leading.length > 0 && `, led by ${a.leading.map(midway).join(', ')}`}
      </p>
      <div className="mt-3">
        <Actions
          first={s.scope.area === id ? [] : [{ label: 'Open the area', keys: 'Enter', icon: <LogIn size={13} aria-hidden />, run: () => s.goScope({ area: id, grouped: s.scope.grouped }, { sel: null }) }]}
          more={[
            { label: 'Its neighbours', keys: 'N', run: () => s.set({ walk: neighbours(sheet, a.unitIds, `area:${id}`) }) },
            { label: 'Ask Postdoc about it', run: askAbout },
            { label: 'Copy a link to it', run: () => copyLink(`area:${id}`) },
          ]}
        />
      </div>
      {total > 0 && (
        <p className="mt-3 text-[13px] leading-[19px]">
          Its equipment costs <b className="font-semibold">{words(show(total, costed[0].costs.installed!.unit, s.units))}</b> installed, {num((total / plant) * 100, 3)} % of the units’ total.
        </p>
      )}
      <div className="mt-3">
        <Section title="Units" count={units.length}>
          <UnitRows units={units} />
        </Section>
        <p className="text-[12px] text-ink-soft border-t border-line pt-2">{a.basisWords}</p>
      </div>
    </div>
  );
}

function BundleView({ streams, sheet }: { streams: SheetStream[]; sheet: FlowsheetSheet }) {
  const closing = new Set(sheet.recycles.flatMap((r) => r.closing));
  const flow = (x: SheetStream) => (typeof x.values.find((v) => v.ref.endsWith(':massFlow'))?.value === 'number' ? (x.values.find((v) => v.ref.endsWith(':massFlow'))!.value as number) : 0);
  const returns = streams.filter((x) => closing.has(x.key)).length;
  const write = flowColumn(streams, useSheet((s) => s.units));
  return (
    <div className="p-4" data-testid="bundle-panel">
      <h2 className={TITLE}>{plural(streams.length, 'stream')} drawn as one</h2>
      <p className="text-[13px] text-ink-soft mt-0.5">
        {returns > 0 ? `${plural(returns, 'stream')} among them ${returns === 1 ? 'returns' : 'return'} material to an earlier unit. ` : ''}Choose one to read it.
      </p>
      <div className="mt-3">
        {[...streams].sort((a, b) => flow(b) - flow(a)).map((x) => (
          <StreamRow key={x.key} st={x} write={write} />
        ))}
      </div>
    </div>
  );
}

function RegionView({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const ids = s.region.map((r) => r.slice(5));
  const units = sheet.units.filter((u) => ids.includes(u.id));
  const ins = sheet.streams.filter((x) => x.to && ids.includes(x.to) && !(x.from && ids.includes(x.from)));
  const outs = sheet.streams.filter((x) => x.from && ids.includes(x.from) && !(x.to && ids.includes(x.to)));
  const write = flowColumn([...ins, ...outs], s.units);
  return (
    <div className="p-4" data-testid="region-panel">
      <PanelHead kind="Your own circle" pin={`these ${plural(units.length, 'unit')}`} />
      <h2 className={TITLE}>{plural(units.length, 'unit')} circled</h2>
      <p className="text-[13px] text-ink-soft mt-0.5">
        {plural(ins.length, 'stream')} in, {outs.length} out across the line around them.
      </p>
      <div className="mt-3">
        <Actions
          first={[
            { label: 'Neighbours', icon: <Crosshair size={13} aria-hidden />, run: () => s.set({ walk: neighbours(sheet, ids, s.region[0]) }) },
            { label: 'Ask Postdoc', run: askAbout },
          ]}
        />
      </div>
      <div className="mt-3">
        <Section title="Units" count={units.length}>
          <UnitRows units={units} />
        </Section>
        <Section title="Crossing in" count={ins.length}>
          {ins.map((x) => (
            <StreamRow key={x.key} st={x} write={write} />
          ))}
        </Section>
        <Section title="Crossing out" count={outs.length}>
          {outs.map((x) => (
            <StreamRow key={x.key} st={x} write={write} />
          ))}
        </Section>
      </div>
    </div>
  );
}

/** Nothing selected: the plant and what its run gave. */
function PlantView({ sheet }: { sheet: FlowsheetSheet }) {
  const s = useSheet();
  const route = routeWalk(sheet);
  const results = sheet.results.filter((v) => !v.again);
  const top = results.slice(0, 6);
  const rest = results.slice(6);
  // What the run was told of the plant as a whole, which no unit's panel can say.
  const whole = originsOn(sheet, s.report).get(WHOLE);
  const setAt = (key: string) => {
    const h = settable(s.report, key);
    return h && `${inputName(key, h.spec.label, sheet)} ${words(showValue({ value: h.value, unit: h.spec.unit, key, label: h.spec.label }, s.units))}`;
  };
  const costly = [...sheet.units].filter((u) => installedOf(u) > 0).sort((a, b) => installedOf(b) - installedOf(a)).slice(0, 5);
  return (
    <div className="p-4" data-testid="plant-panel">
      <h2 className={TITLE}>{sheet.runId ? 'What this run gave' : 'What this record holds'}</h2>
      <Impossible sheet={sheet} />
      <div className="mt-3">
        {top.map((v) => (
          <ValueRow key={v.ref} v={v} />
        ))}
        {!top.length && (
          <p className="text-[13px] text-ink-soft">
            {plural(sheet.units.length, 'unit')} and {plural(sheet.streams.length, 'stream')}. Select one to read it.
          </p>
        )}
      </div>
      <div className="mt-3">
        <Actions
          first={[
            ...(route ? [{ label: 'Feedstock to product', run: () => s.set({ walk: route }) }] : []),
            { label: 'Look outward', keys: 'W', icon: <ChevronsLeftRight size={13} aria-hidden />, run: () => void useScale.getState().open({ way: 'out' }) },
            { label: 'Copy a link', run: () => copyLink(null) },
          ]}
        />
      </div>
      <div className="mt-3">
        {rest.length > 0 && (
          <Section title="Other results" count={rest.length} open={false}>
            <ValueRows list={rest} />
          </Section>
        )}
        {costly.length > 0 && (
          <Section title="Costliest equipment">
            <UnitRows units={costly} />
          </Section>
        )}
        {sheet.recycles.length > 0 && (
          <Section title="Recycles" count={sheet.recycles.length} open={false}>
            {sheet.recycles.map((r) => (
              <button key={r.id} type="button" className="of-row" onClick={() => s.set({ walk: recycleWalk(sheet, unitRef(r.unitIds[0])) })}>
                <span className="truncate font-num text-[12.5px]">{r.unitIds.slice(0, 4).join(' → ')}{r.unitIds.length > 4 && ' …'}</span>
                <span className="text-ink-soft">{plural(r.unitIds.length, 'unit')}</span>
              </button>
            ))}
          </Section>
        )}
        <Findings sheet={sheet} />
        {whole && (
          <p className="text-[12px] leading-[17px] text-ink-soft border-t border-line pt-2" data-testid="plant-inputs">
            {whole.set.length > 0 && (
              <>
                Set for the plant as a whole: <span className="text-ink">{whole.set.map(setAt).filter(Boolean).join(', ')}</span>.{' '}
              </>
            )}
            {whole.set.length < whole.total && `${whole.set.length ? 'The other' : 'The'} ${plural(whole.total - whole.set.length, 'input')} that ${whole.total - whole.set.length === 1 ? 'belongs' : 'belong'} to no unit, finance and utilities, ${whole.total - whole.set.length === 1 ? 'is' : 'are'} the package’s own.`}
          </p>
        )}
      </div>
    </div>
  );
}
