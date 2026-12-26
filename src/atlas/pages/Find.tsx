// The search field on the bar. It finds as a person types, dims the rest of the map, and says when nothing matches.
import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import { find } from '../sites';

export function Find({ query, onQuery, onPick, onOpen, chosen }: { query: string; onQuery: (q: string) => void; onPick: (id: string) => void; onOpen: (open: boolean) => void; chosen: string | null }) {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(0);
  const list = useId();
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const typed = query.trim() !== '';
  const found = typed ? find(query) : [];
  const showing = open && typed;
  useEffect(() => onOpen(showing), [showing, onOpen]);
  const pick = (id: string) => {
    setOpen(false);
    field.current?.blur();
    onPick(id);
  };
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
        aria-activedescendant={showing && found[on] ? `${list}-${found[on].site.id}` : undefined}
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
            if (found.length) setOn((on + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
          } else if (e.key === 'Enter') {
            if (found[on]) pick(found[on].site.id);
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
          {found.length > 0 ? (
            <ul id={list} role="listbox" aria-label="Plants found">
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
