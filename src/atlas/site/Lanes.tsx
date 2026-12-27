// Two sites' published processes, lane over lane, each step under the job it does. Under them, how many units of each one's
// example model do that job. The lanes are read against each other by a person: nothing here is ranked or worked out.
import { ArrowLeft, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { plural } from '@/workspace/format';
import { factOf, type Job, type ReferenceSite } from '../sites';
import { Evidence } from '../pages/Evidence';
import { at, go } from '../pages/words';
import { Glyph } from './Glyph';
import { into, opensFrom, to, unitsFor } from './ladder';
import { JOB_WORDS, JOBS, modelOf } from './models';
import { usePreview } from './previews';
import { figureOf } from './says';

export function Lanes({ a, b, job }: { a: ReferenceSite; b: ReferenceSite; job?: string }) {
  const sites = [a, b];
  const held = [usePreview(modelOf(a.id)?.plant ?? null), usePreview(modelOf(b.id)?.plant ?? null)];
  const jobs = JOBS.filter((j) => sites.some((s) => s.pathway.some((p) => p.does === j)));
  const open = jobs.find((j) => j === job) ?? null;
  const page = useRef<HTMLDivElement>(null);
  const lanes = to.lanes(a.id, b.id);
  const all = [...jobs];
  const cell = (s: ReferenceSite, j: Job) => s.pathway.filter((p) => p.does === j);
  useEffect(() => {
    page.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (open) page.current?.querySelector('[data-testid=lanes-close]')?.scrollIntoView({ block: 'nearest' });
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (e.key === 'Escape') {
        e.preventDefault();
        go(open ? lanes : at.compare(a.id, b.id));
      } else if (open && way) {
        const next = all[all.indexOf(open) + way];
        if (!next) return;
        e.preventDefault();
        window.location.replace(to.lanes(a.id, b.id, next));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <div ref={page} tabIndex={-1} className="st-lanes" data-testid="lanes" data-job={open ?? undefined}>
      <nav className="flex flex-wrap items-center gap-2" aria-label="From these processes">
        <a className="btn at-act" href={at.compare(a.id, b.id)} data-testid="lanes-back">
          <ArrowLeft size={15} aria-hidden /> Back to the comparison
        </a>
      </nav>
      <h1>
        {a.name} and {b.name}, step by step
      </h1>
      <p className="text-ink-soft">What is published of each process, each step under the job it does. Select a job to read both sides.</p>
      <div className="st-table-box">
        <table className="st-table" style={{ '--cols': jobs.length } as CSSProperties}>
          <thead>
            <tr>
              <td />
              {jobs.map((j) => (
                <th key={j} scope="col" data-on={open === j || undefined}>
                  <button type="button" aria-pressed={open === j} onClick={() => go(open === j ? lanes : to.lanes(a.id, b.id, j))} data-testid="lanes-job" data-job={j}>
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
                  <td key={j} data-on={open === j || undefined} data-job={j}>
                    {cell(s, j).map((p) => {
                      const f = figureOf(s, p);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="st-block"
                          data-role={p.role}
                          onClick={() => {
                            opensFrom('site');
                            into(to.step(s.id, p.id));
                          }}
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
                      <td key={j} data-on={open === j || undefined}>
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
      {open && (
        <section className="st-closely" aria-label={JOB_WORDS[open]} data-testid="lanes-close">
          <header>
            <Glyph job={open} size={40} />
            <h2>{JOB_WORDS[open]}</h2>
            <button type="button" className="of-tool" onClick={() => go(lanes)} aria-label="Close this job">
              <X size={17} aria-hidden />
            </button>
          </header>
          <div>
            {sites.map((s) => (
              <section key={s.id} aria-label={s.name} data-testid="lanes-side" data-site={s.id}>
                <h3>{s.name}</h3>
                {cell(s, open).map((p) => (
                  <div key={p.id}>
                    <h4>{p.label}</h4>
                    <p>{p.words}</p>
                    {p.facts
                      .flatMap((k) => factOf(s, k) ?? [])
                      .map((f) => (
                        <div key={f.key} className="st-side">
                          <h5>{f.label}</h5>
                          <Evidence site={s} fact={f.key} />
                        </div>
                      ))}
                  </div>
                ))}
                {!cell(s, open).length && <p className="text-ink-soft">The documents read give no such step.</p>}
              </section>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
