// The first screen: the map, the places on it, and what each one's documents say.
import type { AtlasProps } from './pages/props';

export type { AtlasProps, AtlasRoute, LinkedStudy, OwnPlace } from './pages/props';

export function Atlas({ route }: AtlasProps) {
  return <div data-testid="atlas">{route.view}</div>;
}
