// Every place on the map as a list, for a person who would sooner read it: the same places, the same one chosen.
import { X } from 'lucide-react';
import type { Ref } from 'react';
import { cx } from '@/components/ui';
import { plural } from '@/workspace/format';
import { FAMILIES, evidenceSpan, familyWord, howExact, type ReferenceSite } from '../sites';

/** One place in a list: name, location, feedstock, route, how exact its point is, and the documents read. */
export function SiteRow({ site, on, onPick, onLook }: { site: ReferenceSite; on?: boolean; onPick: () => void; onLook?: (looking: boolean) => void }) {
  const { read } = evidenceSpan(site);
  const all = site.sources.length;
  return (
    <li>
      <button
        type="button"
        className="at-site"
        aria-current={on ? 'true' : undefined}
        onClick={onPick}
        onPointerEnter={() => onLook?.(true)}
        onPointerLeave={() => onLook?.(false)}
        onFocus={() => onLook?.(true)}
        onBlur={() => onLook?.(false)}
        data-testid="site-row"
        data-site={site.id}
      >
        <span className={cx('block text-control font-semibold', on && 'text-violet')}>{site.name}</span>
        <span className="block">{site.place}</span>
        <span className="block">
          {site.feedstockShort} · {familyWord(site.family)}
        </span>
        <span className="block text-ink-soft">{howExact(site)}</span>
        <span className="block text-ink-soft" data-testid="documents-read">
          {read === all ? `${plural(read, 'document')} read` : `${read} of ${plural(all, 'document')} read`}
        </span>
      </button>
    </li>
  );
}

export function SiteList({ sites, all, chosen, family, onFamily, onPick, onClose, onClear, empty, box }: { sites: ReferenceSite[]; all: number; chosen: string | null; family: ReferenceSite['family'] | null; onFamily: (family: ReferenceSite['family'] | null) => void; onPick: (id: string) => void; onClose: () => void; onClear?: () => void; empty: React.ReactNode; box?: Ref<HTMLElement> }) {
  return (
    <section ref={box} className="at-list at-panel of-float" aria-label="All plants as a list" data-testid="site-list">
      <header className="flex items-center gap-2 pl-4 pr-1.5 py-1.5">
        <h2 className="flex-1 text-control font-semibold">
          Plants{' '}
          <span className="font-normal text-ink-soft" aria-live="polite">
            {sites.length === all ? all : `${sites.length} of ${all}`}
          </span>
        </h2>
        {onClear && sites.length > 0 && (
          <button type="button" className="of-tool" onClick={onClear} data-testid="filter-off">
            Clear filter
          </button>
        )}
        <button type="button" className="of-tool" onClick={onClose} aria-label="Close the list">
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="flex flex-wrap gap-1 px-2.5 pb-2 border-b border-line" role="group" aria-label="Filter plants">
        {FAMILIES.map((f) => (
          <button key={f.id} type="button" className="of-tool" aria-pressed={family === f.id} title={f.says} onClick={() => onFamily(family === f.id ? null : f.id)} data-testid="family-filter" data-family={f.id}>
            {f.label}
          </button>
        ))}
      </div>
      {sites.length ? (
        <ul className="overflow-y-auto min-h-0 divide-y divide-line">
          {sites.map((s) => (
            <SiteRow key={s.id} site={s} on={s.id === chosen} onPick={() => onPick(s.id)} />
          ))}
        </ul>
      ) : (
        <div className="p-4 text-control">{empty}</div>
      )}
    </section>
  );
}
