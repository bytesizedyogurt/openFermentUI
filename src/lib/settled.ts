// The second press of a double press can land on something that has only just appeared under the finger. A layer that has
// stood for less than a moment passes over it. A press of a key, and a first press, always count.
import { useRef } from 'react';

const MOMENT = 350;

/** What to give a layer as its `onClickCapture`. `what` names what it shows, and the moment begins again as that changes. */
export function useSettled(what: string): (e: React.MouseEvent) => void {
  const since = useRef({ what: '', at: 0 });
  if (since.current.what !== what) since.current = { what, at: performance.now() };
  return (e) => {
    if (e.detail < 2 || performance.now() - since.current.at > MOMENT) return;
    e.preventDefault();
    e.stopPropagation();
  };
}
