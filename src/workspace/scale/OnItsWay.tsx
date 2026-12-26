// What stands on the glass while the service is asked for a view: the thing it is of, and the way to stay where one is.
import { useRef, type CSSProperties } from 'react';
import { Loader2 } from 'lucide-react';
import { useReturnedFocus } from '../keepFocus';
import { useScale } from './store';

export function OnItsWay({ className, style }: { className: string; style?: CSSProperties }) {
  const coming = useScale((s) => s.coming);
  const callOff = useScale((s) => s.callOff);
  const line = useRef<HTMLDivElement>(null);
  useReturnedFocus(line);
  return (
    <div ref={line} className={`${className} of-float pl-3 pr-1 py-1 text-[13px] flex items-center gap-2`} style={style} aria-live="polite" data-testid="scale-loading">
      <Loader2 size={14} className="animate-spin" aria-hidden /> Reading the views of {coming ?? 'the plant'}
      <button type="button" className="of-tool !px-2" title="Stay here (Esc)" onClick={callOff} data-testid="scale-call-off">
        Cancel
      </button>
    </div>
  );
}
