// What the colour of the ground and the dotted lanes stand for, whose data each is and for what year (ADR-023).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapTrade } from '../contract';
import { LAND_SAYS, trade as load, type Trade } from '../land';
import { ALL } from '../map/cloth';

/** The trade as its file has it, and as the map draws it: three widths, by volume. */
export function useTrade(): { file: Trade | null; lane: MapTrade | null } {
  const [file, setFile] = useState<Trade | null>(null);
  useEffect(() => {
    let on = true;
    load().then((t) => on && setFile(t), () => undefined);
    return () => {
      on = false;
    };
  }, []);
  const lane = useMemo<MapTrade | null>(() => {
    if (!file) return null;
    const volume = (t: Trade['to'][number]) => Number(t.asWritten.replace(/,/g, ''));
    const most = Math.max(...file.to.map(volume));
    return { from: file.from, to: file.to.map((t) => ({ name: t.name, at: t, wide: volume(t) > most * 0.7 ? 5 : volume(t) > most * 0.3 ? 3.4 : 2.2 })) };
  }, [file]);
  return { file, lane };
}
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export function Legend({ grows, trade }: { grows: string | null; trade: Trade | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  if (!trade && open) setOpen(false);
  return (
    <>
      {trade && (
        <div
          ref={box}
          className="at-legend relative"
          data-testid="legend-trade"
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !open) return;
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            box.current?.querySelector('button')?.focus();
          }}
        >
          <i className="at-legend-lane" aria-hidden />
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="trade-figures">
            The United States, fuel ethanol, {trade.about.year}, EIA
          </button>
          {open && (
            <div className="of-float at-trade" data-testid="trade" onWheel={(e) => e.stopPropagation()}>
              <b>Fuel ethanol leaving the United States, {trade.about.year}</b>
              <table>
                <tbody>
                  {trade.to.map((t) => (
                    <tr key={t.name}>
                      <td>{t.name}</td>
                      <td>{t.asWritten}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>In {trade.about.unit}: the five largest destinations. This is a whole country’s trade, and says nothing of one plant’s. A lane joins two countries, and the way taken between them is unpublished.</p>
              <p className="mt-1.5 text-ink-soft">
                Source:{' '}
                <a href={trade.about.url} target="_blank" rel="noreferrer">
                  U.S. Energy Information Administration
                </a>{' '}
                ({day(trade.about.released)})
              </p>
            </div>
          )}
        </div>
      )}
      {grows && (
        <div className="at-legend" data-testid="legend-land" data-crop={grows}>
          <span>{grows === ALL ? 'Maize, sugarcane, rice and oranges' : grows}, share of the land in {LAND_SAYS.year}</span>
          <span className="at-legend-steps tabular-nums">
            {LAND_SAYS.classes.map((c, i) => (
              <span key={c}>
                <i aria-hidden style={{ '--s': `var(--grown-${i + 1})` } as React.CSSProperties} />
                {c}{i === LAND_SAYS.classes.length - 1 ? ' % or more' : ''}
              </span>
            ))}
          </span>
          <a href={LAND_SAYS.url} target="_blank" rel="noreferrer">
            {LAND_SAYS.name}, {LAND_SAYS.credit}
          </a>
        </div>
      )}
    </>
  );
}
