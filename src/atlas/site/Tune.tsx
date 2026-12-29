// The tuning sheet: `?tune` in the address. A slider for each number of motion (src/lib/motion.ts), taken up at once and
// saved in this browser only. Copied, the numbers are what goes into the file.
import { useState } from 'react';
import { MOTION, SHIPPED, tune, type Motion, type Named } from '@/lib/motion';

type Row = [label: string, key: keyof Motion, part: 'response' | 'damping' | null, least: number, most: number, step: number];
const spring = (label: string, key: Named, least: number, most: number): Row[] => [
  [`${label}: duration, s`, key, 'response', least, most, 0.01],
  [`${label}: damping`, key, 'damping', 0.4, 1, 0.01],
];
const ROWS: Row[] = [
  ...spring('Automatic view change', 'settle', 0.12, 1),
  ...spring('Small elements', 'snap', 0.08, 0.6),
  ...spring('Camera movement', 'drift', 0.2, 1.4),
  ...spring('Return from a zoom limit', 'give', 0.12, 1),
  ['Momentum: speed kept after 1 ms', 'coast', null, 0.99, 0.9995, 0.0005],
  ['Stretch at a zoom limit', 'soft', null, 0.1, 1, 0.01],
  ['Release prediction, ms', 'headingMs', null, 40, 500, 10],
  ['Zoom distance per level', 'travel', null, 1.3, 5, 0.1],
  ['Delay before continuing, ms', 'restMs', null, 200, 2500, 50],
];
const read = ([, key, part]: Row, m: Motion): number => (part ? (m[key] as { response: number; damping: number })[part] : (m[key] as number));

export function Tune() {
  const [now, setNow] = useState<Motion>(() => structuredClone(MOTION));
  const [said, setSaid] = useState('');
  const put = (row: Row, v: number) => {
    const [, key, part] = row;
    const next = { ...now, [key]: part ? { ...(now[key] as object), [part]: v } : v } as Motion;
    tune(next);
    setNow(next);
    setSaid('');
  };
  const words = JSON.stringify(now, null, 2);
  return (
    <section className="of-float st-tune" aria-label="Animation settings" data-testid="tune">
      <h2>Animation settings</h2>
      <p>These preferences are saved in this browser.</p>
      {ROWS.map((row) => (
        <label key={row[0]}>
          <span>
            {row[0]} <b className="font-num">{read(row, now)}</b>
          </span>
          <input type="range" min={row[3]} max={row[4]} step={row[5]} value={read(row, now)} onChange={(e) => put(row, Number(e.target.value))} data-tune={row[2] ? `${row[1]}.${row[2]}` : row[1]} />
        </label>
      ))}
      <div>
        <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(words).then(() => setSaid('Copied.'), () => setSaid(words))}>
          Copy values
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            tune(null);
            setNow(structuredClone(SHIPPED));
            setSaid('Defaults restored.');
          }}
        >
          Restore defaults
        </button>
      </div>
      <p role="status">{said}</p>
    </section>
  );
}
