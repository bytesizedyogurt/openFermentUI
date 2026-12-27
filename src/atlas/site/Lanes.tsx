// Two sites' published processes, lane over lane, each step under the job it does. Under them, how many units of each one's
// example model do that job. The lanes are read against each other by a person: nothing here is ranked or worked out. A job
// under the hand is lit in both lanes. A push on it opens that job at both plants side by side, and a push out returns.
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { begins, listen, mayOpen, opened, pinches, type Turn } from '@/lib/gesture';
import { carry, MOTION, Speed, still } from '@/lib/motion';
import { plural } from '@/workspace/format';
import { factOf, type Job, type ReferenceSite } from '../sites';
import { Evidence } from '../pages/Evidence';
import { at, go } from '../pages/words';
import { Glyph } from './Glyph';
import { across, into, opensFrom, out, to, unitsFor } from './ladder';
import { JOB_WORDS, JOBS, modelOf } from './models';
import { usePreview } from './previews';
import { LEVEL } from './passage';
import { figureOf } from './says';
import { scrolls } from './SiteStage';

export function Lanes({ a, b, job }: { a: ReferenceSite; b: ReferenceSite; job?: string }) {
  const sites = [a, b];
  const held = [usePreview(modelOf(a.id)?.plant ?? null), usePreview(modelOf(b.id)?.plant ?? null)];
  const jobs = JOBS.filter((j) => sites.some((s) => s.pathway.some((p) => p.does === j)));
  const open = jobs.find((j) => j === job) ?? null;
  const root = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const edge = useRef<HTMLElement>(null);
  const lanes = to.lanes(a.id, b.id);
  const cell = (s: ReferenceSite, j: Job) => s.pathway.filter((p) => p.does === j);
  /** The job under the pointer or the keyboard. */
  const [lit, setLit] = useState<Job | null>(null);
  /** The job whose sheet is on the glass: the one of the address, or the one a hand is opening or that is closing. */
  const [near, setNear] = useState<Job | null>(open);
  /** How far its sheet has opened, 0 to 1. */
  const q = useRef(open ? 1 : 0);
  const stops = useRef<(() => void) | null>(null);
  const live = useRef({ open, near });
  live.current = { open, near };

  /** The sheet unfolds out of the job's own column, over the lanes, its words held to its own corner. */
  const draw = useCallback(() => {
    const [el, under, box] = [sheet.current, page.current, root.current];
    if (!el || !under || !box) return;
    const v = q.current;
    const o = box.getBoundingClientRect();
    const cells = [...under.querySelectorAll(`[data-col="${el.dataset.job}"]`)].map((c) => c.getBoundingClientRect());
    if (v >= 1 || still()) {
      el.style.clipPath = '';
      el.style.opacity = String(Number(v >= 0.5));
      for (const c of el.children as HTMLCollectionOf<HTMLElement>) c.style.cssText = '';
      if (edge.current) edge.current.style.opacity = '0';
      return;
    }
    const l = Math.min(...cells.map((c) => c.left)) - o.left;
    const t = Math.min(...cells.map((c) => c.top)) - o.top;
    const right = o.right - Math.max(...cells.map((c) => c.right));
    const foot = o.bottom - Math.max(...cells.map((c) => c.bottom));
    const [up, east, low, west] = [t, right, foot, l].map((n) => Math.max(0, n) * (1 - v));
    const round = 10 * (1 - v);
    const seen = String(Math.min(1, v / 0.12));
    el.style.clipPath = `inset(${up.toFixed(1)}px ${east.toFixed(1)}px ${low.toFixed(1)}px ${west.toFixed(1)}px round ${round.toFixed(1)}px)`;
    el.style.opacity = seen;
    for (const c of el.children as HTMLCollectionOf<HTMLElement>) {
      c.style.transform = `translate(${west.toFixed(1)}px, ${up.toFixed(1)}px)`;
      c.style.opacity = String(Math.max(0, Math.min(1, (v - 0.12) / 0.4)));
    }
    if (edge.current) edge.current.style.cssText = `top:${up - 1}px;right:${east - 1}px;bottom:${low - 1}px;left:${west - 1}px;border-radius:${round + 1}px;opacity:${seen}`;
  }, []);
  const halt = () => {
    stops.current?.();
    stops.current = null;
  };
  /** The sheet goes on to one of its ends from where the hand left it. */
  const settle = useCallback(
    (to: 0 | 1, v = 0) => {
      halt();
      const done = () => {
        q.current = to;
        draw();
        if (!to) setNear(null);
      };
      if (still()) return done();
      stops.current = carry('settle', { x: q.current, v }, to, ({ x }) => {
        q.current = Math.max(0, Math.min(1, x));
        draw();
      }, done, 0.004);
    },
    [draw],
  );
  useLayoutEffect(draw, [near, draw]);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (open) setNear(open);
    settle(open ? 1 : 0);
  }, [open, settle]);
  useEffect(() => halt, []);

  // ── a hand ─────────────────────────────────────────────────────────
  useEffect(() => {
    const el = root.current!;
    const speed = new Speed();
    let waits: ReturnType<typeof setTimeout> | undefined;
    const ends = (to: 0 | 1, v: number) => {
      const { open: at_, near: job } = live.current;
      clearTimeout(waits);
      speed.clear();
      if (!!at_ === !!to || !job) return settle(to, v);
      opened();
      if (to) into(lanesAt(job));
      else out(lanes);
    };
    const lanesAt = (j: Job) => to.lanes(a.id, b.id, j);
    const lift = (at: number) => {
      const v = speed.read(at).x;
      ends(q.current + v * MOTION.headingMs >= 0.5 ? 1 : 0, v * 1000);
    };
    const zoom = (p: { x: number; y: number }, by: number, turn: Turn) => {
      const ln = Math.log(by);
      const { open: at_, near: job } = live.current;
      if (turn.coasting || !mayOpen(turn)) return;
      if (!job) {
        if (ln <= 0) return;
        const o = el.getBoundingClientRect();
        const on = [...el.querySelectorAll<HTMLElement>('[data-col]')].find((c) => ((b) => p.x + o.left >= b.left - 4 && p.x + o.left <= b.right + 4)(c.getBoundingClientRect()));
        if (!on) return;
        q.current = 0;
        setNear(on.dataset.col as Job);
        live.current.near = on.dataset.col as Job;
      } else if (at_ && q.current >= 1 && ln > 0) return;
      halt();
      speed.add(turn.at, ln / LEVEL());
      q.current = Math.max(0, Math.min(1, q.current + ln / LEVEL()));
      draw();
      clearTimeout(waits);
      if (q.current >= 1) return ends(1, 0);
      if (q.current <= 0) return ends(0, 0);
      if (!pinches()) waits = setTimeout(() => lift(turn.at), Math.abs(turn.dy) >= 60 ? 520 : 140);
    };
    let scrolled = -Infinity;
    const off = listen(el, { zoom, pan: () => {} }, { name: 'lanes', takes: (e) => {
      const w = e as WheelEvent;
      // A sheet half open is what the hand is turning, whatever could scroll beneath it.
      if (e.type !== 'wheel' || w.ctrlKey || (q.current > 0 && q.current < 1)) return true;
      if (Math.abs(w.deltaX) >= Math.abs(w.deltaY)) return false;
      // What scrolls keeps the push that moved it to its end.
      const on = scrolls(e, w.deltaY, el);
      if (on) scrolled = performance.now();
      return !on && performance.now() - scrolled > 320;
    } });
    let apart = 0;
    let id = 0;
    const between = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      apart = between(e.touches);
      id = begins();
    };
    const move = (e: TouchEvent) => {
      if (!apart || e.touches.length !== 2) return;
      e.preventDefault();
      const now = between(e.touches);
      const o = el.getBoundingClientRect();
      zoom({ x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - o.x, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - o.y }, now / apart, { id, way: 'zoom', ln: Math.log(now / apart), dx: 0, dy: 0, coasting: false, at: performance.now() });
      apart = now;
    };
    const end = () => {
      if (apart && q.current > 0 && q.current < 1) lift(performance.now());
      apart = 0;
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      off();
      clearTimeout(waits);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [a.id, b.id, lanes, draw, settle]);

  // The keyboard goes with the sheet, and back to the job it came from.
  const came = useRef<string | null>(null);
  useEffect(() => {
    if (open) {
      came.current = open;
      sheet.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    } else if (came.current) {
      page.current?.querySelector<HTMLElement>(`[data-testid=lanes-job][data-job="${came.current}"]`)?.focus({ preventScroll: true });
      came.current = null;
    } else page.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName)) return;
      const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (e.key === 'Escape' || (open && (e.key === '-' || e.key === '_'))) {
        e.preventDefault();
        if (open) out(lanes);
        else go(at.compare(a.id, b.id));
      } else if ((e.key === '+' || e.key === '=') && !open && lit) {
        e.preventDefault();
        into(to.lanes(a.id, b.id, lit));
      } else if (open && way) {
        const next = jobs[jobs.indexOf(open) + way];
        if (!next) return;
        e.preventDefault();
        across(to.lanes(a.id, b.id, next));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const lights = (e: { target: EventTarget }) => setLit(((e.target as Element).closest<HTMLElement>('[data-col]')?.dataset.col as Job) ?? null);
  const shows = near ?? open;
  return (
    <div ref={root} className="st-both" data-testid="lanes" data-job={open ?? undefined} data-lit={lit ?? undefined}>
    <div ref={page} tabIndex={-1} className="st-lanes" {...(open ? { inert: '' } : {})} onPointerOver={(e) => e.pointerType !== 'touch' && lights(e)} onPointerLeave={() => setLit(null)} onFocus={lights}>
      <nav className="flex flex-wrap items-center gap-2" aria-label="From these processes">
        <a className="btn at-act" href={at.compare(a.id, b.id)} data-testid="lanes-back">
          <ArrowLeft size={15} aria-hidden /> Back to the comparison
        </a>
      </nav>
      <h1>
        {a.name} and {b.name}, step by step
      </h1>
      <p className="text-ink-soft">What is published of each process, each step under the job it does. Press a step or a job, or push on it, to read it at both plants side by side.</p>
      <div className="st-table-box">
        <table className="st-table" style={{ '--cols': jobs.length } as CSSProperties}>
          <thead>
            <tr>
              <td />
              {jobs.map((j) => (
                <th key={j} scope="col" data-col={j} data-lit={lit === j || undefined}>
                  <button type="button" onClick={() => into(to.lanes(a.id, b.id, j))} data-testid="lanes-job" data-job={j}>
                    <Glyph job={j} size={30} />
                    {JOB_WORDS[j]}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id} data-testid="lanes-row" data-site={s.id}>
                <th scope="row">{s.name}</th>
                {jobs.map((j) => (
                  <td key={j} data-lit={lit === j || undefined} data-col={j} data-job={j}>
                    {cell(s, j).map((p) => {
                      const f = figureOf(s, p);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="st-block"
                          data-role={p.role}
                          onClick={() => into(to.lanes(a.id, b.id, j))}
                          data-testid="lanes-step"
                          data-step={p.id}
                        >
                          <span className="st-block-name">{p.label}</span>
                          {f && (
                            <span className="st-figure" data-testid="figure" data-fact={f.fact.key} data-written={f.q.asWritten}>
                              <b>{f.words}</b>
                              <span>{f.label}</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                    {!cell(s, j).length && <p className="st-none">No step published</p>}
                  </td>
                ))}
              </tr>
            ))}
            {sites.map((s, i) => {
              const model = modelOf(s.id);
              return model ? (
                <tr key={`m${s.id}`} data-lane="model" data-testid="lanes-model">
                  <th scope="row">
                    Example model beside {s.name}
                    <span>
                      {model.name}. {model.fit}. It describes no facility.
                    </span>
                  </th>
                  {jobs.map((j) => {
                    const p = held[i]?.preview;
                    const n = p ? unitsFor(p, [j]).length : null;
                    return (
                      <td key={j} data-lit={lit === j || undefined}>
                        {n === null ? <span className="text-ink-soft">{held[i]?.status === 'silent' ? 'Waits for the service' : 'On its way'}</span> : n ? plural(n, 'unit') : 'No such step'}
                      </td>
                    );
                  })}
                </tr>
              ) : null;
            })}
          </tbody>
        </table>
      </div>
    </div>
      {shows && <i ref={edge} className="st-edge" aria-hidden />}
      {shows && (
        <section ref={sheet} className="st-closely" aria-label={JOB_WORDS[shows]} data-job={shows} data-testid="lanes-close" {...(open ? {} : { inert: '' })}>
          <header>
            <Glyph job={shows} size={40} />
            <h2 tabIndex={-1} className="outline-none">
              {JOB_WORDS[shows]}
            </h2>
            <button type="button" className="btn at-act" onClick={() => out(lanes)} data-testid="lanes-return">
              <ArrowLeft size={15} aria-hidden /> Both processes
            </button>
          </header>
          <div>
            {sites.map((s) => (
              <section key={s.id} aria-label={s.name} data-testid="lanes-side" data-site={s.id}>
                <h3>{s.name}</h3>
                {cell(s, shows).map((p) => (
                  <div key={p.id} className="st-each">
                    <h4>{p.label}</h4>
                    <p>{p.words}</p>
                    <button
                      type="button"
                      className="of-tool"
                      onClick={() => {
                        opensFrom('site');
                        into(to.step(s.id, p.id));
                      }}
                      data-testid="lanes-open"
                      data-step={p.id}
                    >
                      Open this step at {s.name} <ArrowRight size={14} aria-hidden />
                    </button>
                    {p.facts
                      .flatMap((k) => factOf(s, k) ?? [])
                      .map((f) => (
                        <div key={f.key} className="st-side" data-testid="lanes-fact" data-fact={f.key}>
                          <h5>{f.label}</h5>
                          <Evidence site={s} fact={f.key} />
                        </div>
                      ))}
                  </div>
                ))}
                {!cell(s, shows).length && <p className="text-ink-soft">The documents read give no such step.</p>}
              </section>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
