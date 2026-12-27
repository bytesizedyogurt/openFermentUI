// Whose name goes on what a person keeps, asked at the moment they first keep something (ADR-021). Reading, searching
// and drafting need none. The service goes on refusing a row that names nobody.
import { create } from 'zustand';
import { reviewerName, useStore } from '@/store';

/** The dialog that asks, while it is up: what it answers with. `mounted` once the page has one to show. */
export const useAsking = create<{ mounted: boolean; answer: ((name: string | null) => void) | null }>(() => ({ mounted: false, answer: null }));

/** This browser's own store may hold a name that has yet to be read: worth a short wait before a person is asked. */
const READ_WITHIN = 4000;
const kept = () =>
  new Promise<void>((done) => {
    if (useStore.getState().guildHydrated) return done();
    const end = () => {
      clearTimeout(timer);
      stop();
      done();
    };
    const timer = setTimeout(end, READ_WITHIN);
    const stop = useStore.subscribe((s) => s.guildHydrated && end());
  });

let asking = false;

/** Whether there is a dialog to ask with. */
export const mayAsk = (): boolean => useAsking.getState().mounted;

/**
 * The name what follows is kept in: the one this browser holds, or the one the person gives now. Null when they cancel, and
 * for a second press while the first is being asked, so one press keeps one thing.
 */
export async function askName(): Promise<string | null> {
  const known = reviewerName();
  if (known) return known;
  if (asking || !mayAsk()) return null;
  asking = true;
  let away = () => {};
  try {
    await kept();
    return (
      reviewerName() ??
      (await new Promise<string | null>((answer) => {
        // The question belongs to the page it was asked on, and goes when the address does.
        away = () => answer(null);
        globalThis.addEventListener?.('hashchange', away);
        useAsking.setState({ answer });
      }))
    );
  } finally {
    globalThis.removeEventListener?.('hashchange', away);
    asking = false;
    useAsking.setState({ answer: null });
  }
}
