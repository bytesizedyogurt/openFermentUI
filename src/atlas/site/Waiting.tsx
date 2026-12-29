import { useEffect, useState } from 'react';
import type { Held } from './previews';

/** What is in the model's place until it is here: how long it has taken, or why it cannot come. */
export function Waiting({ held }: { held: Held | null }) {
  const [, tick] = useState(0);
  const going = held?.status === 'building';
  useEffect(() => {
    if (!going) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [going]);
  if (!held || held.status === 'asking') return <p className="st-waiting" role="status" data-testid="model-wait" data-status="asking">Loading the model.</p>;
  if (held.status === 'silent' || held.status === 'unavailable')
    return (
      <p className="st-waiting" role="status" data-testid="model-wait" data-status={held.status}>
        {held.status === 'silent' ? 'The model needs the openFerment service, which is not responding. The published information is still shown.' : held.words}
      </p>
    );
  const s = Math.max(0, Math.round((performance.now() - held.since) / 1000));
  return (
    <div className="st-waiting" role="status" data-testid="model-wait" data-status="building">
      <p>
        The simulator is building this model, <span className="font-num">{s}</span> s so far. The first build takes up to a minute. After that it opens immediately.
      </p>
      <div className="st-bar" aria-hidden>
        <i style={{ transform: `scaleX(${Math.min(0.96, (s * 1000) / held.takes)})` }} />
      </div>
    </div>
  );
}
