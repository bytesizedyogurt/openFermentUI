// The drawing in words, for a person who moves over it by keyboard and hears where they have come to.
import { loopOf, parseRef, streamName, type FlowsheetSheet } from '@/lib/sheet';
import { plural, showValue, words, type Units } from './format';
import type { Badge, LensView } from './lens';
import type { Plan } from './plan';

const aloud = (b: Badge) => b.say ?? [b.mark, b.text].filter(Boolean).join(' ');

export function sayRef(ref: string, sheet: FlowsheetSheet, plan: Plan, view: LensView, units: Units): string {
  const p = parseRef(ref);
  const area = (id: string | null | undefined) => sheet.areas.find((a) => a.id === id)?.label;
  if (p?.kind === 'unit') {
    const u = sheet.units.find((x) => x.id === p.id);
    if (!u) return '';
    const b = view.unit(u);
    const [i, o] = [sheet.streams.filter((x) => x.to === u.id).length, sheet.streams.filter((x) => x.from === u.id).length];
    return `${[u.id, u.type, area(u.area)].filter(Boolean).join(', ')}. ${plural(i, 'stream')} in, ${o} out.${b ? ` ${view.reads ?? view.title}: ${aloud(b)}.` : ''}`;
  }
  if (p?.kind === 'area') {
    const a = sheet.areas.find((x) => x.id === p.id);
    const b = a && view.area(a);
    return a ? `${a.label}, ${plural(a.unitIds.length, 'unit')}.${b ? ` ${view.title}: ${aloud(b)}.` : ''} Enter opens it.` : '';
  }
  if (p?.kind === 'loop') {
    const l = loopOf(sheet, p.id);
    const v = l && [l.load, l.flow, l.supply, l.return, ...l.users.map((u) => u.flow)].find((x) => x?.ref === ref);
    return l ? (v ? `${l.label}. ${v.label}: ${words(showValue(v, units))}.` : l.words) : '';
  }
  const streams = p?.kind === 'stream' ? sheet.streams.filter((y) => y.key === p.id) : (plan.pipes.find((x) => x.id === ref)?.streams ?? []);
  if (!streams.length) return '';
  const v = view.pipe(streams, { returns: false, main: false }).label;
  const read = v && view.lens !== 'process' ? ` ${view.title}: ${v}.` : '';
  if (streams.length > 1) return `${plural(streams.length, 'stream')} drawn as one: ${streams.slice(0, 4).map(streamName).join(', ')}${streams.length > 4 ? ` and ${streams.length - 4} more` : ''}.${read}`;
  const [x] = streams;
  return `Stream ${streamName(x)}, from ${x.from ?? x.suppliedBy ?? 'outside'} to ${x.to ?? 'outside'}.${read}`;
}
