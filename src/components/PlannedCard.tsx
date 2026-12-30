// How a surface that no menu lists is drawn when Settings shows planned work: a dashed card, and a greyed tool in the
// strip it will join. Only Settings' switch brings either on screen.
import { HELD, plannedWords, type HeldPlace } from '@/data/nav';
import { useStore } from '@/store';

/** The card of a planned or set-aside surface, the size of a tool card. */
export function PlannedCard({ place, href }: { place: HeldPlace; href?: string }) {
  return (
    <a className="h-full min-h-[116px] p-4 flex gap-3 rounded-card border border-dashed border-line text-ink-soft hover:border-ink-soft" href={href} data-testid="planned-card">
      <span className="w-9 h-9 shrink-0 rounded-btn grid place-items-center border border-dashed border-line">
        <place.icon size={18} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-heading font-semibold">{place.label}</span>
        <span className="block mt-0.5 text-table-dense">{place.does}</span>
        <span className="block mt-1 text-table-dense">{place.state === 'planned' ? 'Planned' : 'Set aside'}</span>
      </span>
    </a>
  );
}

/** The planned surfaces of one strip, greyed. Nothing with the switch off. */
export function PlannedTools({ home, kind }: Pick<HeldPlace, 'home' | 'kind'>) {
  const shown = useStore((s) => s.ui.planned);
  return <>{shown && HELD.filter((p) => p.state === 'planned' && p.home === home && p.kind === kind).map((p) => <PlannedTool key={p.to} place={p} />)}</>;
}

function PlannedTool({ place }: { place: HeldPlace }) {
  return (
    <button type="button" className="of-tool !h-8 !min-w-8 !px-2" disabled title={`${place.label}. ${plannedWords(place)}`} aria-label={`${place.label}. ${plannedWords(place)}`}>
      <place.icon size={15} aria-hidden />
    </button>
  );
}
