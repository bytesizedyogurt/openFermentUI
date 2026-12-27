// The ladder from the map into a plant: where each view opens, what its address is, and how two views take each other's
// place. One push of a hand goes one level. A view opens from what it was asked for on, and closes back into it.
import { opened, Pressure, type Turn } from '@/lib/gesture';
import type { Deep } from '../pages/props';
import { at as pages, go } from '../pages/words';
import type { Job, PathwayStep, ReferenceSite } from '../sites';
import type { Preview } from './previews';
import { JOBS, type BesideModel } from './models';

/** The ground seen across the free map, in km. A card opens and closes at one pair, a board at the other. */
export const CARD = { opens: 2500, closes: 3500 };
export const BOARD = { opens: 120, closes: 180 };

const id = encodeURIComponent;
export const to = {
  ground: (site: string) => `#/site/${id(site)}/ground`,
  board: (site: string) => `#/site/${id(site)}/board`,
  step: (site: string, step: string) => `#/site/${id(site)}/step/${id(step)}`,
  model: (site: string, on: { job?: string; area?: string; lens?: 'process' | 'layout' } = {}) => {
    const q = [on.lens === 'layout' && 'lens=layout', on.job && `job=${id(on.job)}`, on.area && `area=${id(on.area)}`].filter(Boolean).join('&');
    return `#/site/${id(site)}/model${q ? `?${q}` : ''}`;
  },
  unit: (site: string, unit: string) => `#/site/${id(site)}/model/unit/${id(unit)}`,
  lanes: (a: string, b: string, job?: string) => `#/compare/${id(a)}/${id(b)}/boards${job ? `/${id(job)}` : ''}`,
};
export const addressOf = (site: string, d: Deep): string =>
  d.at === 'ground' ? to.ground(site) : d.at === 'board' ? to.board(site) : d.at === 'step' ? to.step(site, d.step) : d.unit ? to.unit(site, d.unit) : to.model(site, d);

// ── the way in and the way out ───────────────────────────────────────
/** The addresses a person came in by, the last on top. */
let came: string[] = [];
/** Whether the board was opened from the site's own panel. A page loaded at a board was opened from neither. */
let from: 'map' | 'site' = 'map';
export const openedFrom = () => from;
export const opensFrom = (what: 'map' | 'site') => (from = what);

/** The step of a site a closer view was opened from, if it was. */
export const cameByStep = (site: string): string | null => {
  const last = came[came.length - 1];
  const head = `#/site/${id(site)}/step/`;
  return last?.startsWith(head) ? decodeURIComponent(last.slice(head.length)) : null;
};
const here = () => window.location.hash || '#/';
/** One level in. */
export function into(hash: string) {
  came.push(here());
  go(hash);
}
/** One level out: back along the way in where it leads there, so the browser's own Back finds the same steps. */
export function out(hash: string) {
  const last = came.pop();
  if (last === hash) window.history.back();
  else {
    came = [];
    window.location.replace(hash);
  }
}
/** The same level, another thing: it takes this one's place in the way back. */
export const across = (hash: string) => window.location.replace(hash);
export const mapUnder = (site: string) => (from === 'site' ? pages.site(site) : pages.map);

// ── a hand ───────────────────────────────────────────────────────────
export interface Way {
  key: string;
  label: string;
  go: () => void;
}
/** How far a hand has pushed towards a view, shown on the chip that names it. */
export class Push {
  private pressure = new Pressure();
  constructor(private chip: (way: 1 | -1) => HTMLElement | null) {}
  add(way: 1 | -1, on: Way | null, ln: number, turn: Turn) {
    if (!on) return this.rest();
    const through = this.pressure.add(`${way}${on.key}`, ln, turn);
    this.chip(way)?.style.setProperty('--push', String(this.pressure.near));
    this.chip(way === 1 ? -1 : 1)?.style.setProperty('--push', '0');
    if (!through) return;
    this.rest();
    opened();
    on.go();
  }
  rest() {
    this.pressure.clear();
    this.chip(1)?.style.setProperty('--push', '0');
    this.chip(-1)?.style.setProperty('--push', '0');
  }
}

// ── the two lanes ────────────────────────────────────────────────────
type Unit = NonNullable<Preview['sheet']>['units'][number];
export interface Cell {
  jobs: Job[];
  units: Unit[];
}
/** What a unit is told by before the pumps, mixers and exchangers round it. */
const PLAIN = new Set(['pump', 'mixer', 'splitter', 'exchanger', 'heater', 'condenser', 'tank', 'agitated-tank', 'conveyor', 'unknown', 'separator']);
export const telling = (units: Unit[]): Unit[] => [...units].sort((a, b) => Number(PLAIN.has(a.symbol)) - Number(PLAIN.has(b.symbol)));

export const jobsUnder = (model: BesideModel, step: PathwayStep): Job[] => model.under?.[step.id] ?? [step.does];
export const unitsFor = (preview: Preview, jobs: Job[]): Unit[] => telling((preview.sheet?.units ?? []).filter((u) => jobs.includes(preview.jobs[u.id])));
/** What most of an area's units do. */
export function jobOfArea(preview: Preview, area: { unitIds: string[] }): Job {
  const n = new Map<Job, number>();
  for (const u of area.unitIds) n.set(preview.jobs[u], (n.get(preview.jobs[u]) ?? 0) + 1);
  return [...n].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
/** Under each published step, the model's units that do its job; and the jobs the model has that no step was published for. */
export function cellsOf(site: ReferenceSite, model: BesideModel, preview: Preview): { under: Map<string, Cell>; rest: (Cell & { job: Job })[] } {
  const under = new Map<string, Cell>();
  const taken = new Set<Job>();
  for (const s of site.pathway) {
    if (s.role === 'aside') continue;
    const jobs = jobsUnder(model, s);
    jobs.forEach((j) => taken.add(j));
    under.set(s.id, { jobs, units: unitsFor(preview, jobs) });
  }
  const rest = JOBS.filter((j) => !taken.has(j)).map((job) => ({ job, jobs: [job], units: unitsFor(preview, [job]) }));
  return { under, rest: rest.filter((c) => c.units.length > 0) };
}
