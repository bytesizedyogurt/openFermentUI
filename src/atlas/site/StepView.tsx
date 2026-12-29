// One step of a published process, with everything it depends on, what is still open about it, and which units of
// the general model do the same job.
import { useEffect, type ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { plural } from '@/workspace/format';
import { factOf, quantitiesOf, type PathwayStep, type ReferenceSite } from '../sites';
import { Evidence } from '../pages/Evidence';
import { Glyph } from './Glyph';
import { across, jobsUnder, to, unitsFor } from './ladder';
import { Waiting } from './Waiting';
import { JOB_WORDS, type BesideModel } from './models';
import type { Held } from './previews';

export function StepView({ site, step, model, held, openModel, children }: { site: ReferenceSite; step: PathwayStep; model: BesideModel | null; held: Held | null; openModel: (() => void) | null; children: ReactNode }) {
  const facts = step.facts.flatMap((k) => factOf(site, k) ?? []);
  const differ = site.differ.filter((d) => d.sides.some((s) => 'fact' in s && step.facts.includes(s.fact)));
  const units = model && held?.preview ? unitsFor(held.preview, step.role === 'aside' ? [step.does] : jobsUnder(model, step)) : null;
  useEffect(() => {
    document.querySelector('.st-step [data-scrolls]')?.scrollTo({ top: 0 });
  }, [step.id]);
  return (
    <div className="st-step" data-testid="step-view" data-step={step.id}>
      <div className="st-rail" role="group" aria-label="The steps of this process">
        {site.pathway.map((s) => (
          <button key={s.id} type="button" aria-current={s.id === step.id ? 'step' : undefined} data-role={s.role} onClick={() => s.id !== step.id && across(to.step(site.id, s.id))} data-testid="rail-step">
            <Glyph job={s.does} size={24} />
            <span>{s.label}</span>
          </button>
        ))}
      </div>
      <div className="st-two">
        <div className="st-what">
          <span className="block w-max" data-twin={`sign:${step.id}`}>
            <Glyph job={step.does} size={84} />
          </span>
          <h2 tabIndex={-1} data-heading className="outline-none w-max max-w-full" data-twin={`label:${step.id}`}>
            {step.label}
          </h2>
          <p>{step.words}</p>
          {children}
        </div>
        <div className="st-rests" data-scrolls="">
          <section aria-label="Statements in the documents">
            <h3>Statements in the documents</h3>
            <ul>
              {facts.map((f) => (
                <li key={f.key} data-testid="step-fact" data-fact={f.key}>
                  <h4>{f.label}</h4>
                  <Evidence site={site} fact={f.key} />
                  {quantitiesOf(f).map((q) => (
                    <p key={q.measures} className="st-written" data-testid="as-written" data-written={q.asWritten}>
                      As written: <span className="font-num">{q.asWritten}</span>
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </section>
          {differ.length > 0 && (
            <section aria-label="Differences between documents">
              <h3>Differences between documents</h3>
              {differ.map((d) => (
                <div key={d.says} className="st-differ" data-testid="step-differ">
                  <p>{d.says}</p>
                  {d.sides.map((s, i) => (
                    <div key={i} className="st-side">
                      <Evidence site={site} fact={s} />
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )}
          {!!step.asks?.length && (
            <section aria-label="Open questions" data-testid="step-asks">
              <h3>Open questions</h3>
              <ul className="st-open">
                {step.asks.map((i) => (
                  <li key={i} data-ask={i}>
                    {site.open[i]}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {model && (
            <section aria-label="In the example model" className="st-model" data-seat={to.model(site.id, { job: step.does })} data-testid="step-model">
              <h3>In the example model</h3>
              <p className="text-ink-soft">
                {model.name}, from the BioSTEAM library. {model.fit}. It represents no specific facility.
              </p>
              {units === null ? (
                <Waiting held={held} />
              ) : units.length ? (
                <>
                  <p>
                    {plural(units.length, 'unit')} {units.length === 1 ? 'does' : 'do'} this step, “{JOB_WORDS[step.does].toLowerCase()}”:
                  </p>
                  <p className="st-tags">
                    {units.slice(0, 14).map((u) => (
                      <i key={u.id} title={u.type}>
                        {u.id}
                      </i>
                    ))}
                    {units.length > 14 && <span>and {units.length - 14} more</span>}
                  </p>
                </>
              ) : (
                <p>The model does not include this step.</p>
              )}
              {openModel && (
                <button type="button" className="btn at-act" onClick={openModel} data-testid="step-model-open">
                  Open model at this step <ArrowRight size={15} aria-hidden />
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
