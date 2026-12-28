// What the map draws alongside its plants. Both are on from the start, and a choice lasts as long as the page.
import { Check, Layers2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';

export interface Shows {
  grows: boolean;
  goes: boolean;
}
export const useShows = create<Shows>(() => ({ grows: true, goes: true }));
const ROWS: { key: keyof Shows; label: string; says: string }[] = [
  { key: 'grows', label: 'Where it grows', says: 'Where each plant’s feedstock comes from, and the land its crop grew on in 2020. The land says nothing of who bought the crop.' },
  { key: 'goes', label: 'Where it goes', says: 'Where each plant’s products go, and to whom the United States sold its fuel ethanol.' },
];

export function ShowMenu() {
  const shows = useShows();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button ref={button} type="button" className="of-float of-tool at-listed" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="show-menu">
        <Layers2 size={16} aria-hidden /> Show
      </button>
      {open && (
        <div className="of-float at-shows" role="group" aria-label="What the map shows" data-testid="shows">
          {ROWS.map((r) => (
            <button key={r.key} type="button" role="checkbox" aria-checked={shows[r.key]} className="at-show" onClick={() => useShows.setState({ [r.key]: !shows[r.key] })} data-testid={`show-${r.key}`}>
              <i aria-hidden>{shows[r.key] && <Check size={13} strokeWidth={3} />}</i>
              <span>
                <b>{r.label}</b>
                <span>{r.says}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
