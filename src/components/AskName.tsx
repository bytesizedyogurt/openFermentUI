// The one place a person is asked who they are: a small dialog over whatever they were doing, which goes on with the very
// thing they pressed once they answer (lib/askName.ts).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@/store';
import { useAsking } from '@/lib/askName';
import { settleDurable } from '@/lib/durable';
import { useSettled } from '@/lib/settled';

export function AskName() {
  const answer = useAsking((s) => s.answer);
  useEffect(() => {
    useAsking.setState({ mounted: true });
    return () => useAsking.setState({ mounted: false });
  }, []);
  return answer ? createPortal(<Dialog answer={answer} />, document.body) : null;
}

/** Words the service takes for nobody's name. */
const STANDS_IN = /^(.|you|me|reviewer|user|test)$/i;

function Dialog({ answer }: { answer: (name: string | null) => void }) {
  const keep = useStore((s) => s.setReviewerName);
  const [name, setName] = useState('');
  const [missing, setMissing] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const settled = useSettled('name');
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    field.current?.focus();
    // The keyboard goes back to the button that was pressed.
    return () => {
      if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true });
    };
  }, []);
  const wrong = !name.trim() ? 'Type a name to save it.' : STANDS_IN.test(name.trim()) ? 'Type the name others know you by.' : null;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wrong) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    keep(name.trim());
    // What was pressed may load the page again, and the name has to be there when it does.
    await settleDurable();
    answer(name.trim());
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/40" data-ask-name onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()} onClickCapture={settled}>
      <form
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ask-name-title"
        aria-describedby="ask-name-why"
        className="of-float bg-surface-1 w-[min(400px,100%)] p-5"
        noValidate
        onSubmit={save}
        onKeyDown={(e) => {
          // Its keys stay here: whatever stands under it waits as it was.
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            answer(null);
          }
          if (e.key !== 'Tab') return;
          const all = [...box.current!.querySelectorAll<HTMLElement>('input, button')];
          const end = e.shiftKey ? all[0] : all[all.length - 1];
          if (document.activeElement !== end) return;
          e.preventDefault();
          (e.shiftKey ? all[all.length - 1] : all[0]).focus();
        }}
        data-testid="ask-name"
      >
        <h2 id="ask-name-title" className="text-[17px] leading-[24px] font-semibold">
          <label htmlFor="ask-name-field">Your name</label>
        </h2>
        <p id="ask-name-why" className="mt-1 text-[13.5px] leading-[20px] text-ink-soft">
          Your name goes beside what you keep, so others can see who did it. This browser remembers it.
        </p>
        <input
          ref={field}
          id="ask-name-field"
          className="input w-full mt-3 !min-h-[44px] !text-[15px]"
          autoComplete="name"
          maxLength={120}
          value={name}
          aria-invalid={missing && !!wrong}
          aria-describedby={missing && wrong ? 'ask-name-missing' : undefined}
          onChange={(e) => setName(e.target.value)}
          data-testid="ask-name-field"
        />
        <p id="ask-name-missing" className="text-[12.5px] leading-[18px] min-h-[18px] mt-1 text-signal-error" role="alert">
          {missing ? wrong : ''}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="submit" className="btn of-lime !min-h-[44px] !px-4 !text-[14px]" data-testid="ask-name-save">
            Save and continue
          </button>
          <button type="button" className="btn !min-h-[44px] !px-4 !text-[14px]" onClick={() => answer(null)} data-testid="ask-name-cancel">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
