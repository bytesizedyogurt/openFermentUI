/// <reference types="vite/client" />
// The one door to the chains and to the public tables they rest on (ADR-024). scripts/atlas-chain.py writes the tables and
// the outlines; the sentences are written by hand, each on its sources. A chain loads as its plant is looked at, and the map
// alone reads it: none of it reaches a record or a run.
import { useEffect, useState } from 'react';
import type { ReferenceSite } from '../sites/types';
import type { Areas, Chain, Good, Table, Trade } from './types';
import { Book, needsOf } from './work';

type Load<T> = () => Promise<{ default: T }>;
const CHAINS = import.meta.glob('./sites/*.json') as Record<string, Load<Chain>>;
const TABLES = import.meta.glob('./tables/*.json') as Record<string, Load<Table>>;
const AREAS = import.meta.glob('./areas/*.json') as Record<string, Load<Areas>>;
const read = async <T,>(from: Record<string, Load<T>>, folder: string, id: string): Promise<T> => (await from[`./${folder}/${id}.json`]()).default;
export const hasChain = (site: string) => `./sites/${site}.json` in CHAINS;

const held = new Map<string, Promise<Book>>();
/** A plant's chain with everything it rests on. Asked for twice, it is read once; a reading that failed is tried again. */
export function chainOf(site: ReferenceSite): Promise<Book> {
  let book = held.get(site.id);
  if (!book) {
    book = (async () => {
      const [chain, goods] = await Promise.all([read(CHAINS, 'sites', site.id), import('./goods.json').then((m) => m.default as Good[])]);
      const needs = needsOf(chain);
      const all = async <T,>(from: Record<string, Load<T>>, folder: string, ids: string[]) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await read(from, folder, id)] as const)));
      const [tables, areas] = await Promise.all([all(TABLES, 'tables', needs.tables), all(AREAS, 'areas', needs.areas)]);
      return new Book(chain, site, { tables, areas, goods });
    })();
    book.catch(() => held.delete(site.id));
    held.set(site.id, book);
  }
  return book;
}
/** The chain of the plant looked at: null while it loads or where nobody has written one, false where it could not be read. */
export function useChain(site: ReferenceSite | null): Book | null | false {
  const [got, setGot] = useState<{ site: string; book: Book | false } | null>(null);
  useEffect(() => {
    if (!site || !hasChain(site.id)) return;
    let on = true;
    chainOf(site).then(
      (book) => on && setGot({ site: site.id, book }),
      () => on && setGot({ site: site.id, book: false }),
    );
    return () => void (on = false);
  }, [site]);
  return got && got.site === site?.id ? got.book : null;
}
export const trades = (): Promise<Trade[]> => import('./trades.json').then((m) => m.default as Trade[]);
export { Book } from './work';
export type { Figure, Spoken } from './work';
