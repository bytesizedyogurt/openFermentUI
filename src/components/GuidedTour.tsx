// Guided tour: six stops. Each stop opens an existing route and names its page.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, ArrowLeft, X } from 'lucide-react';
import { useStore } from '@/store';
import { navigate } from '@/router';
import { goSheet } from './Shell';

interface Stop {
  route: string;
  /** The surface this stop is based on, named. */
  surface: string;
  title: string;
  body: string;
}

const STOPS: Stop[] = [
  {
    route: '/',
    surface: 'Flowsheet',
    title: 'Inspect the flowsheet',
    body: 'Select equipment or a stream to view its properties. Select a value to trace its inputs.',
  },
  {
    route: '/postdoc',
    surface: 'Postdoc',
    title: 'Check an answer',
    body: 'Ask a question about this project. Open a citation to read the source passage.',
  },
  {
    route: '/biorepo/search',
    surface: 'BioRepo · Search',
    title: 'Search project documents',
    body: 'Open a search result to see the matching passage and the values extracted from the document.',
  },
  {
    route: '/guild',
    surface: 'Guild',
    title: 'Review extracted values',
    body: 'Compare each value with the highlighted passage. Accept, edit or reject the extraction. The keyboard shortcuts are A, E and R.',
  },
  {
    route: '/geneos/model',
    surface: 'geneOS · Model',
    title: 'Compare reported and modeled yields',
    body: 'The chart compares reported yields with the maximum predicted under the model’s constraints. Review values above that limit.',
  },
  {
    route: '/biorepo/witness',
    surface: 'BioRepo · Witness',
    title: 'Check extraction accuracy',
    body: 'Compare extracted values with reviewer annotations. Inspect disagreements and review precision and recall.',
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
