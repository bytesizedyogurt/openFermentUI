// The way into the general example: a project of the person's own, opened where the model plant runs. It says what is made
// before anything is, and asks whose name it goes in as it is made.
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { askName } from '@/lib/askName';
import { useSettled } from '@/lib/settled';
import { useStore } from '@/store';
import { EXAMPLE } from './pages/words';

export function OpenExample({ from, onClose }: { from: string; onClose: () => void }) {
  const createProject = useStore((s) => s.createProject);
  const [name, setName] = useState(EXAMPLE.name);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const box = useRef<HTMLFormElement>(null);
  const title = useId();
  const settled = useSettled('example');
  const making = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
    const away = () => !making.current && close.current();
    window.addEventListener('hashchange', away);
    return () => {
      window.removeEventListener('hashchange', away);
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
    };
  }, []);
  const make = async (e: React.FormEvent) => {
    e.preventDefault();
    if (making.current || !name.trim()) return;
    making.current = true;
    try {
      if (!(await askName())) return;
      setBusy(true);
      setProblem(null);
      // It opens the project it makes.
      await createProject({ name: name.trim() });
      close.current();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      making.current = false;
      setBusy(false);
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/40 max-sm:items-end max-sm:p-0" onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()} onClickCapture={settled}>
      <form
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className="of-float bg-surface-1 w-[min(480px,100%)] max-h-full overflow-y-auto"
        noValidate
        onSubmit={make}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            if (!making.current) onClose();
          }
          if (e.key !== 'Tab') return;
          const all = [...box.current!.querySelectorAll<HTMLElement>('input, button')].filter((x) => !(x as HTMLButtonElement).disabled);
          const end = e.shiftKey ? all[0] : all[all.length - 1];
          if (document.activeElement !== end) return;
          e.preventDefault();
          (e.shiftKey ? all[all.length - 1] : all[0]).focus();
        }}
        data-testid="open-example"
      >
        <header className="flex items-start gap-2 pl-5 pr-2 pt-4">
          <div className="flex-1 min-w-0">
            <h2 id={title} className="text-[22px] leading-[25px] font-semibold">
              {EXAMPLE.name}
            </h2>
            <p className="text-[13.5px] leading-[20px] text-ink-soft">An example model, tied to no real place</p>
          </div>
          <button type="button" className="of-tool -mt-1" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={17} aria-hidden />
          </button>
        </header>
        <div className="px-5 pt-3 pb-5 space-y-4 text-[13.5px] leading-[20px]">
          <p>
            It opens in a project of its own, kept by this service, where you run the plant and read its flowsheet. A first run takes a minute or so. Nothing joins it to {from}.
          </p>
          <label className="block">
            <span className="block text-[13.5px] leading-[18px] font-semibold">Name of the project</span>
            <input className="input w-full mt-1 !min-h-[44px] !text-[15px]" value={name} maxLength={120} disabled={busy} aria-invalid={!name.trim()} onChange={(e) => setName(e.target.value)} data-testid="example-name" />
          </label>
          {problem && (
            <p className="text-signal-error" role="alert" data-testid="example-problem">
              The project did not open. {problem}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn of-lime !min-h-[44px] !px-4 !text-[13.5px]" aria-disabled={busy || !name.trim()} data-testid="example-open">
              {busy ? 'Opening it' : 'Open the example'}
            </button>
            <button type="button" className="btn !min-h-[44px] !px-4 !text-[13.5px]" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
}
