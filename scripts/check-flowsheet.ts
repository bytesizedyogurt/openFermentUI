/**
 * The flowsheet's regression: the five repairs and the two weak frames of the repair brief, each held in a real
 * Chromium on a real service with a real BioSTEAM worker, a real PostgreSQL and the production build in dist/. It runs
 * with no model key and asks none of Postdoc.
 *
 * Every number it expects is read from the records and their units at run time: the exchanger is the user of the
 * cooling water loop whose outlet temperature a person may set, the columns are the units with a tray spacing among
 * their parameters, and the fermentor is found along the streams. The only answers are the service's own. A case may
 * delay, reorder or drop the delivery of one (`page.route`), and that is all it does to them.
 *
 *   spacing       an impossible tray spacing is refused before anything solves, and the real ones add up
 *   late-zoom     an answer that comes late opens, says and changes nothing over a newer selection
 *   loop-places   the equipment and branches of a utility loop keep their places on both sides of a comparison
 *   reopen        a kept result opens again on its own loop, lens, selection, trace and camera
 *   lost-reply    a run whose answer was lost is found again, once, for the draft that asked for it
 *   readable      the fitted loop's chosen words are tall enough to read at 1280x800
 *   probe-framed  both ends of a probe and the way between stand whole in the free canvas, and a hand-set view stays
 *   compare-framed  a fitted loop stays fitted as a comparison opens alongside it, whenever that comes, and a hand-set view
 *   stays
 *   focus         closing a thing gives the keyboard back, to a place a person can see
 *   keys          a key, a press or a slide does one thing, on the thing it was meant for, and Escape takes one back
 *   lists         a run has one name everywhere, and a comparison is kept in one press and opened from its page
 *   trace-first   a panel says its answer first, and the figures of a list stand in one unit with their points in line
 *   first-run     from the map with no name to the plant's sheet: the name is asked as the first thing is kept, and that goes on
 *   names         what is kept from the workspace asks for a name in one dialog: Cancel loses nothing, and a name goes on with it
 *   scales        a view names its run, says its sizes first, and leaves room for its words; one press goes one step
 *   zoom          the point under a hand stays there, one gesture opens one view, and in and out come back to the same place
 *   map-passage   out past the fence to the project's point on the map, and in at that point to the sheet as it was left
 *   evidence-said a finding alongside a drawing names the input its runs tried, their values, and where the open run stands
 *   by-hand       the named buttons of the sheet, a held card, the scale and a draft, each pressed with the pointer
 *
 *   pnpm build && pnpm check:flowsheet          a service, a database and a data directory of its own, removed after
 *   pnpm check:flowsheet --origin <url>         a service that is already up; it makes a project of its own there
 *   pnpm check:flowsheet --project <id>         a project a former run made, so its solves answer from the store
 *   pnpm check:flowsheet --only spacing,focus   the cases named
 *   pnpm check:flowsheet --shots <folder>       an image a step, at two device pixels to the CSS pixel
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Locator, type Page, type Request } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const CORE = join(ROOT, 'core');
const DIST = join(ROOT, 'dist');
/** The service binds loopback only (CLAUDE.md; guard.py). */
const HOST = '127.0.0.1';
/** The server the check makes its database on: the tests' (core/tests/conftest.py). */
const SERVER = process.env.OPENFERMENT_TEST_DATABASE_URL?.trim() || 'postgresql://openferment:openferment@127.0.0.1:5432/openferment_test';
/** Chromium's own noise, which says nothing about the app, known by its words or by the address it names. */
const IGNORE = [/Download the React DevTools/i, /favicon/i];

/** The plant the flowsheet opens on, and the utility loop the brief reads. */
const PLANT = 'cellulosic_ethanol_v0';
const LOOP = 'cooling_water';
/** Who signs what this check makes, and who signs what the service has to refuse, so the two tell themselves apart. */
const BY = 'Flowsheet Check';
const REFUSED_BY = 'Flowsheet Check, refusals';
/** One stamp for every scenario made through the API: the same ask is the same scenario, so a second run finds it solved. */
const STAMP = '2026-12-25T00:00:00.000Z';
/** The tray spacing the brief sets alongside the package's own, in the unit the column counts it in. */
const SPACING = 500;

const WIDE = { width: 1440, height: 900 };
const SMALL = { width: 1280, height: 800 };

/** Units, written out: a kelvin and a degree Celsius share their size, a kilojoule an hour is 1/3,600,000 of a megawatt. */
const ZERO_C = 273.15;
const KJ_HR_IN_A_MW = 3_600_000;
const MM_IN_A_M = 1000;
/** The foot is 0.3048 m by definition, and the inch 25.4 mm. */
const M_IN_A_FT = 0.3048;
const MM_IN_AN_IN = 25.4;
/** The factor BioSTEAM 2.54.0 writes a column's height with (units/distillation.py: `* 3.28`). */
const FT_IN_A_M_BIOSTEAM = 3.28;

/**
 * The wall BioSTEAM 2.54.0 gives a tower at these pressures, in inches: stiff enough for its diameter, 1/32 in a foot and
 * 1/8 in, then up to a plate that is made, by 1/16 in below 1/2 in and by 1/8 in from there
 * (units/design_tools/column_design.py: minimum_thickness_from_diameter, compute_tower_wall_thickness).
 */
const plateFor = (feet: number) => {
  const needed = feet / 32 + 1 / 8;
  const step = needed < 1 / 2 ? 1 / 16 : 1 / 8;
  return { needed, plate: Math.ceil(needed / step - 1e-9) * step };
};

/** What each measure is held to. */
const LEAST_PX = 12;
const DRIFT_PX = 1;
const HEIGHT_FT = 0.001;
const SUM_KJ_HR = 0.001;
/** How long a draft may take to find its own run, and how long a first solve may take on a cold worker. */
const FINDS_ITSELF_MS = 20_000;
const SOLVE_MS = 240_000;
/** How long [lost-reply] holds a slow answer back. */
const HELD_MS = 5000;

// ── what the service answers, as far as it is read here ──────────────

interface Value {
  ref: string;
  label: string;
  value: number | string | boolean | null;
  unit: string;
  settable?: string | null;
}
interface Unit {
  id: string;
  symbol: string;
  area: string | null;
  values: Value[];
  duty: Value | null;
}
interface Stream {
  key: string;
  from: string | null;
  to: string | null;
  values: Value[];
  suppliedBy?: string | null;
  density?: string | null;
}
interface Loop {
  id: string;
  label: string;
  supplier: string | null;
  users: { unitId: string; duty: Value; counted: boolean; saves: boolean; returns?: boolean }[];
  load: Value;
  return: Value | null;
}
interface Sheet {
  recordId: string;
  runId: string | null;
  configuration: string | null;
  units: Unit[];
  streams: Stream[];
  loops: Loop[];
}
interface Spec {
  key: string;
  label: string;
  unit: string;
}
interface Run {
  id: string;
  scenarioId: string | null;
  status: string;
  inputs: { name: string; quantity: { value: unknown } }[];
  by: string;
  at: string;
  sff: { recordId: string } | null;
}
interface Report {
  run: Run;
  parameters: { specs: Spec[]; values: { key: string; value: number }[] } | null;
}
interface Length {
  metres: number;
  value: number;
  unit: string;
}
interface Shell {
  key: string;
  length: Length;
  wall: Length | null;
  spacing: Length | null;
  weir: Length | null;
  above: Length | null;
  below: Length | null;
}
interface Ladder {
  stops: { id: string; view: string; data: { bodies?: Shell[] } }[];
}
interface Influence {
  steps: { kind: string; words: string; runs: { runId: string; setTo: { value: unknown } }[] }[];
}
interface Pin {
  id: string;
  title: string;
  refs: string[];
  flowsheetId: string;
  trace: string | null;
  by: string;
  [more: string]: unknown;
}

// ── the command line ─────────────────────────────────────────────────

const { values: ASKED } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { origin: { type: 'string' }, project: { type: 'string' }, only: { type: 'string' }, shots: { type: 'string' } },
});
const SHOTS = ASKED.shots ? resolve(ASKED.shots) : null;
let ORIGIN = (ASKED.origin ?? '').replace(/\/+$/, '');
let browser: Browser;

// ── asking the service ───────────────────────────────────────────────

interface Answer<T> {
  status: number;
  body: T;
  /** A refusal's own words. */
  words: string;
}

async function api<T>(project: string | null, path: string, ask: { method?: string; body?: unknown; form?: FormData } = {}): Promise<Answer<T>> {
  const headers: Record<string, string> = project ? { 'X-OpenFerment-Project': project } : {};
  if (ask.body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${ORIGIN}${path}`, { method: ask.method ?? (ask.body === undefined && !ask.form ? 'GET' : 'POST'), headers, body: ask.form ?? (ask.body === undefined ? undefined : JSON.stringify(ask.body)) });
  const text = await r.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* an answer in words only */
  }
  const detail = body && typeof body === 'object' ? (body as { detail?: unknown }).detail : undefined;
  return { status: r.status, body: body as T, words: typeof detail === 'string' ? detail : JSON.stringify(detail ?? text.slice(0, 300)) };
}

async function got<T>(project: string | null, path: string): Promise<T> {
  const a = await api<T>(project, path);
  if (a.status !== 200) throw new Error(`GET ${path} answered ${a.status}: ${a.words}`);
  return a.body;
}

interface Said {
  id: number;
  type: string;
  at: number;
  data: Record<string, unknown>;
}

/** The project's event stream, kept open for the whole check: the only place that says when the solver was called. */
class Wire {
  readonly said: Said[] = [];
  opened = false;
  /** How often it ended after it had opened. A silence counts as one while this stays what it was. */
  breaks = 0;
  private readonly stop = new AbortController();
  private last = 0;

  constructor(private readonly project: string) {
    WIRES.add(this);
    void this.listen();
  }

  private async listen(): Promise<void> {
    while (!this.stop.signal.aborted) {
      try {
        const r = await fetch(`${ORIGIN}/api/events?project=${encodeURIComponent(this.project)}${this.last ? `&after=${this.last}` : ''}`, { signal: this.stop.signal });
        if (!r.ok || !/^text\/event-stream/.test(r.headers.get('content-type') ?? '')) throw new Error(`it answered ${r.status}`);
        const reader = r.body!.getReader();
        const text = new TextDecoder();
        this.opened = true;
        for (let held = ''; ; ) {
          const { done, value } = await reader.read();
          if (done) break;
          held += text.decode(value, { stream: true });
          const parts = held.split('\n\n');
          held = parts.pop()!;
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            const e = JSON.parse(line.slice(6)) as { id: number; type: string; data: Record<string, unknown> };
            this.last = e.id;
            this.said.push({ id: e.id, type: e.type, at: Date.now(), data: e.data });
          }
        }
      } catch {
        /* opened again below, from the last event heard */
      }
      if (this.stop.signal.aborted) return;
      if (this.opened) this.breaks += 1;
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  of(type: string, field: string, value: string): Said[] {
    return this.said.filter((e) => e.type === type && e.data[field] === value);
  }

  close(): void {
    this.stop.abort();
  }
}
/** Every stream opened, so that the ending closes each: a service told to stop waits for the last one to go. */
const WIRES = new Set<Wire>();

/** Asks again until the answer is yes, for as long as is given; the last answer either way. */
async function until(yes: () => boolean | Promise<boolean>, ms: number, every = 25): Promise<boolean> {
  for (const end = Date.now() + ms; ; ) {
    if (await yes()) return true;
    if (Date.now() >= end) return false;
    await new Promise((r) => setTimeout(r, every));
  }
}

// ── one case and what it holds ───────────────────────────────────────

/** An error in one line; Playwright's own names what it was waiting for on the line after its call log's heading. */
const one = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n').filter((l) => l.trim() && !/^Call log:/.test(l)).slice(0, 2).join(' ').replace(/\s+/g, ' ').slice(0, 300);
const short = (s: string, n = 240) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const squeeze = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

type Kept = Awaited<ReturnType<BrowserContext['storageState']>>;

/** One page in its own browser: nothing carries over from another but what is handed to it. */
interface View {
  page: Page;
  ctx: BrowserContext;
  t: (id: string) => Locator;
  /** Errors that nobody expected. */
  trouble: string[];
  /** The console's own line about an answer this check refused, or cut, on purpose. */
  allow: (text: RegExp, url: RegExp) => void;
}

class Case {
  readonly lines: string[] = [];
  readonly failed: string[] = [];
  readonly told: string[] = [];
  count = 0;
  private shot = 0;

  constructor(readonly name: string) {}

  /** One thing the case holds, with what was measured. */
  hold(ok: boolean, what: string, seen: string): boolean {
    this.count += 1;
    this.lines.push(`  ${ok ? 'ok  ' : 'FAIL'}  ${what}: ${seen}`);
    if (!ok) this.failed.push(`${what}: ${seen}`);
    return ok;
  }
  note(words: string): void {
    this.lines.push(`  note  ${words}`);
  }
  /** What a passing case says on its own line. */
  tell(words: string): void {
    this.told.push(words);
  }

  /** A part of the case with its own browsers, closed when it ends; what stops it is a failure, and so is one that held nothing. The case goes on. */
  async scene(what: string, run: (look: (size?: { width: number; height: number }, state?: Kept) => Promise<View>) => Promise<void>): Promise<void> {
    const views: View[] = [];
    const before = this.count;
    try {
      await run(async (size = WIDE, state) => {
        const v = await openBrowser(size, state);
        views.push(v);
        return v;
      });
      if (this.count === before) this.hold(false, what, 'it ended with nothing held');
    } catch (e) {
      this.hold(false, what, `it stopped: ${one(e)}`);
      for (const v of views) await this.picture(v, `stopped ${what}`);
    }
    const trouble = [...new Set(views.flatMap((v) => v.trouble))];
    if (trouble.length) this.hold(false, `${what}, the page's own errors`, short(trouble.join(' | '), 400));
    for (const v of views) {
      // An answer still held when a scene breaks off ends with its page, and says nothing more.
      await v.page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
      await v.ctx.close().catch(() => undefined);
    }
  }

  async picture(v: View, step: string): Promise<void> {
    if (!SHOTS) return;
    this.shot += 1;
    const name = `${this.name}-${String(this.shot).padStart(2, '0')}-${step.replace(/[^\w]+/g, '-').slice(0, 60)}.png`;
    await v.page.screenshot({ path: join(SHOTS, name) }).catch(() => undefined);
  }
}

/**
 * Whether this browser's own store has a reviewer name, read on a page of the service's. The app makes that store when it
 * first needs it, which on a busy machine is after this has asked; an empty database left here would then keep it from
 * ever being made, so one that opening makes is undone.
 */
function holdsName(name: string): Promise<boolean> {
  return new Promise((done) => {
    const open = indexedDB.open('openferment');
    open.onupgradeneeded = () => open.transaction!.abort();
    open.onerror = () => done(false);
    open.onsuccess = () => {
      const db = open.result;
      const answer = (yes: boolean) => {
        db.close();
        done(yes);
      };
      if (!db.objectStoreNames.contains('durable')) return answer(false);
      const read = db.transaction('durable').objectStore('durable').get('snapshot');
      read.onerror = () => answer(false);
      read.onsuccess = () => answer(JSON.stringify(read.result ?? null).includes(name));
    };
  });
}

async function openBrowser(size: { width: number; height: number }, state?: Kept, tries = 5): Promise<View> {
  // A person who asked their system for less motion sees every camera move land at once, so no measure waits on a glide.
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: 'reduce', storageState: state });
  // tsx names the functions it compiles; the page has no such helper.
  await ctx.addInitScript({ content: 'globalThis.__name ??= (f) => f;' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  if (state) {
    // Playwright 1.62.1 closes the page it writes a handed-over database from before the write is committed, so on a busy
    // machine a browser may come up without it (2 of 330 here). It is read back, and such a browser is made again.
    await page.goto(`${ORIGIN}/api/health`);
    if (!(await page.evaluate(holdsName, BY))) {
      await ctx.close();
      if (tries > 1) return openBrowser(size, state, tries - 1);
      throw new Error('the browser did not take over the reviewer name it was handed');
    }
  }
  const trouble: string[] = [];
  const allowed: { text: RegExp; url: RegExp }[] = [];
  page.on('pageerror', (e) => trouble.push(`uncaught: ${e.message}`));
  page.on('console', (m) => {
    const url = m.location().url;
    if (m.type() !== 'error' || IGNORE.some((re) => re.test(m.text()) || re.test(url))) return;
    if (!allowed.some((a) => a.text.test(m.text()) && a.url.test(url))) trouble.push(`console: ${short(m.text(), 160)}${url.startsWith(ORIGIN) ? ` (${url.slice(ORIGIN.length)})` : ''}`);
  });
  return { page, ctx, t: (id) => page.getByTestId(id), trouble, allow: (text, url) => void allowed.push({ text, url }) };
}

const CUT = /net::ERR_(CONNECTION_RESET|FAILED)/;
const UNPROCESSABLE = /status of 422/;

// ── what the page shows, read in the page ────────────────────────────

/** Where a person stands: what the breadcrumb, the panel, the drawing and the stage over it name. */
interface Place {
  crumb: string;
  panel: string;
  /** The unit inside the selection's brackets. */
  drawn: string | null;
  scope: string | null;
  lens: string | null;
  run: string;
  camera: { x: number; y: number; k: number } | null;
  value: string;
  /** The title of the scale stage while it is up. */
  stage: string | null;
  /** Anything that says it is loading, and anything that says it went wrong. */
  loading: string[];
  problem: string[];
}

function readPlace(): Place {
  const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  /** As it is seen: a button's words are apart from the sentence before them. */
  const read = (e: Element | null | undefined) => ((e as HTMLElement | null | undefined)?.innerText ?? '').replace(/\s+/g, ' ').trim();
  const q = (s: string) => document.querySelector(s);
  const middle = (r: DOMRect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  const canvas = q('[data-testid=sheet-canvas]');
  const chosen = canvas?.querySelector('.of-brackets rect')?.getBoundingClientRect();
  let drawn: string | null = null;
  if (chosen)
    for (const g of canvas!.querySelectorAll<SVGGElement>('[data-testid=sheet-unit]')) {
      const body = g.querySelector(':scope > rect[fill=transparent]')?.getBoundingClientRect();
      if (!body) continue;
      const m = middle(body);
      if (m.x > chosen.left && m.x < chosen.right && m.y > chosen.top && m.y < chosen.bottom) drawn = g.dataset.unit ?? null;
    }
  const names = ['trace-panel', 'probe-panel', 'compare-panel', 'draft-review', 'draft-start', 'unit-panel', 'stream-panel', 'loop-panel', 'area-panel', 'plant-panel'];
  const panel = names.map((id) => q(`#sheet-panel [data-testid=${id}]`)).find((e) => e) as HTMLElement | undefined;
  const of = panel ? (panel.dataset.unit ?? panel.dataset.stream ?? panel.dataset.loop ?? '') : '';
  const camera = /translate\(([-\d.e]+)[ ,]+([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(canvas?.querySelector('svg > g')?.getAttribute('transform') ?? '');
  const seen = (e: Element) => (e as HTMLElement).checkVisibility?.() ?? true;
  return {
    crumb: text(q('[data-testid=crumbs] [aria-current=location]')),
    panel: panel ? `${panel.dataset.testid!.replace('-panel', '')}${of ? ` ${of}` : panel.dataset.testid === 'trace-panel' ? ` ${text(panel.querySelector('h2'))}` : ''}` : '',
    drawn,
    scope: canvas?.getAttribute('data-scope') ?? null,
    lens: (q('[data-testid^=lens-][aria-checked=true]') as HTMLElement | null)?.dataset.testid?.slice('lens-'.length) ?? null,
    run: text(q('[data-testid=run-line]')),
    camera: camera && { x: +camera[1], y: +camera[2], k: +camera[3] },
    value: text(q('#sheet-panel [data-testid=trace-value]')),
    stage: q('[data-testid=scale-stage]') ? text(q('[data-testid=scale-title]')) || 'a stage with no title' : null,
    loading: [...new Set([...document.querySelectorAll('[data-testid=scale-loading], .animate-spin')].filter(seen).map((e) => read(e) || read(e.parentElement) || 'a turning mark'))],
    problem: [...new Set([...document.querySelectorAll('[data-testid=scale-notice], [data-testid=sheet-notice], #sheet-panel [role=alert]')].filter(seen).map(read))],
  };
}

/** Holds still: the camera, the drawing and what lies over it stand where they stood for a run of animation frames. */
function holdStill(need: number): Promise<boolean> {
  const read = () => {
    const at = (e: Element) => {
      const r = e.getBoundingClientRect();
      return `${r.x.toFixed(1)},${r.y.toFixed(1)},${r.width.toFixed(1)}`;
    };
    const over = document.querySelectorAll('[data-testid=sheet-unit] .of-tag rect, [data-testid=sheet-area], [data-testid=held], [data-testid=sheet-legend], [data-testid=sheet-map], [data-testid=scale-stage], #sheet-panel');
    return `${document.querySelector('[data-testid=sheet-canvas] svg > g')?.getAttribute('transform')}|${[...over].map(at).join(' ')}|${document.querySelector('#sheet-panel')?.textContent?.length}`;
  };
  return new Promise((done) => {
    let [same, was, frames] = [0, '', 0];
    const next = () => {
      const now = read();
      same = now === was ? same + 1 : 0;
      was = now;
      frames += 1;
      if (same >= need || frames > 600) done(same >= need);
      else requestAnimationFrame(next);
    };
    requestAnimationFrame(next);
  });
}

/**
 * The middle of every unit's drawing and tag, and both ends of every branch, on the glass. A build that marks no
 * `loop-branch` is read by its pipes: one that has a single unit's agent names the unit, and is held where it meets it.
 */
interface Spots {
  at: Record<string, { x: number; y: number }>;
  camera: string;
  branches: string[];
  marked: boolean;
}
function readSpots(): Spots {
  const at: Spots['at'] = {};
  const branches: string[] = [];
  for (const g of document.querySelectorAll<SVGGElement>('[data-testid=sheet-unit]')) {
    const parts: [string, Element | null][] = [['body', g.querySelector(':scope > rect[fill=transparent]')], ['tag', g.querySelector('.of-tag rect')]];
    for (const [part, e] of parts) {
      const r = e?.getBoundingClientRect();
      if (r) at[`${g.dataset.unit} ${part}`] = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }
  }
  const ends = (e: SVGElement) => {
    const line = e instanceof SVGGeometryElement ? e : e.querySelector<SVGGeometryElement>('path, polyline, line');
    const m = line?.getScreenCTM();
    if (!line || !m) return null;
    return [0, line.getTotalLength()].map((l) => line.getPointAtLength(l).matrixTransform(m)).map((p) => ({ x: p.x, y: p.y }));
  };
  const marks = document.querySelectorAll<SVGElement>('[data-testid=loop-branch]');
  for (const b of marks) {
    const [name, two] = [`${b.dataset.unit} ${b.dataset.way}`, ends(b)];
    if (!two) continue;
    branches.push(name);
    [at[`${name} start`], at[`${name} end`]] = two;
  }
  if (!marks.length)
    for (const g of document.querySelectorAll<SVGElement>('[data-testid=sheet-pipe]')) {
      const [way, of] = [/^line:(supply|return):/.exec(g.dataset.pipe ?? '')?.[1], /:flow\.(.+)$|^unit:([^:]+):/.exec(g.dataset.pick ?? '')];
      const unit = of?.[1] ?? of?.[2];
      if (!way || !unit) continue;
      branches.push(`${unit} ${way}`);
      const [two, body] = [ends(g), at[`${unit} body`]];
      if (two && body) at[`${unit} ${way} end`] = two.sort((p, q) => Math.hypot(p.x - body.x, p.y - body.y) - Math.hypot(q.x - body.x, q.y - body.y))[0];
    }
  return { at, branches, marked: marks.length > 0, camera: document.querySelector('[data-testid=sheet-canvas] svg > g')?.getAttribute('transform') ?? '' };
}

/** One line of words on the drawing: how tall its type is on the glass, where, and what it belongs to. */
interface Word {
  text: string;
  px: number;
  /** The ink of the line: from the top of its capitals to the foot of its descenders. */
  box: { l: number; t: number; r: number; b: number };
  of: 'tag' | 'name' | 'callout' | 'number' | 'lead' | 'change' | 'chip' | 'reading' | 'other';
  /** The unit it is with, or the value it writes. */
  owner: string | null;
  /** Lines of one label share it. */
  label: number;
  /** Whole within the canvas, with nothing floating over its middle. */
  inside: boolean;
}
function readWords(): Word[] {
  const canvas = document.querySelector('[data-testid=sheet-canvas]')!;
  const edge = canvas.getBoundingClientRect();
  const out: Word[] = [];
  [...canvas.querySelectorAll<SVGTextElement>('svg > g text')].forEach((e, label) => {
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
    const m = e.getScreenCTM();
    if (!m) return;
    const spans = [...e.querySelectorAll('tspan')].filter((s) => s.hasAttribute('x') || s.hasAttribute('dy'));
    const unit = e.closest<SVGGElement>('[data-testid=sheet-unit]');
    const loop = e.closest<SVGGElement>('[data-testid=sheet-loop-value]');
    const kind: Word['of'] = e.closest('.of-tag') ? 'tag' : e.classList.contains('of-n') ? 'number' : e.closest('.of-badge-diff') ? 'change' : e.closest('.of-badge-lead, .of-badge-asked') ? 'lead' : e.closest('[data-testid=sheet-callout]') ? 'callout' : e.closest('.of-badge') ? 'chip' : e.classList.contains('of-unit-name') ? 'name' : loop ? 'reading' : 'other';
    for (const line of spans.length ? spans : [e]) {
      const text = (line.textContent ?? '').replace(/\s+/g, ' ').trim();
      const r = line.getBoundingClientRect();
      if (!text || !r.width) continue;
      // A line may have its own size, and a unit in it a smaller one: the smallest of them counts. A change is told by its
      // arrow wherever it is written.
      const own = [line, ...line.querySelectorAll('tspan')].filter((x) => [...x.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()));
      const px = Math.min(...own.map((x) => parseFloat(getComputedStyle(x).fontSize))) * Math.hypot(m.a, m.b);
      const of = kind !== 'tag' && (/[▲▼]/.test(text) || line.closest('.of-differ')) ? 'change' : kind;
      const box = { l: r.left, t: r.top + px * 0.3, r: r.right, b: r.bottom - px * 0.07 };
      const inside = box.l >= edge.left && box.r <= edge.right && box.t >= edge.top && box.b <= edge.bottom && canvas.contains(document.elementFromPoint((box.l + box.r) / 2, (box.t + box.b) / 2));
      out.push({ text, px, box, of, owner: unit?.dataset.unit ?? loop?.dataset.ref ?? null, label, inside });
    }
  });
  return out;
}

/** Everything of one end of a probe, everything that floats over the canvas, and the canvas. */
interface Frame {
  canvas: Rect;
  ends: { unit: string; letter: string; parts: Record<string, Rect | null> }[];
  over: Record<string, Rect>;
}
interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}
function readFrame(ends: [string, string]): Frame {
  const box = (e: Element | null | undefined): Rect | null => {
    const r = e?.getBoundingClientRect();
    return r && r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
  };
  const q = (s: string) => document.querySelector(s);
  const letters = [...document.querySelectorAll('[data-testid=sheet-question] text')];
  const over: Record<string, Rect> = {};
  const floats: Record<string, Element | null | undefined> = {
    title: q('.of-title'),
    lenses: q('[data-testid=lens-process]')?.closest('.of-float'),
    legend: q('[data-testid=sheet-legend]'),
    tools: q('[data-testid=tool-pick]')?.closest('.of-tools') ?? q('[data-testid=tool-pick]')?.closest('.of-float'),
    camera: q('[data-testid=sheet-fit]')?.closest('.of-float'),
    'held pin': q('[data-testid=held]'),
    minimap: q('[data-testid=sheet-map]'),
  };
  for (const [name, e] of Object.entries(floats)) {
    const r = box(e);
    if (r) over[name] = r;
    // These four lie over every canvas. One this check cannot find would be cleared by anything.
    else if (['title', 'lenses', 'tools', 'camera'].includes(name)) throw new Error(`the ${name} over the canvas cannot be found, so nothing can be held clear of it`);
  }
  return {
    canvas: box(q('[data-testid=sheet-canvas]'))!,
    over,
    ends: ends.map((unit, i) => {
      const g = document.querySelector(`[data-testid=sheet-unit][data-unit="${unit}"]`);
      const letter = i === 0 ? 'A' : 'B';
      return {
        unit,
        letter,
        parts: {
          drawing: box(g?.querySelector(':scope > g:not(.of-tag):not(.of-badge)')),
          tag: box(g?.querySelector('.of-tag')),
          name: box(g?.querySelector('.of-unit-name')),
          letter: box(letters.find((t) => t.textContent?.trim() === letter)?.parentElement),
        },
      };
    }),
  };
}

// ── what a person does ───────────────────────────────────────────────

const still = async (v: View, frames = 12): Promise<void> => {
  if (!(await v.page.evaluate(holdStill, frames))) throw new Error('the page never came to rest');
};
const place = async (v: View): Promise<Place> => {
  await still(v);
  return v.page.evaluate(readPlace);
};
const says = async (l: Locator) => squeeze(await l.first().innerText());
/** Every notice in sight: a line over the sheet, a card that came up, an alert in a panel. */
const noticesOf = (v: View) =>
  v.page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role=status], [role=alert], [data-testid=toast], [data-testid$=notice]')]
      .filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 8)
      .map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean),
  );

/** Open a run on the sheet by its address. */
async function openRun(v: View, project: string, run: Run): Promise<void> {
  await v.page.goto(`${ORIGIN}/#/p/${project}/sheet/${run.sff!.recordId}`);
  await v.t('sheet-canvas').waitFor();
  await v.t('run-line').filter({ hasText: run.id.slice(0, 6) }).waitFor();
  await v.page.evaluate(() => document.fonts.ready.then(() => undefined));
  await still(v);
}

/** Find a unit by its tag from the keyboard. */
async function find(v: View, tag: string): Promise<void> {
  await v.page.keyboard.press('Control+k');
  await v.page.keyboard.type(tag);
  await v.page.getByRole('option').filter({ hasText: new RegExp(`^\\s*${tag}\\b`) }).first().waitFor();
  await v.page.keyboard.press('Enter');
  await v.page.locator(`[data-testid=unit-panel][data-unit="${tag}"], [data-testid=probe-panel]`).first().waitFor();
  await still(v);
}

const valueRow = (v: View, ref: string) => v.page.locator(`[data-testid=value-row][data-ref="${ref}"]`).first();

/** Open one value of the unit in the panel: a folded section is opened first. */
async function trace(v: View, ref: string, section?: RegExp): Promise<void> {
  if (section) {
    const head = v.t('unit-panel').getByRole('button', { name: section }).first();
    if ((await head.count()) && (await head.getAttribute('aria-expanded')) === 'false') await head.click();
  }
  await valueRow(v, ref).click();
  await v.t('trace-value').first().waitFor();
  await still(v);
}

/** Open a utility loop from the sheet's title. */
async function openLoop(v: View, loop: string): Promise<void> {
  await v.t('utilities').click();
  await v.page.locator(`[data-testid=loop-choice][data-loop="${loop}"]`).click();
  await v.page.locator(`[data-testid=sheet-canvas][data-scope="loop:${loop}"]`).waitFor();
  await still(v);
}

/** From the open trace to a proposed value in the draft; what the field says alongside it comes back. */
async function propose(v: View, text: (unit: string) => string): Promise<string> {
  await v.t('try-change-go').first().click();
  await v.t('change-editor').waitFor();
  const unit = await unitBeside(v);
  await v.t('change-value').fill(text(unit));
  await v.t('change-keep').click();
  await v.t('change-editor').waitFor({ state: 'detached' });
  return unit;
}

/** A probe from one unit to another: the second is pressed on the drawing where it can be, else found. What the service answered comes back, once the page has it. */
interface Asked {
  words: string;
  /** The units a material path between the two goes through, the ends among them. */
  path: string[];
}
async function askBetween(v: View, from: string, to: string): Promise<Asked> {
  await find(v, from);
  await v.page.keyboard.press('p');
  await v.t('probe-panel').waitFor();
  const there = v.page.locator(`[data-testid=sheet-unit][data-unit="${to}"]`);
  const glass = (await v.t('sheet-canvas').boundingBox())!;
  const r = (await there.count()) ? await there.locator(':scope > rect').first().boundingBox() : null;
  const at = r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  const answer = v.page.waitForResponse((a) => new URL(a.url()).pathname.endsWith('/probe'));
  if (at && at.x > glass.x && at.x < glass.x + glass.width && at.y > glass.y && at.y < glass.y + glass.height && (await v.page.evaluate(([px, py, id]) => !!document.elementFromPoint(px as number, py as number)?.closest(`[data-unit="${id}"]`), [at.x, at.y, to] as [number, number, string]))) await v.page.mouse.click(at.x, at.y);
  else await find(v, to);
  const a = (await (await answer).json()) as { words: string; paths: { unitIds: string[] }[] };
  const words = squeeze(a.words);
  if (!(await until(async () => squeeze(await v.t('probe-panel').innerText()).includes(words), 10_000))) throw new Error(`the panel never gave the service's answer, “${short(words, 160)}”`);
  await still(v);
  return { words, path: a.paths[0]?.unitIds ?? [] };
}

/** What is alongside the proposed value's field. */
const unitBeside = async (v: View) =>
  squeeze(await v.t('change-value').evaluate((e) => [...(e.parentElement?.children ?? [])].filter((x) => x !== e && !x.hasAttribute('aria-hidden')).map((x) => x.textContent ?? '').join(' ')));

const degrees = (kelvin: number) => (unit: string) => String(+(/K$/.test(unit) && !/°/.test(unit) ? kelvin : kelvin - ZERO_C).toFixed(6));

/** Set the reviewer name the way a person does; the browser as it then stands is handed to the scenes that sign something. */
async function signedIn(): Promise<Kept> {
  const v = await openBrowser(WIDE);
  await v.page.goto(`${ORIGIN}/#/settings/corpus`);
  await v.page.locator('#reviewer-name').fill(BY);
  if (!(await until(() => v.page.evaluate(holdsName, BY), 15_000, 60))) throw new Error('the reviewer name did not reach the browser’s own store');
  const state = await v.ctx.storageState({ indexedDB: true });
  await v.ctx.close();
  return state;
}

/** Holds one real answer after the service has given it, until the case lets it go or drops it. */
interface Late {
  /** The address asked, once the service has answered it. */
  asked: Promise<string>;
  /** Deliver it, or cut the connection it would have come by; back once the page has taken either. */
  release: (how?: 'answer' | 'cut') => Promise<void>;
}
async function holdAnswer(v: View, wanted: (url: URL, request: Request) => boolean, within = 12_000): Promise<Late> {
  let heard!: (url: string) => void;
  let letGo!: (how: 'answer' | 'cut') => void;
  const asked = new Promise<string>((r) => (heard = r));
  const free = new Promise<'answer' | 'cut'>((r) => (letGo = r));
  let mine: Request | null = null;
  // The page's own word that its request is over: it read the answer, lost the connection, had let go of it before, or
  // gave way to another document, which another project opens in.
  let over = false;
  const ends = (r: Request) => void (over ||= r === mine);
  v.page.on('requestfinished', ends);
  v.page.on('requestfailed', ends);
  v.page.on('domcontentloaded', () => void (over ||= mine !== null));
  await v.page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      if (mine || !wanted(new URL(route.request().url()), route.request())) return route.fallback();
      mine = route.request();
      const answer = await route.fetch({ timeout: within });
      heard(decodeURIComponent(route.request().url().slice(ORIGIN.length)));
      if ((await free) === 'answer') await route.fulfill({ response: answer }).catch(() => undefined);
      else await route.abort('connectionreset').catch(() => undefined);
    },
  );
  v.allow(CUT, /\/api\//);
  const inTime = Promise.race([asked, new Promise<never>((_, no) => setTimeout(() => no(new Error('the page never asked for what this scene holds back')), within).unref())]);
  // A scene that stops before it waits for this leaves the timer to nobody.
  inTime.catch(() => undefined);
  return {
    asked: inTime,
    release: async (how = 'answer') => {
      letGo(how);
      if (!(await until(() => over, 5000))) throw new Error('the page took neither the answer let go nor its loss');
      await still(v, 24);
    },
  };
}

/** Another project, from the list in Intake. */
async function openProject(v: View, name: string, id: string): Promise<void> {
  await v.t('go-directory').click();
  await v.t('tool-card').filter({ hasText: 'Intake' }).click();
  await v.page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Projects' }).click();
  await v.page.getByRole('link', { name: `Open ${name}`, exact: true }).click();
  await v.page.waitForURL((u) => u.hash.startsWith(`#/p/${id}`));
  await v.t('sheet-canvas').waitFor();
  await still(v);
}

const mw = (kjHr: number) => `${(kjHr / KJ_HR_IN_A_MW).toFixed(6)} MW`;
const numberOf = (v: Value | null | undefined): number => {
  if (typeof v?.value !== 'number') throw new Error(`${v?.ref ?? 'a value'} holds no number`);
  return v.value;
};
const apart = (a: Rect, b: Rect) => a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
const near = (a: Place, b: Place) => !!a.camera && !!b.camera && Math.abs(a.camera.x - b.camera.x) <= DRIFT_PX && Math.abs(a.camera.y - b.camera.y) <= DRIFT_PX && Math.abs(a.camera.k / b.camera.k - 1) <= 0.002;
const cam = (p: Place) => (p.camera ? `${p.camera.x.toFixed(1)}, ${p.camera.y.toFixed(1)} at ${(p.camera.k * 100).toFixed(1)} %` : 'none');
const stands = (p: Place) => `breadcrumb ${p.crumb || 'none'}, panel ${p.panel || 'none'}, drawing ${p.drawn ?? 'none'}${p.stage === null ? '' : `, the stage “${p.stage}” over it`}`;

// ── what every case is based on ────────────────────────────────────────

const lazily = <T>(make: () => Promise<T>) => {
  let made: Promise<T> | null = null;
  return () => (made ??= make());
};

interface Exchanger {
  id: string;
  /** The parameter that sets its outlet temperature, and the value the record has, in kelvin. */
  key: string;
  unit: string;
  T: number;
  inlet: string;
  outlet: string;
  dutyRef: string;
  inputRef: string;
}
interface Column {
  id: string;
  key: string;
  ref: string;
  /** The unit its parameter is counted in, as the service states it. */
  unit: string;
}
interface Ground {
  project: string;
  name: string;
  /** A second project, which holds the default run's own file as an imported record. */
  second: string;
  secondName: string;
  signed: Kept;
  wire: Wire;
  base: Report;
  sheet: Sheet;
  specs: Spec[];
  exchanger: Exchanger;
  columns: Column[];
  fermentor: string;
  /** Every column at the brief's spacing. */
  spaced: () => Promise<Report>;
  /** The exchanger at the record's own temperature, set in so many words, and at one that puts its load past another's. */
  warm: () => Promise<Report>;
  cool: () => Promise<Report>;
  /** The exchanger told to heat its stream, which the cooling water loop has no part in. */
  hot: () => Promise<Report>;
}

const sheetOf = (project: string, run: Run) => got<Sheet>(project, `/api/flowsheets/${run.sff!.recordId}/sheet`);
const runsOf = (project: string) => got<Run[]>(project, '/api/runs');
const flowOf = (s: Stream) => numberOf(s.values.find((v) => v.ref.endsWith(':massFlow')) ?? s.values[0]);

/** The user of the cooling water loop whose outlet temperature a person may set, with one stream in and one out; where several are, the largest. */
function exchangerIn(sheet: Sheet, specs: Spec[]): Exchanger {
  const loop = sheet.loops.find((l) => l.id === LOOP);
  if (!loop) throw new Error(`the record has no ${LOOP} loop`);
  const found = loop.users
    .filter((u) => u.counted)
    .flatMap((u) => {
      const unit = sheet.units.find((x) => x.id === u.unitId)!;
      const [into, out] = [sheet.streams.filter((s) => s.to === u.unitId), sheet.streams.filter((s) => s.from === u.unitId)];
      const input = unit.values.find((v) => v.ref === `unit:${u.unitId}:input.T`);
      const spec = specs.find((s) => s.key === input?.settable);
      if (!input || !spec || !unit.duty || into.length !== 1 || out.length !== 1) return [];
      return [{ load: Math.abs(numberOf(u.duty)), it: { id: unit.id, key: spec.key, unit: spec.unit, T: numberOf(input), inlet: into[0].key, outlet: out[0].key, dutyRef: unit.duty.ref, inputRef: input.ref } }];
    })
    .sort((a, b) => b.load - a.load);
  if (!found.length) throw new Error('no user of the cooling water loop has an outlet temperature a person may set and one stream each way');
  return found[0].it;
}

/** Units two streams on from `from`, along the wider flow at each step. */
function twoOn(sheet: Sheet, from: string): string {
  const on = (id: string) => sheet.streams.filter((s) => s.from === id && s.to).sort((a, b) => flowOf(b) - flowOf(a)).map((s) => s.to!);
  const second = [...new Set(on(from).flatMap(on))].filter((id) => id !== from);
  const fermentor = second.find((id) => sheet.units.find((u) => u.id === id)?.symbol === 'fermentor') ?? second[0];
  if (!fermentor) throw new Error(`nothing stands two streams on from ${from}`);
  return fermentor;
}

/** The temperature of the exchanger's inlet stream, in kelvin. */
const inletOf = (sheet: Sheet, x: Exchanger) => numberOf(sheet.streams.find((s) => s.key === x.inlet)!.values.find((v) => v.ref === `stream:${x.inlet}:temperature`));

/**
 * An outlet temperature, in kelvin, at which the exchanger's load on the loop passes another user's, so the users are
 * in another order by load on the two sides of a comparison. The load goes as the fall in temperature across the
 * exchanger; the answer is a whole degree Celsius with half a degree to spare.
 */
function reordering(sheet: Sheet, x: Exchanger): number {
  const loop = sheet.loops.find((l) => l.id === LOOP)!;
  const loads = loop.users.filter((u) => u.counted).map((u) => ({ id: u.unitId, load: Math.abs(numberOf(u.duty)) })).sort((a, b) => b.load - a.load);
  const at = loads.findIndex((u) => u.id === x.id);
  const inlet = inletOf(sheet, x);
  const needed = (other: { load: number } | undefined) => (other ? inlet - ((inlet - x.T) * other.load) / loads[at].load - ZERO_C : NaN);
  const [cooler, warmer] = [Math.floor(needed(loads[at - 1]) - 0.5), Math.ceil(needed(loads[at + 1]) + 0.5)];
  // The loop takes heat at its own return temperature, so an outlet has to stay above that.
  const floor = numberOf(loop.return) - ZERO_C;
  if (cooler > floor) return cooler + ZERO_C;
  if (warmer < inlet - ZERO_C) return warmer + ZERO_C;
  throw new Error(`no outlet temperature of ${x.id} changes the order of the loop's users`);
}

/** Makes a project, or takes the one a former run made; the name it goes by either way. */
async function make(name: string, id: string): Promise<string> {
  const made = await api(null, '/api/projects', { body: { id, name, by: BY } });
  if (made.status !== 201 && made.status !== 409) throw new Error(`making the project ${id} answered ${made.status}: ${made.words}`);
  return (await got<{ id: string; name: string }[]>(null, '/api/projects')).find((p) => p.id === id)?.name ?? name;
}

interface Setting {
  key: string;
  value: number;
  unit: string;
}
const setBy = (s: Setting, by: string, at = STAMP) => ({ value: s.value, unit: s.unit, origin: { kind: 'person-assumption', by, at, note: 'set by the flowsheet check' } });
const makeScenario = (g: { project: string; sheet: Sheet }, title: string, values: Setting[], by = BY) =>
  api<{ id: string }>(g.project, '/api/studies/scenarios', { body: { title, plant: PLANT, configuration: g.sheet.configuration, values: values.map((v) => ({ key: v.key, quantity: setBy(v, by) })), note: null, by } });

const say = (words: string) => console.log(words);

async function layGround(): Promise<Ground> {
  const project = ASKED.project ?? `flow-${randomBytes(3).toString('hex')}`;
  const second = `${project}-b`;
  const [name, secondName] = [await make(`Flowsheet check ${project}`, project), await make(`Second of ${project}`, second)];
  const wire = new Wire(project);
  // Where nothing has happened yet, the first the stream sends is its heartbeat, every 15 seconds.
  if (!(await until(() => wire.opened, 25_000))) throw new Error('the project’s event stream did not open');

  // The worker takes one solve at a time, so they are asked for in turn.
  let turn: Promise<unknown> = Promise.resolve();
  const solve = (what: string, ask: () => Promise<Answer<Report>>) =>
    lazily(() => {
      const mine = turn.then(async () => {
        const from = Date.now();
        const a = await ask();
        if (a.status !== 200 || !a.body.run.sff) throw new Error(`${what} answered ${a.status}: ${a.words}`);
        const called = wire.of('job.running', 'id', a.body.run.id).length;
        say(`set up  ${what}: run ${a.body.run.id.slice(0, 6)}, ${called ? 'solved' : 'answered from the store'} in ${secs(Date.now() - from)}`);
        return a.body;
      });
      turn = mine.catch(() => undefined);
      return mine;
    });

  const base = await solve(`${PLANT} on its package's own inputs`, () => api<Report>(project, `/api/library/${PLANT}/run`, { body: { by: BY } }))();
  const sheet = await sheetOf(project, base.run);
  const { specs } = await got<{ specs: Spec[] }>(project, `/api/library/${PLANT}/parameters?configuration=${encodeURIComponent(sheet.configuration ?? '')}`);

  // The second project opens the same plant's own file, so what of the first shows there would have a drawing to lie on.
  if (!(await got<unknown[]>(second, '/api/flowsheets')).length) {
    const file = await fetch(`${ORIGIN}/api/flowsheets/${base.run.sff!.recordId}/file`, { headers: { 'X-OpenFerment-Project': project } });
    const form = new FormData();
    form.set('file', new Blob([await file.arrayBuffer()], { type: 'application/json' }), 'default.sff.json');
    form.set('by', BY);
    const kept = await api(second, '/api/flowsheets/import', { form });
    if (kept.status !== 200) throw new Error(`the second project did not take the record: ${kept.status} ${kept.words}`);
  }

  const exchanger = exchangerIn(sheet, specs);
  const columns = sheet.units.flatMap((u) => {
    const spec = specs.find((s) => s.key === `unit.${u.id}.tray_spacing`);
    const value = u.values.find((v) => v.settable === spec?.key);
    return spec && value ? [{ id: u.id, key: spec.key, ref: value.ref, unit: spec.unit }] : [];
  });
  if (!columns.length) throw new Error('no unit has a tray spacing among its parameters');
  const fermentor = twoOn(sheet, exchanger.id);
  const g = { project, sheet };
  const scenario = (title: string, values: Setting[]) =>
    solve(title, async () => {
      const made = await makeScenario(g, title, values);
      if (made.status >= 300) return made as unknown as Answer<Report>;
      return api<Report>(project, `/api/studies/scenarios/${made.body.id}/run`, { body: { by: BY } });
    });
  const cooler = reordering(sheet, exchanger);
  const hotter = Math.ceil(inletOf(sheet, exchanger) - ZERO_C) + 5 + ZERO_C;
  const at = (T: number) => `${exchanger.id} at ${+(T - ZERO_C).toFixed(2)} °C`;
  say(`set up  read from the record: exchanger ${exchanger.id} (${exchanger.inlet} in, ${exchanger.outlet} out), columns ${columns.map((c) => c.id).join(' and ')}, fermentor ${fermentor}`);
  return {
    project,
    name,
    second,
    secondName,
    signed: await signedIn(),
    wire,
    base,
    sheet,
    specs,
    exchanger,
    columns,
    fermentor,
    spaced: scenario(`${columns.map((c) => c.id).join(' and ')} at ${SPACING}`, columns.map((c) => ({ key: c.key, value: SPACING, unit: c.unit }))),
    warm: scenario(at(exchanger.T), [{ key: exchanger.key, value: exchanger.T, unit: exchanger.unit }]),
    cool: scenario(at(cooler), [{ key: exchanger.key, value: cooler, unit: exchanger.unit }]),
    hot: scenario(at(hotter), [{ key: exchanger.key, value: hotter, unit: exchanger.unit }]),
  };
}

// ── [spacing] ────────────────────────────────────────────────────────

/** Every number in the words, a true minus sign counted as one. */
const figuresIn = (text: string) => (text.replace(/−/g, '-').match(/-?\d[\d,]*(\.\d+)?/g) ?? []).map((n) => +n.replace(/,/g, ''));
/** The place where words name a spacing, give the value it holds and say that it cannot be one. */
function calledOut(text: string, value: number): string | undefined {
  const never = /above (0|zero)|(greater|more|larger|higher) than (0|zero)|\bpositive\b|\bcan ?not\b|can[’']t|impossible|invalid|no unit can|not (a )?(possible|valid)/i;
  for (const { index } of text.matchAll(/spacing/gi)) {
    // From the start of the sentence that names it to the end of the one that says so.
    const place = text.slice(text.slice(0, index).search(/[^.!?]{0,40}$/), index + 130);
    const at = place.search(never);
    const end = place.slice(at).search(/[.!?](\s|$)/);
    const said = at < 0 ? '' : place.slice(0, end < 0 ? undefined : at + end + 1).trim();
    if (figuresIn(said).includes(value)) return said;
  }
  return undefined;
}

/**
 * A column's tray spacing is a length in millimetres, and a column cannot be built on none.
 *
 * The repaired build: the column's Design inputs, the trace of the value and the editor's field each write mm; 0, a
 * negative number and an empty field each say what is wrong and cannot join the draft, and 500 can. The service refuses
 * 0, a negative number and a length in metres at both interfaces, a scenario and a run, with a 422 that names the
 * input; nothing is saved and the solver is never called, which the event stream shows by staying silent. A scenario an
 * older build saved with such a spacing is refused when it is run again. A run it solved with one opens still: the
 * trace and a comparison say that a spacing cannot be that, the column as it is built gives the value the record holds,
 * and it is behind no effect that runs are said to show. An input whose own recorded value is 0 still takes one. The
 * two real solves add up: the height is the spacings and the clear ends the tower is built with, and the wall is the
 * plate its diameter needs, the same at both spacings unless the narrower tower comes to a thinner one.
 */
async function spacing(c: Case, g: Ground): Promise<void> {
  const [atRest, spaced] = [g.base, await g.spaced()];
  const [from, breaks] = [g.wire.said.length, g.wire.breaks];
  const asked = Date.now();
  const naming = (col: Column) => (words: string) => words.includes(col.key) || (words.includes(col.id) && /tray[ _]spacing/i.test(words));

  for (const col of g.columns) {
    const names = naming(col);
    const own = numberOf(g.sheet.units.find((u) => u.id === col.id)!.values.find((v) => v.ref === col.ref));
    const bad: [string, Setting][] = [
      ['0', { key: col.key, value: 0, unit: col.unit }],
      ['a negative number', { key: col.key, value: -own, unit: col.unit }],
      ['metres', { key: col.key, value: own / MM_IN_A_M, unit: 'm' }],
    ];
    for (const [what, value] of bad) {
      const before = (await runsOf(g.project)).map((r) => r.id).join();
      const kept = await makeScenario(g, `refuse ${what}`, [value], REFUSED_BY);
      c.hold(kept.status === 422 && names(kept.words), `${col.id}, a scenario with ${what}`, `${kept.status}, ${kept.status === 422 ? `“${short(kept.words, 150)}”` : `kept as ${kept.body.id}`}`);
      const calls = () => g.wire.of('job.running', 'by', REFUSED_BY).length;
      const was = calls();
      const run = await api<Report>(g.project, `/api/library/${PLANT}/run`, { body: { configuration: g.sheet.configuration, inputs: [{ name: col.key, quantity: setBy(value, REFUSED_BY) }], by: REFUSED_BY } });
      c.hold(run.status === 422 && names(run.words), `${col.id}, a run with ${what}`, `${run.status}, ${run.status === 200 ? `finished as run ${run.body.run.id.slice(0, 6)}` : `“${short(run.words, 150)}”`}${calls() > was ? ', after calling the solver' : ''}`);
      const after = (await runsOf(g.project)).map((r) => r.id).join();
      c.hold(after === before, `${col.id}, the runs kept after ${what}`, after === before ? `${before.split(',').length}, the same as before` : 'a new row was kept');
    }
  }

  // A build that took these kept a scenario of each, so a project one has worked in holds some to run again.
  const kept = await got<{ id: string; title: string; by: string; values: { key: string }[] }[]>(g.project, '/api/studies/scenarios');
  const older = kept.filter((s) => s.by === REFUSED_BY).flatMap((s) => g.columns.filter((x) => x.key === s.values[0].key).map((col) => ({ ...s, col })));
  if (!older.length) c.note('no build has kept a scenario with an impossible spacing in this project, so there is none to run again; --project with one that a build before the repair worked in holds this too');
  for (const s of older) {
    const run = await api<Report>(g.project, `/api/studies/scenarios/${s.id}/run`, { body: { by: REFUSED_BY } });
    c.hold(run.status === 422 && naming(s.col)(run.words), `${s.col.id}, the kept scenario “${s.title}” run again`, `${run.status}, ${run.status === 200 ? `finished as run ${run.body.run.id.slice(0, 6)}` : `“${short(run.words, 150)}”`}`);
  }

  // A run that such a scenario gave stays to be read, and it shows no effect of anything.
  const solvedSo = (await runsOf(g.project))
    .filter((r) => r.status === 'done' && r.sff)
    .flatMap((r) => r.inputs.flatMap((i) => g.columns.filter((x) => x.key === i.name && typeof i.quantity.value === 'number' && i.quantity.value <= 0).map((col) => ({ run: r, col, value: i.quantity.value as number }))));
  if (!solvedSo.length) c.note('and none has solved a run with one here, so what the page says of an older one is left open too');
  for (const col of g.columns) {
    const old = solvedSo.find((x) => x.col === col);
    if (!old) continue;
    const six = old.run.id.slice(0, 6);
    await c.scene(`${col.id}, the kept run ${six} with ${old.value}`, async (look) => {
      const v = await look(WIDE);
      await openRun(v, g.project, old.run);
      await find(v, col.id);
      await trace(v, col.ref, /Design inputs/);
      const read = await says(v.page.locator('#sheet-panel'));
      c.hold(!!calledOut(read, old.value), `${col.id}, run ${six} with ${old.value}, traced`, calledOut(read, old.value) ? `“${calledOut(read, old.value)}”` : `it reads “${await says(v.t('trace-value'))}”, and nothing says that a spacing cannot be that`);
      await v.t('sheet-canvas').focus();
      await v.page.keyboard.press('d');
      await v.t('scale-stage').waitFor();
      await still(v);
      // What names a spacing, with its row where the value is alongside its label.
      const spoken = await v.page.evaluate(() => {
        const words = (e: Element | null) => [...(e?.childNodes ?? [])].map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
        const named = [...document.querySelectorAll('[data-testid=scale-stage] *, #sheet-panel *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && /spacing/i.test(n.textContent ?? '')));
        return named.map((e) => (/\d/.test(words(e)) || words(e.parentElement).length > 120 ? words(e) : words(e.parentElement)));
      });
      await c.picture(v, `${col.id} built with ${old.value}`);
      const [denied, given] = [spoken.find((t) => /no (tray )?spacing|spacing[^.]{0,20}(missing|not (recorded|stated|given))/i.test(t)), spoken.find((t) => figuresIn(t).includes(old.value))];
      c.hold(!denied && !!given, `${col.id}, run ${six} with ${old.value}, as it is built`, denied ? `“${short(denied, 120)}”, where the record holds ${old.value}` : given ? `“${short(given, 160)}”` : 'nothing gives the spacing the record holds');
      await openRun(v, g.project, atRest.run);
      await compareWith(v, old.run);
      const beside = await says(v.t('compare-panel'));
      c.hold(!!calledOut(beside, old.value), `${col.id}, run ${six} with ${old.value}, compared`, calledOut(beside, old.value) ? `“${calledOut(beside, old.value)}”` : 'nothing says that a spacing cannot be that');
      const height = g.sheet.units.find((u) => u.id === col.id)!.values.find((x) => /:result\..*height$/i.test(x.ref))!;
      // An answer lists a few runs, its own first, so the older run is asked as well.
      for (const [from, run] of [['the package’s own run', atRest.run], [`run ${six}`, old.run]] as const) {
        const answer = await got<Influence>(g.project, `/api/flowsheets/${run.sff!.recordId}/influence?${new URLSearchParams({ of: `run-input:${col.key}`, on: height.ref })}`);
        const shown = answer.steps.find((x) => x.kind === 'demonstrated');
        if (!shown) throw new Error(`the service says nothing of what runs show of ${height.ref}`);
        const cited = shown.runs.find((r) => typeof r.setTo.value === 'number' && r.setTo.value <= 0);
        c.hold(!cited, `${col.id}, what runs show its spacing to do, asked on ${from}`, `${cited ? `it rests on run ${cited.runId.slice(0, 6)}, set to ${String(cited.setTo.value)}` : `${shown.runs.length} runs stand behind it, none of them with such a spacing`}: “${short(shown.words, 170)}”`);
      }
    });
  }

  // A zero is refused for what a spacing is. The inputs this run has at 0 keep theirs.
  const zeros = (atRest.parameters?.values ?? []).filter((p) => p.value === 0).map((p) => ({ key: p.key, value: 0, unit: g.specs.find((s) => s.key === p.key)?.unit ?? '' }));
  if (!zeros.length) c.note('no input of this run stands at 0, so whether a legitimate zero passes is left open');
  else {
    const zero = await makeScenario(g, 'inputs at the 0 they hold', zeros);
    c.hold(zero.status === 200, `the ${zeros.length} inputs this run holds at 0, set to 0`, zero.status === 200 ? `taken, ${zeros.slice(0, 3).map((z) => z.key).join(', ')} among them` : `${zero.status}, “${short(zero.words, 150)}”`);
  }

  await c.scene('the editor', async (look) => {
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, atRest.run);
    for (const col of g.columns) {
      const inMm = (words: string) => /(^|[\d\s])mm(\s|$)/.test(words);
      await find(v, col.id);
      await trace(v, col.ref, /Design inputs/);
      const read = await says(v.t('trace-value'));
      c.hold(inMm(read), `${col.id}, the spacing where it is read`, `“${read}”`);
      await v.t('try-change-go').first().click();
      await v.t('change-editor').waitFor();
      const beside = await unitBeside(v);
      c.hold(inMm(beside), `${col.id}, the unit beside the field`, beside ? `“${beside}”` : 'none');
      const own = await v.t('change-value').inputValue();
      for (const [what, text] of [['0', '0'], ['a negative number', `-${own}`], ['nothing typed', '']]) {
        await v.t('change-value').fill(text);
        const wrong = v.t('change-wrong');
        const held = await until(async () => (await wrong.count()) > 0 && (await v.t('change-keep').isDisabled()), 2000);
        c.hold(held, `${col.id}, ${what} in the field`, held ? `“${await says(wrong)}”, and it cannot join the draft` : `${(await wrong.count()) ? 'called wrong' : 'nothing is said against it'}, and it ${(await v.t('change-keep').isEnabled()) ? 'can' : 'cannot'} join the draft`);
        if (what === '0') await c.picture(v, `${col.id} zero`);
      }
      await v.t('change-value').fill(String(SPACING));
      const free = await until(async () => !(await v.t('change-wrong').count()) && (await v.t('change-keep').isEnabled()), 2000);
      if (free) await v.t('change-keep').click();
      const proposed = v.t('try-change').getByTestId('settable').filter({ hasText: '→' });
      const joined = free && (await until(async () => (await proposed.count()) > 0, 3000));
      c.hold(joined, `${col.id}, ${SPACING} in the field`, joined ? `it joins the draft: “${await says(proposed)}”` : 'it cannot join the draft');
    }
  });

  // The two solves, worked out here from the counts and the spacing only.
  const sheets = [g.sheet, await sheetOf(g.project, spaced.run)];
  for (const col of g.columns) {
    const read = await Promise.all(
      [atRest, spaced].map(async (r, i) => {
        const unit = sheets[i].units.find((u) => u.id === col.id)!;
        const result = (name: string) => numberOf(unit.values.find((v) => v.ref === `unit:${col.id}:result.${name}`));
        const ladder = await got<Ladder>(g.project, `/api/flowsheets/${r.run.sff!.recordId}/scales?ref=unit:${col.id}`);
        return { result, unit, spacing: numberOf(unit.values.find((v) => v.ref === col.ref)), shells: ladder.stops.find((s) => s.view === 'vessel')?.data.bodies ?? [] };
      }),
    );
    const divided = read[0].unit.values.some((v) => v.ref === `unit:${col.id}:result.Rectifier stages`);
    // The condenser and the reboiler each stand for a stage of a whole column, and one of them for a stage of each half
    // of a divided one; what is left has a tray, and a tray a spacing.
    const shells = divided ? (['Rectifier', 'Stripper'] as const).map((s) => ({ name: `${col.id} ${s.toLowerCase()}`, stages: `${s} stages`, height: `${s} height`, across: `${s} diameter`, wall: `${s} wall thickness`, ends: 1 })) : [{ name: col.id, stages: 'Actual stages', height: 'Height', across: 'Diameter', wall: 'Wall thickness', ends: 2 }];
    shells.forEach((s, n) => {
      const heights = read.map((r) => {
        const spacings = r.result(s.stages) - s.ends;
        const shell = r.shells[n];
        const clear = (shell?.above?.metres ?? NaN) + (shell?.below?.metres ?? NaN);
        // mm to m, the clear ends added in metres, then to feet by the factor the package writes a height with.
        return { spacings, metres: (spacings * r.spacing) / MM_IN_A_M + clear, feet: ((spacings * r.spacing) / MM_IN_A_M + clear) * FT_IN_A_M_BIOSTEAM, recorded: r.result(s.height), shell, spacing: r.spacing };
      });
      for (const h of heights)
        c.hold(
          Math.abs(h.feet - h.recorded) <= HEIGHT_FT && Math.abs((h.shell?.length.metres ?? NaN) - h.recorded * M_IN_A_FT) <= HEIGHT_FT * M_IN_A_FT,
          `${s.name} at ${h.spacing} mm, its height`,
          `${h.spacings} spacings of ${h.spacing} mm and ${(h.metres - (h.spacings * h.spacing) / MM_IN_A_M).toFixed(4)} m of clear ends are ${h.metres.toFixed(4)} m, by ${FT_IN_A_M_BIOSTEAM} ft/m ${h.feet.toFixed(6)} ft; recorded ${h.recorded.toFixed(6)} ft, which is ${(h.recorded * M_IN_A_FT).toFixed(4)} m (within ${HEIGHT_FT} ft)`,
        );
      // Only the rise, which leaves the clear ends out of it.
      const [a, b] = heights;
      const rise = ((b.spacings * b.spacing - a.spacings * a.spacing) / MM_IN_A_M) * FT_IN_A_M_BIOSTEAM;
      c.hold(Math.abs(b.recorded - a.recorded - rise) <= HEIGHT_FT, `${s.name}, the rise between the two`, `${rise.toFixed(6)} ft from ${b.spacings} spacings, recorded ${(b.recorded - a.recorded).toFixed(6)} ft`);
      const weirs = heights.map((h) => ({ is: (h.shell?.weir?.metres ?? NaN) * MM_IN_A_M, share: h.shell?.weir?.value ?? NaN, spacing: h.spacing }));
      c.hold(weirs.every((w) => Math.abs(w.is - w.share * w.spacing) < 1e-6), `${s.name}, its weirs`, weirs.map((w) => `${w.is.toFixed(3)} mm, ${w.share} of ${w.spacing} mm`).join('; '));
      // The wall follows the diameter, so the two spacings share it for as long as both diameters come to one plate.
      const walls = read.map((r) => ({ is: r.result(s.wall), across: r.result(s.across), ...plateFor(r.result(s.across)) }));
      c.hold(walls.every((w) => Math.abs(w.is - w.plate) < 1e-9), `${s.name}, its wall`, `${walls.map((w) => `${w.across.toFixed(3)} ft across needs ${w.needed.toFixed(4)} in, so a plate of ${w.plate} in, recorded ${w.is} in`).join('; ')}${walls[0].is === walls[1].is ? `, ${(walls[0].is * MM_IN_AN_IN).toFixed(4)} mm at both spacings` : ''}`);
    });
  }

  // Silence counts on a stream that is known to speak. In a project whose solves all came from the store it has said
  // nothing yet, so a value nobody has asked for is solved: the brief's spacing again, set at this moment.
  const speaks = () => g.wire.said.find((e) => e.type === 'job.running' && e.data.by === BY);
  if (!speaks()) {
    const col = g.columns[0];
    const now = await api<Report>(g.project, `/api/library/${PLANT}/run`, { body: { configuration: g.sheet.configuration, inputs: [{ name: col.key, quantity: setBy({ key: col.key, value: SPACING, unit: col.unit }, BY, new Date().toISOString()) }], by: BY } });
    if (now.status !== 200) throw new Error(`a solve to hear the event stream by answered ${now.status}: ${now.words}`);
    await until(() => !!speaks(), 2000);
  }
  const solved = g.wire.said.slice(from).filter((e) => e.type === 'job.running' && e.data.by === REFUSED_BY);
  const deaf = !speaks() ? 'the event stream says nothing of a real solve, so its silence proves nothing' : g.wire.breaks > breaks ? 'the event stream broke off meanwhile, so its silence proves nothing' : null;
  c.hold(!solved.length && !deaf, 'the solver, for every value refused', solved.length ? `called ${solved.length} time${solved.length > 1 ? 's' : ''}: job.running for ${solved.map((e) => String(e.data.id).slice(0, 6)).join(', ')}` : (deaf ?? `the event stream, which told of the solve of run ${String(speaks()!.data.id).slice(0, 6)}, says no job.running of theirs in the ${secs(Date.now() - asked)} since the first was asked`));
  c.tell(`${g.columns.map((x) => x.id).join(' and ')} say mm, refuse 0, a negative number, nothing and metres, and add up at both spacings`);
}

// ── [late-zoom] ──────────────────────────────────────────────────────

const ladderFor = (id: string) => (url: URL) => url.pathname.endsWith('/scales') && url.searchParams.get('ref') === `unit:${id}`;

/**
 * The answer to Closer is held while the person goes on with Find.
 *
 * The repaired build: a zoom that was asked for and then left behind opens nothing, whichever way its answer goes, and
 * leaves no loading mark, no error and no step for Previous view. The breadcrumb, the panel and the drawing name the
 * newer object. A newer zoom goes through while the older one is held, and keeps its own loading mark when the older one
 * answers or fails first. Escape calls a loading zoom off, a held trace behaves the same, and another run or project
 * shows nothing of the first. A zoom nobody hinders opens and returns as before; one that fails where it was asked for
 * says so, which is what tells a mark and an error that stay away from ones this check cannot read.
 */
async function lateZoom(c: Case, g: Ground): Promise<void> {
  const [a, b] = [g.exchanger.id, g.columns[0].id];
  const run = g.base.run;

  await c.scene('an unhindered Closer', async (look) => {
    const v = await look();
    await openRun(v, g.project, run);
    await find(v, a);
    const from = await place(v);
    await v.page.keyboard.press('d');
    await v.t('scale-stage').waitFor();
    const up = await place(v);
    const home = await says(v.t('scale-return'));
    c.hold(!!up.stage && home.includes(a), `Closer from ${a}, unhindered`, `the stage “${up.stage}” with the way home “${home}”`);
    await c.picture(v, 'unhindered');
    await v.t('scale-return').click();
    const back = await place(v);
    c.hold(back.stage === null && back.crumb === a && back.panel === `unit ${a}` && back.drawn === a && back.scope === from.scope && near(back, from), `Return from ${a}`, `${stands(back)}; camera ${cam(back)}, left at ${cam(from)}`);
  });

  const left = (p: Place) => [...p.loading, ...p.problem].join(' | ') || 'no mark and no error';
  await c.scene('a Closer that fails', async (look) => {
    const v = await look();
    await openRun(v, g.project, run);
    const late = await holdAnswer(v, ladderFor(a));
    await find(v, a);
    await v.page.keyboard.press('d');
    await late.asked;
    const on = await place(v);
    c.hold(on.loading.length > 0 && on.stage === null, `${a}'s zoom on its way`, on.loading.length ? `“${on.loading.join(', ')}”` : 'nothing says that it loads');
    await late.release('cut');
    const p = await place(v);
    c.hold(p.stage === null && !p.loading.length && p.problem.length > 0, `${a}'s zoom failed, with nobody gone on`, p.problem.length ? `it says so: “${short(p.problem.join(' | '), 160)}”` : `${left(p)}, so a person waits for nothing`);
  });

  for (const order of [[a, b], [b, a], [a, b, a]]) {
    const [what, last] = [order.join(' then '), order[order.length - 1]];
    await c.scene(what, async (look) => {
      // The same walk with no zoom asked for says where one press of Previous view belongs.
      const plain = await look();
      await openRun(plain, g.project, run);
      for (const id of order) await find(plain, id);
      await plain.page.keyboard.press('b');
      const home = await place(plain);

      const v = await look();
      await openRun(v, g.project, run);
      const late = await holdAnswer(v, ladderFor(order[0]));
      await find(v, order[0]);
      await v.page.keyboard.press('d');
      await late.asked;
      for (const id of order.slice(1)) await find(v, id);
      await c.picture(v, `${what} held`);
      await late.release();
      const p = await place(v);
      await c.picture(v, `${what} released`);
      c.hold(p.stage === null, `${what}, once ${order[0]}'s zoom answers`, p.stage === null ? 'no stage opens' : `its stage “${p.stage}” opens over ${last}, with the way home “${await says(v.t('scale-return'))}”`);
      c.hold(p.crumb === last && p.panel === `unit ${last}` && p.drawn === last, `${what}, what is named`, stands(p));
      c.hold(!p.loading.length && !p.problem.length, `${what}, what is left of the old request`, left(p));
      await v.page.keyboard.press('b');
      const back = await place(v);
      c.hold(back.stage === null && back.crumb === home.crumb && back.panel === home.panel && back.drawn === home.drawn && back.scope === home.scope && near(back, home), `${what}, one press of Previous view`, `${stands(back)}, camera ${cam(back)}; with no zoom asked for ${stands(home)}, camera ${cam(home)}`);
    });
  }

  for (const how of ['answer', 'cut'] as const)
    await c.scene(`two zooms on their way, the older one ${how === 'answer' ? 'answered' : 'cut'} first`, async (look) => {
      const v = await look();
      await openRun(v, g.project, run);
      const late = await holdAnswer(v, ladderFor(a));
      await find(v, a);
      await v.page.keyboard.press('d');
      await late.asked;
      // Held from before its unit is chosen, so a build that asks ahead of the press is held as well.
      const newer = await holdAnswer(v, ladderFor(b), 6000);
      await find(v, b);
      await v.page.keyboard.press('d');
      const what = `${b}'s zoom on its way when ${a}'s ${how === 'answer' ? 'answers' : 'fails'}`;
      if (!(await newer.asked.then(() => true, () => false))) {
        c.hold(false, what, `the second press of Closer asks for nothing while the first is out: ${left(await place(v))}`);
        return;
      }
      await late.release(how);
      const p = await place(v);
      c.hold(p.stage === null && p.loading.length > 0 && !p.loading.some((w) => w.includes(a)) && !p.problem.length && p.crumb === b && p.drawn === b, what, `${stands(p)}; ${left(p)}`);
      await newer.release();
      const up = await place(v);
      const home = up.stage === null ? '' : await says(v.t('scale-return'));
      c.hold(up.stage !== null && home.includes(b) && !up.loading.length && !up.problem.length, `${b}'s zoom after ${a}'s ${how === 'answer' ? 'answer' : 'failure'}`, up.stage === null ? `no stage opens; ${left(up)}` : `its stage “${up.stage}” opens, with the way home “${home}”`);
    });

  await c.scene('an old failure after a newer success', async (look) => {
    const v = await look();
    await openRun(v, g.project, run);
    const late = await holdAnswer(v, ladderFor(a));
    await find(v, a);
    await v.page.keyboard.press('d');
    await late.asked;
    await find(v, b);
    await v.page.keyboard.press('d');
    const up = await until(async () => (await v.t('scale-stage').count()) > 0, 6000);
    const newer = await place(v);
    c.hold(up && newer.crumb === b, `${b}'s own zoom while ${a}'s is held`, up ? `its stage “${newer.stage}” opens` : `the second press of Closer does nothing: ${newer.loading.join(', ') || 'no mark'}`);
    await late.release('cut');
    const p = await place(v);
    await c.picture(v, 'old failure');
    c.hold(p.stage === newer.stage && !p.loading.length && !p.problem.length, `${a}'s zoom fails after it`, `${stands(p)}; ${[...p.loading, ...p.problem].join(' | ') || 'no mark and no error of it'}`);
  });

  await c.scene('Escape while it loads', async (look) => {
    const v = await look();
    await openRun(v, g.project, run);
    const late = await holdAnswer(v, ladderFor(a));
    await find(v, a);
    await v.page.keyboard.press('d');
    await late.asked;
    const on = await place(v);
    await v.page.keyboard.press('Escape');
    const off = await place(v);
    c.hold(on.loading.length > 0 && !off.loading.length, 'Escape while the zoom loads', off.loading.length ? `“${off.loading.join(', ')}” stays up` : on.loading.length ? `“${on.loading.join(', ')}” goes; ${stands(off)}` : 'nothing said that it loaded, so nothing went');
    await late.release();
    const p = await place(v);
    c.hold(p.stage === null && !p.loading.length && !p.problem.length, 'its answer after Escape', p.stage === null ? `no stage opens; ${stands(p)}` : `the stage “${p.stage}” opens all the same`);
  });

  for (const how of ['answer', 'cut'] as const) {
    const what = how === 'answer' ? 'a trace answered late' : 'a trace failing late';
    await c.scene(what, async (look) => {
      const v = await look();
      await openRun(v, g.project, run);
      const late = await holdAnswer(v, (u) => u.pathname.endsWith('/trace') && u.searchParams.get('ref') === g.exchanger.dutyRef);
      await find(v, a);
      await valueRow(v, g.exchanger.dutyRef).click();
      await late.asked;
      await find(v, b);
      await v.t('unit-panel').getByTestId('value-row').first().click();
      await v.t('trace-value').first().waitFor();
      const newer = await place(v);
      await late.release(how);
      const p = await place(v);
      c.hold(p.crumb === b && p.drawn === b && p.panel === newer.panel && p.value === newer.value && !p.loading.length && !p.problem.length, `${a}'s duty, ${what}, over ${b}`, `${stands(p)}, value ${p.value}; ${left(p)}`);
    });
  }

  await c.scene('another run', async (look) => {
    const other = (await g.warm()).run;
    const v = await look();
    await openRun(v, g.project, run);
    const late = await holdAnswer(v, ladderFor(a));
    await find(v, a);
    await v.page.keyboard.press('d');
    await late.asked;
    await v.page.evaluate((to) => void (location.hash = to), `#/p/${g.project}/sheet/${other.sff!.recordId}`);
    await v.t('run-line').filter({ hasText: other.id.slice(0, 6) }).waitFor();
    const newer = await place(v);
    await late.release();
    const p = await place(v);
    c.hold(p.stage === null && p.run === newer.run && p.crumb === newer.crumb && p.panel === newer.panel && p.drawn === newer.drawn && !p.loading.length && !p.problem.length, 'another run, opened while the zoom is held', `${stands(p)}, run “${p.run}”; ${left(p)}`);
  });

  await c.scene('another project', async (look) => {
    const v = await look();
    await openRun(v, g.project, run);
    const late = await holdAnswer(v, ladderFor(a));
    await find(v, a);
    await v.page.keyboard.press('d');
    await late.asked;
    await openProject(v, g.secondName, g.second);
    await late.release();
    const p = await place(v);
    c.hold(p.stage === null && p.crumb !== a && p.drawn === null && !/^(unit|trace)/.test(p.panel) && !p.run.includes(run.id.slice(0, 6)) && !p.loading.length && !p.problem.length, 'another project, opened while the zoom is held', `${stands(p)}, record “${p.run}”; ${left(p)}`);
  });
  c.tell(`no late answer opens a stage in ${[a, b].join(' then ')}, ${[b, a].join(' then ')} or ${[a, b, a].join(' then ')}; a newer zoom keeps its mark and opens; Escape, another run and another project call it off`);
}

// ── [loop-places] ────────────────────────────────────────────────────

/** A user with a branch of the loop. One the total leaves out, and one that lowers the load, are alongside it with no pipe. */
const branched = (u: Loop['users'][number]) => u.counted && !u.saves;
/** The pipes of its branch: a supply, and a return unless the record says that the agent goes into the process. */
const pipesOf = (u: Loop['users'][number]) => (branched(u) ? ['supply', ...(u.returns === false ? [] : ['return'])].map((way) => `${u.unitId} ${way}`) : []);
/** The counted users of the cooling water loop, by the size of their load. The record writes a duty taken from the process below zero. */
const loadsOf = (s: Sheet) => s.loops.find((l) => l.id === LOOP)!.users.filter((u) => u.counted).map((u) => ({ id: u.unitId, load: Math.abs(numberOf(u.duty)) }));
/** The users whose load moved by a thousandth of itself from one run to the other, and the way it went. */
function movedBetween(from: Sheet, to: Sheet): { id: string; way: '▲' | '▼' }[] {
  const were = new Map(loadsOf(from).map((u) => [u.id, u.load]));
  const moved = loadsOf(to).filter((u) => were.has(u.id) && Math.abs(u.load / were.get(u.id)! - 1) > 0.001);
  if (!moved.length) throw new Error('no load of the loop moved between the two runs');
  return moved.map((u) => ({ id: u.id, way: u.load > were.get(u.id)! ? '▲' : '▼' }));
}
/** What the drawing says changed at one unit: over it, on its branch, or in the loop's own list. */
const changeAt = (words: Word[], unit: string) => words.filter((w) => w.of === 'change' && (w.owner === unit || w.owner === `unit:${unit}` || !!w.owner?.endsWith(`.${unit}`)));

/** Lay a second run alongside the one on the sheet, chosen from the runs drawer. */
async function compareWith(v: View, run: Run): Promise<void> {
  await v.page.keyboard.press('c');
  await v.t('runs-drawer').waitFor();
  await v.page.locator(`[data-testid=run-row][data-run="${run.id}"]`).getByRole('button').first().click();
  await v.t('compare-panel').waitFor();
  await still(v);
}
/** The runs a comparison lays side by side, as the title names them, and the one on the sheet. */
const sides = (v: View) =>
  v.page
    .locator('.of-title')
    .getByRole('radio')
    .evaluateAll((all) => all.map((e) => `${[...e.childNodes].map((n) => n.textContent?.trim()).join(' ')}${e.getAttribute('aria-checked') === 'true' ? ' on the sheet' : ''}`).join(', '));

async function showSide(v: View, side: 'Baseline' | 'Alternative'): Promise<void> {
  await v.page.locator('.of-title').getByRole('radio', { name: new RegExp(side) }).click();
  await v.page.locator('.of-title').getByRole('radio', { name: new RegExp(side), checked: true }).waitFor();
}
/** Swap, up to the title naming the two runs the other way round. */
async function swapSides(v: View): Promise<void> {
  const were = await sides(v);
  await v.t('compare-panel').getByRole('button', { name: /^Swap/ }).click();
  if (!(await until(async () => (await sides(v)) !== were, 10_000))) throw new Error(`Swap left the title at “${were}”`);
  await still(v);
}

/**
 * Two runs differ in one exchanger's outlet temperature, far enough that its load passes another user's.
 *
 * The repaired build: every unit of the loop, and both ends of every branch, stand where they stood through three turns
 * between the sides, Swap and every lens, on this loop and on another, to within a CSS pixel; the camera is nobody's to
 * move here, and the selection's brackets stay on the unit that was chosen. The repaired build marks each branch's supply
 * and return pipe with `loop-branch`, its unit and its way; a build that marks none is read by its pipes. A unit that the
 * record says puts the agent into the process has a supply only. What the drawing says about a change goes the way the
 * recorded loads went, and the other way after Swap. Where one run takes the exchanger off the loop, that side draws no
 * pipe for it, the others keep their places and no change is a percentage of nothing. A comparison with the package's own
 * run says what limits it. The inspector still lists the users by their load, which the drawing's places no longer tell.
 * The records add up on every build: the exchanger's duty is the fall in enthalpy between its two streams, the counted
 * loads add to the loop's, and the changes of the branches add to the change of the total.
 */
async function loopPlaces(c: Case, g: Ground): Promise<void> {
  const runs = [await g.warm(), await g.cool()];
  const sheets = await Promise.all(runs.map((r) => sheetOf(g.project, r.run)));
  const x = g.exchanger;
  const loops = sheets.map((s) => s.loops.find((l) => l.id === LOOP)!);
  const loads = sheets.map(loadsOf);
  sheets.forEach((s, i) => {
    const enthalpy = (key: string) => numberOf(s.streams.find((t) => t.key === key)!.values.find((v) => v.ref === `stream:${key}:enthalpyFlow`));
    const [into, out] = [enthalpy(x.inlet), enthalpy(x.outlet)];
    const duty = numberOf(s.units.find((u) => u.id === x.id)!.duty);
    c.hold(Math.abs(out - into - duty) <= Math.abs(duty) * 1e-9, `run ${runs[i].run.id.slice(0, 6)}, ${x.id}'s duty`, `${mw(out)} in ${x.outlet} less ${mw(into)} in ${x.inlet} is ${mw(out - into)}; recorded ${mw(duty)}`);
    const sum = loads[i].reduce((n, u) => n + u.load, 0);
    c.hold(Math.abs(sum - numberOf(loops[i].load)) <= SUM_KJ_HR, `run ${runs[i].run.id.slice(0, 6)}, the loop's load`, `${loads[i].length} counted users add to ${mw(sum)}; recorded ${mw(numberOf(loops[i].load))} (within ${SUM_KJ_HR} kJ/hr)`);
  });
  const changes = loads[0].map((u) => ({ id: u.id, by: loads[1].find((w) => w.id === u.id)!.load - u.load }));
  const total = numberOf(loops[1].load) - numberOf(loops[0].load);
  const added = changes.reduce((n, u) => n + u.by, 0);
  c.hold(Math.abs(added - total) <= SUM_KJ_HR, 'the changes of the branches', `${changes.filter((u) => Math.abs(u.by) > 1).map((u) => `${u.id} ${u.by > 0 ? '+' : ''}${mw(u.by)}`).join(', ')}, the rest under 1 kJ/hr; together ${added.toFixed(4)} kJ/hr, the total's change ${total.toFixed(4)} kJ/hr`);
  const order = loads.map((l) => l.slice().sort((p, q) => q.load - p.load).map((u) => u.id).join(' '));
  c.hold(order[0] !== order[1], 'the two sides, by load', `${order[0]} against ${order[1]}`);

  const spots = async (v: View) => {
    await still(v);
    return v.page.evaluate(readSpots);
  };
  const [own, other] = [g.sheet.loops.find((l) => l.id === LOOP)!, g.sheet.loops.filter((l) => l.id !== LOOP).sort((p, q) => q.users.length - p.users.length)[0]];
  if (!other) c.note(`this plant has no loop beside ${own.label}, so that one is held alone`);
  for (const loop of other ? [own, other] : [own])
    await c.scene(loop.label, async (look) => {
      const v = await look(WIDE);
      const chosen = loop === own ? x.id : loop.users.find(branched)!.unitId;
      await openRun(v, g.project, runs[0].run);
      await find(v, chosen);
      await openLoop(v, loop.id);
      await compareWith(v, runs[1].run);
      const first = await spots(v);
      const units = [...new Set(Object.keys(first.at).filter((k) => / body$/.test(k)).map((k) => k.split(' ')[0]))];
      const without = loop.users.map((u) => u.unitId).filter((u) => !units.includes(u));
      c.hold(!without.length, `${loop.label}, the units drawn`, without.length ? `none for ${without.join(', ')}` : units.join(', '));
      const due = loop.users.flatMap(pipesOf);
      const [lacking, beyond] = [due.filter((b) => !first.branches.includes(b)), [...new Set(first.branches)].filter((b) => !due.includes(b))];
      const oneWay = loop.users.filter((u) => pipesOf(u).length === 1).map((u) => u.unitId);
      c.hold(due.length > 0 && !lacking.length && !beyond.length, `${loop.label}, the branches drawn`, `${lacking.length ? `no pipe for ${lacking.join(', ')}` : `a supply and a return for each of ${loop.users.filter((u) => pipesOf(u).length > 1).map((u) => u.unitId).join(', ')}${oneWay.length ? `, a supply alone for ${oneWay.join(', ')}` : ''}`}${beyond.length ? `, and one for ${beyond.join(', ')}, which the record gives none` : ''}${first.marked ? '' : '; this build marks no loop-branch, so its pipes are read where they meet a unit'}`);

      const far = new Map<string, { px: number; step: string }>();
      const cameras = new Map<string, string>();
      const brackets = new Map<string, string>();
      let looks = 0;
      const seen = async (step: string) => {
        const [now, p] = [await spots(v), await v.page.evaluate(readPlace)];
        looks += 1;
        if (!p.camera) throw new Error(`the drawing has no camera to read at ${step}`);
        if (!cameras.has(cam(p))) cameras.set(cam(p), step);
        if (p.drawn !== chosen) brackets.set(p.drawn ?? 'nothing', step);
        for (const k of new Set([...Object.keys(first.at), ...Object.keys(now.at)])) {
          const [a, b] = [first.at[k], now.at[k]];
          // A tag may be given up where a look has no room for it. Equipment and pipes are in every one.
          if (!(a && b) && / tag$/.test(k)) continue;
          const px = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity;
          if (px > (far.get(k)?.px ?? 0)) far.set(k, { px, step });
        }
      };
      const said: { step: string; swapped: boolean; words: Word[] }[] = [];
      const heard = async (step: string, swapped = false) => void said.push({ step, swapped, words: await v.page.evaluate(readWords) });
      await seen('Alternative, as it opened');
      await heard('the alternative');
      await c.picture(v, `${loop.id} alternative`);
      for (const turn of [1, 2, 3]) {
        await showSide(v, 'Baseline');
        await seen(`Baseline, turn ${turn}`);
        if (turn === 1) {
          await heard('the baseline');
          await c.picture(v, `${loop.id} baseline`);
        }
        await showSide(v, 'Alternative');
        await seen(`Alternative, turn ${turn}`);
      }
      await swapSides(v);
      await seen('Swap');
      await heard('either side after Swap', true);
      for (const side of ['Baseline', 'Alternative'] as const) {
        await showSide(v, side);
        await seen(`${side} after Swap`);
      }
      const lenses = await v.page.locator('[data-testid^=lens-]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.testid!));
      if (lenses.length < 2) throw new Error(`${lenses.length} lenses can be found, so the drawing cannot be looked at through each`);
      for (const lens of lenses) {
        await v.t(lens).click();
        await v.page.locator(`[data-testid=${lens}][aria-checked=true]`).waitFor();
        await seen(`the ${lens.slice('lens-'.length)} lens`);
      }
      const moved = [...far].filter(([, m]) => m.px > DRIFT_PX).sort((p, q) => +/ tag$/.test(p[0]) - +/ tag$/.test(q[0]) || q[1].px - p[1].px);
      const most = Math.max(0, ...[...far.values()].map((m) => m.px));
      c.hold(!moved.length, `${loop.label}, over ${looks} looks`, moved.length ? moved.slice(0, 4).map(([k, m]) => `${k.replace(/ body$/, '')} ${m.px === Infinity ? 'comes or goes' : `by ${m.px.toFixed(1)} px`} at ${m.step}`).join(', ') : `the farthest anything moves is ${most.toFixed(2)} px, the camera at ${[...cameras.keys()][0]}`);
      c.hold(cameras.size === 1, `${loop.label}, the camera`, [...cameras].map(([at, step]) => (cameras.size === 1 ? at : `${at} from ${step}`)).join(', then '));
      c.hold(!brackets.size, `${loop.label}, the brackets round ${chosen}`, brackets.size ? [...brackets].map(([on, step]) => `on ${on} at ${step}`).join(', ') : `on it at all ${looks} looks, ${lenses.length} lenses among them`);
      if (loop !== own) return;
      for (const u of movedBetween(sheets[0], sheets[1])) {
        const wrong = said.map((x) => ({ ...x, ways: [...new Set(changeAt(x.words, u.id).flatMap((w) => w.text.match(/[▲▼]/g) ?? []))].join(''), due: x.swapped === (u.way === '▼') ? '▲' : '▼' })).filter((x) => x.ways !== x.due);
        c.hold(!wrong.length, `${u.id}'s change, by the recorded loads`, wrong.length ? wrong.map((x) => `${x.ways || 'no arrow'} on ${x.step}, where it is ${x.due}`).join(', ') : `“${changeAt(said[0].words, u.id).find((w) => /[▲▼]/.test(w.text))!.text}” on both sides, and ${u.way === '▲' ? '▼' : '▲'} after Swap`);
      }
    });

  await c.scene('the ranking in the inspector', async (look) => {
    const v = await look(WIDE);
    for (const [i, r] of runs.entries()) {
      await openRun(v, g.project, r.run);
      await openLoop(v, LOOP);
      if (!(await v.t('loop-panel').count())) await v.page.keyboard.press('i');
      await v.t('loop-panel').waitFor();
      const rows = await v.t('loop-panel').getByTestId('loop-user').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.unit ?? ''));
      const listed = rows.filter((u) => loads[i].some((w) => w.id === u)).join(' ');
      c.hold(listed === order[i], `run ${r.run.id.slice(0, 6)}, the loop's users in the inspector`, listed === order[i] ? `by load, ${listed}` : `${listed || 'none'}, where by load they are ${order[i]}`);
    }
  });

  await c.scene('a branch that one of the two runs has', async (look) => {
    const hot = await g.hot();
    const user = (await sheetOf(g.project, hot.run)).loops.find((l) => l.id === LOOP)?.users.find((u) => u.unitId === x.id);
    if (user && branched(user)) throw new Error(`${x.id} takes cooling water in run ${hot.run.id.slice(0, 6)} as well, so neither side is without its branch`);
    const v = await look(WIDE);
    await openRun(v, g.project, g.base.run);
    await openLoop(v, LOOP);
    await compareWith(v, hot.run);
    const off = await spots(v);
    const words = (await v.page.evaluate(readWords)).filter((w) => w.owner === x.id).map((w) => w.text);
    await c.picture(v, 'a side without the branch');
    await showSide(v, 'Baseline');
    const on = await spots(v);
    await c.picture(v, 'a side with the branch');
    const pipes = (s: Spots) => s.branches.filter((b) => b.startsWith(`${x.id} `)).map((b) => b.split(' ')[1]).join(' and ') || 'no pipe';
    const due = pipesOf(g.sheet.loops.find((l) => l.id === LOOP)!.users.find((u) => u.unitId === x.id)!);
    c.hold(due.length > 0 && due.every((b) => on.branches.includes(b)) && pipes(off) === 'no pipe', `${x.id}'s branch, which run ${hot.run.id.slice(0, 6)} has none of`, `${pipes(on)} on the side that has it, ${pipes(off)} on the other`);
    c.note(`on the side without its branch ${x.id} ${words.length ? `is drawn, with the words “${short(words.join(', '), 160)}”` : 'has no words on the drawing'}`);
    const rest = Object.keys(on.at).filter((k) => / (body|start|end)$/.test(k) && k.split(' ')[0] !== x.id);
    const moved = rest.map((k) => ({ k, px: off.at[k] ? Math.hypot(on.at[k].x - off.at[k].x, on.at[k].y - off.at[k].y) : Infinity })).filter((m) => m.px > DRIFT_PX).sort((p, q) => q.px - p.px);
    c.hold(rest.length > 0 && !moved.length, `the others, with ${x.id} off the loop`, moved.length ? moved.slice(0, 4).map((m) => `${m.k.replace(/ body$/, '')} ${m.px === Infinity ? 'comes or goes' : `by ${m.px.toFixed(1)} px`}`).join(', ') : `${rest.length} places the same on both sides`);
    const limits = (await v.t('compare-warnings').allInnerTexts()).map(squeeze).find(Boolean);
    c.hold(!!limits, 'a comparison with the package’s own run', limits ? `it says what limits it: “${short(limits, 160)}”` : 'nothing says what limits it');
    // The other way round the load comes from nothing, which no percentage can say.
    await swapSides(v);
    const drawn = await v.page.evaluate(readWords);
    const endless = [...drawn.map((w) => w.text), await says(v.t('compare-panel'))].flatMap((t) => t.match(/\S*(NaN|Infinity|∞)\S*/g) ?? []);
    const [there, back] = [drawn.filter((w) => w.owner === x.id && !['tag', 'name'].includes(w.of)).map((w) => w.text), numberOf(g.sheet.loops.find((l) => l.id === LOOP)!.users.find((u) => u.unitId === x.id)!.duty)];
    c.hold(there.length > 0 && !endless.length, `${x.id}'s load, from none to ${mw(Math.abs(back))}`, endless.length ? `written as ${endless.slice(0, 3).join(', ')}` : there.length ? `no endless percentage in the panel or on the drawing, where ${x.id} reads “${short(there.join(', '), 120)}”` : `the drawing writes nothing at ${x.id}`);
  });
  c.tell(`${[own, other].filter(Boolean).map((l) => l.id).join(' and ')} stand still through three turns, Swap and every lens, and where a branch comes or goes; ${x.id}'s change of ${mw(changes.find((u) => u.id === x.id)!.by)} and the others' add up to the total's`);
}

// ── [reopen] ─────────────────────────────────────────────────────────

const pinsOf = async (project: string) => (await got<{ pins?: Pin[] }>(project, '/api/state')).pins ?? [];
/** Takes back what this check kept, where a project used before holds it already. */
const dropPins = async (project: string) => {
  for (const p of (await pinsOf(project)).filter((q) => q.by === BY)) await api(project, `/api/state/pins/${encodeURIComponent(p.id)}?by=${encodeURIComponent(BY)}`, { method: 'DELETE' });
};
const isPinSave = (url: URL, r: Request) => r.method() === 'PUT' && url.pathname.startsWith('/api/state/pins/');

/** Pin what is open, which holds it in sight and saves it, in a browser with a name; null when it is saved already. */
async function keepPin(v: View): Promise<Pin | null> {
  const press = v.t('pin-this').first();
  const already = /is saved under Pins/.test((await press.getAttribute('aria-label')) ?? '');
  const [answer] = await Promise.all([already ? null : v.page.waitForResponse((r) => isPinSave(new URL(r.url()), r.request())), press.click()]);
  await v.t('held-kept').waitFor();
  await still(v);
  if (!answer) return null;
  if (answer.status() !== 200) throw new Error(`keeping the pin answered ${answer.status()}`);
  return ((await answer.json()) as { value: Pin }).value;
}

/** Open a saved pin from the project's list, up to the panel it is read in; null where it may open on none. */
async function openPin(v: View, project: string, id: string, panel: string | null = 'trace-value'): Promise<Place> {
  if (!(await v.t('sheet-canvas').count())) {
    await v.page.goto(`${ORIGIN}/#/p/${project}`);
    await v.t('sheet-canvas').waitFor();
    await v.page.evaluate(() => document.fonts.ready.then(() => undefined));
    await still(v);
  }
  await v.page.getByRole('button', { name: /^Pins/ }).first().click();
  await v.page.locator(`[data-testid=pin-row][data-pin="${id}"] [data-testid=pin-open]`).click();
  await v.t('pins-drawer').waitFor({ state: 'detached' });
  if (panel) await v.t(panel).first().waitFor();
  return place(v);
}

/**
 * A quantity is traced, its loop opened with the trace still up, and the result kept.
 *
 * The repaired build: opened again from Pins in a fresh browser, the pin brings back the loop, the lens, the selection, the trace with its value and run, and at the
 * same viewport the camera; at a smaller one the framing holds the target clear of what floats over the canvas. The same quantity saved in its area is its own pin,
 * and each opens its own place, the second time and after a reload as well. A pin on the loop itself opens on it with the camera the person had set. So does a
 * comparison saved on the loop, with its two runs and the side that was read, and a saved probe opens with both its ends. A pin written before loops were kept still
 * opens, by the drawing it has, and one that names its loop among its refs, as views always did, opens on it. Where the run has no such loop the page says so. A pin
 * whose save is on its way when the person opens another project stays in the project it was made in.
 */
async function reopen(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const run = g.base.run;
  // A project used before still holds this check's own pins, and the same thing kept twice is one pin.
  for (const p of (await pinsOf(g.project)).filter((q) => q.by === BY)) await api(g.project, `/api/state/pins/${encodeURIComponent(p.id)}?by=${encodeURIComponent(BY)}`, { method: 'DELETE' });
  /** Keeps a pin as another build, or another plant, would have written it. */
  const write = async (value: Record<string, unknown> & { id: string }) => {
    const put = await api(g.project, `/api/state/pins/${encodeURIComponent(value.id)}`, { method: 'PUT', body: { by: BY, value } });
    if (put.status !== 200) throw new Error(`the pin ${value.id} was answered ${put.status}: ${put.words}`);
    return value.id;
  };

  let kept: { pin: Pin; at: Place } | null = null;
  await c.scene('keeping it', async (look) => {
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await openLoop(v, LOOP);
    // A lens the sheet does not open on, so finding it again says something.
    await v.t('lens-duty').click();
    await v.page.locator('[data-testid=lens-duty][aria-checked=true]').waitFor();
    const pin = await keepPin(v);
    if (!pin) throw new Error('the card said it was kept before it was');
    kept = { pin, at: await place(v) };
    await c.picture(v, 'kept');
    c.hold(kept.at.scope === `loop:${LOOP}` && kept.at.drawn === x.id && !!kept.at.value, `${x.id}'s duty, kept on the loop`, `“${pin.title}” saved as ${pin.id}: ${stands(kept.at)}, ${kept.at.value}, camera ${cam(kept.at)}`);
  });
  if (!kept) return;
  const { pin, at } = kept as { pin: Pin; at: Place };

  await c.scene('reopening it', async (look) => {
    const v = await look(WIDE);
    const p = await openPin(v, g.project, pin.id);
    await c.picture(v, 'reopened');
    c.hold(p.scope === at.scope, 'its loop', `kept on ${at.scope}, opens on ${p.scope}${p.scope === at.scope ? '' : `, ${await v.t('sheet-area').count()} areas and ${await v.t('sheet-unit').count()} units drawn`}`);
    c.hold(p.lens === at.lens, 'its lens', `${at.lens}, then ${p.lens}`);
    c.hold(p.crumb === at.crumb && p.drawn === at.drawn, 'its selection', `breadcrumb ${p.crumb}, drawing ${p.drawn ?? 'none'}`);
    c.hold(p.panel === at.panel && p.value === at.value && p.run === at.run, 'its trace, value and run', `${p.panel}, ${p.value}, ${p.run}`);
    c.hold(near(p, at), 'its camera at the same viewport', `kept at ${cam(at)}, opens at ${cam(p)}`);
  });

  await c.scene('at a smaller viewport', async (look) => {
    const v = await look(SMALL);
    await openPin(v, g.project, pin.id);
    await c.picture(v, 'reopened small');
    const f = await v.page.evaluate(readFrame, [x.id, x.id] as [string, string]);
    const wrong = outOfFrame(f, ['drawing', 'tag', 'name']).filter((w) => w.startsWith(x.id));
    c.hold(!wrong.length, `${x.id} at ${SMALL.width}x${SMALL.height}`, wrong.length ? [...new Set(wrong)].join('; ') : `whole and clear of ${Object.keys(f.over).join(', ')}`);
  });

  await c.scene('the same quantity in its area', async (look) => {
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    const inArea = await keepPin(v);
    const from = await place(v);
    const all = (await pinsOf(g.project)).filter((p) => p.trace === x.dutyRef && p.by === BY);
    c.hold(!!inArea && all.length === 2 && inArea.id !== pin.id, `${x.id}'s duty kept again on ${from.scope}`, inArea ? `${all.length} pins of it` : `the card says it is kept already, and the project holds ${all.length} pin of it, the one made on the loop`);
    if (!inArea) return;
    const w = await look(WIDE);
    const there = await openPin(w, g.project, inArea.id);
    const again = await openPin(w, g.project, pin.id);
    c.hold(there.scope === from.scope && near(there, from) && again.scope === at.scope && near(again, at), 'each opens its own place', `${there.scope} at ${cam(there)}, kept at ${cam(from)}; ${again.scope} at ${cam(again)}, kept at ${cam(at)}`);
  });

  await c.scene('one pin after another, and each again', async (look) => {
    const all = (await pinsOf(g.project)).filter((p) => p.trace === x.dutyRef && p.by === BY);
    for (const size of [WIDE, SMALL]) {
      const v = await look(size);
      const first = new Map<string, Place>();
      for (const time of ['first', 'second', 'third (after a reload)', 'fourth']) {
        if (/reload/.test(time)) {
          await v.page.reload();
          await v.t('sheet-canvas').waitFor();
          await still(v);
        }
        for (const p of all) {
          const now = await openPin(v, g.project, p.id);
          const was = first.get(p.id);
          if (!was) first.set(p.id, now);
          else c.hold(near(now, was) && now.scope === was.scope && now.lens === was.lens && now.drawn === was.drawn && now.value === was.value && now.run === was.run, `${was.scope} at ${size.width}x${size.height}, the ${time} time`, `${now.scope}, ${now.lens}, ${now.value}, camera ${cam(now)}; the first time ${cam(was)}`);
        }
      }
    }
  });

  await c.scene('a pin on the loop itself', async (look) => {
    const load = `[data-testid=sheet-loop-value][data-ref="loop:${LOOP}:load"]`;
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, run);
    await openLoop(v, LOOP);
    // The load is pressed where it is written on the drawing.
    await v.page.locator(load).first().click();
    await v.t('trace-value').first().waitFor();
    // A camera the person set, so a fit made anew is told apart from the camera coming back.
    const fitted = await place(v);
    await v.page.keyboard.press('+');
    if (near(fitted, await place(v))) throw new Error('the key + left the camera where it was');
    const own = await keepPin(v);
    if (!own) throw new Error('the card said it was kept before it was');
    const there = await place(v);
    const w = await look(WIDE);
    const p = await openPin(w, g.project, own.id);
    c.hold(p.scope === there.scope && p.value === there.value && p.panel === there.panel && near(p, there), 'the loop’s load, kept and opened again', `kept on ${there.scope} with ${there.value}, camera ${cam(there)}; opens on ${p.scope} with ${p.value}, camera ${cam(p)}`);
    const small = await look(SMALL);
    await openPin(small, g.project, own.id);
    await c.picture(small, 'load reopened small');
    const f = await small.page.evaluate(readFrame, ['', ''] as [string, string]);
    const r = await small.page.locator(load).first().boundingBox({ timeout: 2000 }).catch(() => null);
    const wrong = outOfFrame({ ...f, ends: [{ unit: 'the loop', letter: '', parts: { load: r && { l: r.x, t: r.y, r: r.x + r.width, b: r.y + r.height } } }] }, ['load']);
    c.hold(!wrong.length, `the loop’s load at ${SMALL.width}x${SMALL.height}`, wrong.length ? wrong.join('; ') : `whole and clear of ${Object.keys(f.over).join(', ')}`);
  });

  await c.scene('a comparison kept on the loop', async (look) => {
    const [one, two] = [(await g.warm()).run, (await g.cool()).run];
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, one);
    await openLoop(v, LOOP);
    await compareWith(v, two);
    // A comparison opens on its alternative by itself, so the baseline is the side that says something.
    await showSide(v, 'Baseline');
    const saved = v.page.waitForResponse((r) => isPinSave(new URL(r.url()), r.request()));
    await v.t('compare-keep').click();
    const own = ((await (await saved).json()) as { value: Pin }).value;
    const [there, pair] = [await place(v), await sides(v)];
    if (![one, two].every((r) => pair.includes(r.id.slice(0, 6)))) throw new Error(`the title names the two runs as “${pair}”`);
    const w = await look(WIDE);
    await openPin(w, g.project, own.id, 'compare-panel');
    await until(async () => (await sides(w)) === pair, 5000);
    const [p, again] = [await place(w), await sides(w)];
    c.hold(p.scope === there.scope && again === pair && near(p, there), 'a comparison kept on the loop', `kept on ${there.scope} with ${pair}, camera ${cam(there)}; opens on ${p.scope} with ${again || 'no comparison'}, camera ${cam(p)}`);
  });

  await c.scene('a probe kept', async (look) => {
    const ends = [x.id, g.fermentor] as [string, string];
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, run);
    const { words } = await askBetween(v, ...ends);
    const own = await keepPin(v);
    if (!own) throw new Error('the card said it was kept before it was');
    const there = await place(v);
    const w = await look(WIDE);
    await openPin(w, g.project, own.id, 'probe-panel');
    const answered = await until(async () => squeeze(await w.t('probe-panel').innerText()).includes(words), 10_000);
    const p = await place(w);
    const f = await w.page.evaluate(readFrame, ends);
    const lost = f.ends.filter((e) => !e.parts.letter || !e.parts.drawing || apart(e.parts.drawing, f.canvas)).map((e) => `${e.letter} on ${e.unit}`);
    c.hold(answered && p.scope === there.scope && !lost.length, `${ends.join(' to ')}, kept and opened again`, `kept on ${there.scope}, opens on ${p.scope}, ${answered ? `“${short(words, 120)}”` : 'without its answer'}, ${lost.length ? `${lost.join(' and ')} out of sight` : 'both ends in sight'}`);
  });

  await c.scene('a pin from before', async (look) => {
    // The fields every pin has had, and every camera, with no word of a loop.
    const FIELDS = ['kind', 'title', 'question', 'note', 'flowsheetId', 'runId', 'lens', 'area', 'grouped', 'trace', 'probe', 'compareTo', 'conversationId', 'turnId', 'excerpt', 'by', 'at'];
    const of = pin.camera as Record<string, unknown> | null;
    const old = { ...Object.fromEntries(FIELDS.map((k) => [k, pin[k] ?? null])), camera: of && Object.fromEntries(['x', 'y', 'k', 'of', 'whole'].map((k) => [k, of[k] ?? null])) };
    const things = pin.refs.filter((r) => !r.startsWith('loop:'));
    const plain = await write({ ...old, id: `${pin.id}-before`, title: `${pin.title}, kept before loops were`, refs: things });
    const view = await write({ ...old, id: `${pin.id}-view`, kind: 'view', title: 'A view of the loop, from before', trace: null, refs: [`loop:${LOOP}`, ...things] });
    const v = await look(WIDE);
    const p = await openPin(v, g.project, plain);
    c.hold(p.crumb === x.id && p.value === at.value && p.run === at.run, 'a pin with no loop written on it', `opens on ${p.scope}: ${stands(p)}, ${p.value}, ${p.run}${p.problem.length ? `, saying “${p.problem.join(' | ')}”` : ''}`);
    const w = await look(WIDE);
    const q = await openPin(w, g.project, view, null);
    c.hold(q.scope === at.scope && q.lens === at.lens && q.run === at.run && !q.problem.length, 'a view that names its loop among its refs', `opens on ${q.scope} through the ${q.lens} lens, ${q.run}${q.problem.length ? `, saying “${q.problem.join(' | ')}”` : ''}`);
  });

  await c.scene('a loop the run has none of', async (look) => {
    const what = 'a pin on a loop this run has none of';
    if (!JSON.stringify(pin).includes(LOOP)) {
      c.hold(false, what, 'the pin as it was saved names no loop, so nothing could tell a person that it is missing');
      return;
    }
    const v = await look(WIDE);
    const p = await openPin(v, g.project, await write({ ...(JSON.parse(JSON.stringify(pin).split(LOOP).join(`${LOOP}_elsewhere`)) as Pin), id: `${pin.id}-elsewhere` }), null);
    // The words are the build's own: the loop by that word, or by the name of what runs in it.
    const utility = g.sheet.loops.find((l) => l.id === LOOP)!.label.replace(/\s*\bloop$/i, '') || 'loop';
    const said = (await noticesOf(v)).find((w) => /\bloop\b/i.test(w) || w.toLowerCase().includes(utility.toLowerCase()));
    await c.picture(v, 'a loop the run has none of');
    c.hold(!!said && !p.scope?.startsWith('loop:'), what, `opens on ${p.scope}, ${said ? `saying “${short(said)}”` : 'and says nothing of the loop'}`);
  });

  await c.scene('a save on its way to another project', async (look) => {
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, run);
    await find(v, g.columns[0].id);
    await v.t('unit-panel').getByTestId('value-row').first().click();
    await v.t('trace-value').first().waitFor();
    const before = (await pinsOf(g.second)).length;
    const late = await holdAnswer(v, isPinSave);
    await v.t('pin-this').first().click();
    await v.t('held').waitFor();
    const id = decodeURIComponent((await late.asked).split('/').pop()!.split('?')[0]);
    await openProject(v, g.secondName, g.second);
    await late.release();
    await v.page.getByRole('button', { name: /^Pins/ }).first().click();
    await v.t('pins-drawer').waitFor();
    await still(v);
    const [rows, held] = [await v.page.locator(`[data-testid=pin-row]`).count(), await v.t('held').count()];
    const [there, here] = [await pinsOf(g.second), await pinsOf(g.project)];
    c.hold(rows === before && held === 0 && there.length === before, 'the second project, once the save lands', `${rows} pins in its list, ${held} card held, ${there.length} kept with it`);
    c.hold(here.filter((p) => p.id === id).length === 1, 'the first project', `${here.filter((p) => p.id === id).length} pin saved as ${id}`);
  });
  c.tell(`${x.id}'s duty opens again on ${at.scope} with its lens, trace, value, run and camera, and stands clear at ${SMALL.width}x${SMALL.height}`);
}

/** What of each end is missing, past the canvas's edge or under something that floats over it, each in words. A name may be given up for want of room, since the tag says which unit it is; one that is drawn is held like the rest. */
function outOfFrame(f: Frame, parts: string[]): string[] {
  const out: string[] = [];
  const px = (n: number) => `${Math.ceil(n)} px`;
  for (const e of f.ends) {
    if (parts.every((part) => !e.parts[part])) {
      out.push(`${e.unit} is not on the drawing`);
      continue;
    }
    for (const part of parts) {
      const r = e.parts[part];
      if (!r) {
        if (part !== 'name') out.push(`${e.unit}'s ${part} is off the drawing`);
        continue;
      }
      const past = { left: f.canvas.l - r.l, top: f.canvas.t - r.t, right: r.r - f.canvas.r, bottom: r.b - f.canvas.b };
      for (const [side, n] of Object.entries(past)) if (n > DRIFT_PX) out.push(`${e.unit}'s ${part} runs ${px(n)} past the canvas's ${side}`);
      for (const [name, o] of Object.entries(f.over)) if (!apart({ l: r.l + DRIFT_PX, t: r.t + DRIFT_PX, r: r.r - DRIFT_PX, b: r.b - DRIFT_PX }, o)) out.push(`${e.unit}'s ${part} lies under the ${name}`);
    }
  }
  return out;
}

// ── [lost-reply] ─────────────────────────────────────────────────────

const RUN_ASK = /\/api\/studies\/scenarios\/([^/]+)\/run$/;
const isRunAsk = (url: URL) => RUN_ASK.test(url.pathname);
/** What a person reads when the app takes a cut connection for a service that is down. */
const START_IT = /prototype:up|start it with|start openferment again|\b(re)?start the service\b|\bservice (is|was) (not running|down|stopped)|\bservice (isn[’']t|is no longer) running/i;
/** A service that cannot be reached, in the words of a build that puts no data-kind on what it says. */
const NO_SERVICE = /not running|\b(is|was) down\b|unreachable|(not|n[’']t) (answer|be reached|respond)|no answer/i;

/** Notes every state the draft shows from here on, as it changes: running, a problem, done. */
interface DraftState {
  at: number;
  state: 'waiting' | 'running' | 'problem' | 'done' | 'away';
  words: string;
}
type Noting = { flowDraft?: DraftState[] };
function noteDraft(): void {
  const notes: DraftState[] = [];
  (window as unknown as Noting).flowDraft = notes;
  const text = (id: string) => (document.querySelector<HTMLElement>(`[data-testid=${id}]`)?.innerText ?? '').replace(/\s+/g, ' ').trim();
  const read = () => {
    const button = document.querySelector('[data-testid=draft-run]');
    const stage = document.querySelector('[data-testid=new-scenario-draft]')?.getAttribute('data-stage');
    const [problem, done] = [text('draft-problem'), text('draft-done')];
    const state: DraftState['state'] = done ? 'done' : problem ? 'problem' : button?.getAttribute('aria-disabled') === 'true' || stage === 'running' ? 'running' : button ? 'waiting' : 'away';
    const words = done || problem || (state === 'running' ? 'running' : '');
    const last = notes[notes.length - 1];
    if (last?.state !== state || last.words !== words) notes.push({ at: Date.now(), state, words });
  };
  read();
  new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-disabled', 'data-stage'] });
}
const draftNotes = (v: View) => v.page.evaluate(() => (window as unknown as Noting).flowDraft ?? []);

/** A draft of the default run that proposes one outlet temperature, up to the press that runs it. */
async function draftAt(v: View, g: Ground, kelvin: number): Promise<void> {
  await openRun(v, g.project, g.base.run);
  await find(v, g.exchanger.id);
  await trace(v, g.exchanger.inputRef);
  await propose(v, degrees(kelvin));
  await v.t('draft-line').click();
  await v.t('draft-run').waitFor();
}
/** The same draft in a browser that already holds it. */
async function reviewAgain(v: View, g: Ground): Promise<void> {
  await openRun(v, g.project, g.base.run);
  await v.page.locator('[data-testid=new-scenario-draft][data-stage=draft]').click();
  await v.t('draft-run').waitFor();
}
const finished = (v: View, ms: number) => until(async () => (await v.t('draft-done').count()) > 0, ms);
/** What a person may press to have the run after all. */
const again = (v: View) => v.page.locator('[data-testid=draft-run]:not([disabled]):not([aria-disabled=true])').first();
/** Whether the draft still shows the temperature it proposes, in either unit. */
const proposes = async (v: View, kelvin: number) =>
  ((await v.t('draft-review').innerText({ timeout: 1000 }).catch(() => '')).match(/\d+(\.\d+)?/g) ?? []).some((n) => [kelvin, kelvin - ZERO_C].some((t) => Math.abs(+n - t) < 0.005));
/** What the draft says about itself, wherever it says it: its review, or the line over the sheet. */
const draftSays = (v: View) =>
  v.page.evaluate(() => ['draft-done', 'draft-problem', 'draft-line', 'draft-chip'].map((id) => (document.querySelector<HTMLElement>(`[data-testid=${id}]`)?.innerText ?? '').replace(/\s+/g, ' ').trim()).find(Boolean) ?? '');

/** One conversion of a set whose reactant others of the set use up too, so that all of it leaves them none. */
function refusable(specs: Spec[], values: Map<string, number>): { spec: Spec; others: number; reactant: string } {
  const set = (s: Spec) => s.key.split('.').slice(0, 3).join('.');
  const left = (s: Spec) => s.label.split(': ').slice(1).join(': ').split('->')[0].split(' + ').map((x) => x.trim());
  const reactions = specs.filter((s) => s.key.startsWith('rxn.') && s.label.includes('->'));
  for (const spec of reactions) {
    const alone = left(spec);
    if (alone.length !== 1 || (values.get(spec.key) ?? 1) >= 1) continue;
    const others = reactions.filter((s) => s !== spec && set(s) === set(spec) && left(s).includes(alone[0])).reduce((n, s) => n + (values.get(s.key) ?? 0), 0);
    if (others > 0) return { spec, others, reactant: alone[0] };
  }
  throw new Error('no two conversions of this plant share a reactant');
}

/**
 * The service finishes a run and the answer never arrives.
 *
 * The repaired build: within 20 seconds the draft has found its own run in the project, names it and offers the
 * comparison, and says nothing about starting a service that is up. One press is one run and one solve, two presses
 * and two pages at once still are, and an older run of another scenario is never taken for it. An ask that never
 * reached the service leaves no run to find: the draft keeps its value, blames neither the value nor the service, and
 * one more press makes the one run. With everything cut the draft says the service cannot be reached (data-kind
 * "unreachable"), keeps its value alongside the last run, and has its run once the service returns again. What the
 * engine refuses is a refusal (data-kind "refused") in the engine's own words, and another value can be tried. A slow
 * answer leaves the draft running, and a reload or a visit to another project on the way ends in the right run on the
 * right draft.
 */
async function lostReply(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  // An older run of another scenario of the same input is in every list the draft reads.
  const older = await g.warm();
  const [first, second] = [x.T - 1, x.T - 2];
  let ready: Kept | null = null;
  let done: { id: string; scenario: string } | null = null;

  await c.scene('a lost reply', async (look) => {
    const v = await look(WIDE, g.signed);
    await draftAt(v, g, first);
    ready = await v.ctx.storageState({ indexedDB: true });
    const others = (await runsOf(g.project)).filter((r) => r.scenarioId && r.status === 'done');
    let reply: { status: number; id: string; scenario: string; at: number } | null = null;
    v.allow(CUT, RUN_ASK);
    await v.page.route(
      isRunAsk,
      async (route) => {
        const answer = await route.fetch({ timeout: SOLVE_MS });
        const body = (await answer.json()) as Partial<Report>;
        reply = { status: answer.status(), id: body.run?.id ?? '', scenario: RUN_ASK.exec(new URL(route.request().url()).pathname)![1], at: Date.now() };
        await route.abort('connectionreset');
      },
      { times: 1 },
    );
    await v.page.evaluate(noteDraft);
    const pressed = Date.now();
    await v.t('draft-run').click();
    if (!(await until(() => reply !== null, SOLVE_MS))) throw new Error('the service never answered the run');
    const { status, id, scenario, at } = reply as unknown as { status: number; id: string; scenario: string; at: number };
    c.hold(status === 200 && !!id, 'the service answered', `${status} with run ${id.slice(0, 6)} after ${secs(at - pressed)}, and its delivery was cut with a connection reset`);
    const found = await finished(v, FINDS_ITSELF_MS);
    const took = Date.now() - at;
    const said = await draftSays(v);
    await c.picture(v, 'lost reply');
    c.hold(found && said.includes(id.slice(0, 6)), 'the draft, after the lost reply', found ? `“${said}” ${secs(took)} after the cut` : `after ${secs(took)} it says “${short(said, 260)}”`);
    const compare = v.t('draft-compare');
    const offered = (await compare.count()) > 0;
    c.hold(offered, 'the comparison', offered ? `offered: “${await says(compare)}”` : 'no comparison is offered');
    const notes = await draftNotes(v);
    const told = [...notes.map((n) => n.words), await draftSays(v), ...(await noticesOf(v))].find((w) => START_IT.test(w));
    c.hold(!told, 'what it says of the service', told ? `it tells a person to start a service that is up: “${/[^.]*(?:not running)[^.]*\.[^.]*\./i.exec(told)?.[0].trim() ?? short(told, 160)}”` : 'nothing about starting it');
    const waiting = notes.filter((n) => n.at >= pressed && n.at < at);
    c.hold(waiting.length > 0 && waiting.every((n) => n.state === 'running' || n.state === 'waiting') && waiting[waiting.length - 1].state === 'running', 'the draft while the solve went on', `${[...new Set(waiting.map((n) => n.state))].join(', then ')} for the ${secs(at - pressed)} the service took`);
    const rows = (await runsOf(g.project)).filter((r) => r.scenarioId === scenario);
    c.hold(rows.length === 1 && rows[0].id === id, 'the runs kept', `${rows.length} row for ${scenario}: ${rows.map((r) => r.id.slice(0, 6)).join(', ')}`);
    const calls = g.wire.of('job.running', 'scenarioId', scenario).length;
    c.hold(calls === 1, 'the solver', `job.running ${calls === 1 ? 'once' : `${calls} times`} for ${scenario}`);
    const named = notes.filter((n) => n.state === 'done').map((n) => n.words);
    const wrong = others.find((r) => named.some((w) => w.includes(r.id.slice(0, 6))));
    c.hold(!wrong, 'older runs of other scenarios', wrong ? `run ${wrong.id.slice(0, 6)} of ${wrong.scenarioId} was taken for it` : `${others.length} stood in the list, ${older.run.id.slice(0, 6)} among them, and none was taken for it`);
    if (offered) {
      await compare.click();
      await v.t('compare-panel').waitFor();
      const other = await says(v.t('compare-names').locator('> div').filter({ hasText: 'Alternative' }));
      c.hold(other.includes(id.slice(0, 6)), 'the comparison it opens', `“${other}”`);
    }
    done = { id, scenario };
  });
  if (!ready || !done) return;
  const { id, scenario } = done as { id: string; scenario: string };
  const six = id.slice(0, 6);

  // The browser as it was before that press asks for the same scenario again, which the service answers from its row.
  await c.scene('a slow answer', async (look) => {
    const v = await look(WIDE, ready!);
    await reviewAgain(v, g);
    const late = await holdAnswer(v, isRunAsk, SOLVE_MS);
    await v.page.evaluate(noteDraft);
    await v.t('draft-run').click();
    await late.asked;
    await finished(v, HELD_MS);
    const notes = await draftNotes(v);
    const trouble = notes.find((n) => n.state === 'problem');
    const early = notes.find((n) => n.state === 'done');
    c.hold(!trouble && (early ? early.words.includes(six) : notes[notes.length - 1]?.state === 'running'), `an answer held back for ${secs(HELD_MS)}`, trouble ? `“${short(trouble.words, 160)}”` : early ? `it had found its run already: “${early.words}”` : `the draft is ${notes[notes.length - 1]?.state ?? 'nowhere'}`);
    await late.release();
    const found = await finished(v, FINDS_ITSELF_MS);
    c.hold(found && (await draftSays(v)).includes(six), 'the slow answer, once it comes', `“${short(await draftSays(v), 120)}”`);
  });

  await c.scene('an ask that never arrived', async (look) => {
    const v = await look(WIDE, g.signed);
    await draftAt(v, g, x.T - 4);
    v.allow(CUT, RUN_ASK);
    let lost = '';
    await v.page.route(
      isRunAsk,
      (route) => {
        lost = RUN_ASK.exec(new URL(route.request().url()).pathname)![1];
        return route.abort('connectionreset');
      },
      { times: 1 },
    );
    await v.page.evaluate(noteDraft);
    await v.t('draft-run').click();
    if (!(await until(() => lost !== '', 10_000))) throw new Error('the page asked for no run');
    // A build may ask again by itself, which is the same run; any other hands the press back to the person.
    const settled = await until(async () => (await v.t('draft-done').count()) > 0 || (await again(v).count()) > 0, 2 * FINDS_ITSELF_MS);
    const kind = await v.t('draft-problem').first().getAttribute('data-kind', { timeout: 1000 }).catch(() => null);
    const told = [...(await draftNotes(v)).map((n) => n.words), await draftSays(v), ...(await noticesOf(v))].find((w) => START_IT.test(w));
    await c.picture(v, 'never arrived');
    const alone = (await v.t('draft-done').count()) > 0;
    c.hold(settled && !told && kind !== 'refused' && (alone || (await proposes(v, x.T - 4))), 'the draft, with no run to find', told ? `it blames a service that is up: “${short(told, 200)}”` : alone ? 'it asked again by itself' : `${kind ? `data-kind “${kind}”` : 'no data-kind'}: “${short(await draftSays(v), 220)}”`);
    if (!alone && (await again(v).count())) await again(v).click();
    const found = await finished(v, FINDS_ITSELF_MS);
    const rows = (await runsOf(g.project)).filter((r) => r.scenarioId === lost);
    const calls = g.wire.of('job.running', 'scenarioId', lost).length;
    c.hold(found && rows.length === 1 && calls === 1 && (await draftSays(v)).includes(rows[0].id.slice(0, 6)), alone ? 'the run it had after all' : 'the run after one more press', `“${short(await draftSays(v), 120)}”, ${rows.length} row and job.running ${calls === 1 ? 'once' : `${calls} times`} for ${lost}`);
  });

  await c.scene('everything cut', async (look) => {
    const v = await look(WIDE, ready!);
    let out = false;
    v.allow(CUT, /\/api\//);
    // The page never has the event stream, by which it could tell that the service is up; the rest goes with the press.
    let stream = true;
    await v.page.route(
      (u) => /^\/api\/(health|runs|studies|flowsheets|events)(\/|$)/.test(u.pathname),
      async (route) => {
        const ask = route.request();
        const at = new URL(ask.url());
        // The scenario itself is made; everything that could say what came of its run is cut.
        if (at.pathname === '/api/events' ? !stream : !out || (ask.method() === 'POST' && !isRunAsk(at))) return route.fallback();
        if (at.pathname !== '/api/events') await route.fetch({ timeout: SOLVE_MS }).catch(() => null);
        await route.abort('connectionreset').catch(() => undefined);
      },
    );
    await reviewAgain(v, g);
    out = true;
    await v.page.evaluate(noteDraft);
    await v.t('draft-run').click();
    await v.page.locator('[data-testid=draft-problem][data-kind=unreachable]').or(v.page.locator('[data-testid=draft-problem]:not([data-kind])')).first().waitFor({ timeout: 2 * FINDS_ITSELF_MS }).catch(() => undefined);
    const card = v.t('draft-problem').first();
    const [kind, words] = [await card.getAttribute('data-kind', { timeout: 1000 }).catch(() => null), await draftSays(v)];
    await c.picture(v, 'unreachable');
    c.hold(kind === null ? NO_SERVICE.test(words) : kind === 'unreachable', 'with everything cut', `${kind ? `data-kind “${kind}”` : 'no data-kind on it, so its words are held'}: “${short(words, 220)}”`);
    const [p, units, value] = [await place(v), await v.t('sheet-unit').count(), await proposes(v, first)];
    c.hold(value && p.run.includes(g.base.run.id.slice(0, 6)) && units > 0, 'the draft and the last run meanwhile', `${value ? 'the proposed value stands' : 'the proposed value is gone'}; record “${p.run}”, ${units} units drawn`);
    [out, stream] = [false, false];
    const back = Date.now();
    const alone = await finished(v, FINDS_ITSELF_MS);
    const offered = !alone && (await again(v).count()) > 0;
    if (offered) await again(v).click();
    const found = alone || (await finished(v, FINDS_ITSELF_MS));
    c.hold(found && (await draftSays(v)).includes(six), 'once the service answers again', found ? `“${short(await draftSays(v), 120)}” ${secs(Date.now() - back)} later, ${alone ? 'with no press' : 'after one press of the button that runs it'}` : `${secs(Date.now() - back)} later${offered ? ' and after one more press' : ''} it says “${short(await draftSays(v), 160)}”`);
    const calls = g.wire.of('job.running', 'scenarioId', scenario).length;
    c.hold(calls === 1, 'the solver, asked again for a kept run', `job.running ${calls === 1 ? 'once' : `${calls} times`} in all for ${scenario}`);
  });

  await c.scene('a genuine refusal', async (look) => {
    const values = new Map((g.base.parameters?.values ?? []).map((p) => [p.key, p.value]));
    const { spec, others, reactant } = refusable(g.specs, values);
    const v = await look(WIDE, g.signed);
    v.allow(UNPROCESSABLE, RUN_ASK);
    await openRun(v, g.project, g.base.run);
    await v.t('new-scenario-draft').click();
    await v.t('draft-start').getByLabel('Find an input').fill(spec.key);
    await v.page.locator(`[data-testid=input-row][data-key="${spec.key}"]`).click();
    const written = /%/.test(await unitBeside(v)) ? 100 : 1;
    await v.t('change-value').fill(String(written));
    await v.t('change-keep').click();
    const answer = v.page.waitForResponse((r) => isRunAsk(new URL(r.url())), { timeout: SOLVE_MS });
    await v.t('draft-run').click();
    const refused = await answer;
    const words = String(((await refused.json()) as { detail?: string }).detail ?? '');
    const card = v.t('draft-problem').first();
    await card.waitFor();
    const [kind, said] = [await card.getAttribute('data-kind'), await says(card)];
    await c.picture(v, 'refused');
    const own = squeeze(words.split('\n')[0]);
    if (!own) throw new Error(`the service answered ${refused.status()} with no words of its own`);
    c.hold(refused.status() === 422 && said.includes(own) && (kind === null ? /service rejected this draft/i.test(said) : kind === 'refused'), 'a refusal of the engine', `${refused.status()}, all of ${reactant} to one reaction where others take ${others.toFixed(3)}: “${short(own, 170)}”${said.includes(own) ? ', in those words on the draft' : `, while the draft says “${short(said, 160)}”`}${kind === null ? '; this build puts no data-kind on it, so its heading is held' : `, data-kind “${kind}”`}`);
    const asked = RUN_ASK.exec(new URL(refused.url()).pathname)![1];
    const told = () => g.wire.of('job.failed', 'scenarioId', asked).find((e) => String(e.data.words).includes(own));
    await until(() => !!told(), 2000);
    c.hold(!!told() && g.wire.of('job.running', 'scenarioId', asked).length === 1, 'the refusal on the event stream', told() ? `job.running once, then job.failed, ${String(told()!.data.status)}` : 'no job.failed with those words');
    // Half of what the others leave is a value the engine takes.
    const next = String(+(((1 - others) / 2) * written).toPrecision(3));
    await v.page.locator(`[data-testid=draft-change][data-key="${spec.key}"] [data-again]`).click();
    await v.t('change-value').fill(next);
    await v.t('change-keep').click();
    const free = await until(async () => (await again(v).count()) > 0, 3000);
    c.hold(free && !(await v.t('draft-problem').count()), 'another value, after the refusal', free ? `${next} joins the draft, and it can run` : `with ${next} in the draft it still cannot run`);
  });

  await c.scene('two presses and two pages', async (look) => {
    const v = await look(WIDE, g.signed);
    // A second draft, of another run, that nobody runs.
    await openRun(v, g.project, older.run);
    await find(v, x.id);
    await trace(v, x.inputRef);
    await propose(v, degrees(second - 1));
    await draftAt(v, g, second);
    const both = await v.ctx.storageState({ indexedDB: true });
    const [p, q] = [await look(WIDE, both), await look(WIDE, both)];
    const asks: { page: number; url: string; at: number }[] = [];
    for (const [i, w] of [p, q].entries()) {
      await reviewAgain(w, g);
      w.allow(CUT, /\/api\//);
      w.page.on('request', (r) => isRunAsk(new URL(r.url())) && asks.push({ page: i + 1, url: r.url(), at: Date.now() }));
    }
    const late = await holdAnswer(p, isRunAsk, SOLVE_MS);
    const from = g.wire.said.length;
    const at = Date.now() + 500;
    const press = (w: View, times: number) =>
      w.page.evaluate(
        ([when, n]) =>
          new Promise<void>((over) => {
            setTimeout(() => {
              for (let i = 0; i < n; i += 1) document.querySelector<HTMLButtonElement>('[data-testid=draft-run]')?.click();
              over();
            }, when - Date.now());
          }),
        [at, times] as [number, number],
      );
    await Promise.all([press(p, 2), press(q, 1)]);
    if (!(await until(() => asks.some((a) => a.page === 1) && asks.some((a) => a.page === 2), 10_000))) throw new Error('a page asked for no run');
    const mine = RUN_ASK.exec(new URL(asks[0].url).pathname)![1];
    const same = new Set(asks.map((a) => a.url)).size === 1;
    // Each page leaves while the answer it asked for is still out.
    await until(() => g.wire.said.slice(from).some((e) => e.type === 'job.running' && e.data.scenarioId === mine), 10_000);
    await q.page.reload();
    await openProject(p, g.secondName, g.second);
    await late.asked;
    await late.release();
    const away = await place(p);
    const abroad = await p.t('new-scenario-draft').first().getAttribute('data-stage', { timeout: 1000 }).catch(() => null);
    await openProject(p, g.name, g.project);
    const ends = async (w: View) => {
      const ok = await until(async () => (await w.page.locator('[data-testid=new-scenario-draft][data-stage=done]').count()) > 0, FINDS_ITSELF_MS + 10_000, 100);
      return { ok, said: await draftSays(w) };
    };
    const [one_, two] = [await ends(p), await ends(q)];
    const rows = (await runsOf(g.project)).filter((r) => r.scenarioId === mine);
    const calls = g.wire.of('job.running', 'scenarioId', mine).length;
    c.hold(same && rows.length === 1, 'two presses on one page and one on another, at one moment', `${asks.length} asks ${Math.abs(asks[0].at - asks[asks.length - 1].at)} ms apart for ${same ? 'one scenario' : 'different scenarios'}, ${rows.length} row`);
    c.hold(calls === 1, 'the solver, asked twice at once', `job.running ${calls === 1 ? 'once' : `${calls} times`} for ${mine}`);
    const name = rows[0]?.id.slice(0, 6) ?? 'none';
    c.hold(one_.ok && one_.said.includes(name), 'the page that went to another project', `${one_.ok ? 'done' : 'unfinished'}: “${short(one_.said, 140)}”, the run is ${name}; the other project showed ${away.run || 'its own sheet'}`);
    c.hold(!['draft', 'running', 'refused', 'done'].includes(abroad ?? '') && !away.run.includes(name), 'the other project, once the answer landed there', `${abroad ? `its own draft button stands at “${abroad}”` : 'it has no draft button'}, record “${away.run}”`);
    c.hold(two.ok && two.said.includes(name), 'the page that was loaded again', `${two.ok ? 'done' : 'unfinished'}: “${short(two.said, 140)}”`);
    await openRun(p, g.project, older.run);
    const stage = await p.t('new-scenario-draft').getAttribute('data-stage');
    c.hold(stage === 'draft', `the draft on run ${older.run.id.slice(0, 6)}, which nobody ran`, `it stands at “${stage}”: “${short(await draftSays(p), 120)}”`);
  });
  c.tell(`a cut reply ends in run ${six} on its own draft, one row and one solve; a refusal keeps the engine's words`);
}

// ── [readable] ───────────────────────────────────────────────────────

/** Pairs of labels whose ink lies on each other's. */
function onEachOther(words: Word[]): string[] {
  const out: string[] = [];
  words.forEach((a, i) =>
    words.slice(i + 1).forEach((b) => {
      if (a.label === b.label) return;
      const [w, h] = [Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l), Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t)];
      if (w > DRIFT_PX && h > DRIFT_PX) out.push(`“${a.text}” and “${b.text}” by ${w.toFixed(0)}x${h.toFixed(0)} px`);
    }),
  );
  return out;
}
const tall = (w: Word) => w.px >= LEAST_PX - 0.05;
/** Whether words write a figure the panel gives, each at its own precision: 19.9 writes 19.87, and 20 says too little to tell. */
const writes = (text: string, figure: string) => {
  const half = (n: string) => 0.5 * 10 ** -(n.split('.')[1] ?? '').length;
  const plain = (n: string) => n.replace(/,/g, '');
  const f = plain(figure);
  return (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map(plain).some((n) => n.replace(/^0+|\./g, '').length >= 3 && Math.abs(+n - +f) <= half(n) + half(f));
};
const sized = (words: Word[]) => [...new Set(words.map((w) => `“${w.text}” ${w.px.toFixed(1)} px`))].join(', ');

/**
 * The cooling water loop fitted at 1280x800 with the inspector open.
 *
 * The repaired build: the selected unit's tag and the traced quantity with its unit of measure are at least 12 CSS
 * pixels tall once every transform is counted; so do the changes, in a comparison, on the branches that changed. The
 * readings the trace depends on stand as tall where the drawing writes them, and in the panel where it has no room
 * for them. Every branch still shows its unit's tag, and no two words of the drawing lie on each other.
 */
async function readable(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const runs = [await g.warm(), await g.cool()];
  const on = g.sheet.loops.find((l) => l.id === LOOP)!.users;
  const [users, beside] = [on.filter(branched).map((u) => u.unitId), on.filter((u) => !branched(u)).map((u) => u.unitId)];
  const fitted = async (v: View) => {
    await v.page.keyboard.press('f');
    await still(v);
    const open = (await v.t('sheet-side').count()) > 0;
    const [words, p] = [await v.page.evaluate(readWords), await place(v)];
    if (!open) throw new Error('the inspector is closed');
    return { words, p };
  };
  const everyBranch = (what: string, words: Word[]) => {
    const named = (u: string) => words.some((w) => w.of === 'tag' && w.owner === u && w.text === u && w.inside);
    const [without, bare] = [users.filter((u) => !named(u)), beside.filter((u) => !named(u))];
    c.hold(!without.length, `${what}, the branches`, without.length ? `no tag in sight for ${without.join(', ')}` : `a tag in sight for each of ${users.join(', ')}, ${sized(words.filter((w) => w.of === 'tag' && w.owner === users[0])).split('” ')[1]}`);
    if (bare.length) c.note(`${what}: ${bare.join(', ')}, beside the loop with no branch of it, shows no tag in sight`);
    const over = onEachOther(words);
    c.hold(!over.length, `${what}, words on words`, over.length ? `${over.length}: ${over.slice(0, 4).join('; ')}` : `none among ${words.length} lines`);
  };

  await c.scene('a traced duty on the fitted loop', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await openLoop(v, LOOP);
    const { words, p } = await fitted(v);
    await c.picture(v, 'traced loop');
    const figure = /\d[\d,]*(\.\d+)?/.exec(p.value)?.[0];
    if (!figure) throw new Error(`the trace gives no figure: “${p.value}”`);
    const sight = words.filter((w) => w.inside);
    const tag = sight.filter((w) => w.of === 'tag' && w.owner === x.id);
    c.hold(tag.length > 0 && tag.every(tall), 'the selected unit’s tag', `${sized(tag) || 'none in sight'}, camera at ${((p.camera?.k ?? 0) * 100).toFixed(1)} %`);
    const quantity = sight.filter((w) => ['lead', 'callout', 'chip', 'reading'].includes(w.of) && writes(w.text, figure));
    c.hold(quantity.length > 0 && quantity.every(tall), 'the traced quantity', `${sized(quantity) || `${figure} is nowhere in sight on the drawing`}, ${p.value} in the panel`);
    const inputs = sight.filter((w) => w.of === 'callout' && !writes(w.text, figure));
    const listed = await v.t('trace-panel').getByTestId('trace-row').count();
    c.hold(listed > 0 && inputs.every(tall), 'the readings it rests on', `${sized(inputs) || 'none on the drawing'}, ${listed} in the panel`);
    const numbers = sight.filter((w) => w.of === 'number' && !tall(w));
    if (numbers.length) c.note(`the numbers in circles that tie the two together are ${numbers[0].px.toFixed(1)} px tall`);
    everyBranch('a traced duty', words);
  });

  await c.scene('a comparison on the fitted loop', async (look) => {
    const [one, two] = await Promise.all(runs.map((r) => sheetOf(g.project, r.run)));
    const v = await look(SMALL);
    await openRun(v, g.project, runs[0].run);
    await openLoop(v, LOOP);
    await compareWith(v, runs[1].run);
    const { words, p } = await fitted(v);
    await c.picture(v, 'compared loop');
    for (const { id } of movedBetween(one, two)) {
      const change = changeAt(words, id).filter((w) => w.inside);
      c.hold(change.length > 0 && change.every(tall), `${id}'s change`, `${sized(change) || 'none in sight on the drawing'}, camera at ${((p.camera?.k ?? 0) * 100).toFixed(1)} %`);
    }
    everyBranch('a comparison', words);
  });
  c.tell(`${x.id}'s tag, its traced duty and the changes stand at ${LEAST_PX} px or more at ${SMALL.width}x${SMALL.height}, every branch named, no word on another`);
}

// ── [probe-framed] ───────────────────────────────────────────────────

/**
 * A probe between the exchanger and the fermentor two streams on, asked both ways round, at two window sizes, with and
 * without a held pin.
 *
 * The repaired build: when the answer is up, each end's drawing, tag, name and letter stand whole inside the canvas,
 * clear of the title, the lenses, the legend, the tools, the held pin and the minimap, with both tags tall enough to
 * read, and so stand the drawing and the tag of every unit on the path the service found between them. Where both ends
 * stand clear before the question, the question moves nothing. A drawing the person has moved by hand while the answer
 * was on its way stays where they put it, once the answer comes and as the pointer goes over what it names.
 */
async function probeFramed(c: Case, g: Ground): Promise<void> {
  const [a, b] = [g.exchanger.id, g.fermentor];
  const px = (words: Word[], unit: string) => Math.min(...words.filter((w) => w.of === 'tag' && w.owner === unit).map((w) => w.px));
  for (const size of [WIDE, SMALL])
    for (const pinned of [false, true])
      for (const [from, to] of [[a, b], [b, a]]) {
        const what = `${from} to ${to} at ${size.width}x${size.height}${pinned ? ' with a held pin' : ''}`;
        await c.scene(what, async (look) => {
          const v = await look(size, g.signed);
          await openRun(v, g.project, g.base.run);
          if (pinned) {
            await find(v, a);
            await trace(v, g.exchanger.dutyRef);
            await keepPin(v);
          }
          const { path } = await askBetween(v, from, to);
          const between = path.filter((u) => u !== from && u !== to);
          if (!between.length) throw new Error(`the service found no path from ${from} to ${to}, so there is none to keep in sight`);
          const f = await v.page.evaluate(readFrame, [from, to] as [string, string]);
          if (pinned && !f.over['held pin']) throw new Error('the pin is held no longer, so this scene is the one without it');
          const words = await v.page.evaluate(readWords);
          await c.picture(v, what);
          const wrong = [...outOfFrame(f, ['drawing', 'tag', 'name', 'letter']), ...[from, to].filter((u) => px(words, u) < LEAST_PX - 0.05).map((u) => `${u}'s tag is ${px(words, u).toFixed(1)} px tall, under ${LEAST_PX}`)];
          c.hold(!wrong.length, what, wrong.length ? short(wrong.join('; '), 420) : `both whole, clear of ${Object.keys(f.over).join(', ')}, their tags ${[from, to].map((u) => px(words, u).toFixed(1)).join(' and ')} px tall`);
          const way = { ...f, ends: (await Promise.all(between.map((u) => v.page.evaluate(readFrame, [u, u] as [string, string])))).map((x) => x.ends[0]) };
          const off = outOfFrame(way, ['drawing', 'tag']);
          c.hold(!off.length, `${what}, the way between`, off.length ? short(off.join('; '), 300) : `${path.join(' > ')}, with ${between.join(', ')} whole and clear`);
        });
      }

  await c.scene('the camera in a person’s hand', async (look) => {
    const v = await look(WIDE);
    const frame = () => v.page.evaluate(readFrame, [a, b] as [string, string]);
    const middle = (r: Rect) => [(r.l + r.r) / 2, (r.t + r.b) / 2] as const;
    /** Space and a drag move the drawing, whatever tool is in hand. */
    const drag = async (dx: number, dy: number) => {
      const [x, y] = middle((await frame()).canvas);
      await v.t('sheet-canvas').focus();
      await v.page.mouse.move(x - dx / 2, y - dy / 2);
      await v.page.keyboard.down('Space');
      await v.page.mouse.down();
      await v.page.mouse.move(x + dx / 2, y + dy / 2, { steps: 8 });
      await v.page.mouse.up();
      await v.page.keyboard.up('Space');
      return place(v);
    };
    await openRun(v, g.project, g.base.run);
    await find(v, a);
    // At its full size, with both ends clear and to be read: a view that leaves nothing to reveal.
    await v.page.keyboard.press('0');
    await still(v);
    const [one, two] = (await frame()).ends.map((e) => middle(e.parts.drawing!));
    const [x, y] = middle((await frame()).canvas);
    const put = await drag(x - (one[0] + two[0]) / 2, y - (one[1] + two[1]) / 2);
    const before = await frame();
    const [hidden] = outOfFrame(before, ['drawing', 'tag', 'name']);
    const words = await v.page.evaluate(readWords);
    const small = [a, b].find((u) => px(words, u) < LEAST_PX - 0.05);
    if (hidden || small) throw new Error(`moved by hand to ${cam(put)}, and ${hidden ?? `${small}'s tag is under ${LEAST_PX} px`}, so the view leaves something to reveal`);
    const late = await holdAnswer(v, (url) => url.pathname.endsWith('/probe'));
    await v.page.keyboard.press('p');
    await v.t('probe-panel').waitFor();
    await v.page.mouse.click(...middle(before.ends[1].parts.drawing!));
    await late.asked;
    const asked = await place(v);
    c.hold(near(asked, put), 'a question between two units that stand clear', `the camera put at ${cam(put)}, then at ${cam(asked)}`);
    const moved = await drag(before.canvas.l - before.ends[0].parts.drawing!.r - 20, 0);
    if (!outOfFrame(await frame(), ['drawing']).length) throw new Error('the drag left both ends in sight, so nothing would bring them back');
    await late.release();
    await v.page.locator('[data-testid=sheet-question] text').filter({ hasText: /^\s*B\s*$/ }).waitFor();
    const answered = await place(v);
    c.hold(near(answered, moved), 'an answer that comes after the drawing was moved by hand', `moved to ${cam(moved)} with ${a} out of sight, then at ${cam(answered)}`);
    await v.page.mouse.move(...middle((await frame()).ends[1].parts.drawing!), { steps: 4 });
    const hovered = await place(v);
    c.hold(near(hovered, moved), `the pointer going over ${b}`, `at ${cam(hovered)}`);
  });
  c.tell(`${a} and ${b} stand whole both ways round at both sizes, with a held pin and without, the way between them in sight; the camera stays where a person puts it`);
}

// ── [compare-framed] ─────────────────────────────────────────────────

/** When a press comes: as soon as its button is there, or in the instant the drawing's camera comes to rest. */
type Moment = 'at once' | 'as the drawing rests';
/**
 * Opens a loop from its row, the runs drawer from its key and a run from its line, each at its moment. The presses are
 * made in the page, since the way there from outside takes longer than the frame they are meant for. The page calls the
 * drawing at rest 90 ms after its camera last moved, so a wait set after its own, for as long, ends right behind it.
 */
function pressInTime([loop, run, drawer, row]: [string, string, Moment, Moment]): Promise<void> {
  const there = async (q: string) => {
    for (;;) {
      const e = document.querySelector<HTMLElement>(q);
      if (e) return e;
      await new Promise(requestAnimationFrame);
    }
  };
  const moment = (when: Moment) =>
    new Promise<void>((go) => {
      if (when === 'at once') return go();
      const seen = new MutationObserver(() => wait());
      const rested = () => {
        seen.disconnect();
        go();
      };
      let timer = 0;
      const wait = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(rested, 90);
      };
      seen.observe(document.querySelector('[data-testid=sheet-canvas] svg > g')!, { attributes: true, attributeFilter: ['transform'] });
      wait();
    });
  return (async () => {
    (await there(`[data-testid=loop-choice][data-loop="${loop}"]`)).click();
    await there(`[data-testid=sheet-canvas][data-scope="loop:${loop}"]`);
    await moment(drawer);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    const line = await there(`[data-testid=run-row][data-run="${run}"] button`);
    await moment(row);
    line.click();
  })();
}

/**
 * At 1280x800 with the inspector closed, a cooling loop is opened from the plant and two runs are compared straight
 * after: with nothing in hand and with a unit of the loop selected, with both records read before and with the second
 * held back until the drawing rests, at three moments, with motion and without.
 *
 * The repaired build: a loop that was fitted is fitted alongside the comparison. Every symbol, every tag, both ends of
 * every branch and what the changed branches say stand whole in the free canvas, and Fit has nothing left to move. After
 * that the sides and Swap move no symbol and no pipe's end. A view set by hand, before the runs are asked for or while
 * the second is on its way, stays where it was put, with a unit in hand that is in sight there as well. Back from the
 * comparison the loop is whole again, as it was left, whatever was moved alongside the panel.
 */
async function compareFramed(c: Case, g: Ground): Promise<void> {
  const runs = [(await g.warm()).run, (await g.cool()).run];
  const [one, two] = await Promise.all(runs.map((r) => sheetOf(g.project, r)));
  const users = one.loops.find((l) => l.id === LOOP)!.users;
  const branches = users.flatMap(pipesOf);
  /** The run on the sheet and the one laid alongside it. A project is read from its newest run on, so what is to come late is the older. */
  const pair = (warm: boolean) => (warm ? runs : [runs[1], runs[0]]);
  const comesLate = (v: View) => holdAnswer(v, (url) => url.pathname.endsWith('/sheet') && decodeURIComponent(url.pathname).includes(runs[0].sff!.recordId));

  /** The plant with the inspector closed and the list of loops open. */
  const ready = async (v: View, { warm, motion, chosen }: { warm: boolean; motion: boolean; chosen: string | null }) => {
    await v.page.emulateMedia({ reducedMotion: motion ? 'no-preference' : 'reduce' });
    const [here, beside] = pair(warm);
    if (warm) await openRun(v, g.project, beside);
    await openRun(v, g.project, here);
    if (chosen) await find(v, chosen);
    if (await v.t('sheet-side').count()) await v.page.keyboard.press('i');
    await v.t('sheet-side').waitFor({ state: 'detached' });
    await still(v, 24);
    await v.t('utilities').click();
    await v.page.locator(`[data-testid=loop-choice][data-loop="${LOOP}"]`).waitFor();
  };
  const press = (v: View, run: Run, drawer: Moment, row: Moment) => v.page.evaluate(pressInTime, [LOOP, run.id, drawer, row] as [string, string, Moment, Moment]);
  const up = async (v: View) => {
    await v.t('compare-panel').waitFor();
    return place(v);
  };
  const framed = async (v: View, what: string) => {
    const at = await up(v);
    const spots = await v.page.evaluate(readSpots);
    const symbols = [...new Set(Object.keys(spots.at).filter((k) => / body$/.test(k)).map((k) => k.split(' ')[0]))];
    const lacking = [...users.map((u) => u.unitId).filter((u) => !symbols.includes(u)), ...branches.filter((b) => !spots.branches.includes(b))];
    if (lacking.length) throw new Error(`the loop draws nothing for ${lacking.join(', ')}`);
    const frames = await Promise.all(symbols.map((u) => v.page.evaluate(readFrame, [u, u] as [string, string])));
    const f = { ...frames[0], ends: frames.map((x) => x.ends[0]) };
    const ends = branches.filter((b) => ['start', 'end'].some((e) => {
      const p = spots.at[`${b} ${e}`];
      return !p || p.x < f.canvas.l || p.x > f.canvas.r || p.y < f.canvas.t || p.y > f.canvas.b;
    }));
    const words = (await v.page.evaluate(readWords)).filter((w) => w.inside);
    const unsaid = movedBetween(one, two).filter((u) => !changeAt(words, u.id).length).map((u) => u.id);
    await c.picture(v, what);
    const wrong = [...outOfFrame(f, ['drawing', 'tag']), ...ends.map((b) => `${b} runs out of the canvas`), ...unsaid.map((u) => `no change in sight at ${u}`)];
    await v.page.keyboard.press('f');
    const fit = await place(v);
    if (!near(at, fit)) wrong.push(`the camera stood at ${cam(at)}, and Fit takes it to ${cam(fit)}`);
    c.hold(!wrong.length, what, wrong.length ? short(wrong.join('; '), 420) : `${symbols.length} symbols, ${branches.length} pipes and ${movedBetween(one, two).length} changes in the free canvas, at ${cam(at)}`);
    return spots;
  };

  for (const chosen of [null, g.exchanger.id]) {
    const hand = chosen ? `${chosen} in hand` : 'nothing in hand';
    const all: [string, { warm: boolean; motion: boolean }, Moment, Moment][] = [
      ['both read before', { warm: true, motion: true }, 'at once', 'at once'],
      ['both read before, the runs opened as the loop comes to rest', { warm: true, motion: true }, 'as the drawing rests', 'at once'],
      ['both read before, the run chosen as the loop comes to rest beside the runs', { warm: true, motion: true }, 'at once', 'as the drawing rests'],
      ['both read before, with less motion', { warm: true, motion: false }, 'at once', 'at once'],
      ['the second read late', { warm: false, motion: true }, 'at once', 'at once'],
    ];
    for (const [how, state, drawer, row] of all)
      await c.scene(`${hand}, ${how}`, async (look) => {
        const v = await look(SMALL);
        await ready(v, { ...state, chosen });
        const late = state.warm ? null : await comesLate(v);
        await press(v, pair(state.warm)[1], drawer, row);
        if (late) {
          await late.asked;
          await still(v, 24);
          await late.release();
        }
        const first = await framed(v, `${hand}, ${how}`);
        if (state.motion) return;
        const far: string[] = [];
        const seen = async (step: string) => {
          await still(v);
          const now = await v.page.evaluate(readSpots);
          for (const [k, a] of Object.entries(first.at)) {
            const b = now.at[k];
            if (/ tag$/.test(k) && !b) continue;
            if (!b || Math.hypot(a.x - b.x, a.y - b.y) > DRIFT_PX) far.push(`${k} at ${step}`);
          }
        };
        await showSide(v, 'Baseline');
        await seen('the baseline');
        await showSide(v, 'Alternative');
        await seen('the alternative');
        await swapSides(v);
        await seen('Swap');
        c.hold(!far.length, `${hand}, the sides and Swap`, far.length ? short(far.join(', '), 300) : `every symbol and every pipe's end within ${DRIFT_PX} px of where the comparison drew it`);
      });
  }

  const drag = async (v: View) => {
    const box = (await v.t('sheet-canvas').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    const was = await place(v);
    await v.t('sheet-canvas').focus();
    await v.page.mouse.move(x, y);
    await v.page.keyboard.down('Space');
    await v.page.mouse.down();
    await v.page.mouse.move(x - 130, y + 40, { steps: 6 });
    await v.page.mouse.up();
    await v.page.keyboard.up('Space');
    const put = await place(v);
    if (near(was, put)) throw new Error('the drag moved nothing');
    return put;
  };
  for (const [when, warm, chosen] of [['before the runs are asked for', true, null], ['while the second run is on its way', false, null], ['before the runs are asked for', true, g.exchanger.id]] as const) {
    const what = `a view set by hand ${when}, ${chosen ? `${chosen} in hand and in sight` : 'nothing in hand'}`;
    await c.scene(what, async (look) => {
      const v = await look(SMALL);
      await ready(v, { warm, motion: true, chosen });
      const late = warm ? null : await comesLate(v);
      await v.page.locator(`[data-testid=loop-choice][data-loop="${LOOP}"]`).click();
      await v.page.locator(`[data-testid=sheet-canvas][data-scope="loop:${LOOP}"]`).waitFor();
      await still(v, 24);
      const before = warm ? await drag(v) : null;
      await v.page.keyboard.press('c');
      await v.page.locator(`[data-testid=run-row][data-run="${pair(warm)[1].id}"]`).getByRole('button').first().click();
      await late?.asked;
      const put = before ?? (await drag(v));
      await late?.release();
      const now = await up(v);
      c.hold(near(now, put), what, `put at ${cam(put)}, and at ${cam(now)} beside the comparison`);
    });
  }
  await c.scene('back from a comparison asked for at once and moved by hand', async (look) => {
    const v = await look(SMALL);
    await ready(v, { warm: true, motion: true, chosen: null });
    await press(v, pair(true)[1], 'at once', 'at once');
    await up(v);
    await drag(v);
    await v.page.keyboard.press('c');
    await v.t('compare-panel').waitFor({ state: 'detached' });
    await v.t('sheet-side').waitFor({ state: 'detached' });
    const at = await place(v);
    await v.page.keyboard.press('f');
    const fit = await place(v);
    c.hold(near(at, fit), 'back from a comparison asked for at once and moved by hand', `the loop comes back at ${cam(at)}, and Fit has it at ${cam(fit)}`);
  });
  c.tell(`the whole loop stands in the free canvas beside its comparison at ${SMALL.width}x${SMALL.height}, however soon it is asked for, and a view set by hand stays`);
}

// ── [focus] ──────────────────────────────────────────────────────────

/** What has the keyboard: its test id, else its label, its id or its words. */
const focusedOn = (v: View) =>
  v.page.evaluate(() => {
    const e = document.activeElement;
    return !e || e === document.body ? 'nothing' : e.getAttribute('data-testid') || e.getAttribute('aria-label') || (e.id && `#${e.id}`) || (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  });

/** How many pixels of two pictures of one place differ by more than a tenth of the range. An edge drawn again stays far under that. */
const changedPx = (v: View, a: Buffer, b: Buffer) =>
  v.page.evaluate(
    async (both) => {
      const [one, two] = await Promise.all(
        both.map(async (png) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))], { type: 'image/png' }));
          const on = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
          on.drawImage(image, 0, 0);
          return on.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      const far = (i: number) => Math.abs(one[i] - two[i]) > 25;
      let n = 0;
      for (let i = 0; i < one.length; i += 4) if (far(i) || far(i + 1) || far(i + 2)) n++;
      return n;
    },
    [a.toString('base64'), b.toString('base64')],
  );
/** The fewest pixels that make a mark a person can see. */
const MARK_PX = 20;

/** Whether a person sees where the keyboard is: what has it is pictured with it, without it and with it again. */
async function shown(v: View): Promise<boolean> {
  const at = await v.page.evaluateHandle(() => document.activeElement as HTMLElement);
  const [box, size] = [await at.boundingBox(), v.page.viewportSize()!];
  if (!box) return false;
  // A ring may stand a few pixels outside.
  const [x, y] = [Math.max(0, box.x - 6), Math.max(0, box.y - 6)];
  const clip = { x, y, width: Math.min(size.width, box.x + box.width + 6) - x, height: Math.min(size.height, box.y + box.height + 6) - y };
  const picture = () => v.page.screenshot({ clip, animations: 'disabled' });
  const held = await picture();
  await at.evaluate((e) => e.blur());
  const left = await picture();
  await at.evaluate((e) => e.focus({ preventScroll: true }));
  if ((await changedPx(v, held, await picture())) >= MARK_PX) throw new Error(`${await focusedOn(v)} changes by itself, so two pictures of it tell nothing of the keyboard`);
  return (await changedPx(v, held, left)) >= MARK_PX;
}

/**
 * Closing gives the keyboard back to what opened the thing that closed, and a person sees where it is.
 *
 * The repaired build: the value editor gives it back to the button that opened it, a probe and the scales to the
 * drawing they were asked from, and the runs drawer to the run's line in the title. A probe put away by the button in
 * its panel may leave it in that panel, which stays open. Wherever it goes, a mark on the page shows it there.
 */
async function focus(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const back = async (v: View, what: string, to: string, orPanel = false) => {
    const home = async () => (await focusedOn(v)) === to || (orPanel && (await v.page.evaluate(() => !!document.activeElement?.closest('#sheet-panel'))));
    await until(home, 3000);
    // It has to stay there: what takes the panel next may ask for the keyboard as well.
    await still(v);
    const [on, there, seen] = [await focusedOn(v), await home(), await shown(v)];
    c.hold(there && seen, what, !there ? `opened from ${to}, and the keyboard is on ${on}` : seen ? `the keyboard is on ${on}, with its mark` : `the keyboard is on ${on}, and nothing on the page shows it there`);
  };
  await c.scene('closing', async (look) => {
    const v = await look();
    await openRun(v, g.project, g.base.run);

    await find(v, x.id);
    await trace(v, x.inputRef);
    await v.t('try-change-go').first().focus();
    await v.page.keyboard.press('Enter');
    await v.t('change-editor').waitFor();
    c.hold((await focusedOn(v)) === 'change-value', 'the value editor, opened', `the keyboard is on ${await focusedOn(v)}`);
    await v.page.keyboard.press('Escape');
    await v.t('change-editor').waitFor({ state: 'detached' });
    await back(v, 'the value editor, closed', 'try-change-go');

    await v.t('run-line').focus();
    await v.page.keyboard.press('Enter');
    await v.t('runs-drawer').waitFor();
    await v.t('runs-drawer').getByRole('button', { name: 'Close runs' }).focus();
    await v.page.keyboard.press('Enter');
    await v.t('runs-drawer').waitFor({ state: 'detached' });
    await back(v, 'the runs drawer, closed', 'run-line');
  });
  await c.scene('closing a probe', async (look) => {
    const v = await look();
    await openRun(v, g.project, g.base.run);
    for (const [how, orPanel, close] of [
      ['by Escape', false, () => v.page.keyboard.press('Escape')],
      [
        'by its own button',
        true,
        async () => {
          await v.t('probe-panel').getByRole('button', { name: /close probe/i }).first().focus();
          await v.page.keyboard.press('Enter');
        },
      ],
    ] as const) {
      await find(v, x.id);
      await v.t('sheet-canvas').focus();
      await v.page.keyboard.press('p');
      await v.t('probe-panel').waitFor();
      await find(v, g.fermentor);
      await v.page.locator('[data-testid=sheet-question] text').filter({ hasText: /^\s*B\s*$/ }).waitFor();
      await close();
      await v.t('probe-panel').waitFor({ state: 'detached' });
      await back(v, `a probe, put away ${how}`, 'sheet-canvas', orPanel);
    }
  });
  await c.scene('closing the scales', async (look) => {
    const v = await look();
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await v.t('sheet-canvas').focus();
    await v.page.keyboard.press('d');
    await v.t('scale-stage').waitFor();
    await still(v);
    await v.t('scale-return').focus();
    await v.page.keyboard.press('Enter');
    await v.t('scale-stage').waitFor({ state: 'detached' });
    await back(v, 'the scales, left by Return', 'sheet-canvas');
  });
  c.tell('the value editor, the runs drawer, a probe and the scales each give the keyboard back, and the page shows where it is');
}

// ── [keys] ───────────────────────────────────────────────────────────

/** Whether what has the keyboard is inside this. */
const inside = (v: View, css: string) => v.page.evaluate((q) => !!document.activeElement?.closest(q), css);

/** What the keys, the presses and the wheel do on the sheet, one act each. */
async function keys(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const press = (v: View, ...names: string[]) => names.reduce((p, k) => p.then(() => v.page.keyboard.press(k)), Promise.resolve());
  const start = async (look: (size?: { width: number; height: number }) => Promise<View>, size?: { width: number; height: number }) => {
    const v = await look(size);
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await v.t('sheet-canvas').focus();
    return v;
  };
  /** The keyboard comes to a place and a mark shows it there. */
  const lands = async (v: View, what: string, css: string) => {
    await until(() => inside(v, css), 3000);
    await still(v);
    const [there, seen] = [await inside(v, css), await shown(v)];
    c.hold(there && seen, what, `the keyboard is on ${await focusedOn(v)}${seen ? ', with its mark' : ', and nothing on the page shows it there'}`);
  };
  const DRAWING = '[data-testid=sheet-canvas]';

  await c.scene('where the keyboard goes', async (look) => {
    const v = await look();
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await lands(v, 'Find, which opens the side panel too', DRAWING);
    await press(v, 'Enter');
    await lands(v, 'Enter on a unit chosen', '#sheet-panel');
    await press(v, 'i');
    await v.t('sheet-side').waitFor({ state: 'detached' });
    await lands(v, 'the side panel, closed from inside', DRAWING);
    await v.t('edge-inspector').focus();
    await press(v, 'Enter');
    await v.t('unit-panel').waitFor();
    await lands(v, 'the side panel, opened from its tab', '#sheet-panel');

    await v.t('sheet-canvas').focus();
    await press(v, 'c');
    await v.t('runs-drawer').waitFor();
    await lands(v, 'C, which asks what to compare with', '[data-testid=runs-drawer]');
    await press(v, 'Escape');
    await v.t('runs-drawer').waitFor({ state: 'detached' });
    await lands(v, 'that drawer, closed', DRAWING);
    await press(v, 's');
    await v.t('streams-drawer').waitFor();
    await lands(v, 'S, the stream table', '[data-testid=stream-line]');
    await press(v, 's');
    await v.t('streams-drawer').waitFor({ state: 'detached' });
    await lands(v, 'the stream table, closed by S again', DRAWING);

    await press(v, 'u');
    await v.t('loop-list').waitFor();
    await press(v, 'Escape');
    await v.t('loop-list').waitFor({ state: 'detached' });
    await lands(v, 'the Utilities menu, opened by U and closed', DRAWING);
    await press(v, 'u');
    await v.t('loop-choice').first().waitFor();
    await v.t('loop-choice').first().focus();
    await press(v, 'Enter');
    await until(() => v.page.evaluate(() => document.querySelector<HTMLElement>('[data-testid=sheet-canvas]')?.dataset.scope?.startsWith('loop:') ?? false), 3000);
    await lands(v, 'a loop chosen from the keyboard', DRAWING);
  });
  await c.scene('a question from its button', async (look) => {
    const v = await start(look);
    await v.t('tool-probe').focus();
    await press(v, 'Enter');
    await v.t('probe-panel').waitFor();
    await lands(v, 'Probe, which waits for a second thing', DRAWING);
    await press(v, 'ArrowRight', 'Enter');
    const said = await until(() => v.page.evaluate(() => /comes before|comes after|No path|path/i.test(document.querySelector<HTMLElement>('[data-testid=probe-panel]')?.innerText ?? '')), 8000);
    c.hold(said, 'an arrow and Enter answer it', said ? 'the panel says how the two are related' : 'the question still waits');
  });
  await c.scene('Find over the shortcuts', async (look) => {
    const v = await start(look);
    await press(v, '?');
    await v.page.getByRole('dialog').waitFor();
    await press(v, 'Control+k');
    await v.page.keyboard.type(x.id);
    const typed = await v.page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value ?? null);
    c.hold(typed === x.id, 'what is typed lands in Find', `Find holds ${JSON.stringify(typed)}`);
    await press(v, 'Escape');
    await lands(v, 'Escape puts Find away and leaves the shortcuts', '[role=dialog][aria-modal=true]');
    await press(v, 'Escape');
    await lands(v, 'a second Escape puts the shortcuts away', DRAWING);
  });

  // ── one act at a time ──
  const view = async (v: View) => (await v.page.evaluate(readPlace)).camera;
  const same = (a: Place['camera'], b: Place['camera']) => !!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.k - b.k) < 0.001;
  const said = (k: Place['camera']) => (k ? `${k.x.toFixed(0)}, ${k.y.toFixed(0)} at ${k.k.toFixed(3)}` : 'no camera');
  const open = (v: View, id: string) => v.t(id).count().then((n) => n > 0);
  /** A bare spot of the drawing: nothing is chosen by a press there. */
  const paper = (v: View) =>
    v.page.evaluate(() => {
      const el = document.querySelector('[data-testid=sheet-canvas]')!;
      const r = el.getBoundingClientRect();
      for (let y = r.bottom - 150; y > r.top + 200; y -= 20)
        for (let x = r.left + 40; x < r.right - 340; x += 20) {
          const free = [-24, 0, 24].every((dx) => [-24, 0, 24].every((dy) => {
            const hit = document.elementFromPoint(x + dx, y + dy);
            return hit?.closest('svg')?.parentElement === el && !hit.closest('[data-pick]');
          }));
          if (free) return { x, y };
        }
      return { x: r.left + 60, y: r.top + r.height * 0.6 };
    });
  await c.scene('Escape', async (look) => {
    const v = await start(look);
    await trace(v, x.inputRef);
    await v.t('sheet-canvas').focus();
    await press(v, 's');
    await v.t('streams-drawer').waitFor();
    await v.page.getByLabel('Find a stream').click();
    await v.page.keyboard.type(x.inlet);
    await press(v, 'Escape');
    c.hold((await inside(v, '[data-testid=streams-drawer]')) && (await focusedOn(v)) !== 'Find a stream', 'with the caret in the stream table’s field, the first leaves the field', `the keyboard is on ${await focusedOn(v)}`);
    await press(v, 'Escape');
    await until(async () => !(await open(v, 'streams-drawer')), 2000);
    const [table, value] = [await open(v, 'streams-drawer'), await open(v, 'trace-panel')];
    c.hold(!table && value, 'the next closes the table over the open value', `the table is ${table ? 'open' : 'closed'}, the value ${value ? 'open' : 'closed'}`);

    const at = await paper(v);
    await v.t('sheet-canvas').focus();
    await v.page.mouse.move(at.x, at.y);
    // Shift as the button goes down draws a shape; without it the same drag moves the drawing.
    await v.page.keyboard.down('Shift');
    await v.page.mouse.down();
    await v.page.keyboard.up('Shift');
    await v.page.mouse.move(at.x + 260, at.y, { steps: 5 });
    await v.page.mouse.move(at.x + 260, at.y - 260, { steps: 5 });
    const drawn = await v.page.locator('.of-band').count();
    await press(v, 'Escape');
    await v.page.mouse.move(at.x, at.y - 260, { steps: 5 });
    const left = await v.page.locator('.of-band').count();
    await v.page.mouse.up();
    await still(v);
    const selected = await open(v, 'region-panel');
    c.hold(drawn === 1 && left === 0 && !selected && (await open(v, 'trace-panel')), 'a shape half drawn goes, and the value stays', `${drawn} shape was drawn, ${left} follow the pointer after it, ${selected ? 'units were' : 'nothing was'} selected, and the panel holds ${(await v.page.evaluate(readPlace)).panel || 'nothing'}`);

    const from = await view(v);
    await v.page.mouse.move(at.x, at.y);
    await v.page.mouse.down();
    await v.page.mouse.move(at.x + 120, at.y - 40, { steps: 5 });
    const away = await view(v);
    await press(v, 'Escape');
    await v.page.mouse.move(at.x + 200, at.y - 40, { steps: 5 });
    await v.page.mouse.up();
    await still(v);
    const now = await view(v);
    c.hold(!same(from, away) && same(from, now) && (await open(v, 'trace-panel')), 'a drawing half dragged goes back to where it was, and the value stays', `it stood at ${said(from)} and stands at ${said(now)}`);
  });
  await c.scene('a probe begun again, and one begun on a value', async (look) => {
    const v = await start(look);
    await press(v, 'p', 'ArrowRight', 'ArrowRight', 'Escape', 'p', 'Enter');
    await still(v);
    const second = await v.page.evaluate(() => /select the second item/i.test(document.querySelector<HTMLElement>('[data-testid=probe-panel]')?.innerText ?? ''));
    c.hold(second, 'Enter after a probe called off answers nothing', second ? 'the question waits for its second thing' : 'the thing lit before answered it');
    await press(v, 'Escape', 'ArrowRight');
    const beside = await v.page.evaluate(() => document.querySelector<HTMLElement>('[data-testid=unit-panel]')?.dataset.unit ?? null);
    await find(v, x.id);
    await trace(v, x.inputRef);
    await v.t('sheet-canvas').focus();
    await press(v, 'p', 'ArrowRight');
    const lit = async () => /Second: (\S+?),/.exec((await v.t('sheet-heard').textContent()) ?? '')?.[1] ?? null;
    await until(async () => (await lit()) === beside, 2000);
    c.hold((await lit()) === beside, 'an arrow sets out from the unit the value stands on', `from ${x.id} it comes to ${await lit()}; with ${x.id} alone chosen it comes to ${beside}`);
  });
  await c.scene('keys with nothing to act on, and what a key says over an open value', async (look) => {
    const v = await look();
    await openRun(v, g.project, g.base.run);
    await v.t('sheet-canvas').focus();
    const toasts = () => v.page.evaluate(() => [...document.querySelectorAll('.fixed[aria-live=polite] > div')].map((e) => (e as HTMLElement).innerText.trim()));
    for (const [k, words] of [['n', /unit or area first/], [']', /unit or stream first/], ['b', /no previous view/]] as const) {
      await press(v, k);
      await until(async () => (await toasts()).some((t) => words.test(t)), 2000);
      const told = (await toasts()).pop() ?? 'nothing';
      c.hold(words.test(told), `${k} with nothing to act on says why`, told);
    }
    await find(v, x.id);
    await trace(v, x.inputRef);
    await v.t('sheet-canvas').focus();
    await press(v, ']');
    const strip = await until(() => open(v, 'walk-strip'), 2000);
    c.hold(strip && (await open(v, 'trace-panel')), '] over an open value says what is lit', strip ? short((await v.t('walk-strip').innerText()).replace(/\s+/g, ' '), 60) : 'nothing in the panel says so');
  });
  await c.scene('Previous view', async (look) => {
    const v = await start(look);
    const at = await paper(v);
    /** The camera as a hand left it, then a move, then B. */
    const comes = async (what: string, move: () => Promise<void>) => {
      await v.page.mouse.move(at.x, at.y);
      await v.page.mouse.down();
      await v.page.mouse.move(at.x - 60, at.y + 20, { steps: 4 });
      await v.page.mouse.up();
      await still(v);
      const from = await view(v);
      await v.t('sheet-canvas').focus();
      await move();
      await still(v);
      const there = await view(v);
      await press(v, 'b');
      await until(async () => same(from, await view(v)), 2000);
      const back = await view(v);
      c.hold(!same(from, there) && same(from, back), `B after ${what}`, `from ${said(from)} to ${said(there)}, and back to ${said(back)}`);
    };
    await comes('the key 0', () => press(v, '0'));
    await comes('three presses of Shift and an arrow', () => press(v, 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowDown'));
    await comes('a pinch by two fingers', async () => {
      const wire = await v.ctx.newCDPSession(v.page);
      const fingers = (apart: number) => [-apart, apart].map((dx, id) => ({ x: at.x + 150 + dx, y: at.y - 60, id }));
      await wire.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
      for (const apart of [50, 60, 70]) await wire.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(apart) });
      await wire.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wire.detach();
    });
  });
  await c.scene('a key held, and Caps Lock', async (look) => {
    const v = await start(look);
    for (let i = 0; i < 6; i++) await v.page.keyboard.down('s');
    await v.page.keyboard.up('s');
    await still(v);
    c.hold(await open(v, 'streams-drawer'), 'S held down opens the stream table once', (await open(v, 'streams-drawer')) ? 'it stands open' : 'it was opened and closed again');
    if (!(await open(v, 'streams-drawer'))) await press(v, 's');
    await v.t('streams-drawer').waitFor();
    // With Caps Lock on, the key writes a capital with no Shift held.
    await v.t('sheet-canvas').focus();
    await press(v, 'S');
    await until(async () => !(await open(v, 'streams-drawer')), 2000);
    c.hold(!(await open(v, 'streams-drawer')), 'S under Caps Lock closes it', (await open(v, 'streams-drawer')) ? 'it stands open' : 'it is closed');
  });
  await c.scene('Find over the Utilities menu', async (look) => {
    const v = await start(look);
    await press(v, 'u');
    await v.t('loop-list').waitFor();
    await press(v, 'Control+k');
    const gone = await until(async () => !(await open(v, 'loop-list')), 2000);
    c.hold(gone, 'the menu goes as Find comes', gone ? 'Find stands alone' : 'the menu stands under Find');
  });
  await c.scene('a press, a pinch and a finger', async (look) => {
    const v = await start(look);
    const middle = async (l: Locator) => {
      const b = (await l.boundingBox())!;
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    };
    const lens = async () => (await v.page.evaluate(readPlace)).lens;
    const before = await lens();
    const close = await middle(v.page.getByRole('button', { name: 'Close the side panel' }));
    await v.page.mouse.dblclick(close.x, close.y);
    await v.t('sheet-side').waitFor({ state: 'detached' });
    await still(v);
    c.hold((await lens()) === before && !(await open(v, 'sheet-side')), 'the side panel’s Close, pressed twice, closes it and presses nothing else', `the lens was ${before} and is ${await lens()}`);

    const wire = await v.ctx.newCDPSession(v.page);
    for (const [what, l] of [['the lenses', v.t('lens-process')], ['the tools', v.t('tool-pick')]] as const) {
      const [on, from] = [await middle(l), await view(v)];
      await wire.send('Input.synthesizePinchGesture', { ...on, scaleFactor: 1.4, gestureSourceType: 'mouse' });
      await still(v);
      const [page, now] = [await v.page.evaluate(() => window.visualViewport!.scale), await view(v)];
      c.hold(page === 1 && now!.k > from!.k, `a pinch over ${what} magnifies the drawing`, `the page stands at ${Math.round(page * 100)} %, the drawing went from ${from!.k.toFixed(2)} to ${now!.k.toFixed(2)}`);
    }

    await find(v, g.fermentor);
    const unit = await middle(v.page.locator(`[data-testid=sheet-unit][data-unit="${g.fermentor}"] > rect[fill=transparent]`).first());
    await v.t('sheet-canvas').focus();
    await press(v, 'Escape');
    await until(async () => !(await open(v, 'unit-panel')), 2000);
    await wire.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...unit, id: 1 }] });
    for (const dx of [4, 9]) await wire.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: unit.x + dx, y: unit.y, id: 1 }] });
    await wire.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const picked = await until(() => open(v, 'unit-panel'), 2000);
    c.hold(picked, 'a tap whose finger slips 9 px chooses the unit under it', picked ? `${g.fermentor} is open` : 'nothing was chosen');
    await wire.detach();
  });
  await c.scene('a drawer in a narrow window', async (look) => {
    const v = await start(look, { width: 1024, height: 640 });
    await press(v, 'c');
    await v.t('runs-drawer').waitFor();
    await v.t('run-line').focus();
    const covered = () => v.page.evaluate(() => {
      const e = document.activeElement!;
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !!top && !e.contains(top) && !top.contains(e);
    });
    await until(async () => !(await covered()), 2000);
    c.hold(!(await covered()), 'it goes when the keyboard comes to a control it lies on', `the keyboard is on ${await focusedOn(v)}, ${(await covered()) ? 'under the drawer' : 'in sight'}`);
  });
  c.tell('the keyboard is always somewhere a person can see, and each key, press and slide does one thing');
}

// ── [lists] ──────────────────────────────────────────────────────────

/**
 * The lists alongside the drawing say what the drawing says.
 *
 * The repaired build: the package's own run goes by the title's name for it in the Runs drawer and on the held card, whole. One press keeps a comparison as a pin and
 * on a page; the page names the input that was changed in the sheet's own words, says what limits a conclusion, and opens the sheet on the loop, the lens and the
 * selection it was saved with. Opened again from Pins in another browser, the comparison says that it is saved. Whether one thing mattered to the held result is read
 * in the side panel, whole, while the held card keeps its size and both things stay in sight. The faint words of an empty field have the contrast of the text round
 * them. The stream table shows each stream's name alongside the column it is sorted by, is one stop for Tab with the arrows between its rows, and lights the row in
 * hand on the drawing. The held card calls a loop by its name. What a person presses in the lists is 24 px at the least. A lens that lists no difference names those
 * that do.
 */
async function lists(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const lens = (v: View) => v.page.evaluate(() => document.querySelector('[data-testid^=lens-][aria-checked=true]')?.getAttribute('data-testid') ?? 'no lens');
  await c.scene('the name of a run', async (look) => {
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, g.base.run);
    const title = squeeze(await v.t('run-line').innerText()).split(' / ')[0];
    await v.t('run-line').click();
    const row = v.page.locator(`[data-testid=run-row][data-run="${g.base.run.id}"]`);
    await row.waitFor();
    const listed = squeeze(await row.getByRole('button').first().locator('span').first().innerText());
    c.hold(listed === title, 'the title and the Runs drawer', `“${title}” and “${listed}”`);
    await v.page.keyboard.press('Escape');
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await v.t('pin-this').first().click();
    const line = v.t('held-run');
    await line.waitFor();
    const [said, room] = [squeeze(await line.innerText()), await line.evaluate((e) => [e.scrollWidth, e.clientWidth])];
    c.hold(said.endsWith(`, ${title}`) && room[0] <= room[1], 'the held card', `“${said}”, ${room[0]} px in ${room[1]}`);
  });
  await c.scene('keeping a comparison', async (look) => {
    const [warm, cool] = [await g.warm(), await g.cool()];
    // A project used before holds the comparison already.
    await dropPins(g.project);
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, warm.run);
    await find(v, x.id);
    await compareWith(v, cool.run);
    await openLoop(v, LOOP);
    await v.t('lens-temperature').click();
    const title = await v.t('compare-names').locator('dd').allTextContents();
    await v.t('compare-keep').focus();
    await v.page.keyboard.press('Enter');
    await v.t('compare-page').waitFor();
    c.hold((await v.t('compare-keep').count()) === 0 && (await focusedOn(v)) === 'compare-kept', 'one press keeps it', `“${squeeze(await v.t('compare-kept').innerText())}” and “${squeeze(await v.t('compare-page').innerText())}”, with the keyboard on ${await focusedOn(v)}`);
    const camera = await v.page.locator('[data-testid=sheet-canvas] svg > g').first().getAttribute('transform');
    await v.t('compare-page').click();
    const page = v.t('proforma-comparison');
    await v.t('comparison-limits').waitFor();
    const [values, words] = [squeeze(await v.t('comparison-values').innerText()), squeeze(await page.innerText())];
    const each = [x.T, coolTo(cool.run, x)].map((T) => `${(T - ZERO_C).toFixed(1)} °C`);
    c.hold(values.includes(`${x.id} temperature`) && each.every((t) => values.includes(t)) && title.every((t) => words.includes(t)), 'its page speaks as the sheet does', short(values.split('Value').pop() ?? values, 200));
    await v.t('comparison-open').click();
    await v.page.locator(`[data-testid=sheet-canvas][data-scope="loop:${LOOP}"]`).waitFor();
    await v.t('compare-page').waitFor();
    await still(v);
    const there = await v.page.locator('[data-testid=sheet-canvas] svg > g').first().getAttribute('transform');
    c.hold((await lens(v)) === 'lens-temperature' && (await v.t('compare-panel').getByText(`At ${x.id}`).count()) === 1 && there === camera, 'opened on the sheet from its page', `${await lens(v)}, ${there === camera ? 'on the camera it was kept at' : `at ${there}, kept at ${camera}`}`);
    await c.picture(v, 'opened from its page');

    const w = await look(WIDE);
    await openRun(w, g.project, g.base.run);
    await w.page.getByRole('button', { name: 'Pins', exact: true }).first().click();
    await w.t('pin-open').filter({ hasText: title[0] }).filter({ hasText: 'Comparison' }).first().click();
    await w.t('compare-panel').waitFor();
    c.hold(await until(async () => (await w.t('compare-page').count()) === 1, 10_000) && (await w.t('compare-keep').count()) === 0, 'opened from Pins in another browser', (await w.t('compare-kept').count()) ? 'it says that it is kept, and leads to its page' : 'it offers to keep it again');
  });
  await c.scene('whether it mattered', async (look) => {
    const v = await look(SMALL, g.signed);
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await keepPin(v);
    await find(v, g.fermentor);
    await v.t('held-matter').waitFor();
    await still(v);
    const card = async () => (await v.t('held').boundingBox())!;
    const was = await card();
    await v.t('held-matter').focus();
    await v.page.keyboard.press('Enter');
    await v.page.locator('[data-testid=influence]:not([data-loading])').waitFor();
    await still(v);
    const now = await card();
    /** The two units' tags in sight: on the glass, under neither the card nor anything else that floats. */
    const seen = await v.page.evaluate(
      (ids) =>
        ids.filter((id) => {
          const tag = document.querySelector(`[data-testid=sheet-unit][data-unit="${id}"] .of-tag rect`)?.getBoundingClientRect();
          const at = tag && document.elementFromPoint(tag.x + tag.width / 2, tag.y + tag.height / 2);
          return !!at?.closest('[data-testid=sheet-canvas]');
        }),
      [x.id, g.fermentor],
    );
    const home = await v.page.locator('[data-testid=influence]').evaluate((e) => {
      const box = e.closest('#sheet-panel');
      return box ? `in the side panel, ${Math.max(0, Math.round(e.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom))} px below its edge` : 'on the drawing';
    });
    c.hold(home.startsWith('in the side panel') && Math.abs(now.height - was.height) <= 2 && seen.length === 2, 'the answer', `${home}; the card is ${Math.round(now.height)} px tall and was ${Math.round(was.height)}; in sight ${seen.join(' and ') || 'neither unit'}`);
    await c.picture(v, 'whether it mattered');
    await v.page.getByRole('button', { name: 'Close the answer' }).last().click();
    await v.t('influence').waitFor({ state: 'detached' });
    c.hold(await until(async () => (await focusedOn(v)) === 'held-matter', 3000), 'the answer, closed', `the keyboard is on ${await focusedOn(v)}`);
    await v.t('side-postdoc').click();
    const faint = await v.t('sheet-ask').evaluate((e) => {
      let paper: Element | null = e;
      while (paper && /, 0\)$|transparent/.test(getComputedStyle(paper).backgroundColor)) paper = paper.parentElement;
      const [on, under] = [getComputedStyle(e, '::placeholder').color, getComputedStyle(paper ?? document.body).backgroundColor];
      const light = (color: string) => {
        const [r, gr, b] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map((n) => (+n / 255 <= 0.04045 ? +n / 255 / 12.92 : ((+n / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      };
      const [a, z] = [light(on), light(under)].sort((p, q) => q - p);
      return { on, under, ratio: (a + 0.05) / (z + 0.05) };
    });
    c.hold(faint.ratio >= 4.5, 'the faint words of an empty field', `${faint.ratio.toFixed(2)}:1, ${faint.on} on ${faint.under}`);
  });
  await c.scene('a loop held, and a unit off it', async (look) => {
    const record = `/api/flowsheets/${g.base.run.sff!.recordId}`;
    const drawn = await got<{ units: { id: string }[]; loops: { id: string; label: string }[] }>(g.project, `${record}/sheet`);
    let off: string | null = null;
    for (const u of drawn.units) {
      const tie = await got<{ relation: string; loop?: unknown }>(g.project, `${record}/probe?${new URLSearchParams({ a: `loop:${LOOP}`, b: `unit:${u.id}` })}`);
      if (tie.relation === 'series' && !tie.loop) { off = u.id; break; }
    }
    if (!off) throw new Error('every unit of the plant stands on the loop');
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, g.base.run);
    await openLoop(v, LOOP);
    await v.page.locator(`[data-testid=sheet-loop-value][data-ref="loop:${LOOP}:load"]`).first().click();
    await v.t('trace-value').first().waitFor();
    await keepPin(v);
    await find(v, off);
    const label = drawn.loops.find((l) => l.id === LOOP)!.label.toLowerCase();
    const said = () => v.t('held-other').innerText().then(squeeze, () => '');
    const told = await until(async () => /(up|down)stream of/.test(await said()), 8000);
    const line = await said();
    c.hold(told && line.includes(`stream of the ${label}`), 'the held card’s name for a loop', `“${short(line, 90)}”`);
  });
  await c.scene('the stream table', async (look) => {
    const v = await look({ width: 1024, height: 640 });
    await openRun(v, g.project, g.base.run);
    await v.page.getByRole('button', { name: 'Streams', exact: true }).first().click();
    const drawer = v.t('streams-drawer');
    await drawer.waitFor();
    await still(v);
    /** The columns whose words are whole between the table's two edges, clear of the name that stays. */
    const columns = () =>
      drawer.evaluate((d) => {
        const box = d.querySelector('table')!.parentElement!.getBoundingClientRect();
        const heads = [...d.querySelectorAll('th')];
        const name = heads[0].getBoundingClientRect();
        const whole = heads.filter((h, i) => { const b = h.querySelector('button')!.getBoundingClientRect(); return b.left >= (i ? name.right : box.left) - 1 && b.right <= box.right + 1; });
        return { whole: whole.map((h) => h.textContent!.replace(/[^\w ]/g, '').trim()), sorted: d.querySelector('[aria-sort]:not([aria-sort=none])')?.textContent?.replace(/[^\w ]/g, '').trim() ?? 'none' };
      });
    const first = await columns();
    c.hold(first.whole.includes(first.sorted) && first.whole.includes('Temperature'), 'the columns in sight at 1024 px', `${first.whole.join(', ')}; sorted by ${first.sorted}`);
    await drawer.getByRole('button', { name: /Volume flow/ }).click();
    await still(v);
    const far = await columns();
    c.hold(far.whole[0] === 'Stream' && far.sorted === 'Volume flow' && far.whole.includes('Volume flow'), 'the far column, with the names beside it', far.whole.join(', '));
    const stops = await drawer.evaluate((d) => [...d.querySelectorAll<HTMLElement>('tbody button')].filter((b) => b.tabIndex >= 0).length);
    c.hold(stops === 1, 'the rows, for Tab', stops === 1 ? 'one stop' : `${stops} stops`);
    const rowAt = (n: number) => drawer.locator('tbody tr').nth(n);
    await rowAt(0).getByRole('button').focus();
    const lit = () => v.page.evaluate(() => [...document.querySelectorAll('[data-testid=sheet-canvas] path')].filter((p) => (p.getAttribute('stroke') ?? '').includes('0.16')).length);
    /** The row that holds the keyboard, by its place in the table. */
    const held = () => drawer.evaluate((d) => [...d.querySelectorAll('tbody tr')].findIndex((r) => r.contains(document.activeElement)));
    await v.page.keyboard.press('ArrowDown');
    await v.page.keyboard.press('ArrowDown');
    await v.page.keyboard.press('ArrowUp');
    c.hold(await until(async () => (await held()) === 1, 3000), 'the arrows', `two down and one up are on row ${(await held()) + 1}`);
    let lights = 0;
    for (let n = 0; n < 12 && !lights; n += 1) {
      await v.page.keyboard.press('ArrowDown');
      await still(v, 4);
      lights = await lit();
    }
    const on = await held();
    const ref = on < 0 ? null : await rowAt(on).getAttribute('data-ref');
    await v.page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'detached' });
    const after = await until(async () => (await lit()) === 0, 3000);
    await v.page.getByRole('button', { name: 'Streams', exact: true }).first().click();
    await drawer.waitFor();
    await drawer.locator(`tr[data-ref="${ref}"]`).getByRole('button').focus();
    await v.page.keyboard.press('Enter');
    const chosen = await until(async () => !!ref && (await v.page.locator(`[data-testid=stream-panel][data-stream="${ref.slice(7)}"]`).count()) === 1, 4000);
    c.hold(lights > 0 && after && chosen, 'the row in hand', `${lights ? 'lights its line on the drawing' : 'lights nothing'}, ${after ? 'none stays lit with the table shut' : 'which stays lit with the table shut'}, and Enter ${chosen ? 'opens its stream' : 'opens nothing'}`);
    const tiny = await v.page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-testid=streams-drawer] :is(button, a, input), #sheet-panel :is(button, a, input)')]
        .filter((e) => e.checkVisibility({ visibilityProperty: true }))
        .map((e) => { const b = (e.matches('input[type=checkbox]') ? (e.closest('label') ?? e) : e).getBoundingClientRect(); return { is: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim(), w: b.width, h: b.height }; })
        .filter((b) => b.w > 0 && (b.w < 23.5 || b.h < 23.5)),
    );
    c.hold(!tiny.length, 'what a person presses in the table and the inspector', tiny.length ? `${tiny.length} under 24 px: ${tiny.slice(0, 4).map((b) => `“${b.is}” ${Math.round(b.w)} by ${Math.round(b.h)}`).join(', ')}` : '24 px at the least');
    await c.picture(v, 'the stream table');
  });
  await c.scene('a lens that lists no difference', async (look) => {
    const [warm, cool] = [await g.warm(), await g.cool()];
    const v = await look();
    await openRun(v, g.project, warm.run);
    await compareWith(v, cool.run);
    await v.t('lens-evidence').click();
    await still(v);
    const others = v.t('compare-panel').getByRole('button', { name: / \(\d+\)$/ });
    const names = await others.allInnerTexts();
    const duty = others.filter({ hasText: 'Duty' });
    if (await duty.count()) await duty.click();
    const now = await until(async () => (await lens(v)) === 'lens-duty', 3000);
    c.hold(names.length > 0 && now, 'the Evidence lens over a comparison', `${names.map(squeeze).join('; ') || 'names no lens that holds a difference'}${now ? ', and Duty opens' : ''}`);
  });
  c.tell('a run goes by one name, and one press keeps a comparison that opens again from its page and from Pins');
}
/** The temperature a run was given for the exchanger. */
const coolTo = (run: Run, x: Exchanger) => Number(run.inputs.find((i) => i.name === x.key)!.quantity.value);

// ── [scales] ─────────────────────────────────────────────────────────

/** 1280x800 at 125 % browser zoom, as near as a viewport comes to it. */
const NARROW = { width: 1024, height: 640 };

/** What the stage says about the view on it, and which of its words lie under something else. */
interface OnStage {
  view: string;
  title: string;
  run: string;
  standing: string;
  /** Whether the title, the crumbs, the paths and the way home each stand whole. */
  cut: string[];
  /** Pairs of things that lie on each other: the note at the foot or a notice over the drawing's own words. */
  laid: string[];
}
function readStage(): OnStage {
  const stage = document.querySelector('[data-testid=scale-stage]')!;
  const text = (e: Element | null | undefined) => ((e as HTMLElement | null | undefined)?.innerText ?? e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const q = (id: string) => stage.querySelector<HTMLElement>(`[data-testid=${id}]`);
  const edge = stage.getBoundingClientRect();
  const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3;
  const cut = [...stage.querySelectorAll<HTMLElement>('.sc-plate *, [data-testid=scale-return] *, [data-testid=scale-paths] *')]
    .filter((e) => e.children.length === 0 && text(e))
    .filter((e) => {
      const r = e.getBoundingClientRect();
      const covered = [0.1, 0.5, 0.9].some((x) => {
        const top = document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2);
        return !!top && top !== e && !e.contains(top) && !top.contains(e);
      });
      return e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' || r.right > edge.right + 1 || covered;
    })
    .map(text);
  const glass = q('scale-glass')!;
  const words = [...glass.querySelectorAll<SVGTextElement>('text')].filter((e) => text(e) && e.checkVisibility({ opacityProperty: true }));
  const note = q('custom-note');
  const plates = [...(note ? [{ says: 'the note', box: note.querySelector('rect')!.getBoundingClientRect(), own: note as Element }] : []), ...[...stage.querySelectorAll('.of-float, .sc-plate')].map((e) => ({ says: `“${text(e).slice(0, 40)}”`, box: e.getBoundingClientRect(), own: e }))];
  const held = document.querySelector('[data-testid=held]');
  const way = q('scale-return');
  if (way) plates.push({ says: 'the way home', box: way.getBoundingClientRect(), own: way });
  if (held) plates.push({ says: 'the held result', box: held.getBoundingClientRect(), own: held });
  const laid = plates.flatMap((p) => words.filter((e) => !p.own.contains(e) && over(p.box, e.getBoundingClientRect())).map((e) => `${p.says} over “${text(e)}”`));
  return { view: (stage as HTMLElement).dataset.view ?? '', title: text(q('scale-title')), run: text(q('scale-run')), standing: text(q('scale-standing')), cut, laid };
}
const onStage = async (v: View): Promise<OnStage> => {
  await v.t('scale-stage').waitFor();
  await still(v);
  return v.page.evaluate(readStage);
};
/** Go one view on by its key, and read it. */
async function toView(v: View, key: string): Promise<OnStage> {
  const was = await v.t('scale-stage').getAttribute('data-stop').catch(() => null);
  await v.page.keyboard.press(key);
  await v.page.waitForFunction((s) => document.querySelector<HTMLElement>('[data-testid=scale-stage]')?.dataset.stop !== s, was);
  return onStage(v);
}
/** Open a view from the scale, where every one of them stands by its name. */
async function toStop(v: View, id: string): Promise<OnStage> {
  await v.page.locator(`[data-testid=ruler-stop][data-stop="${id}"]`).click();
  await v.page.waitForFunction((s) => document.querySelector<HTMLElement>('[data-testid=scale-stage]')?.dataset.stop === s, id);
  return onStage(v);
}
/** Open or close the inspector. */
async function inspector(v: View, open: boolean): Promise<void> {
  if (((await v.t('sheet-side').count()) > 0) === open) return;
  await v.page.keyboard.press('i');
  await v.t('sheet-side').waitFor({ state: open ? 'visible' : 'detached' });
  await still(v);
}

/**
 * A person on the scale stage can say which run a view is of, read what it states, and get home.
 *
 * The repaired build: the run stands by the title with the inspector open and shut, so a column of one run cannot pass
 * for another's. The panel starts with what the view states and its source, the sizes written as the drawing writes
 * them, and answers whether it mattered in one line that opens. A general reference says once that it is one, and that
 * it cannot establish a cause. The line on how a drawing is made stands clear of the drawing's words, and moving the
 * drawing by hand selects none of them. A held key goes one step, the capitals work as the small letters do, a key of
 * the sheet says that it is one, and Escape puts away what is picked before it goes home. Return gives the keyboard back
 * to the button that opened the stage.
 */
async function scales(c: Case, g: Ground): Promise<void> {
  const column = g.columns[0];
  const mine = (run: Run) => `run ${run.id.slice(0, 6)}`;
  const recorded = (what: string) => g.sheet.units.find((u) => u.id === column.id)!.values.find((v) => v.ref === `unit:${column.id}:result.${what}`)!;

  await c.scene('a view and its run', async (look) => {
    const v = await look(SMALL);
    for (const run of [g.base.run, (await g.spaced()).run]) {
      await openRun(v, g.project, run);
      await find(v, column.id);
      for (const [key, open] of [['d', true], ['d', false], ['d', true]] as const) {
        const seen = await toView(v, key);
        await inspector(v, open);
        const now = await onStage(v);
        c.hold(now.run === mine(run), `${seen.title} of ${mine(run)}, the inspector ${open ? 'open' : 'shut'}`, `its title says “${now.title}”, “${now.run}”`);
      }
      await v.page.keyboard.press('Escape');
      await v.t('scale-stage').waitFor({ state: 'detached' });
    }
  });

  await c.scene('what a view states', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, column.id);
    await toView(v, 'd');
    const panel = (await v.page.locator('#sheet-panel').boundingBox())!;
    const drawn = (await v.page.evaluate(() => [...document.querySelectorAll('[data-testid=scale-glass] [data-dim] text')].map((e) => e.textContent ?? ''))).join(' ');
    for (const what of ['Height', 'Diameter', 'Wall thickness']) {
      const row = v.page.locator(`[data-testid=stop-fact][data-ref="unit:${column.id}:result.${what}"]`);
      const box = (await row.count()) ? await row.boundingBox() : null;
      const said = box ? await says(row) : 'no row';
      const [first] = figuresIn(said);
      c.hold(!!box && box.y >= panel.y && box.y + box.height <= panel.y + panel.height, `${what} at rest in the panel`, box ? `“${said}”, ${Math.round(box.y + box.height - panel.y)} of ${Math.round(panel.height)} px down` : said);
      c.hold(first !== undefined && Math.abs(first / numberOf(recorded(what)) - 1) < 1e-3 && (what === 'Wall thickness' || drawn.includes(String(first))), `${what} in the figures of the drawing`, `“${said}”; the record holds ${numberOf(recorded(what))}`);
    }
    const sizes = await v.t('stop-size').locator('> span:nth-child(2)').allInnerTexts();
    c.hold(sizes.length > 0 && !sizes.some((s) => /\.\s*$/.test(s) || /\d\.\d{4,} (ft|m)\b|\d{2}\.\d{3,}/.test(s)), 'the sizes', squeeze(sizes.join(' | ')));
    const verdict = v.t('influence').first();
    await verdict.filter({ hasNot: v.page.locator('.animate-spin') }).waitFor();
    c.hold((await v.t('influence-steps').getAttribute('aria-expanded')) === 'false' && !(await v.t('influence-connected').count()), 'whether it mattered', `its steps are folded, “${short(await says(verdict), 200)}”`);
    await v.t('influence-steps').first().focus();
    await v.page.keyboard.press('Enter');
    await v.t('influence-connected').waitFor();
    c.hold(['connected', 'used', 'demonstrated'].length === (await v.page.locator('[data-testid^=influence-][data-standing]').count()), 'the steps to it, opened by key', `${await v.page.locator('[data-testid^=influence-][data-standing]').count()} steps, and the keyboard is on ${await focusedOn(v)}`);
    await v.page.keyboard.press('Escape');
    await v.t('scale-stage').waitFor({ state: 'detached' });

    // Past the fence a press goes to the map; the general references open from the scale.
    let at = await toView(v, 'w');
    while (at.view !== 'sun') {
      at = at.view === 'fence' ? await toStop(v, 'atmosphere') : await toView(v, 'w');
      if (!/general reference/i.test(at.standing)) continue;
      const all = squeeze(await v.page.locator('[data-testid=scale-stage], #sheet-panel').evaluateAll((es) => es.flatMap((e) => [...e.querySelectorAll('*')].filter((x) => !x.closest('.sr-only')).flatMap((x) => [...x.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent))).join(' ')));
      const times = (re: RegExp) => (all.match(re) ?? []).length;
      c.hold(times(/independent of this project/gi) === 1 && times(/can’t show what caused/gi) === 1, `${at.title}, a general reference`, `says so ${times(/independent of this project/gi)} time, and that it cannot establish a cause ${times(/can’t show what caused/gi)} time`);
    }
  });

  await c.scene('the drawing and its words', async (look) => {
    for (const size of [WIDE, SMALL]) {
      const v = await look(size);
      await openRun(v, g.project, g.base.run);
      await find(v, column.id);
      const at = await toView(v, 'd');
      c.hold(!at.laid.length, `${at.title} at ${size.width}`, at.laid.length ? short(at.laid.join('; '), 160) : 'nothing lies over a word of the drawing');
      const glass = (await v.t('scale-glass').boundingBox())!;
      const mid = { x: glass.x + glass.width * 0.7, y: glass.y + glass.height * 0.5 };
      await v.page.mouse.move(mid.x, mid.y);
      await v.page.mouse.down();
      await v.page.mouse.move(mid.x - 90, mid.y - 40, { steps: 6 });
      await v.page.mouse.up();
      const picked = await v.page.evaluate(() => getSelection()?.toString().trim() ?? '');
      c.hold(!picked, `${at.title} at ${size.width}, moved by hand`, picked ? `it selects “${short(squeeze(picked), 80)}”` : 'no word of it is selected');
      const moved = await onStage(v);
      c.hold(!moved.laid.some((l) => l.startsWith('the note')), `${at.title} at ${size.width}, once moved`, moved.laid.length ? short(moved.laid.join('; '), 160) : 'nothing lies over a word of the drawing');
    }
  });

  await c.scene('a narrow window, with a result held', async (look) => {
    const v = await look(NARROW, g.signed);
    await openRun(v, g.project, g.base.run);
    await inspector(v, true);
    await find(v, column.id);
    await trace(v, `unit:${column.id}:derived.duty`);
    await keepPin(v);
    const whole = (at: OnStage) => c.hold(!at.cut.length && !!at.run, `${at.title} at ${NARROW.width}x${NARROW.height}`, at.cut.length ? `cut or covered: ${short(at.cut.map((x) => `“${x}”`).join(', '), 160)}` : 'its title, its crumbs, the paths and the way home stand whole');
    const clear = (at: OnStage) => c.hold(!at.laid.length, `${at.title} at ${NARROW.width}x${NARROW.height}`, at.laid.length ? short(at.laid.join(', '), 160) : 'nothing lies over a word of the drawing');
    for (const key of ['d', 'd', 'Escape', 'w', 'atmosphere', 'w']) {
      if (key === 'Escape') {
        await v.page.keyboard.press(key);
        await v.t('scale-stage').waitFor({ state: 'detached' });
        await still(v);
      } else {
        const at = key.length > 1 ? await toStop(v, key) : await toView(v, key);
        whole(at);
        clear(at);
      }
    }
    // The fence is drawn, with the flow of every stream it names.
    await v.page.keyboard.press('Escape');
    await v.t('scale-stage').waitFor({ state: 'detached' });
    await still(v);
    const fence = await toView(v, 'w');
    const rows = await v.t('fence').locator('[role=button]').evaluateAll((es) => es.map((e) => [...e.querySelectorAll('text')].map((t) => t.textContent).join(' ')));
    c.hold(fence.view === 'fence' && rows.filter((t) => /\d t\/h/.test(t)).length >= 3, `${fence.title} at ${NARROW.width}x${NARROW.height}`, `it draws ${rows.length} things: ${short(rows.join(', '), 160)}`);

    // A stream keeps its six readings, and every constituent has its name and its share.
    await v.page.keyboard.press('Escape');
    await v.t('scale-stage').waitFor({ state: 'detached' });
    await still(v);
    await find(v, g.exchanger.id);
    await toView(v, 'd');
    const glass = (await v.t('scale-glass').boundingBox())!;
    for (const [name, way] of [[g.exchanger.inlet, 'in'], [g.exchanger.outlet, 'out']]) {
      const at = (await v.t('vessel-sketch').getByText(`${name} ${way}`, { exact: true }).last().boundingBox())!;
      c.hold(at.x >= glass.x && at.x + at.width <= glass.x + glass.width, `${name} beside ${g.exchanger.id} at ${NARROW.width}x${NARROW.height}`, `from ${Math.round(at.x)} to ${Math.round(at.x + at.width)} px, on a glass from ${Math.round(glass.x)} to ${Math.round(glass.x + glass.width)}`);
    }
    /** Where the drawing with the names of its streams ends, and where the words under it begin. */
    const ends = (id: string) =>
      v.t('vessel-sketch').evaluate((g) => {
        const words = [...g.querySelectorAll('text')];
        const at = words.findIndex((t) => /^Dashed/.test(t.textContent ?? ''));
        const names = words.slice(0, at).filter((t) => t.textContent && / (in|out)$/.test(t.textContent));
        return { drawn: Math.max(...[...g.querySelectorAll('path, rect'), ...names].map((e) => e.getBoundingClientRect().bottom)), said: words[at].getBoundingClientRect().top };
      }).then(({ drawn, said }) => c.hold(drawn <= said + 1, `${id} at ${NARROW.width}x${NARROW.height}, over its words`, `the drawing ends at ${Math.round(drawn)} px, and the words under it begin at ${Math.round(said)}`));
    await ends(g.exchanger.id);
    await v.t('path-contents').click();
    await v.page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid=scale-stage]')?.dataset.view === 'stream');
    const stream = await onStage(v);
    clear(stream);
    const plate = (await v.t('stop-plate').locator('text').allTextContents()).join(' ');
    c.hold(['Mass flow', 'Molar flow', 'Volumetric flow', 'Temperature', 'Pressure', 'Enthalpy flow'].every((x) => plate.includes(x)), `${stream.title} at ${NARROW.width}x${NARROW.height}`, `its readings: ${short(plate, 200)}`);
    const parts = await v.t('stream-part').evaluateAll((es) => es.map((e) => ({ name: e.getAttribute('data-part') ?? '', drawn: [...e.querySelectorAll('text')].map((t) => t.textContent ?? '').join(' ') })));
    const names = (await v.t('stream-names').locator('text').allTextContents()).join(' ');
    const bare = parts.filter((x) => !(`${x.drawn} ${names}`.includes(x.name)));
    c.hold(parts.length > 1 && !bare.length, `${stream.title} at ${NARROW.width}x${NARROW.height}`, bare.length ? `no name for ${bare.map((x) => x.name).join(', ')}` : `${parts.length} constituents, each named: ${short(names, 160)}`);
    await v.page.keyboard.press('Escape');
    await v.t('scale-stage').waitFor({ state: 'detached' });
    await still(v);
    await find(v, g.fermentor);
    await toView(v, 'd');
    await ends(g.fermentor);
  });

  await c.scene('keys of the stage', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, column.id);
    // A key held down: the browser sends it again and again.
    await v.t('sheet-canvas').focus();
    await v.page.keyboard.down('d');
    await v.t('scale-stage').waitFor();
    for (let i = 0; i < 12; i++) await v.page.keyboard.down('d');
    await v.page.keyboard.up('d');
    const held = await onStage(v);
    c.hold(held.view === 'vessel', 'D held down', `it stands at “${held.title}”`);
    const on = await toView(v, 'D');
    c.hold(on.view === 'internals', 'a capital D', `it goes to “${on.title}”`);
    for (const key of ['n', 'v', 'p', 'u', '3']) {
      await v.page.keyboard.press(key);
      const said = v.t('scale-stage').getByRole('status').filter({ hasText: `(${key.toUpperCase()})` });
      await said.waitFor({ timeout: 2000 }).catch(() => undefined);
      c.hold((await said.count()) > 0, `${key.toUpperCase()}, a key of the sheet`, (await said.count()) ? `“${await says(said)}”` : 'nothing is said');
    }
    await v.page.keyboard.press('s');
    await v.t('scale-stage').waitFor({ state: 'detached', timeout: 2000 }).catch(() => undefined);
    c.hold(!(await v.t('scale-stage').count()) && (await v.page.getByRole('button', { name: /close the stream table/i }).count()) > 0, 'S on the stage', (await v.t('scale-stage').count()) ? 'nothing happens' : 'the stream table is open on the sheet');
  });

  await c.scene('one step back at a time', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, g.exchanger.id);
    await toView(v, 'w');
    const crossing = v.t('scale-glass').getByRole('button', { name: /^Feed: / }).first();
    await crossing.focus();
    await v.page.keyboard.press('Enter');
    await v.t('crossing').waitFor();
    await v.page.keyboard.press('Escape');
    await still(v);
    c.hold((await v.t('scale-stage').count()) === 1 && !(await v.t('crossing').count()), 'Escape with a crossing picked', (await v.t('scale-stage').count()) ? 'the card goes and the view stays' : 'the view is gone');
    if (await v.t('scale-stage').count()) {
      await v.t('context-add').focus();
      await v.page.keyboard.press('Enter');
      await v.t('context-add').waitFor({ state: 'detached' });
      await v.t('scale-glass').focus();
      await v.page.keyboard.press('Escape');
      await still(v);
      c.hold((await v.t('scale-stage').count()) === 1 && (await v.t('context-add').count()) === 1, 'Escape with the form open', (await v.t('scale-stage').count()) ? 'the form goes and the view stays' : 'the view is gone');
      await v.page.keyboard.press('Escape');
      await v.t('scale-stage').waitFor({ state: 'detached' });
    }
    for (const [name, id] of [['Closer', 'look-closer'], ['Wider', 'look-wider']]) {
      const button = v.t(id);
      await button.focus();
      await v.page.keyboard.press('Enter');
      await v.t('scale-stage').waitFor();
      await still(v);
      await v.t('scale-return').focus();
      await v.page.keyboard.press('Enter');
      await v.t('scale-stage').waitFor({ state: 'detached' });
      await still(v);
      const back = await button.evaluate((e) => e === document.activeElement).catch(() => false);
      c.hold(back && (await shown(v)), `Return from a view opened with “${name}”`, `the keyboard is on ${back ? `“${name}”, with its mark` : await focusedOn(v)}`);
    }
  });
  c.tell('each view names its run, says its sizes first and keeps its words clear, one press goes one step, and Return gives the keyboard back to the button that opened the stage');
}

// ── [evidence-said] ──────────────────────────────────────────────────

/** What the runs behind an answer tried, as the service gives it. */
interface Turned {
  /** Milliseconds after the first event was due. */
  t: number;
  /** The view on the glass: the sheet, the map, or a stop of the scale. */
  where: string;
  /** Its camera: x, y and scale of the sheet, or the middle and the span of a view with lengths. */
  cam: number[];
  /** How far in the plainest drawing on the glass of the scale is, from 0 for bare paper to 1. */
  ink?: number;
}
interface Pushed {
  t: number;
  dy: number;
  ctrl?: boolean;
}
/** Play a stream of wheel events in the page at their own times, and read the glass on every frame. */
function playWheel([at, events, tail]: [{ x: number; y: number }, Pushed[], number]): Promise<{ frames: Turned[]; sent: number[] }> {
  const numbers = (s: string | null | undefined) => (s?.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
  const read = (): Omit<Turned, 't'> => {
    const stage = document.querySelector<HTMLElement>('[data-testid=scale-stage]');
    if (stage) return { where: stage.dataset.stop ?? '', cam: numbers(stage.querySelector<HTMLElement>('[data-testid=scale-glass]')?.dataset.cam), ink: Math.max(0, ...[...stage.querySelectorAll('[data-ink]')].map((e) => Number(getComputedStyle(e).opacity))) };
    return { where: /\/map$/.test(location.hash) ? 'the map' : 'sheet', cam: numbers(document.querySelector('[data-testid=sheet-canvas] svg > g')?.getAttribute('transform')) };
  };
  return (async () => {
    const frames: Turned[] = [];
    const sent: number[] = [];
    const from = performance.now();
    let on = true;
    const loop = () => {
      frames.push({ t: performance.now() - from, ...read() });
      if (on) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    for (const e of events) {
      const wait = e.t - (performance.now() - from);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const el = document.elementFromPoint(at.x, at.y) ?? document.body;
      el.dispatchEvent(new WheelEvent('wheel', { deltaY: e.dy, ctrlKey: !!e.ctrl, clientX: at.x, clientY: at.y, bubbles: true, cancelable: true }));
      sent.push(performance.now() - from);
    }
    await new Promise((r) => setTimeout(r, tail));
    on = false;
    return { frames, sent };
  })();
}
/** A trackpad's swipe: events a frame apart that build up, then momentum that dies away. */
function swipe(dy: number, n = 30, momentum = 25): Pushed[] {
  const out: Pushed[] = Array.from({ length: n }, (_, i) => ({ t: i * 16, dy: dy * Math.min(1, (i + 1) / 4) }));
  for (let i = 0, d = dy; i < momentum; i++) out.push({ t: (n + i) * 16, dy: (d *= 0.88) });
  return out;
}

/**
 * A hand on the drawing keeps what it points at, and goes one view at a time.
 *
 * The repaired build: whatever the stream of events, the point under the pointer stands still on the glass; ten times in
 * and out end where they began; a turn of the hand turns the drawing with it; one swipe with its momentum crosses one
 * view at most, and over bare paper it stops and names where the next view lies; and a list that scrolls moves no camera.
 */
async function zoom(c: Case, g: Ground): Promise<void> {
  const column = g.columns[0];
  /** Two pixels, the brief's own allowance. */
  const NEAR = 2;
  const steps = (frames: Turned[]) => frames.filter((f, i) => !i || f.where !== frames[i - 1].where).map((f) => f.where);
  const mixed = (n: number, seed: number): Pushed[] => {
    let r = seed;
    const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
    return Array.from({ length: n }, (_, i) => ({ t: i * 25, dy: (next() - 0.5) * 90, ctrl: next() > 0.7 }));
  };
  const there = (n: number, dy: number): Pushed[] => Array.from({ length: 10 * 2 * n }, (_, i) => ({ t: i * 16, dy: (Math.floor(i / n) % 2 ? 1 : -1) * dy }));

  await c.scene('the sheet under a hand', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, g.exchanger.id);
    await still(v);
    const box = (await v.t('sheet-canvas').boundingBox())!;
    const at = { x: Math.round(box.x + box.width * 0.4), y: Math.round(box.y + box.height * 0.5) };
    const [px, py] = [at.x - box.x, at.y - box.y];
    const off = (a: number[], b: number[], x = px, y = py) => Math.hypot(((x - a[0]) / a[2]) * b[2] + b[0] - x, ((y - a[1]) / a[2]) * b[2] + b[1] - y);
    for (const seed of [7, 23]) {
      const { frames } = await v.page.evaluate(playWheel, [at, mixed(40, seed), 200] as [typeof at, Pushed[], number]);
      const worst = Math.max(...frames.map((f) => off(frames[0].cam, f.cam)));
      const sizes = frames.map((f) => f.cam[2]);
      c.hold(worst <= NEAR && Math.max(...sizes) / Math.min(...sizes) > 1.5, `the point under the pointer, a mixed stream (${seed})`, `at most ${worst.toFixed(2)} px off in ${frames.length} frames, from ${Math.min(...sizes).toFixed(2)} to ${Math.max(...sizes).toFixed(2)} of its size`);
    }
    await v.page.keyboard.press('f');
    await still(v);
    const round = await v.page.evaluate(playWheel, [at, there(6, 38), 300] as [typeof at, Pushed[], number]);
    const [a, b] = [round.frames[0].cam, round.frames[round.frames.length - 1].cam];
    const drift = Math.max(off(a, b, 0, 0), off(a, b, box.width, box.height));
    c.hold(drift <= NEAR && steps(round.frames).length === 1, 'ten times in and out', `the corners of the sheet come back within ${drift.toFixed(2)} px`);

    const turn = await v.page.evaluate(playWheel, [at, [...swipe(-30, 14, 0), ...swipe(30, 14, 0).map((e) => ({ ...e, t: e.t + 14 * 16 }))], 200] as [typeof at, Pushed[], number]);
    const turned = turn.sent[14];
    const after = turn.frames.filter((f) => f.t > turned);
    const first = after.findIndex((f, i) => i > 0 && f.cam[2] < after[i - 1].cam[2]);
    const grew = after.slice(1, Math.max(1, first)).filter((f, i) => f.cam[2] > after[i].cam[2] * 1.0001).length;
    c.hold(first > 0 && grew <= 2, 'a hand that turns back', first > 0 ? `the drawing turns ${Math.round(after[first].t - turned)} ms after the hand` : 'the drawing goes on');

    const list = v.page.locator('#sheet-panel');
    const panel = (await list.boundingBox())!;
    const over = { x: Math.round(panel.x + panel.width / 2), y: Math.round(panel.y + panel.height / 2) };
    const quiet = await v.page.evaluate(playWheel, [over, swipe(40, 12, 10), 150] as [typeof at, Pushed[], number]);
    c.hold(off(quiet.frames[0].cam, quiet.frames[quiet.frames.length - 1].cam) === 0, 'a swipe over the side panel', 'the camera of the sheet stands where it stood');
  });

  await c.scene('one swipe, one view', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, column.id);
    await still(v);
    const box = (await v.t('sheet-canvas').boundingBox())!;
    const mid = { x: Math.round(box.x + box.width * 0.55), y: Math.round(box.y + box.height * 0.5) };
    const out: string[][] = [];
    for (let i = 0; i < 6 && out[out.length - 1]?.slice(-1)[0] !== 'fence'; i++) out.push(steps((await v.page.evaluate(playWheel, [mid, swipe(60), 300] as [typeof mid, Pushed[], number])).frames));
    c.hold(out.every((s) => s.length <= 2) && out[out.length - 1].slice(-1)[0] === 'fence', 'outward from the sheet', out.map((s) => s.join(' to ')).join('; '));
    await v.page.keyboard.press('Escape');
    await v.t('scale-stage').waitFor({ state: 'detached' });

    await find(v, column.id);
    await toView(v, 'd');
    const glass = (await v.t('scale-glass').boundingBox())!;
    const middle = { x: Math.round(glass.x + glass.width / 2 + 20), y: Math.round(glass.y + glass.height / 2) };
    const round = await v.page.evaluate(playWheel, [middle, there(10, 60), 400] as [typeof mid, Pushed[], number]);
    const [a, b] = [round.frames[0].cam, round.frames[round.frames.length - 1].cam];
    const drift = Math.hypot(a[0] - b[0], a[1] - b[1]) * (glass.height / a[2]);
    c.hold(drift <= NEAR && Math.abs(a[2] / b[2] - 1) < 0.002, `${column.id}, ten times in and out`, `its middle comes back within ${drift.toFixed(2)} px, its span within ${(Math.abs(a[2] / b[2] - 1) * 100).toFixed(3)} per cent`);

    // Bare paper, well alongside the shell: nothing finer is there, and the notice names what is.
    const paper = { x: Math.round(glass.x + glass.width * 0.86), y: Math.round(glass.y + glass.height * 0.45) };
    const bare: string[][] = [];
    for (let i = 0; i < 3; i++) bare.push(steps((await v.page.evaluate(playWheel, [paper, swipe(-60), 200] as [typeof mid, Pushed[], number])).frames));
    const end = v.t('scale-end');
    const notice = (await end.count()) ? await says(end) : '';
    c.hold(bare.every((s) => s.length === 1) && /no closer detail here/i.test(notice), `inward over bare paper beside ${column.id}`, `it stays on ${bare.flat().join(', ')} and says “${notice}”`);
    await v.page.keyboard.press('f');
    await still(v);

    const shell: string[][] = [];
    const inked: Turned[] = [];
    for (const dy of [-60, -60, 60]) {
      const { frames } = await v.page.evaluate(playWheel, [middle, swipe(dy), 300] as [typeof mid, Pushed[], number]);
      if (dy < 0) shell.push(steps(frames));
      inked.push(...frames.filter((f) => f.ink !== undefined));
    }
    const least = Math.min(...inked.map((f) => f.ink!));
    c.hold(least >= 0.6 && steps(inked).length >= 2, `the glass of ${column.id} between two views`, `its drawing stands at ${Math.round(least * 100)} per cent or more in each of ${inked.length} frames, over ${steps(inked).join(' to ')}`);
    c.hold(shell.every((s) => s.length <= 2) && shell.flat().includes('internals'), `inward over the shell of ${column.id}`, shell.map((s) => s.join(' to ')).join('; '));
  });
  await c.scene('inside a stream', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, g.exchanger.id);
    await v.page.keyboard.press('Control+k');
    await v.page.keyboard.type(g.exchanger.outlet);
    await v.page.getByRole('option').first().click();
    await v.t('look-closer').click();
    await v.t('stream-cut').waitFor();
    const parts = v.t('stream-part');
    const large = parts.first();
    const name = (await large.getAttribute('data-part'))!;
    const b = (await large.boundingBox())!;
    const over = { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    await v.page.mouse.move(over.x, over.y);
    for (let i = 0; i < 3; i++) await v.page.evaluate(playWheel, [over, swipe(-60), 250] as [typeof over, Pushed[], number]);
    const glass = (await v.t('scale-glass').boundingBox())!;
    const word = await large.locator('text').first().boundingBox();
    const inSight = !!word && word.x >= glass.x && word.y >= glass.y && word.x + word.width <= glass.x + glass.width && word.y + word.height <= glass.y + glass.height;
    c.hold(inSight, `inward over ${name} in ${g.exchanger.outlet}`, inSight ? 'its name and share stay on the glass that it fills' : 'nothing on the glass says what fills it');
    const into = v.t('scale-facing');
    const said = (await into.count()) ? await says(into) : '';
    if (said) await into.click();
    await v.page.waitForTimeout(700);
    const at = await v.t('scale-stage').getAttribute('data-stop');
    c.hold(said.includes(name) && at === 'constituent', 'the way on from there', said ? `“${said}” opens ${at}` : 'no way on is offered');
  });
  c.tell('the point under a hand stays within two pixels, ten times in and out come back, and one swipe crosses one view');
}

// ── [map-passage] ────────────────────────────────────────────────────
/**
 * Between the plant and its point on the map. Pushing outward past the fence brings the map with the project's own place
 * in hand, the fence shrinking into it. Pushing on at that point opens the sheet again under the very camera it was left
 * with. A person who turns back while the picture still moves has the sheet at once, with nothing left over it.
 */
async function mapPassage(c: Case, g: Ground): Promise<void> {
  type At = { x: number; y: number };
  const NEAR = 2;
  const onMap = (v: View) => v.t('atlas-map').count();
  const scale = (v: View) => v.page.evaluate(() => Number(JSON.parse(`{"k":${(document.querySelector<HTMLElement>('[data-testid=atlas-map]')?.dataset.cam ?? '0').split(/[ ,]+/).pop()}}`).k));
  /** Swipes until `until`, and the frames of the last of them. */
  const push = async (v: View, at: At, dy: number, until: () => Promise<boolean>, most = 14) => {
    let frames: Turned[] = [];
    for (let i = 0; i < most; i++) {
      if (await until()) return { n: i, frames };
      frames = (await v.page.evaluate(playWheel, [at, swipe(dy), 220] as [At, Pushed[], number])).frames;
    }
    return { n: (await until()) ? most : -1, frames };
  };
  const place = async (v: View) => {
    await v.page.goto(`${ORIGIN}/#/p/${g.project}/map`);
    await v.t('atlas-map').waitFor();
    const give = v.t('place-this-study');
    const held = v.page.locator('[data-testid=map-point][data-held=selected]');
    await give.or(held).first().waitFor();
    if (!(await give.count())) return;
    await give.click();
    await v.t('place-search').fill('12.5, 41.25');
    await v.t('place-hits').getByRole('button').first().click();
    await v.t('place-use').click();
    await v.t('location-name').fill('A place for the check');
    await v.page.keyboard.press('Enter');
    // The first thing signed in a fresh browser asks who signs it.
    await sign(v);
    await held.waitFor();
  };
  const camera = (v: View) => v.t('sheet-canvas').evaluate((e) => e.querySelector('svg > g')?.getAttribute('transform') ?? '');
  const apart = (a: string, b: string) => {
    const [x, y] = [a, b].map((t) => (t.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number));
    return x.length && x.length === y.length ? Math.max(...x.map((n, i) => Math.abs(n - y[i]))) : Infinity;
  };
  const leaving = (v: View) => v.page.evaluate(() => document.querySelectorAll('.sc-leaves').length);

  await c.scene('out to the map and back in', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await place(v);
    await openRun(v, g.project, g.base.run);
    await find(v, g.exchanger.id);
    await still(v);
    const was = await camera(v);
    const box = (await v.t('sheet-canvas').boundingBox())!;
    const mid = { x: Math.round(box.x + box.width * 0.5), y: Math.round(box.y + box.height * 0.5) };
    await v.t('look-wider').click();
    await v.t('scale-glass').waitFor();
    const { n } = await push(v, mid, 60, async () => (await onMap(v)) > 0);
    const point = v.page.locator('[data-testid=map-point][data-held=selected]');
    const at = n < 0 ? null : await point.boundingBox();
    c.hold(!!at && at.x > 0 && at.x + at.width < SMALL.width && at.y > 0 && at.y + at.height < SMALL.height, 'outward past the fence', at ? `the map with the project's own point at ${Math.round(at.x)}, ${Math.round(at.y)}, after ${n} swipes` : 'the map did not come');
    if (!at) return;
    await v.page.waitForFunction(() => !document.querySelector('.sc-leaves'));
    const k = await scale(v);
    await v.page.evaluate(playWheel, [mid, swipe(40), 200] as [At, Pushed[], number]);
    const wider = await scale(v);
    c.hold(wider < k, 'the same hand goes on', `the map from ${k.toFixed(0)} to ${wider.toFixed(0)} px a world`);
    const p = (await point.boundingBox())!;
    const over = { x: Math.round(p.x + p.width / 2), y: Math.round(p.y + p.height / 2) };
    const { n: m, frames } = await push(v, over, -60, async () => !(await onMap(v)), 20);
    await v.t('sheet-canvas').waitFor();
    // The frame it opens on: a hand that pushes on takes hold of the sheet a moment later.
    const opens = frames.find((f) => f.where === 'sheet');
    const off = opens ? apart(was, opens.cam.join(' ')) : Infinity;
    c.hold(m >= 0 && off <= NEAR, 'inward at that point', m < 0 ? 'the sheet did not open' : `the sheet after ${m} swipes, its camera ${off.toFixed(2)} from where it was left`);
    c.hold((await says(v.t('unit-panel'))).includes(g.exchanger.id), 'what was selected', `${g.exchanger.id} is still in hand`);
    await v.page.waitForTimeout(400);
    c.hold((await leaving(v)) === 0, 'after the passage', 'no picture of it is left on the page');
  });

  await c.scene('turned back on the way', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await still(v);
    const was = await camera(v);
    let worst = 0;
    for (let i = 0; i < 5; i++) {
      await v.t('look-wider').click();
      await v.t('scale-glass').waitFor();
      await v.page.locator('[data-testid=scale-stage]').getByRole('button', { name: /The map/ }).last().click();
      await v.t('atlas').getByTestId('go-project').click();
      await v.t('atlas').waitFor({ state: 'detached' });
      worst = Math.max(worst, apart(was, await camera(v)));
    }
    await v.page.waitForTimeout(500);
    c.hold(worst <= NEAR && (await leaving(v)) === 0 && !(await v.t('scale-stage').count()), 'five times out and straight back', `the camera of the sheet at most ${worst.toFixed(2)} away, with nothing left over it`);
  });

  // By the wheel only, from the sheet itself. Its own outward turns bring it to the end it leaves by, and every trip after
  // the first leaves from there and comes back to there.
  await c.scene('six trips by the wheel', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await still(v);
    const box = (await v.t('sheet-canvas').boundingBox())!;
    const mid = { x: Math.round(box.x + box.width * 0.5), y: Math.round(box.y + box.height * 0.5) };
    const point = v.page.locator('[data-testid=map-point][data-held=selected]');
    const last = (frames: Turned[]) => frames.filter((f) => f.where === 'sheet').pop()?.cam.join(' ');
    const trips: { left: string; came: string }[] = [];
    for (let i = 0; i < 6; i++) {
      // The swipe that takes the fence up is played by itself, since its last frame of the sheet is what is left behind.
      let left: string | undefined;
      for (let j = 0; j < 14 && !(await v.t('scale-stage').count()); j++) left = last(((await v.page.evaluate(playWheel, [mid, swipe(60), 220] as [At, Pushed[], number])) as { frames: Turned[] }).frames);
      const out = await push(v, mid, 60, async () => (await onMap(v)) > 0, 20);
      if (out.n < 0 || !left) break;
      await v.page.waitForFunction(() => !document.querySelector('.sc-leaves'));
      const p = (await point.boundingBox())!;
      const back = await push(v, { x: Math.round(p.x + p.width / 2), y: Math.round(p.y + p.height / 2) }, -60, async () => !(await onMap(v)), 20);
      if (back.n < 0) break;
      const opens = back.frames.find((f) => f.where === 'sheet');
      trips.push({ left, came: opens?.cam.join(' ') ?? '' });
      await v.t('sheet-canvas').waitFor();
      await v.page.waitForTimeout(500);
    }
    const worst = Math.max(...trips.map((x) => apart(x.left, x.came)));
    const sizes = trips.map((x) => Number(x.left.split(' ').pop()));
    c.hold(trips.length === 6 && worst <= NEAR, 'the camera the sheet comes back with', `${trips.length} trips, each at most ${worst.toFixed(2)} from where that trip left it`);
    c.hold(Math.min(...sizes.slice(1)) >= sizes[0] * 0.98, 'the scale it is left at', `${sizes.map((x) => x.toFixed(3)).join(', ')}, so no trip wears it down`);
  });

  await c.scene('a browser that gives two events as one', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await still(v);
    const box = (await v.t('sheet-canvas').boundingBox())!;
    const mid = { x: Math.round(box.x + box.width * 0.5), y: Math.round(box.y + box.height * 0.5) };
    const steady: Pushed[] = Array.from({ length: 44 }, (_, i) => ({ ...swipe(60)[0], t: i * 16, dy: i % 5 === 4 ? 120 : 60 }));
    const { frames } = (await v.page.evaluate(playWheel, [mid, steady, 300] as [At, Pushed[], number])) as { frames: Turned[] };
    const seen = [...new Set(frames.map((f) => f.where))];
    c.hold(!(await onMap(v)) && (await v.t('scale-stage').count()) === 1, 'one long swipe outward', `it went ${seen.join(', then ')}, and stopped at the plant's fence`);
  });
  c.tell('the plant shrinks into its point on the map, and that point opens the sheet as it was left');
}

interface Tried {
  verdict: { title: string };
  tested?: { input: { ref: string; label: string }; moved: string; leftOpen: string | null; here: string; why: string | null; runs: { runId: string; recordId: string; setTo: Value; gave: Value }[] } | null;
}

/**
 * The stage draws a unit's material and shells alongside a finding that two runs gave. The finding is about the input those
 * runs differ in, and it reads so with its steps folded: the input, the result, both runs with the values their own records
 * have, and whether the open run is one of them. A size of a column that its own tray spacing moved reads the same way, and
 * a file with no runs behind it says why there is no comparison.
 */
async function evidenceSaid(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const column = g.columns[0];
  await g.warm();
  const [cool, spaced] = [await g.cool(), await g.spaced()];
  const height = `unit:${column.id}:result.Height`;
  // One column's spacing by itself at two values, both solved.
  const alone: Report[] = [];
  for (const value of [SPACING, SPACING - 50]) {
    const kept = await makeScenario(g, `${column.id} at ${value}`, [{ key: column.key, value, unit: column.unit }]);
    alone.push((await api<Report>(g.project, `/api/studies/scenarios/${kept.body.id}/run`, { body: { by: BY } })).body);
  }

  /** The unit's view of a run, reached from one of its values, and what is alongside the verdict there. */
  const read = async (look: (size?: { width: number; height: number }) => Promise<View>, run: Run, id: string, ref: string, section?: RegExp) => {
    const v = await look(SMALL);
    await openRun(v, g.project, run);
    await find(v, id);
    await trace(v, ref, section);
    await v.t('sheet-canvas').focus();
    await toView(v, 'd');
    await v.t('influence-steps').first().waitFor();
    const pane = (await v.page.locator('#sheet-panel').boundingBox())!;
    const here = v.t('influence-here');
    const box = (await here.count()) ? await here.first().boundingBox() : null;
    return {
      v,
      folded: (await v.t('influence-steps').first().getAttribute('aria-expanded')) === 'false',
      title: await says(v.t('influence').getByRole('heading')),
      said: (await v.t('influence-tested').count()) ? await says(v.t('influence-tested')) : '',
      here: box ? await says(here) : '',
      inSight: !!box && box.y >= pane.y && box.y + box.height <= pane.y + pane.height,
    };
  };
  /** The panel against the service's answer, and the answer against the two runs' own records. */
  const holds = async (what: string, run: Run, of: string, on: string, seen: Awaited<ReturnType<typeof read>>, input: string, where: string) => {
    const { tested, verdict } = await got<Tried>(g.project, `/api/flowsheets/${run.sff!.recordId}/influence?of=${encodeURIComponent(of)}&on=${encodeURIComponent(on)}`);
    if (!tested) return void c.hold(false, what, `the service names no input that was tried; it says “${verdict.title}”`);
    c.hold(tested.input.ref === input && tested.here === where, `${what}, the answer`, `it tried ${tested.input.label}, and this run is “${tested.here}”`);
    c.hold(seen.folded && seen.title.includes(tested.input.label) && seen.said.includes(tested.input.label), `${what}, the input with the steps folded`, `“${seen.title}”`);
    for (const r of tested.runs) {
      const own = (await got<Sheet>(g.project, `/api/flowsheets/${r.recordId}/sheet`)).units.flatMap((u) => [...u.values, ...(u.duty ? [u.duty] : [])]);
      const [set, gave] = [input, on].map((ref) => numberOf(own.find((y) => y.ref === ref)));
      const same = Math.abs(numberOf(r.setTo) / set - 1) < 1e-9 && Math.abs(numberOf(r.gave) / gave - 1) < 1e-9;
      const shown = figuresIn(seen.said);
      const written = [r.setTo.unit === 'K' ? set - ZERO_C : set, r.gave.unit === 'kJ/hr' ? gave / KJ_HR_IN_A_MW : gave];
      const both = written.every((n) => shown.some((f) => Math.abs(f - n) <= Math.abs(n) * 1e-3));
      c.hold(same && both && seen.said.includes(r.runId.slice(0, 6)), `${what}, run ${r.runId.slice(0, 6)}`, `its record holds ${written.map((n) => +n.toFixed(4)).join(' and ')}${both ? ', and the panel writes both' : `; the panel says “${short(seen.said, 160)}”`}`);
    }
    c.hold(seen.here.includes(run.id.slice(0, 6)) && /outside/.test(seen.here) === (where === 'outside') && (!tested.why || seen.here.length > 60), `${what}, where the open run stands`, `“${short(seen.here || 'nothing is said', 160)}”`);
  };

  for (const [what, run, where] of [['the run that set nothing', g.base.run, 'outside'], ['a run of the pair', cool.run, 'pair'], ['a run with other inputs set', spaced.run, 'outside']] as const)
    await c.scene(what, async (look) => {
      const seen = await read(look, run, x.id, x.dutyRef);
      await holds(what, run, `unit:${x.id}`, x.dutyRef, seen, x.inputRef, where);
      if (where === 'outside') c.hold(seen.inSight, `${what}, as the view opens`, seen.inSight ? 'the line that it is outside stands whole in the panel' : 'the line is out of sight');
      const panel = await says(seen.v.page.locator('#sheet-panel'));
      c.hold(panel.includes(`Did an input of ${x.id} affect`) && /material and shape shown here have not been tested/.test(panel), `${what}, the question over the answer`, 'it asks after an input, and leaves the material and the shape beside it open');
      const stage = await says(seen.v.t('scale-stage'));
      c.hold(/schematic/i.test(stage) && /no length/i.test(stage), `${what}, the drawing`, /schematic/i.test(stage) ? 'it says that it is a schematic with no length' : 'nothing says that it is a schematic');
      await c.picture(seen.v, what);
    });
  await c.scene('a size of the unit itself', async (look) => {
    const seen = await read(look, alone[0].run, column.id, height, /^Results/);
    await holds('a size of the unit itself', alone[0].run, `unit:${column.id}`, height, seen, column.ref, 'pair');
  });
  await c.scene('the first change after the package’s own run', async (look) => {
    // A project where the plant ran as it came and then once with one input set: the two differ in it, and one was never solved again.
    const first = `${g.project}-c`;
    await make(`First change of ${g.project}`, first);
    const own = (await api<Report>(first, `/api/library/${PLANT}/run`, { body: { by: BY } })).body.run;
    const kept = await makeScenario({ project: first, sheet: g.sheet }, `${x.id} five degrees cooler`, [{ key: x.key, value: x.T - 5, unit: x.unit }]);
    const { run } = (await api<Report>(first, `/api/studies/scenarios/${kept.body.id}/run`, { body: { by: BY } })).body;
    const v = await look(SMALL);
    await openRun(v, first, run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await v.t('sheet-canvas').focus();
    await toView(v, 'd');
    await v.t('influence-tested').waitFor();
    const said = await says(v.t('influence-tested'));
    c.hold(new RegExp(`effect is not established\\. Run ${own.id.slice(0, 6)} has no changed inputs`).test(said), 'the first change after the package’s own run', `“${short(said, 360)}”`);
  });
  await c.scene('a file with no runs', async (look) => {
    const [file] = await got<{ id: string }[]>(g.second, '/api/flowsheets');
    const v = await look(SMALL);
    await v.page.goto(`${ORIGIN}/#/p/${g.second}/sheet/${file.id}`);
    await v.t('sheet-canvas').waitFor();
    await still(v);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await v.t('sheet-canvas').focus();
    await toView(v, 'd');
    await v.t('influence-steps').first().waitFor();
    const why = (await v.t('influence-untried').count()) ? await says(v.t('influence-untried')) : '';
    c.hold(/not linked to a run in this project/.test(why) && !(await v.t('influence-tested').count()), 'a file with no runs', why ? `“${short(why, 160)}”` : 'nothing says why no runs are compared');
  });
  c.tell(`the answers about ${x.id} and ${column.id} name the input tried, the two runs with the values of their records, and whether the open run is one of them`);
}

// ── the service of the check's own, and the run ──────────────────────

/** How many failures a case's own line carries; each is on its own line above it. */
const SHOWN = 4;

// ── the answer first ───────────────────────────────────────────────────

/** Where the parts of the open panel are on the glass, and the pane they are in, above the composer. */
function readPanel(): { pane: Rect; at: Record<string, Rect | null>; says: string; rows: string[] } {
  const pane = document.querySelector<HTMLElement>('#sheet-panel')!;
  const box = (e: Element | null) => {
    const r = e?.getBoundingClientRect();
    return r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
  };
  const ids = ['trace-value', 'share-bar', 'try-change-go', 'trace-equation', 'trace-rows', 'trace-check', 'unit-says', 'value-row', 'influence-steps'];
  return {
    pane: box(pane)!,
    at: Object.fromEntries(ids.map((id) => [id, box(pane.querySelector(`[data-testid=${id}]`))])),
    says: pane.innerText.replace(/\s+/g, ' '),
    rows: [...pane.querySelectorAll('[data-testid=trace-row]')].map((e) => (e as HTMLElement).dataset.n ?? ''),
  };
}

/** The figures of a list of rows, each as it is written, with the place of its point on the glass. */
interface Figure {
  text: string;
  unit: string;
  point: number;
}
function readFigures(rows: string): Figure[] {
  return [...document.querySelectorAll(`#sheet-panel ${rows}`)].flatMap((row) => {
    const e = [...row.querySelectorAll('.font-num')].filter((x) => /^[−+<]*\$?[\d,]+(\.\d+)?$/.test(x.textContent!.trim())).pop();
    const node = e?.firstChild;
    if (!e || !node) return [];
    const text = e.textContent!.trim();
    const range = document.createRange();
    const dot = text.indexOf('.');
    range.setStart(node, dot < 0 ? text.length - 1 : dot - 1);
    range.setEnd(node, dot < 0 ? text.length : dot);
    return [{ text, unit: e.nextElementSibling?.textContent?.trim() ?? '', point: range.getBoundingClientRect().right }];
  });
}

async function traceFirst(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  const inside = (r: Rect | null, pane: Rect) => !!r && r.t >= pane.t && r.b <= pane.b;
  /** The list as one column: one unit, as many decimals in each, the points in one line. */
  const lined = (what: string, list: Figure[]) => {
    const places = (f: Figure) => f.text.split('.')[1]?.length ?? 0;
    const off = Math.max(...list.map((f) => f.point)) - Math.min(...list.map((f) => f.point));
    const ok = list.length > 1 && new Set(list.map((f) => f.unit)).size === 1 && new Set(list.map(places)).size === 1 && off <= 1;
    c.hold(ok, what, `${list.map((f) => `${f.text} ${f.unit}`.trim()).join(', ') || 'no figures'}${list.length ? `; the points within ${off.toFixed(1)} px` : ''}`);
  };

  for (const size of [SMALL, { width: 1024, height: 640 }])
    await c.scene(`a traced duty at ${size.width}x${size.height}`, async (look) => {
      const v = await look(size);
      await openRun(v, g.project, g.base.run);
      await find(v, x.id);
      const unit = await v.page.evaluate(readPanel);
      c.hold(!!unit.at['unit-says'] && unit.at['unit-says'].b <= unit.at['value-row']!.t, `${x.id}'s panel opens with what it does`, unit.at['unit-says'] ? `“${await says(v.t('unit-says'))}”` : 'it says nothing of it');
      await trace(v, x.dutyRef);
      for (const where of ['in its area', 'on the loop']) {
        if (where === 'on the loop') await openLoop(v, LOOP);
        await v.t('trace-rows').waitFor();
        const p = await v.page.evaluate(readPanel);
        const hidden = ['trace-value', 'share-bar', 'try-change-go'].filter((id) => !inside(p.at[id], p.pane));
        c.hold(!hidden.length, `the answer and the change it leads to, ${where}`, hidden.length ? `out of sight as it opens: ${hidden.join(', ')}` : `whole above ${Math.round(p.pane.b)} px, the change ends at ${Math.round(p.at['try-change-go']!.b)} px`);
        const order = ['trace-value', 'try-change-go', 'trace-equation', 'trace-rows', 'trace-check'].map((id) => p.at[id]?.t ?? NaN);
        c.hold(order.every((t, i) => i === 0 || t > order[i - 1]), `the order of the trace, ${where}`, `value, change, equation, contributors and checks start at ${order.map((t) => Math.round(t)).join(', ')} px`);
        await c.picture(v, `traced ${where}`);
      }
      const p = await v.page.evaluate(readPanel);
      const drawn = await v.page.evaluate(() => [...document.querySelectorAll('[data-testid=sheet-canvas] .of-n')].map((e) => e.textContent!.trim()));
      c.hold(drawn.length > 0 && drawn.every((n) => p.rows.includes(n)), 'the numbers on the drawing stand on their rows', `${drawn.join(', ') || 'none'} on the drawing, ${p.rows.join(', ')} in the panel`);
    });

  await c.scene('the figures of a list', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, g.fermentor);
    lined(`the streams of ${g.fermentor}`, await v.page.evaluate(readFigures, '[data-testid=stream-row]'));
    await v.page.keyboard.press('Escape');
    await openLoop(v, LOOP);
    await v.t('loop-panel').waitFor();
    const rows = v.t('loop-panel').getByTestId('loop-user');
    const drawn = (await rows.evaluateAll((l) => l.map((e) => e.children[1].textContent!.trim()))).slice(0, g.sheet.loops.find((l) => l.id === LOOP)!.users.filter((u) => u.counted && !u.saves).length);
    const total = drawn.reduce((n, t) => n + parseFloat(t), 0);
    const load = await says(v.t('loop-panel').getByTestId('value-row').first());
    c.hold(new Set(drawn.map((t) => `${t.split(' ')[1]} ${t.split(' ')[0].split('.')[1]?.length ?? 0}`)).size === 1 && load.includes(total.toFixed(2)), 'the branches of the loop', `${drawn.join(' + ')} = ${total.toFixed(2)}, under “${load}”`);
    await v.page.keyboard.press('Escape');
    await find(v, g.columns[0].id);
    await v.t('unit-panel').getByRole('button', { name: /^Cost by item/ }).click();
    lined(`the costs of ${g.columns[0].id}`, await v.page.evaluate(readFigures, '[data-testid=value-row]:is([data-ref*=":cost.installed."], [data-ref*=":cost.purchase."])'));
  });

  await c.scene('the ladder of influence', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await v.t('sheet-canvas').focus();
    await v.page.keyboard.press('d');
    await v.t('influence-steps').waitFor();
    const rungs = v.t('influence').getByRole('listitem');
    const [folded, line] = [await rungs.count(), await says(v.t('influence-steps'))];
    await v.t('influence-steps').click();
    c.hold(folded === 0 && (await v.page.locator('[data-testid^=influence-][data-standing]').count()) === 3, 'its three steps', `folded to “${line}”, and one press opens them`);
  });

  await c.scene('a price said once', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    if (!(await v.t('plant-panel').count())) await v.page.keyboard.press('i');
    await v.t('plant-panel').getByRole('button', { name: /^Other results/ }).click();
    const refs = await v.t('plant-panel').getByTestId('value-row').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.ref!));
    const priced = refs.filter((r) => ['run:price.solvedPrice', 'run:outputs.mespUsdPerKg', 'run:outputs.mespUsdPerGal'].includes(r));
    c.hold(priced.length === 1, 'the solved selling price in the list of results', `${priced.join(', ')} among ${refs.length}`);
    await valueRow(v, 'run:price.solvedPrice').click();
    await v.t('trace-check').waitFor();
    const rests = v.t('trace-panel').getByRole('button', { name: /^Used by/ });
    if (await rests.count()) await rests.click();
    c.hold(/per gallon/.test(await says(v.t('trace-panel'))), 'the price for a gallon', 'waits in what rests on the price');
  });

  await c.scene('the inputs of the plant as a whole', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    if (!(await v.t('plant-panel').count())) await v.page.keyboard.press('i');
    await v.t('lens-evidence').click();
    await v.page.locator('[data-testid=lens-evidence][aria-checked=true]').waitFor();
    const key = v.t('sheet-legend').getByRole('button').first();
    if ((await key.getAttribute('aria-expanded')) === 'false') await key.click();
    const [panel, legend] = [await says(v.t('plant-inputs')), await says(v.t('sheet-legend'))];
    const counted = Number(panel.match(/The (\d+) plant-wide inputs?/)?.[1] ?? 0);
    c.hold(counted > 0 && new RegExp(`The ${counted} plant-wide input`).test(legend), 'finance and utility inputs under Evidence', `the plant’s panel and the legend both count ${counted}`);
  });

  await c.scene('where a stream comes from, and what it is', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    const steam = g.sheet.streams.find((x) => x.suppliedBy && x.to);
    if (!steam) return void c.hold(false, 'steam a loop supplies', 'the default run holds none');
    await find(v, steam.to!);
    const row = v.t('unit-panel').getByTestId('stream-row').filter({ hasText: steam.key }).first();
    const line = await says(row);
    await row.click();
    await v.t('stream-panel').waitFor();
    c.hold(line.includes(`from ${steam.suppliedBy}`) && (await says(v.t('stream-panel'))).includes(`Utility from ${steam.suppliedBy}`), `${steam.key} into ${steam.to}`, `“${line}”`);
    const apart = g.sheet.streams.find((x) => x.density);
    if (!apart) return void c.hold(false, 'a stream whose volume contradicts its phase', 'the default run holds none');
    await v.page.keyboard.press('Control+k');
    await v.page.keyboard.type(apart.key);
    await v.page.getByRole('option').first().waitFor();
    await v.page.keyboard.press('Enter');
    await v.page.locator(`[data-testid=stream-panel][data-stream="${apart.key}"]`).waitFor();
    c.hold((await says(v.t('stream-panel'))).includes(`at ${apart.density} density`), `${apart.key}, whose volume contradicts the phase the file writes`, `is told as at ${apart.density} density`);
  });

  await c.scene('one fact of a probe, said once', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    const loop = g.sheet.loops.find((l) => l.id === LOOP)!;
    const joined = new Set(g.sheet.streams.flatMap((x) => [x.from, x.to]));
    const alone = loop.users.find((u) => u.counted && !u.saves && !joined.has(u.unitId));
    if (!alone) return void c.hold(false, 'two units one loop joins', 'every unit of the loop touches a stream');
    await askBetween(v, alone.unitId, x.id);
    const panel = await says(v.t('probe-panel'));
    const told = [alone.duty, loop.users.find((u) => u.unitId === x.id)!.duty].map((d) => `${(Math.abs(numberOf(d)) / KJ_HR_IN_A_MW).toPrecision(4)} MW`);
    const times = told.map((t) => panel.split(t).length - 1);
    c.hold(!/kJ/.test(panel) && times.every((n) => n === 1), `${alone.unitId} and ${x.id}`, `${told.map((t, i) => `${t}, ${times[i]} time`).join('; ')}${/kJ/.test(panel) ? ', and in kJ too' : ', in the units of the sheet'}`);
  });
}

/** What the pages of a service that has no project show, read before this check makes its own. */
interface Bare {
  /** The bare address: what is there, and anything on it that asks for a name or a project. */
  map: boolean;
  asks: string;
  focus: string;
  locked: boolean;
  /** Create, pressed with no name kept and the question cancelled. */
  asked: string;
  kept: string;
  back: string;
  made: number;
}
let bare: Bare | null = null;
const focused = (v: View) => v.page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? document.activeElement?.id ?? '');
/** The name a person gives as they first keep something. */
async function sign(v: View, name = BY): Promise<void> {
  await v.t('ask-name-field').fill(name);
  await v.page.keyboard.press('Enter');
  await v.t('ask-name').waitFor({ state: 'detached' });
}
async function readBare(): Promise<Bare | null> {
  if ((await got<unknown[]>(null, '/api/projects')).length) return null;
  const v = await openBrowser(SMALL);
  try {
    await v.page.goto(ORIGIN);
    await v.t('atlas-map').waitFor();
    const asks = squeeze((await v.page.getByText(/your name|no project|new project/i).allInnerTexts()).join(' '));
    const map = (await v.t('atlas').isVisible()) && (await v.page.getByRole('dialog').count()) === 0;
    await v.t('go-directory').click();
    await v.t('tool-card').filter({ hasText: 'Intake' }).click();
    const make = v.t('new-project').getByRole('button', { name: 'Create' });
    await make.waitFor();
    const locked = await make.isDisabled();
    await until(async () => (await focused(v)) === 'new-project-name', 5000);
    const focus = await focused(v);
    await v.page.keyboard.type('A first project');
    await v.page.keyboard.press('Enter');
    await v.t('ask-name').waitFor();
    const asked = squeeze(await v.t('ask-name').innerText());
    await v.page.keyboard.press('Escape');
    await v.t('ask-name').waitFor({ state: 'detached' });
    await until(async () => (await focused(v)) === 'new-project-name', 2000);
    return { map, asks, focus, locked, asked, kept: await v.page.locator('#new-project-name').inputValue(), back: await focused(v), made: (await got<unknown[]>(null, '/api/projects')).length };
  } finally {
    await v.ctx.close();
  }
}

/**
 * The way from a clean browser to a drawing: the map, a project, a name as it is made, the plant's run, its sheet.
 *
 * Reading and typing ask for no name. The first thing kept asks for one there, and goes on with what was typed. The run
 * says what is happening and for how long. A page loaded again while it runs goes on waiting with no second run to press,
 * and an answer cut on its way is asked for again; the solver is called once through all of it, and the sheet opens by itself.
 */
async function firstRun(c: Case): Promise<void> {
  if (bare) {
    c.hold(bare.map && !bare.asks, 'the bare address of a service with no project', bare.asks ? `the map, with “${short(bare.asks, 120)}”` : bare.map ? 'the map, asking for nothing' : 'no map');
    c.hold(bare.locked && bare.focus === 'new-project-name', 'its projects, before one is named', `${bare.locked ? 'disabled' : 'enabled'}, the keyboard in ${bare.focus || 'nothing'}`);
    c.hold(/appears on records you save/.test(bare.asked) && bare.kept === 'A first project' && bare.back === 'new-project-name' && bare.made === 0, 'and its name asked, then cancelled', `“${short(bare.asked, 90)}”; the field holds “${bare.kept}”, the keyboard is in ${bare.back || 'nothing'}, ${bare.made} projects made`);
  } else c.note('the service held projects before this check, so its first page as an empty one is not read');

  await c.scene('from no name to the sheet', async (look) => {
    const v = await look(SMALL);
    await v.page.goto(`${ORIGIN}/#/intake/projects`);
    const form = v.t('new-project');
    const called = `First run ${randomBytes(3).toString('hex')}`;
    await form.locator('#new-project-name').fill(called);
    const make = form.getByRole('button');
    c.hold(await make.isEnabled(), 'a new project beside others, before a name', (await make.isEnabled()) ? 'enabled' : 'disabled');
    await make.click();
    await v.t('ask-name').waitFor();
    await c.picture(v, 'the name asked');
    await sign(v);
    await v.t('first-run-go').waitFor();
    const project = decodeURIComponent(/#\/p\/([^/?]+)/.exec(v.page.url())?.[1] ?? '');
    const held = (await got<{ id: string; name: string; createdBy: string }[]>(null, '/api/projects')).filter((x) => x.name === called);
    c.hold(held.length === 1 && held[0].id === project && held[0].createdBy === BY, 'the very press goes on once the name is given', `${held.length} project of that name, in the name of ${held[0]?.createdBy ?? 'nobody'}`);
    const wire = new Wire(project);
    await until(() => wire.opened, 10_000);
    const go = v.t('first-run-go');
    await until(() => go.isEnabled(), 10_000);
    const lime = await v.page.locator('.btn-primary:visible').allInnerTexts();
    const plant = squeeze(await v.t('first-run-title').innerText());
    const listed = (await got<{ plants: { id: string; title: string | null }[] }>(null, '/api/library')).plants.find((p) => p.id === PLANT)?.title;
    c.hold(!!plant && !!listed?.startsWith(plant) && lime.length === 1, 'the empty project', `names “${plant}”, listed as “${listed}”; its marked actions: ${lime.map(squeeze).join(', ')}`);
    const says = squeeze(await v.t('first-run').innerText());
    c.hold(/represents no specific facility/.test(says), 'the example says what it is', `“${short(says, 160)}”`);
    await c.picture(v, 'the plant');

    // Another browser with no name, on the same empty project.
    const w = await look(SMALL);
    await w.page.goto(`${ORIGIN}/#/p/${encodeURIComponent(project)}`);
    await until(() => w.t('first-run-go').isEnabled(), 10_000);
    await w.t('first-run-go').focus();
    await w.page.keyboard.press('Enter');
    await w.t('ask-name').waitFor();
    await w.page.keyboard.press('Escape');
    await w.t('ask-name').waitFor({ state: 'detached' });
    c.hold((await until(async () => (await focused(w)) === 'first-run-go', 5000)) && (await runsOf(project)).length === 0 && (await w.t('run-progress').count()) === 0, 'the run’s name asked, then cancelled', `the keyboard is on ${await focused(w)}, ${(await runsOf(project)).length} runs`);
    // An engine that refuses answers the same ask the same way, so the marked action is another plant.
    w.allow(/422/, /\/api\//);
    await w.page.route(
      (url) => url.pathname.endsWith(`/library/${PLANT}/run`),
      (route) => route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ detail: 'Refused by this check.' }) }),
    );
    await w.page.keyboard.press('Enter');
    await w.t('ask-name').waitFor();
    await sign(w);
    await w.t('run-plant-problem').waitFor();
    const instead = (await w.page.locator('.btn-primary:visible').allInnerTexts()).map(squeeze);
    c.hold(instead.join() === 'Choose another plant', 'a run the engine refused', `its marked actions: ${instead.join(', ')}`);
    await w.ctx.close();

    // A second window of the same browser, open on the empty project before the run is asked for.
    const other = await v.ctx.newPage();
    await other.goto(v.page.url());
    await other.getByTestId('first-run-go').waitFor();

    await go.focus();
    await v.page.keyboard.press('Enter');
    await v.t('run-progress').waitFor();
    const wait = squeeze(await v.t('run-progress').innerText());
    c.hold(wait.includes(plant) && /\d+ s\b/.test(wait) && /simulator loads/.test(wait), 'while it runs', `“${short(wait, 200)}”`);
    c.hold(await until(() => other.getByTestId('run-progress').isVisible(), 5000), 'the browser’s other window', `${await other.getByTestId('first-run-go').count()} runs to press there`);
    await other.getByRole('link', { name: 'Choose another plant' }).click();
    await other.getByTestId('run-progress').waitFor();
    const started = await until(() => wire.said.some((e) => e.type === 'job.running'), 20_000);
    // The page's next ask of the run loses its answer.
    let cut = 0;
    await v.page.route(
      (url) => url.pathname.endsWith(`/library/${PLANT}/run`),
      async (route) => {
        if (cut) return route.fallback();
        cut += 1;
        await route.fetch({ timeout: SOLVE_MS });
        await route.abort('connectionreset').catch(() => undefined);
      },
    );
    v.allow(CUT, /\/api\//);
    await v.page.reload();
    await v.t('run-progress').waitFor();
    c.hold(started && (await go.count()) === 0, 'the page loaded again while it runs', `it still waits, “${squeeze(await v.t('run-seconds').innerText())}”, with ${await go.count()} runs to press`);
    await c.picture(v, 'loaded again');
    await v.t('sheet-canvas').waitFor({ timeout: SOLVE_MS });
    await still(v);
    const kept = await runsOf(project);
    const solves = wire.said.filter((e) => e.type === 'job.running').length;
    c.hold(cut === 1 && kept.length === 1 && solves === 1, 'with its answer cut on the way', `the sheet opened by itself; ${kept.length} run kept, ${solves} solve, ${cut} answer cut`);
    await c.picture(v, 'the sheet');
    const waits = other.getByTestId('run-progress');
    c.hold(await until(async () => (await waits.count()) === 0, 5000), 'the other window, on Proforma when it ended', (await waits.count()) ? 'it still waits for the run' : 'it waits no longer');
    await other.close();
    wire.close();
  });
}

// ── [names] ──────────────────────────────────────────────────────────

/** All a person would lose to a question they cancel: where they stand, the held card, every word and every typed value of the panels. */
const standing = async (v: View) =>
  JSON.stringify([
    await place(v),
    await v.page.evaluate(() =>
      ['[data-testid=held]', '#sheet-panel', '[data-testid=pins-drawer]', '[data-testid=scale-title]'].map((q) => {
        const e = document.querySelector<HTMLElement>(q);
        const typed = [...(e?.querySelectorAll<HTMLInputElement>('input, textarea, select') ?? [])].map((x) => (x.type === 'radio' ? x.checked : x.value));
        return [e?.innerText.replace(/\s+/g, ' ').trim() ?? null, typed];
      }),
    ),
  ]);

/**
 * A person with no name saved in this browser keeps something from the workspace, one way after another.
 *
 * Each press asks in the one dialog, over the thing as it is, with nowhere else to go. Escape and Cancel send nothing,
 * leave the place, the card, the draft and every typed value as they were, and give the keyboard back to what was pressed.
 * Pressed again and given a name, the very thing goes on by itself: one thing kept, in that name. A pin puts its card up
 * under the question, and with no name the card stays with its own Save. Proposing a value asks for nobody. A form says what
 * it lacks before it asks who fills it in.
 */
async function names(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  await dropPins(g.project);
  /** The pins kept since these were read. */
  const since = async (before: Pin[]) => (await pinsOf(g.project)).filter((p) => !before.some((q) => q.id === p.id));
  /** What the page sent to be kept or run, by its address and body, from the time this is called. */
  const writes = (v: View): { path: string; body: Record<string, unknown> }[] => {
    const all: { path: string; body: Record<string, unknown> }[] = [];
    v.page.on('request', (r) => {
      const url = new URL(r.url());
      if (r.method() !== 'GET' && url.pathname.startsWith('/api/')) all.push({ path: `${r.method()} ${url.pathname}`, body: (r.postDataJSON() ?? {}) as Record<string, unknown> });
    });
    return all;
  };
  /** Press, think again by each way out, and press once more with a name to give. */
  const asked = async (v: View, what: string, press: Locator): Promise<ReturnType<typeof writes>> => {
    await still(v);
    const was = await standing(v);
    const sent = writes(v);
    for (const way of ['Escape', 'Cancel'] as const) {
      await press.focus();
      await v.page.keyboard.press('Enter');
      await v.t('ask-name').waitFor();
      const box = squeeze(await v.t('ask-name').innerText());
      if (way === 'Escape') {
        c.hold(/appears on records you save/.test(box) && (await v.t('ask-name').locator('a').count()) === 0 && (await v.page.getByRole('dialog').count()) === 1, `${what}, pressed with no name`, `“${short(box, 120)}”`);
        await c.picture(v, `${what} asks`);
        await v.page.keyboard.press('Escape');
      } else await v.t('ask-name-cancel').click();
      await v.t('ask-name').waitFor({ state: 'detached' });
      await still(v);
      const [now, back] = [await standing(v), await press.evaluate((e) => e === document.activeElement)];
      c.hold(now === was && back && !sent.length, `${what}, then ${way}`, `${now === was ? 'everything stands as it was' : `it changed from ${short(was, 300)} to ${short(now, 300)}`}, the keyboard ${back ? 'is back on it' : `is on ${await focusedOn(v)}`}, ${sent.length} sent`);
    }
    await v.page.keyboard.press('Enter').catch(() => undefined);
    await v.t('ask-name').waitFor();
    await sign(v);
    return sent;
  };
  const signedBy = (w: { body: Record<string, unknown> }) => (w.body.by ?? (w.body.value as { by?: string } | undefined)?.by) === BY;
  const told = (all: ReturnType<typeof writes>) => all.map((w) => w.path.replace(/(pin|ctx|sc)-[\w-]+/g, '$1')).join(', ');

  await c.scene('a held result', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    const before = await pinsOf(g.project);
    await v.t('pin-this').first().focus();
    await v.page.keyboard.press('Enter');
    await v.t('ask-name').waitFor();
    await v.page.keyboard.press('Escape');
    await v.t('ask-name').waitFor({ state: 'detached' });
    await v.t('held-keep').waitFor();
    c.hold((await since(before)).length === 0 && (await focusedOn(v)) === 'pin-this', 'the pin, then Escape', `the card stays with Save, ${(await since(before)).length} saved, the keyboard on ${await focusedOn(v)}`);
    const sent = await asked(v, 'Save on the held card', v.t('held-keep'));
    await v.t('held-kept').waitFor();
    await until(async () => (await since(before)).length > 0, 5000);
    const own = await since(before);
    c.hold(own.length === 1 && own[0].by === BY && own[0].trace === x.dutyRef && sent.length === 1 && (await focusedOn(v)) === 'held-kept', 'and given a name', `${own.length} pin of ${own[0]?.trace} by ${own[0]?.by}, ${told(sent)}, the keyboard on ${await focusedOn(v)}`);
    await c.picture(v, 'the card kept');
  });

  await c.scene('a view', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await openLoop(v, LOOP);
    await v.t('lens-temperature').click();
    await v.page.getByRole('button', { name: /^Pins/ }).first().click();
    await v.t('pins-drawer').waitFor();
    const before = await pinsOf(g.project);
    await asked(v, 'Save this view', v.page.getByRole('button', { name: 'Save this view' }));
    await until(async () => (await since(before)).length > 0, 5000);
    const own = (await since(before)) as (Pin & { lens?: string; loop?: string })[];
    c.hold(own.length === 1 && own[0].by === BY && own[0].kind === 'view' && own[0].lens === 'temperature' && own[0].loop === LOOP, 'and given a name', `${own.length} ${own[0]?.kind} of ${own[0]?.loop} under ${own[0]?.lens} by ${own[0]?.by}`);
  });

  await c.scene('a comparison', async (look) => {
    const [one, two] = [(await g.warm()).run, (await g.cool()).run];
    const v = await look(SMALL);
    await openRun(v, g.project, one);
    await find(v, x.id);
    await compareWith(v, two);
    const sent = await asked(v, 'Keep on a comparison', v.t('compare-keep'));
    await v.t('compare-page').waitFor();
    const page = sent.find((w) => /comparisons$/.test(w.path));
    c.hold(sent.length === 2 && sent.every(signedBy) && JSON.stringify(page?.body.runIds) === JSON.stringify([one.id, two.id]) && (await focusedOn(v)) === 'compare-kept', 'and given a name', `${told(sent)}, of the two runs in their order by ${sent.every(signedBy) ? BY : 'nobody'}, the keyboard on ${await focusedOn(v)}`);
    await c.picture(v, 'the comparison kept');
  });

  await c.scene('a draft', async (look) => {
    const v = await look(SMALL);
    await draftAt(v, g, x.T - 1.5);
    const run = v.t('draft-run');
    const waits = /to settle first|your name|person’s name/i.exec(await says(v.t('draft-review')));
    c.hold((await run.isEnabled()) && !waits, 'a sound draft with no name kept', waits ? `it says “${waits[0]}”` : (await run.isEnabled()) ? 'can be run' : 'its run waits');
    const before = (await runsOf(g.project)).length;
    const sent = await asked(v, 'Run this scenario', run);
    c.hold(await finished(v, SOLVE_MS), 'and given a name', short(await draftSays(v)));
    const made = (await runsOf(g.project)).length - before;
    const mine = sent.filter((w) => /scenarios/.test(w.path));
    c.hold(made === 1 && mine.length > 0 && mine.every(signedBy), 'what it ran', `${made} run, asked for by ${mine.every(signedBy) ? BY : 'nobody'}: ${told(sent)}`);
  });

  await c.scene('what stands round the plant', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, g.base.run);
    await toView(v, 'w');
    await inspector(v, true);
    await v.t('context-add').click();
    await v.t('context-form').waitFor();
    await v.t('context-keep').click();
    const lacks = await v.t('context-form').getByRole('alert').allInnerTexts();
    c.hold(lacks.length > 0 && !lacks.some((w) => /name’s|person/.test(w)) && (await v.t('ask-name').count()) === 0 && (await focusedOn(v)) === 'context-name', 'an empty form', `says “${lacks.map(squeeze).join(' ')}” and asks for nobody, the keyboard in ${await focusedOn(v)}`);
    const called = `Placeholder district ${randomBytes(2).toString('hex')}`;
    await v.t('context-kind').selectOption('district');
    await v.t('context-name').fill(called);
    await v.t('context-source').fill('A placeholder source');
    await v.t('context-assumed').check();
    const sent = await asked(v, 'Save site data', v.t('context-keep'));
    await v.t('context-form').waitFor({ state: 'detached' });
    await until(() => sent.length > 0, 5000);
    c.hold(sent.length === 1 && /contexts/.test(sent[0].path) && signedBy(sent[0]) && (sent[0].body.value as { name?: string } | undefined)?.name === called, 'and given a name', `${told(sent)} of “${(sent[0]?.body.value as { name?: string } | undefined)?.name}” by ${sent[0] && signedBy(sent[0]) ? BY : 'nobody'}`);
    await c.picture(v, 'the record kept');
  });
  c.tell('a held result, a view, a comparison, a draft’s run and a record round the plant each ask in the one dialog, lose nothing to a Cancel and go on with a name');
}

/** From a value on the sheet to the input that moved it, by the words in its own panel: asked there, and again when the
 *  second end of a question comes back to the thing the value is of. */
async function movedBy(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  await g.warm();
  const cool = await g.cool();
  await c.scene('asked where the value stands', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, cool.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    const ask = v.t('own-inputs').locator('button').first();
    const asked = await says(ask);
    c.hold(asked.includes(`Did an input of ${x.id} affect this?`), 'the question', `“${asked}”`);
    await ask.click();
    const title = v.t('own-inputs').getByRole('heading');
    await title.first().waitFor();
    c.hold(/^Yes/.test(await says(title)), 'the answer', `“${await says(title)}”`);
    await c.picture(v, 'asked');
  });
  await c.scene('a second end that is the first again', async (look) => {
    const v = await look(SMALL);
    await openRun(v, g.project, cool.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await v.t('tool-probe').click();
    c.hold(!(await v.t('probe-same').count()), 'a question that waits', 'nothing is refused before a second thing is chosen');
    await v.page.locator(`[data-testid="sheet-unit"][data-unit="${x.id}"] .of-tag`).first().click();
    await v.t('probe-same').waitFor();
    const said = await says(v.t('probe-panel'));
    const answer = v.t('own-inputs').getByRole('heading');
    await answer.first().waitFor();
    c.hold(/selected the same item/.test(said), 'the thing itself, pressed', `“${await says(v.t('probe-same'))}”, and then “${await says(answer)}”`);
    await c.picture(v, 'the first again');
  });
}

/** The named buttons of the sheet, a held card, the scale and a draft, each pressed with the pointer. */
async function byHand(c: Case, g: Ground): Promise<void> {
  const x = g.exchanger;
  await c.scene('the buttons of the sheet', async (look) => {
    const v = await look(WIDE);
    await openRun(v, g.project, g.base.run);
    const button = (name: string | RegExp) => v.page.getByRole('button', { name, exact: typeof name === 'string' });
    await v.t('sheet-fit').click();
    await still(v);
    const fitted = await place(v);
    await button('Zoom in').first().click();
    await still(v);
    const nearer = await place(v);
    await button('Zoom out').first().click();
    await still(v);
    const back = await place(v);
    c.hold(nearer.camera!.k > fitted.camera!.k * 1.2 && back.camera!.k < nearer.camera!.k * 0.85, 'Zoom in and Zoom out', `${cam(fitted)}, then ${cam(nearer)}, then ${cam(back)}`);
    await button('Zoom in').first().click();
    await still(v);
    await v.t('sheet-fit').click();
    await still(v);
    const again = await place(v);
    c.hold(near(fitted, again), 'Fit', `${cam(again)}, the view it fitted before`);
    await v.t('sheet-back').click();
    await still(v);
    const before = await place(v);
    c.hold(!near(again, before), 'Previous view', cam(before));
    /** Choose what the plant is drawn with; the units on the drawing come back. */
    const drawnBy = async (name: string) => {
      await v.t('group-toggle').getByRole('radio', { name }).click();
      await v.t('group-toggle').getByRole('radio', { name, checked: true }).waitFor();
      await still(v);
      return v.t('sheet-unit').count();
    };
    const [all, grouped] = [await drawnBy('Every unit'), await drawnBy('By area')];
    c.hold(all > grouped, 'Every unit and By area', `${all} units drawn, then ${grouped}`);
    for (const [opens, shows] of [['run-line', 'run-row'], ['streams', 'streams-drawer']] as const) {
      await v.t(opens).click();
      await v.t(shows).first().waitFor();
      await v.page.keyboard.press('Escape');
      await v.t(shows).first().waitFor({ state: 'detached' });
    }
    c.hold(true, 'the run line and Streams', 'each opens its list, and Escape closes it');
  });
  await c.scene('a held result and the scale', async (look) => {
    const v = await look(WIDE, g.signed);
    await openRun(v, g.project, g.base.run);
    await find(v, x.id);
    await trace(v, x.dutyRef);
    await still(v);
    const read = await place(v);
    await keepPin(v);
    await v.t('sheet-fit').click();
    await still(v);
    await v.page.getByRole('button', { name: 'Return', exact: true }).click();
    await v.t('trace-value').waitFor();
    await still(v);
    const now = await place(v);
    c.hold(now.panel === read.panel && near(read, now), 'Return on the held card', `${cam(read)}, then ${cam(now)}`);
    await v.t('look-closer').click();
    await v.t('scale-stage').waitFor();
    await v.t('scale-title').waitFor();
    const mode = v.t('scale-stage').getByRole('radiogroup', { name: 'When zooming' }).getByRole('radio', { name: 'Stay here' });
    await mode.click();
    c.hold(await mode.isChecked(), 'Stay here', (await mode.isChecked()) ? 'marked as chosen' : 'left unmarked');
    await v.t('scale-return').click();
    await v.t('scale-stage').waitFor({ state: 'detached' });
    await v.t('held').getByRole('button', { name: 'Close' }).click();
    await v.t('held').waitFor({ state: 'detached' });
    c.hold(true, 'Close', 'the card is put away');
  });
  await c.scene('the buttons of a draft', async (look) => {
    const v = await look(WIDE, g.signed);
    await draftAt(v, g, x.T - 1);
    const changes = () => v.t('draft-change').count();
    const press = async (id: string, left: number, what: string) => {
      await v.t(id).first().click();
      const so = await until(async () => (await changes()) === left, 4000);
      c.hold(so, what, `${await changes()} proposed`);
    };
    c.hold((await changes()) === 1, 'the draft', `${await changes()} proposed`);
    await press('draft-undo', 0, 'Undo');
    await press('draft-redo', 1, 'Redo');
    await v.page.getByRole('button', { name: /^Discard…/ }).click();
    await v.page.getByRole('button', { name: 'Keep draft' }).click();
    c.hold((await changes()) === 1, 'Discard…, then Keep draft', `${await changes()} proposed`);
    await v.page.getByRole('button', { name: /^Discard…/ }).click();
    await v.t('draft-discard').click();
    const gone = await until(async () => (await v.t('draft-review').count()) === 0, 4000);
    c.hold(gone, 'Discard', gone ? 'the draft is gone and the sheet stays' : 'the draft stands still');
  });
}

const CASES: Record<string, (c: Case, g: Ground) => Promise<void>> = {
  spacing,
  'late-zoom': lateZoom,
  'loop-places': loopPlaces,
  reopen,
  'lost-reply': lostReply,
  readable,
  'probe-framed': probeFramed,
  'compare-framed': compareFramed,
  focus,
  keys,
  lists,
  'trace-first': traceFirst,
  'first-run': firstRun,
  names,
  scales,
  zoom,
  'map-passage': mapPassage,
  'evidence-said': evidenceSaid,
  'moved-by': movedBy,
  'by-hand': byHand,
};

function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, HOST, () => {
      const address = probe.address();
      probe.close(() => (typeof address === 'object' && address ? done(address.port) : fail(new Error('no port'))));
    });
  });
}

/** The project's Python, called directly when its environment exists: `uv run` would sync it first (scripts/smoke.ts). */
function python(args: string[]): [string, string[]] {
  const own = join(CORE, '.venv', 'bin', 'python');
  return existsSync(own) ? [own, args] : ['uv', ['run', '--all-extras', 'python', ...args]];
}
/** `address` naming database `name` on the same server. */
function onServer(address: string, name: string): string {
  const url = new URL(address);
  url.pathname = `/${name}`;
  return url.toString();
}
/** Run one database command (`python -m openferment_core.migrations`) against SERVER. */
function dbCommand(args: string[]): void {
  const [command, argv] = python(['-m', 'openferment_core.migrations', ...args]);
  const done = spawnSync(command, argv, { cwd: CORE, env: { ...process.env, OPENFERMENT_DATABASE_URL: SERVER }, encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`db ${args.join(' ')} failed: ${(done.stderr || done.stdout).trim()}`);
}

/** Removes what a service of the check's own leaves, from the moment there is anything: its process, its folder, its database. */
let putAway: () => Promise<void> = async () => undefined;

/** The real service on a free loopback port, with a fresh database, an empty key and dist/ mounted; what it writes comes back. */
async function ownService(): Promise<string[]> {
  if (!existsSync(join(DIST, 'index.html'))) throw new Error('no build in dist/. Run `pnpm build` first.');
  const port = await freePort();
  ORIGIN = `http://${HOST}:${port}`;
  const dataDir = mkdtempSync(join(tmpdir(), 'openferment-flowsheet-'));
  const database = `openferment_flowsheet_${randomBytes(4).toString('hex')}`;
  let child: ChildProcess | null = null;
  // One ending, which everyone who asks for it waits out: a signal and the run it stops both do.
  putAway = lazily(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((r) => child!.once('exit', r));
      child.kill('SIGTERM');
      // It ends its open requests first. One solve longer than this is ended with it.
      const patience = setTimeout(() => child!.kill('SIGKILL'), 10_000);
      await exited;
      clearTimeout(patience);
    }
    rmSync(dataDir, { recursive: true, force: true });
    try {
      dbCommand(['drop', database]);
    } catch (e) {
      say(`  (the check's database ${database} could not be dropped: ${one(e)})`);
    }
  });
  try {
    dbCommand(['reset', database]);
  } catch (e) {
    throw new Error(`${one(e)}\n  Start PostgreSQL (\`pnpm db:up\`), or set OPENFERMENT_TEST_DATABASE_URL.`);
  }
  const log: string[] = [];
  const [command, argv] = python(['-m', 'uvicorn', 'openferment_core.api:app', '--host', HOST, '--port', String(port), '--log-level', 'warning']);
  const service = spawn(command, argv, {
    cwd: CORE,
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'OPENFERMENT_API_KEY' && k !== 'ANTHROPIC_API_KEY')),
      ANTHROPIC_API_KEY: '',
      OPENFERMENT_DIST_DIR: DIST,
      OPENFERMENT_DATA_DIR: dataDir,
      OPENFERMENT_DATABASE_URL: onServer(SERVER, database),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child = service;
  service.stdout?.on('data', (b: Buffer) => log.push(b.toString()));
  service.stderr?.on('data', (b: Buffer) => log.push(b.toString()));
  const up = await until(
    async () => {
      if (service.exitCode !== null) return true;
      return fetch(`${ORIGIN}/api/health`).then((r) => r.status === 200, () => false);
    },
    90_000,
    250,
  );
  if (!up || service.exitCode !== null) throw new Error(`the service ${service.exitCode === null ? 'did not answer /api/health within 90 s' : `exited with code ${service.exitCode}`}\n${tailOf(log)}`);
  say(`the service answers at ${ORIGIN}, serving dist/, on database ${database}`);
  return log;
}
const tailOf = (log: string[]) => log.join('').trim().split('\n').slice(-20).join('\n');

async function main(): Promise<number> {
  const wanted = ASKED.only === undefined ? Object.keys(CASES) : ASKED.only.split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = wanted.filter((n) => !Object.keys(CASES).includes(n));
  if (unknown.length || !wanted.length) {
    console.error(`${unknown.length ? `no case called ${unknown.join(', ')}` : '--only names no case'}. The cases are ${Object.keys(CASES).join(', ')}.`);
    return 1;
  }
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const began = Date.now();
  let log: string[] = [];
  let ground: Ground | null = null;
  const tidy = lazily(async () => {
    for (const w of WIRES) w.close();
    await browser?.close().catch(() => undefined);
    await putAway();
  });
  // Ctrl-C, a stopped job, a closed terminal and an error nobody caught leave nothing behind either.
  let leaving = 0;
  const leave = (words: string, code: number) => {
    if (leaving) return;
    leaving = code;
    say(`\n${words}; removing what this check made`);
    void tidy().finally(() => process.exit(code));
  };
  process.on('SIGINT', () => leave('interrupted', 130));
  process.on('SIGTERM', () => leave('stopped by a signal', 143));
  process.on('SIGHUP', () => leave('its terminal closed', 129));
  process.on('uncaughtException', (e) => leave(`it broke off: ${one(e)}`, 1));
  const results: Case[] = [];
  const times = new Map<string, number>();
  let stopped: string | null = null;
  try {
    if (!ORIGIN) log = await ownService();
    // The environment's installed Chromium, when the repository's Playwright expects a different build of it.
    const executablePath = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
    browser = await chromium.launch({ ...(existsSync(executablePath) ? { executablePath } : {}), handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
    if (wanted.includes('first-run')) bare = await readBare();
    ground = await layGround();
    say(`set up  project ${ground.project} on ${ORIGIN}, second project ${ground.second}, in ${secs(Date.now() - began)}`);
    for (const name of wanted) {
      const c = new Case(name);
      const from = Date.now();
      try {
        await CASES[name](c, ground);
      } catch (e) {
        c.hold(false, name, `it stopped: ${one(e)}`);
      }
      if (!c.count) c.hold(false, name, 'it ended with nothing held');
      if (leaving) break;
      const took = Date.now() - from;
      times.set(name, took);
      results.push(c);
      say(`\n[${name}]\n${c.lines.join('\n')}`);
      const [first, more] = [c.failed.slice(0, SHOWN), c.failed.length - SHOWN];
      say(c.failed.length ? `FAIL ${name} (${secs(took)}): ${c.failed.length} of ${c.count} fail. ${first.map((f) => short(f, 200)).join(' | ')}${more > 0 ? ` | and ${more} more above` : ''}` : `PASS ${name} (${secs(took)}): all ${c.count} hold. ${c.told.join('; ')}`);
    }
  } catch (e) {
    stopped = one(e);
    if (!leaving) say(`\nit stopped: ${e instanceof Error ? e.message : String(e)}`);
    if (!leaving && tailOf(log)) say(`  the service said:\n${tailOf(log)}`);
  } finally {
    await tidy();
  }
  if (leaving) return leaving;
  say(`\n${results.map((c) => `${c.failed.length ? 'FAIL' : 'PASS'}  ${c.name.padEnd(12)} ${secs(times.get(c.name)!).padStart(7)}  ${c.count - c.failed.length} of ${c.count}`).join('\n')}`);
  const failed = results.filter((c) => c.failed.length).length;
  say(stopped ? `\nstopped after ${secs(Date.now() - began)}` : failed ? `\n${failed} of ${results.length} cases fail, in ${secs(Date.now() - began)}` : `\nall ${results.length} cases pass, in ${secs(Date.now() - began)}`);
  return failed || stopped ? 1 : 0;
}

process.exit(await main());
