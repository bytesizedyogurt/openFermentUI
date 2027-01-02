import { useEffect, useState } from 'react';

/** Whether the window matches a CSS media query, kept current as the window changes. */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const say = () => setOn(m.matches);
    say();
    m.addEventListener('change', say);
    return () => m.removeEventListener('change', say);
  }, [query]);
  return on;
}
