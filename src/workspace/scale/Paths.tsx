// The question a person is following: out to the site, or in by construction, contents or calculation. A path the record
// cannot fill stays in the row with its reason.
import { tell } from '../tell';
import type { KeyboardEvent } from 'react';
import { Boxes, Factory, MapPin, Sigma } from 'lucide-react';
import { PlannedTools } from '@/components/PlannedCard';
import type { ScaleLadder, ScalePathKey } from '@/lib/scales';
import { hasPath, whyNot } from './ladder';

const PATHS: { key: ScalePathKey; label: string; Icon: typeof MapPin }[] = [
  { key: 'site', label: 'Site', Icon: MapPin },
  { key: 'construction', label: 'Construction', Icon: Factory },
  { key: 'contents', label: 'Contents', Icon: Boxes },
  { key: 'calculation', label: 'Calculation', Icon: Sigma },
];

export function Paths({ ladder, path, tight, choose }: { ladder: ScaleLadder; path: ScalePathKey; tight: boolean; choose: (p: ScalePathKey) => void }) {
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]')];
    all[(all.indexOf(e.target as HTMLButtonElement) + by + all.length) % all.length]?.focus();
  };
  return (
    <div className="of-float p-[3px] inline-flex" role="radiogroup" aria-label="Type of detail" onKeyDown={walk} data-testid="scale-paths">
      {PATHS.map((p) => {
        const open = hasPath(ladder, p.key);
        const why = whyNot(ladder, p.key);
        const question = ladder.paths.find((x) => x.key === p.key)?.question;
        return (
          <button
            key={p.key}
            type="button"
            role="radio"
            aria-checked={path === p.key}
            aria-disabled={!open}
            tabIndex={path === p.key ? 0 : -1}
            className={`of-tool ${tight ? '!px-2' : '!px-2.5'} !h-8 ${open ? '' : 'opacity-55 !cursor-not-allowed'}`}
            title={why ?? `${p.label}: ${question ?? ''}`}
            aria-label={why ? `${p.label}: not in this record. ${why}` : p.label}
            onClick={() => (open ? choose(p.key) : why && tell(`${p.label}: ${why}`))}
            data-testid={`path-${p.key}`}
          >
            {!tight && <p.Icon size={14} aria-hidden />}
            {p.label}
          </button>
        );
      })}
      <PlannedTools home="flowsheet" kind="path" />
    </div>
  );
}
