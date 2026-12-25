// A thing on the glass a person can pick: a button with its words, its own focus ring, and the stage's drag left alone.
import type { ReactNode } from 'react';

export function Pickable({ id, on, pick, label, children }: { id: string; on: boolean; pick: (key: string) => void; label: string; children: ReactNode }) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-pressed={on}
      aria-label={label}
      data-pick={id}
      className="sc-pick"
      onClick={() => pick(id)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        pick(id);
      }}
    >
      {children}
    </g>
  );
}
