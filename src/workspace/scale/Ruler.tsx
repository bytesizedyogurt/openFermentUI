// The ruler: every size on this path on one line of metres, large at the top, a power of ten to each step. The violet
// band is what the glass shows, from its width down to one pixel. A dot is a view, a filled bar the size a person picked,
// a dashed line how fine the source is. A view with no physical length greys it.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cx } from '@/components/ui';
import type { ScaleLadder, ScaleStop } from '@/lib/scales';
import { lengthWords, metresOf, rulerRange, spread, ticks } from './ladder';
import { across } from './words';

export const RULER = 148;
const AXIS = 58;
const HEAD = 34;
/** A label of two lines and the room under it. */
const PITCH = 29;

export function Ruler({ ladder, route, stop, span, least, picked, fine, height, onFine, go }: {
  ladder: ScaleLadder;
  route: ScaleStop[];
  stop: ScaleStop;
  /** Metres across the glass; null where the view is a schematic. */
  span: number | null;
  /** Metres in one pixel. */
  least: number | null;
  picked: string | null;
  fine: boolean;
  height: number;
  onFine: (on: boolean) => void;
  go: (id: string) => void;
}) {
  const feature = stop.features.find((f) => f.key === picked) ?? null;
  const flat = route.filter((s) => metresOf(s) === null);
  // The key under the line takes the height its words need, and the line has the rest.
  const key = useRef<HTMLDivElement>(null);
  const [foot, setFoot] = useState(200);
  useLayoutEffect(() => {
    const h = key.current?.offsetHeight ?? 0;
    if (h && h !== foot) setFoot(h);
  });
  const { low, high } = rulerRange(ladder, span);
  const [y0, y1] = [HEAD + 8, height - foot - 12];
  const y = (metres: number) => y1 - ((Math.log10(metres) - low) / (high - low)) * (y1 - y0);
  const marks = useMemo(() => ticks(low, high, fine), [low, high, fine]);
  const sized = route.filter((s) => metresOf(s) !== null);
  const at = sized.map((s) => y(metresOf(s)!));
  const set = spread(at, PITCH, y0, y1);
  const on = span !== null;
  const top = on ? Math.max(y0 - 4, y(span)) : 0;
  const bottom = on && least ? Math.min(y1 + 4, y(least)) : 0;
  return (
    <div className="sc-ruler absolute inset-y-0 left-0 z-[6]" style={{ width: RULER }} role="group" aria-label="Ruler, in metres" data-testid="scale-ruler" data-span={span ?? ''}>
      <div className="absolute inset-x-0 top-0 h-[34px] flex items-center justify-between pl-2.5 pr-1">
        <span className="text-[12px] font-semibold">Metres</span>
        <button type="button" className={cx('h-6 min-w-[24px] rounded px-1.5 text-[11.5px] hover:bg-ink/[0.07]', fine && 'bg-ink/[0.09] font-medium')} aria-pressed={fine} onClick={() => onFine(!fine)} title="Marks at 1, 2 and 5 in every power of ten (T)">
          1-2-5
        </button>
      </div>
      <svg className="absolute inset-0 pointer-events-none" width={RULER} height={height} aria-hidden>
        {on && bottom > top && (
          <>
            <rect x={AXIS - 9} y={top} width={9} height={bottom - top} fill="rgb(var(--violet) / 0.16)" />
            <path d={`M${AXIS} ${top}H${AXIS - 9}V${bottom}H${AXIS}`} fill="none" stroke="rgb(var(--violet))" strokeWidth={2} />
          </>
        )}
        {/* On a view with no length the axis steps back, and its words stay as dark as ever. */}
        <line x1={AXIS} x2={AXIS} y1={y0 - 4} y2={y1 + 4} stroke={`rgb(var(--ink) / ${on ? 0.55 : 0.25})`} />
        {marks.map((t) => {
          const long = t.kind === 'named' ? 8 : t.kind === 'decade' ? 5 : 3;
          return <line key={`${t.kind}${t.at}`} x1={AXIS} x2={AXIS + long} y1={y(t.at)} y2={y(t.at)} stroke={`rgb(var(--ink) / ${(t.kind === 'part' ? 0.35 : 0.6) * (on ? 1 : 0.45)})`} />;
        })}
        {marks.map((t) => t.words && (
          <text key={t.at} x={AXIS - 12} y={y(t.at) + 4} textAnchor="end" fontSize={11} fill="rgb(var(--ink-soft))" fontFamily="'IBM Plex Sans', sans-serif">
            {t.words}
          </text>
        ))}
        {sized.map((s, i) => {
          const here = s.id === stop.id;
          return (
            <g key={s.id}>
              <path d={`M${AXIS + 4} ${at[i]}L${AXIS + 14} ${set[i]}`} stroke="rgb(var(--ink) / 0.4)" fill="none" />
              <circle cx={AXIS} cy={at[i]} r={here ? 5 : 3.6} fill={here ? 'rgb(var(--violet))' : 'rgb(var(--surface-1))'} stroke={here ? 'rgb(var(--surface-1))' : 'rgb(var(--ink))'} strokeWidth={1.5} />
            </g>
          );
        })}
        {on && stop.resolution && stop.resolution.metres >= 10 ** low && (
          <line x1={4} x2={AXIS + 12} y1={y(stop.resolution.metres)} y2={y(stop.resolution.metres)} stroke="rgb(var(--ink))" strokeDasharray="4 3" />
        )}
        {on && feature && <rect x={AXIS - 20} y={y(feature.metres) - 3} width={26} height={6} rx={1} fill="rgb(var(--ink))" />}
      </svg>
      {sized.map((s, i) => (
        <button key={s.id} type="button" className="sc-stop" style={{ top: set[i] - 14 }} aria-current={s.id === stop.id ? 'step' : undefined} title={`${s.label}: ${s.span!.words}`} onClick={() => go(s.id)} data-testid="ruler-stop" data-stop={s.id}>
          <span>{s.label}</span>
        </button>
      ))}
      <div ref={key} className="absolute inset-x-0 bottom-0 border-t border-line px-2.5 pt-2 pb-2 text-[11.5px] leading-[14px]">
        {on ? (
          <Key words="On the glass" value={`${lengthWords(span)}${least ? ` down to ${lengthWords(least, 1)}` : ''}`} title={`${across(span)}, down to one pixel`}>
            <path d="M12 1H4V13H12" fill="rgb(var(--violet) / 0.16)" stroke="rgb(var(--violet))" strokeWidth={2} />
          </Key>
        ) : (
          <p className="mb-1.5">
            <b className="font-semibold">Schematic: magnification only.</b> This view has no length to measure.
          </p>
        )}
        {on && feature && (
          <Key words={feature.label} value={lengthWords(feature.metres, 4)}>
            <rect x={0} y={4} width={14} height={6} rx={1} fill="rgb(var(--ink))" />
          </Key>
        )}
        {on && stop.resolution && (
          <Key words="Source is good to" value={lengthWords(stop.resolution.metres, 2)} title={stop.resolution.words}>
            <line x1={0} x2={15} y1={7} y2={7} stroke="rgb(var(--ink))" strokeWidth={1.5} strokeDasharray="4 3" />
          </Key>
        )}
        {on && (
          <Key words="A view, at its own size">
            <circle cx={7} cy={7} r={3.6} fill="rgb(var(--surface-1))" stroke="rgb(var(--ink))" strokeWidth={1.5} />
          </Key>
        )}
        {flat.length > 0 && (
          <div className="mt-1">
            <div className="text-ink-soft">Without a length</div>
            {flat.map((s) => (
              <button key={s.id} type="button" className={cx('sc-stop !static w-full !px-1 -mx-1', s.id === stop.id && 'font-semibold')} aria-current={s.id === stop.id ? 'step' : undefined} onClick={() => go(s.id)} data-testid="ruler-stop" data-stop={s.id}>
                <span>{s.direction === 'here' ? 'The sheet' : s.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Key({ words, value, title, children }: { words: string; value?: string; title?: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5 mb-1.5" title={title}>
      <svg width={16} height={14} className="shrink-0" aria-hidden>
        {children}
      </svg>
      <span className="min-w-0">
        <span className="block text-ink-soft">{words}</span>
        {value && <span className="block font-num text-[11px]">{value}</span>}
      </span>
    </div>
  );
}
