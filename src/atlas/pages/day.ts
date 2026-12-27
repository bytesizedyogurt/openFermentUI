// The day a person looks at a case from. It stands in every page of the map until they come back to today, it survives a
// reload, and an address can carry it: `?asof=2025-06-30`.
import { create } from 'zustand';

const KEPT = 'openferment-map-day';
const NAMED = /[?&]asof=(\d{4}-\d{2}-\d{2})\b/;
export const isDay = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) === s;
const named = (): string | null => {
  const day = typeof window === 'undefined' ? null : (NAMED.exec(window.location.hash)?.[1] ?? null);
  return isDay(day) ? day : null;
};
const kept = (): string | null => {
  try {
    const day = sessionStorage.getItem(KEPT);
    return isDay(day) ? day : null;
  } catch {
    return null;
  }
};
/** `open` while the control stands at the head of the page. */
export const useDay = create<{ day: string | null; open: boolean }>(() => ({ day: named() ?? kept(), open: false }));
const keep = (day: string | null) => {
  useDay.setState({ day });
  try {
    if (day) sessionStorage.setItem(KEPT, day);
    else sessionStorage.removeItem(KEPT);
  } catch {
    /* a reload then opens on today */
  }
};
/** Look from another day, or from today. An address that names a day is told, so a reload keeps the last word. */
export function setDay(day: string | null) {
  keep(day);
  const { hash, pathname, search } = window.location;
  if (!NAMED.test(hash)) return;
  const [path, query = ''] = hash.split('?');
  const rest = query.split('&').filter((q) => q && !q.startsWith('asof='));
  if (day) rest.push(`asof=${day}`);
  window.history.replaceState(window.history.state, '', `${pathname}${search}${path}${rest.length ? `?${rest.join('&')}` : ''}`);
}
/** The address of this page as it stands on the day. */
export function addressOn(day: string): string {
  const { href } = window.location;
  const [base, hash = '/'] = href.split('#');
  const [path, query = ''] = hash.split('?');
  return `${base}#${path}?${[...query.split('&').filter((q) => q && !q.startsWith('asof=')), `asof=${day}`].join('&')}`;
}
if (typeof window !== 'undefined')
  window.addEventListener('hashchange', () => {
    const day = named();
    if (day && day !== useDay.getState().day) keep(day);
  });
