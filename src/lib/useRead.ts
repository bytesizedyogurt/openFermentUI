import { useEffect, useState } from 'react';
import { ServiceDown } from './http';
import { PostdocDown } from './postdoc';

/** What the service answers `ask`, null while it is awaited, or the failure in words. An `ask` of null waits. */
export function useRead<T extends object>(ask: ((signal: AbortSignal) => Promise<T>) | null): T | string | null {
  const [read, setRead] = useState<T | string | null>(null);
  useEffect(() => {
    if (!ask) return;
    const ctrl = new AbortController();
    ask(ctrl.signal).then(setRead, (e: unknown) => {
      if (!ctrl.signal.aborted) setRead(e instanceof ServiceDown || e instanceof PostdocDown ? `${e.message} ${e.remedy}` : String(e));
    });
    return () => ctrl.abort();
  }, [ask]);
  return read;
}
