// The page of a planned surface: the four facts its entry in src/data/nav.ts states.
import { PageHeader } from '@/components/ui';
import type { Planned as Surface } from '@/data/nav';

const HOME = { map: 'Map', directory: 'Directory', flowsheet: 'Flowsheet' };

export default function Planned({ place }: { place: Surface }) {
  const facts: [string, string[]][] = [
    ['Does', [place.does]],
    ['Today', [place.today]],
    ['Needs', place.needs.map((n) => n[0].toUpperCase() + n.slice(1))],
    ['Attaches', [place.group ? `${HOME[place.home]}, ${place.group} group` : HOME[place.home], place.slot]],
  ];
  return (
    <div className="max-w-[760px]" data-testid="planned">
      <PageHeader eyebrow="Planned" title={place.label} />
      <dl className="rounded-card border border-dashed border-line p-4 space-y-3 text-body">
        {facts.map(([name, says]) => (
          <div key={name} className="grid grid-cols-[96px_minmax(0,1fr)] gap-4">
            <dt className="text-ink-soft">{name}</dt>
            <dd>
              {says.map((x) => (
                <p key={x}>{x.replace(/\.$/, '')}.</p>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
