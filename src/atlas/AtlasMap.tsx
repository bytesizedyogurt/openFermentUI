// The map. A stand-in until the drawn one lands: the points as buttons.
import type { AtlasMapProps } from './contract';

export function AtlasMap({ points, onSelect }: AtlasMapProps) {
  return (
    <div className="absolute inset-0" data-testid="atlas-map">
      {points.map((p) => (
        <button key={p.id} type="button" onClick={() => onSelect(p.id)}>
          {p.name}
        </button>
      ))}
    </div>
  );
}
