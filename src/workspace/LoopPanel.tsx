// A heating or cooling loop: who supplies the agent, what it carries, who draws on it and by how much, and what the
// file leaves open. The service reads all of it from the duties the file writes; this panel sets it out.
import { ArrowRight, Check, RefreshCw, TriangleAlert } from 'lucide-react';
import { unitRef, type FlowsheetSheet, type LoopUser, type SheetUnit, type UtilityLoop } from '@/lib/sheet';
import { cx } from '@/components/ui';
import { Actions, Section, ShareBar, Tag, ValueRow, askAbout } from './bits';
import { inUnits, plural, recorded, sentences, share as percent } from './format';
import { PanelHead, TITLE } from './Head';
import { heat } from './loopLens';
import { piped } from './loopPlan';
import { useSheet } from './state';

/** Opens a loop's own drawing. A unit selected stays selected when it is based on the loop. */
export const openLoop = (loop: UtilityLoop, sel?: string | null) => {
  const s = useSheet.getState();
  const on = [loop.supplier, ...loop.users.map((u) => u.unitId)].some((id) => id && s.sel === unitRef(id));
  s.goScope({ area: null, grouped: s.scope.grouped, loop: loop.id }, { sel: sel ?? (on ? s.sel : null), frame: 'fit' });
};

export function LoopPanel({ loop, sheet }: { loop: UtilityLoop; sheet: FlowsheetSheet }) {
  const s = useSheet();
  const open = s.scope.loop === loop.id;
  const counted = loop.users.filter(piped);
  const apart = [
    { title: 'Saved by heat integration', users: loop.users.filter((u) => u.saves) },
    { title: 'Outside the total', users: loop.users.filter((u) => !u.counted && !u.saves) },
  ].filter((x) => x.users.length);
  // The first two sentences say what the loop does; what the file shows for its temperatures and flow waits below.
  const units = useSheet((x) => x.units);
  const said = sentences(inUnits(loop.words, units));
  const facts = [loop.load, loop.flow, loop.supply, loop.return].filter((v) => v !== null);
  return (
    <div className="p-4" data-testid="loop-panel" data-loop={loop.id}>
      <PanelHead kind={loop.kind === 'cooling' ? 'Cooling utility' : 'Heating utility'} pin={s.sel?.startsWith('loop:') ? loop.label.toLowerCase() : undefined} />
      <h2 className={TITLE}>{loop.label}</h2>
      <p className="mt-2 text-[13.5px] leading-[20px]">{said.slice(0, 2).join(' ')}</p>
      <div className="mt-3">
        <Actions first={[...(open ? [] : [{ label: 'Open the loop', icon: <RefreshCw size={13} aria-hidden />, run: () => openLoop(loop) }]), { label: 'Ask Postdoc', run: askAbout }]} />
      </div>
      <div className="mt-3">
        {facts.map((v) => (
          <ValueRow key={v.ref} v={v} />
        ))}
      </div>
      <div className="mt-3">
        <Section title="Supplied by">
          <div className="flex flex-wrap items-baseline gap-2 text-[13px] leading-[19px]">
            {loop.supplier && <Tag to={unitRef(loop.supplier)}>{loop.supplier}</Tag>}
            <span className="text-ink-soft">{sheet.units.find((u) => u.id === loop.supplier)?.type}</span>
          </div>
          <p className={cx('flex gap-1.5 text-[12.5px] leading-[18px]', loop.supplier && 'mt-1.5')}>
            {loop.closes ? <Check size={14} className="text-accent shrink-0 mt-[2px]" aria-label="Adds up" /> : <TriangleAlert size={14} className="text-signal-warn shrink-0 mt-[2px]" aria-label="Left open" />}
            {loop.supplierWords}
          </p>
        </Section>
        {said.length > 2 && (
          <Section title="How its temperatures and flow agree" open={false}>
            <p className="text-[12.5px] leading-[18px] break-words">{said.slice(2).join(' ')}</p>
          </Section>
        )}
        {counted.length > 0 && (
          <Section title="Drawn on by" count={counted.length}>
            {counted.map((u) => (
              <UserRow key={u.unitId} user={u} loop={loop} sheet={sheet} />
            ))}
          </Section>
        )}
        {apart.map(({ title, users }) => (
          <Section key={title} title={title} count={users.length}>
            {users.map((u) => (
              <div key={u.unitId}>
                <UserRow user={u} loop={loop} sheet={sheet} />
                {u.words && <p className="text-[12.5px] leading-[18px] text-ink-soft">{inUnits(u.words, units)}</p>}
              </div>
            ))}
          </Section>
        ))}
        {loop.limits.length > 0 && (
          <Section title="What the file leaves open" count={loop.limits.length}>
            <ul className="space-y-1.5 text-[12.5px] leading-[18px]">
              {loop.limits.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}

/** One unit on the loop: its duty, its part of the load as a figure and as a line under the row. */
function UserRow({ user, loop, sheet }: { user: LoopUser; loop: UtilityLoop; sheet: FlowsheetSheet }) {
  const goTo = useSheet((s) => s.goTo);
  const set = useSheet((s) => s.set);
  const units = useSheet((s) => s.units);
  const ref = unitRef(user.unitId);
  const point = (on: boolean) => () => set({ pointed: on ? [ref] : [] });
  return (
    <button
      type="button"
      className="of-row relative !grid-cols-[minmax(0,1fr)_auto_44px] !pb-[8px]"
      onClick={() => goTo(ref)}
      onMouseEnter={point(true)}
      onMouseLeave={point(false)}
      onFocus={point(true)}
      onBlur={point(false)}
      title={user.words ? inUnits(user.words, units) : undefined}
      data-testid="loop-user"
      data-unit={user.unitId}
    >
      <span className="min-w-0 break-words">
        <span className="font-num">{user.unitId}</span> <span className="text-ink-soft">{sheet.units.find((u) => u.id === user.unitId)?.type}</span>
      </span>
      <span className="font-num whitespace-nowrap" title={recorded(user.duty)}>
        {heat(user.duty, loop, units)}
      </span>
      <span className="font-num text-right text-ink-soft">{user.share === null ? '' : percent(user.share)}</span>
      {user.share !== null && <span className="absolute left-2 bottom-[2px] h-[3px] rounded-sm bg-violet/70" style={{ width: `calc((100% - 16px) * ${Math.min(1, user.share)})` }} aria-hidden />}
    </button>
  );
}

/** The loops a unit is based on: its part of each one's load, or the loops it supplies. */
export function LoopLines({ u, sheet }: { u: SheetUnit; sheet: FlowsheetSheet }) {
  const here = useSheet((s) => s.scope.loop);
  const units = useSheet((s) => s.units);
  const on = sheet.loops.flatMap((loop) => {
    const user = loop.users.find((x) => x.unitId === u.id);
    return user || loop.supplier === u.id ? [{ loop, user }] : [];
  });
  if (!on.length) return null;
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3" data-testid="loop-lines">
      {on.map(({ loop, user }) => (
        <div key={loop.id}>
          <div className="flex items-baseline justify-between gap-3 text-[13px] leading-[19px]">
            <span>
              <span className="font-semibold">{loop.label}</span>
              {user?.saves ? `: saves ${heat(user.duty, loop, units)} of its load` : user?.share != null ? `: ${percent(user.share)} of its load` : user?.counted ? ': takes some of its load off' : user ? ': outside its total' : `: ${u.id} supplies it to ${plural(loop.users.length, 'unit')}`}
            </span>
            {here !== loop.id && (
              <button type="button" className="shrink-0 inline-flex items-center gap-1 min-h-[24px] text-[12.5px] text-violet hover:underline underline-offset-2" onClick={() => openLoop(loop, unitRef(u.id))} aria-label={`Open the ${loop.label.toLowerCase()}`} data-testid="open-loop">
                Open <ArrowRight size={13} aria-hidden />
              </button>
            )}
          </div>
          {user?.share != null && loop.load && (
            <div className="mt-1.5">
              <ShareBar share={user.share} part={user.duty} whole={loop.load} of={`the load of the ${loop.label.toLowerCase()}`} said={`${heat(user.duty, loop, units)} of ${heat(loop.load, loop, units)}`} />
            </div>
          )}
          {user && (!user.counted || user.saves) && user.words && <p className="text-[12.5px] leading-[18px] text-ink-soft">{inUnits(user.words, units)}</p>}
        </div>
      ))}
    </div>
  );
}
