// The tuning sheet: `?tune` in the address. A slider for each number of motion (src/lib/motion.ts), taken up at once and
// saved in this browser only. Copied, the numbers are what goes into the file.
import { useState } from 'react';
import { MOTION, SHIPPED, tune, type Motion, type Named } from '@/lib/motion';

type Row = [label: string, key: keyof Motion, part: 'response' | 'damping' | null, least: number, most: number, step: number];
const spring = (label: string, key: Named, least: number, most: number): Row[] => [
  [`${label}: how slow, s`, key, 'response', least, most, 0.01],
  [`${label}: how firm`, key, 'damping', 0.4, 1, 0.01],
];
const ROWS: Row[] = [
  ...spring('A view going on by itself', 'settle', 0.12, 1),
  ...spring('Small things', 'snap', 0.08, 0.6),
  ...spring('A camera on its way', 'drift', 0.2, 1.4),
  ...spring('Back from an end', 'give', 0.12, 1),
  ['Coasting: speed left after 1 ms', 'coast', null, 0.99, 0.9995, 0.0005],
  ['How much an end gives', 'soft', null, 0.1, 1, 0.01],
  ['How far ahead a release looks, ms', 'headingMs', null, 40, 500, 10],
  ['The hand’s way through a level', 'travel', null, 1.3, 5, 0.1],
  ['A steady hand goes on after, ms', 'restMs', null, 200, 2500, 50],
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
    <section className="of-float st-tune" aria-label="Tuning sheet for motion" data-testid="tune">
      <h2>How things move</h2>
      <p>Your preferences, saved in this browser.</p>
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
            setSaid('As shipped.');
          }}
        >
          As shipped
        </button>
      </div>
      <p role="status">{said}</p>
    </section>
  );
}
