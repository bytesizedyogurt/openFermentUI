// The conceptual pathway of a site: what goes in, what is done to it, what comes out, in order. Every element opens the
// facts behind it. What serves the plant as a whole stands under the row, with no arrow. It is a drawing of what the
// documents say, with no equipment, pipe or size in it.
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import type { PathwayStep, ReferenceSite } from '../sites';

const ROLE: Record<Exclude<PathwayStep['role'], 'aside'>, string> = { source: 'What goes in', step: 'Step', product: 'What comes out' };

export function Pathway({ site, open, onOpen }: { site: ReferenceSite; open: string | null; onOpen: (step: PathwayStep) => void }) {
  const main = site.pathway.filter((s) => s.role !== 'aside');
  const beside = (id: string) => site.pathway.filter((s) => s.beside?.step === id);
  const whole = site.pathway.filter((s) => s.beside && !s.beside.step);
  const role = (s: PathwayStep) => (s.role !== 'aside' ? ROLE[s.role] : s.beside?.step ? (s.beside.way === 'out' ? 'Leaves here' : 'Joins here') : s.beside?.way === 'out' ? 'Leaves the plant' : 'Supplied to the plant');
  const box = (s: PathwayStep) => (
    <button type="button" className="at-step" data-role={s.role} aria-expanded={open === s.id} data-on={open === s.id || undefined} onClick={() => onOpen(s)} data-testid="pathway-step" data-step={s.id}>
      <span className="at-role">{role(s)}</span>
      <span className="block font-semibold">{s.label}</span>
      <span className="block text-ink-soft">{s.words}</span>
    </button>
  );
  return (
    <>
      <ol className="at-pathway" aria-label="Conceptual pathway">
        {main.map((s, i) => (
          <li key={s.id} className="at-leg">
            {i > 0 && (
              <span className="at-arrow" aria-hidden>
                <ArrowRight size={17} />
              </span>
            )}
            <div className="at-stack">
              {box(s)}
              {beside(s.id).map((a) => (
                <div key={a.id} className="at-aside">
                  <span className="at-aside-arrow" aria-hidden>
                    {a.beside?.way === 'out' ? <ArrowDown size={15} /> : <ArrowUp size={15} />}
                  </span>
                  {box(a)}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ol>
      {whole.length > 0 && (
        <ul className="at-whole" aria-label="For the plant as a whole">
          {whole.map((s) => (
            <li key={s.id}>{box(s)}</li>
          ))}
        </ul>
      )}
    </>
  );
}
