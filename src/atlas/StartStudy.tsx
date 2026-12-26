// Starting a study from a place. A stand-in until the form lands.
import type { LatLon } from './contract';

/** Where a study is to be placed: at a reference site, or at a point a person chose. */
export interface StudyPlace {
  /** The directory's site and edition, for a study of a reference site. */
  site?: { id: string; edition: string };
  name: string;
  at?: LatLon;
}
export function StartStudy({ place, onClose }: { place: StudyPlace; onClose: () => void }) {
  return (
    <div role="dialog" aria-label="Start a study">
      {place.name} <button onClick={onClose}>Close</button>
    </div>
  );
}
