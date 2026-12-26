// The search field on the bar. It finds as a person types, dims the rest of the map, and says when nothing matches.
import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { find, plain } from '../sites';
import { at, go } from './words';

/** How many projects a search lists under the plants. */
const MOST = 5;

export function Find({ query, projects, onQuery, onPick, onOpen, chosen }: { query: string; projects: { id: string; name: string }[]; onQuery: (q: string) => void; onPick: (id: string) => void; onOpen: (open: boolean) => void; chosen: string | null }) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(0);
  const list = useId();
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const typed = query.trim() !== '';
  const found = typed ? find(query) : [];
  const named = typed ? projects.filter((p) => plain(p.name).includes(plain(query))).slice(0, MOST) : [];
  /** The plants first, then the projects of that name, as the arrows go through them. */
  const ids = [...found.map((f) => f.site.id), ...named.map((p) => `project ${p.id}`)];
  const showing = open && typed;
  useEffect(() => onOpen(showing), [showing, onOpen]);
  const pick = (id: string) => {
    setOpen(false);
    field.current?.blur();
    onPick(id);
  };
  const openProject = (id: string) => {
    setOpen(false);
    onQuery('');
    go(at.project(id));
  };
  const take = (i: number) => (i < found.length ? found[i] && pick(found[i].site.id) : named[i - found.length] && openProject(named[i - found.length].id));
  const clear = () => {
    onQuery('');
    setOn(0);
    field.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);

  return (
    <div ref={box} className="at-find relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && e.relatedTarget && setOpen(false)}>
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-[rgb(var(--frame-soft))]" aria-hidden />
      <input
        ref={field}
        type="text"
        role="combobox"
        aria-label="Find a plant, place or feedstock"
        placeholder="Find a plant, place or feedstock"
        aria-expanded={showing}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={showing && ids[on] ? `${list}-${ids[on].replace(/\s/g, '-')}` : undefined}
        autoComplete="off"
        spellCheck={false}
        className="at-field"
        data-testid="atlas-find"
        value={query}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onQuery(e.target.value);
          setOn(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!typed) return;
            e.preventDefault();
            if (!showing) return setOpen(true);
            if (ids.length) setOn((on + (e.key === 'ArrowDown' ? 1 : ids.length - 1)) % ids.length);
          } else if (e.key === 'Enter') {
            take(on);
          } else if (e.key === 'Escape') {
            // One thing at a time: the search first, then whatever is open under it.
            if (typed) clear();
            else if (open || document.activeElement === field.current) field.current?.blur();
            setOpen(false);
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      />
      {typed && (
        <button type="button" className="at-clear" onClick={clear} aria-label="Clear the search">
          <X size={15} aria-hidden />
        </button>
      )}
      {showing && (
        <div className="at-results of-float" data-testid="find-results">
          {ids.length > 0 ? (
            <ul id={list} role="listbox" aria-label={named.length ? 'Plants and projects found' : 'Plants found'}>
              {found.map(({ site, by }, i) => (
                <li
                  key={site.id}
                  id={`${list}-${site.id}`}
                  role="option"
                  aria-selected={i === on}
                  data-on={i === on || undefined}
                  className="at-result"
                  data-testid="find-result"
                  onPointerMove={() => setOn(i)}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => pick(site.id)}
                >
                  <span className={cx('block font-medium', site.id === chosen && 'text-violet')}>{site.name}</span>
                  <span className="block text-[12.5px] text-ink-soft">
                    {site.place} · {site.feedstockShort}
                    {by && <> · found by “{by}”</>}
                  </span>
                </li>
              ))}
              {named.map((p, n) => {
                const i = found.length + n;
                return (
                  <li
                    key={p.id}
                    id={`${list}-project-${p.id}`}
                    role="option"
                    aria-selected={i === on}
                    data-on={i === on || undefined}
                    className={cx('at-result', n === 0 && found.length > 0 && 'border-t border-line')}
                    data-testid="find-project"
                    onPointerMove={() => setOn(i)}
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => openProject(p.id)}
                  >
                    <span className="block font-medium truncate">{p.name}</span>
                    <span className="block text-[12.5px] text-ink-soft">Project</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-3.5 py-3 text-[13px]" role="status">
              <p>
                No plant, place or feedstock here matches <b className="font-semibold break-words">{query.trim()}</b>.
              </p>
              <button type="button" className="btn mt-2.5" onClick={clear}>
                Clear the search
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
