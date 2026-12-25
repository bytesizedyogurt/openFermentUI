// The keyboard's place in a panel whose contents change under it. A press that opens the panel takes the keyboard to its
// first step; when the focused control goes away, the control that follows on from it takes over; closing the panel
// hands the keyboard to the panel that opens in its place, or back to where it came from.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const nowhere = () => !document.activeElement || document.activeElement === document.body;
const usable = (el: Element | null | undefined): el is HTMLElement => !!el && el.isConnected && !el.matches(':disabled');
const pick = (root: ParentNode, ways: string[]) => ways.map((q) => root.querySelector(q)).find(usable);

/** A panel that held the keyboard has just closed, and no other has taken it. */
let handed = false;

/**
 * `first` names the control the panel opens on, and `home` the ones outside that stand for it once it is closed. When
 * the focused control goes, a row's `data-key` leads to the button in it marked `data-again`; `next` names what follows
 * on from a control, or from the part of the panel it stood in, by test id; the heading takes the rest, where a press
 * does nothing. A control marked `data-from` is the one a person left by, and takes the keyboard back.
 */
export function useKeptFocus(panel: RefObject<HTMLElement>, { first, next, home }: { first: string[]; next: Record<string, string>; home: string[] }) {
  const last = useRef<{ el: Element; testid: string | null; part: string; key: string | null } | null>(null);
  const seen = (el: Element) => {
    const of = (name: string) => el.closest(`[${name}]`)?.getAttribute(name) ?? null;
    last.current = { el, testid: el.getAttribute('data-testid'), part: of('data-testid') ?? '', key: of('data-key') };
  };

  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    const from = document.activeElement;
    if (handed || root.querySelector('[data-from]') || (!nowhere() && !root.contains(from))) pick(root, ['[data-from]', ...first, 'h2'])?.focus({ preventScroll: true });
    handed = false;
    if (root.contains(document.activeElement)) seen(document.activeElement!);
    const into = (e: FocusEvent) => seen(e.target as Element);
    // Focus that goes to another control has left; focus that goes nowhere may have lost its control.
    const out = (e: FocusEvent) => {
      if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) last.current = null;
    };
    root.addEventListener('focusin', into);
    root.addEventListener('focusout', out);
    return () => {
      root.removeEventListener('focusin', into);
      root.removeEventListener('focusout', out);
      if (!last.current || !nowhere()) return;
      handed = true;
      requestAnimationFrame(() => {
        if (!handed) return;
        handed = false;
        if (nowhere()) pick(document, home)?.focus({ preventScroll: true });
      });
    };
    // The panel opens once; what it holds changes after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const root = panel.current;
    const was = last.current;
    if (!root || !was || usable(was.el) || !(nowhere() || document.activeElement === was.el)) return;
    const row = was.key ? `[data-key="${CSS.escape(was.key)}"] [data-again]` : null;
    const again = was.testid ? `[data-testid="${CSS.escape(was.testid)}"]` : null;
    pick(root, [row, again, next[was.part], 'h2'].filter((q): q is string => !!q))?.focus({ preventScroll: true });
  });
}

/** A drawer leaves the keyboard where it is as it opens. Closed from inside, it hands it back to what opened it, or to the drawing. */
export function useReturnedFocus(panel: RefObject<HTMLElement>) {
  useEffect(() => {
    const root = panel.current;
    if (!root) return;
    const from = document.activeElement;
    let held = false;
    const into = () => (held = true);
    const out = (e: FocusEvent) => {
      if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) held = false;
    };
    root.addEventListener('focusin', into);
    root.addEventListener('focusout', out);
    return () => {
      root.removeEventListener('focusin', into);
      root.removeEventListener('focusout', out);
      if (!held || !nowhere()) return;
      handed = true;
      requestAnimationFrame(() => {
        if (!handed) return;
        handed = false;
        if (nowhere()) (usable(from) && from !== document.body ? from : document.querySelector<HTMLElement>('[data-testid=sheet-canvas]'))?.focus({ preventScroll: true });
      });
    };
  }, [panel]);
}

/**
 * The Inspector and a value's working are built anew in one place at every step, `at` naming the step. A keyboard that
 * stood there goes on: an opened value starts at its way back, a closed one returns to its row, an input that joined the
 * draft leads to the review, and anything else starts at the head of the panel. A mouse keeps the page as it was.
 */
export function useStepFocus(panel: RefObject<HTMLElement>, at: string, value: string | null) {
  const last = useRef<{ el: Element; keys: boolean; editor: boolean } | null>(null);
  const was = useRef({ at, value });
  useEffect(() => {
    const into = (e: FocusEvent) => {
      const el = e.target as Element;
      last.current = panel.current?.contains(el) ? { el, keys: el.matches(':focus-visible'), editor: !!el.closest('[data-testid=change-editor]') } : null;
    };
    document.addEventListener('focusin', into);
    return () => document.removeEventListener('focusin', into);
  }, [panel]);
  useLayoutEffect(() => {
    const from = was.current;
    was.current = { at, value };
    const root = panel.current;
    const left = last.current;
    if (!root || !left?.keys || left.el.isConnected || !nowhere()) return;
    last.current = null;
    const ways = left.editor
      ? ['[data-testid=review-draft-here]', '[data-testid=try-change-go]', '[data-testid=settable]']
      : from.at === at
        ? []
        : value
          ? ['[data-testid=trace-back]']
          : from.value
            ? [`[data-ref="${CSS.escape(from.value)}"]`]
            : [];
    (pick(root, ways) ?? root).focus();
  });
}
