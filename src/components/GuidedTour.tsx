// Guided tour (§19 fallback narrator). Six stops through the platform. Every
// stop opens a route that exists.
//
// It is also the first place a new reader meets the vocabulary, so every stop
// names the surface it is standing on. Six stops is six names learned in
// context — which is the only way a coined word ever sticks.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ArrowLeft, X } from 'lucide-react';
import { useStore } from '@/store';
import { navigate } from '@/router';
import { goSheet } from './Shell';

interface Stop {
  route: string;
  /** The surface this stop is standing on, named. */
  surface: string;
  title: string;
  body: string;
}

const STOPS: Stop[] = [
  {
    route: '/',
    surface: 'Sheet',
    title: 'The plant first',
    body: 'A project opens on a drawing of its plant. Select equipment or a stream to open its details. Select a value to see where it comes from. Probe shows how two things are related. Utilities opens each steam and cooling loop. Try a change on a run and compare the two on the same drawing. All of it works with or without Postdoc.',
  },
  {
    route: '/postdoc',
    surface: 'Postdoc',
    title: 'Ask, with the work shown',
    body: 'Postdoc is the thing you talk to. Its plan, tool calls, and retrieved passages are first-class UI — collapsed by default, never hidden. Every number in an answer carries a citation chip that resolves to a source span in two interactions.',
  },
  {
    route: '/biorepo/search',
    surface: 'BioRepo · Search',
    title: 'Evidence in context',
    body: 'BioRepo has the project’s records and searches its documents. Open a search result to see the sentence marked in its passage, next to every value extracted from that paper. Citation chips work the same way: each one opens its source passage.',
  },
  {
    route: '/guild',
    surface: 'Guild',
    title: 'Human-in-the-loop',
    body: 'The Guild of Applied Life is who may verify. Reviewers triage by keyboard: a accept, r reject, e edit, g flag for gold, u undo. Every decision lands in the record’s audit trail immediately — and propagates to the strain pages and to Witness.',
  },
  {
    route: '/geneos/model',
    surface: 'geneOS · Model',
    title: 'A computed ceiling next to the reported values',
    body: 'geneOS runs flux balance analysis on published reaction networks. It finds the most product each network can make from a sugar, saves the result, and draws it next to every reported yield. A yield above the ceiling is circled for a reviewer to check. If the service is down, the page says so.',
  },
  {
    route: '/biorepo/witness',
    surface: 'BioRepo · Witness',
    title: 'How we know, and how we’re honest when we’re wrong',
    body: 'Witness checks whether extraction can be repeated. It scores the extractor\'s run against values that reviewers typed, and lists the values no reviewer has typed. With no run to score, it shows no figure.',
  },
];

export function GuidedTour() {
  const stop = useStore((s) => s.ui.tourStop);
  const setUI = useStore((s) => s.setUI);

  useEffect(() => {
    if (stop === null) return;
    const { route } = STOPS[stop];
    if (route === '/') goSheet();
    else navigate(route);
  }, [stop]);

  useEffect(() => {
    if (stop === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUI({ tourStop: null });
      if (e.key === 'ArrowRight')
        setUI({ tourStop: stop + 1 >= STOPS.length ? null : stop + 1 });
      if (e.key === 'ArrowLeft' && stop > 0) setUI({ tourStop: stop - 1 });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stop, setUI]);

  if (stop === null) return null;
  const s = STOPS[stop];

  return createPortal(
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] w-[min(560px,calc(100vw-32px))]">
      <div className="overlay rounded-card p-4 anim-in">
        <div className="flex items-start justify-between gap-3 mb-1">
          <div className="text-caption uppercase tracking-wide text-ink-soft">
            Guided tour · stop {stop + 1} of {STOPS.length}
            <span className="text-ink-soft/60"> · </span>
            <span className="font-num normal-case tracking-normal text-ink">{s.surface}</span>
          </div>
          <button
            className="text-ink-soft hover:text-ink"
            onClick={() => setUI({ tourStop: null })}
            aria-label="End tour"
          >
            <X size={14} />
          </button>
        </div>
        <div className="font-serif text-section-title font-semibold mb-1">{s.title}</div>
        <p className="text-body text-ink-soft leading-relaxed mb-3">{s.body}</p>
        <div className="flex items-center gap-2">
          <div className="flex gap-1 flex-1">
            {STOPS.map((_, i) => (
              <button
                key={i}
                onClick={() => setUI({ tourStop: i })}
                className={`h-1.5 flex-1 rounded-full ${i <= stop ? 'bg-accent' : 'bg-ink-soft/20'}`}
                aria-label={`Go to stop ${i + 1}`}
              />
            ))}
          </div>
          <button className="btn btn-sm" disabled={stop === 0} onClick={() => setUI({ tourStop: stop - 1 })}>
            <ArrowLeft size={12} /> Back
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => setUI({ tourStop: stop + 1 >= STOPS.length ? null : stop + 1 })}
          >
            {stop + 1 >= STOPS.length ? 'Finish' : 'Next'} <ArrowRight size={12} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
