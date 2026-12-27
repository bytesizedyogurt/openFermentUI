/// <reference types="vite/client" />
// The one door to the chains and to the public tables they rest on (ADR-024). scripts/atlas-chain.py writes the tables and
// the outlines; the sentences are written by hand, each on its sources. A chain loads as its plant is looked at, and the map
// alone reads it: none of it reaches a record or a run.
import { useEffect, useState } from 'react';
import type { ReferenceSite } from '../sites/types';
import type { Areas, Chain, Good, Table, Trade } from './types';
import { SITES } from '../sites';
import { Book, needsOf } from './work';
import { askKey, tablesFor, worldBook, type Ask } from './world';

type Load<T> = () => Promise<{ default: T }>;
const CHAINS = import.meta.glob('./sites/*.json') as Record<string, Load<Chain>>;
const TABLES = import.meta.glob('./tables/*.json') as Record<string, Load<Table>>;
const AREAS = import.meta.glob('./areas/*.json') as Record<string, Load<Areas>>;
const read = async <T,>(from: Record<string, Load<T>>, folder: string, id: string): Promise<T> => (await from[`./${folder}/${id}.json`]()).default;
export const hasChain = (site: string) => `./sites/${site}.json` in CHAINS;

const goodsList = (): Promise<Good[]> => import('./goods.json').then((m) => m.default as Good[]);
const all = async <T,>(from: Record<string, Load<T>>, folder: string, ids: string[]) => Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await read(from, folder, id)] as const)));
const held = new Map<string, Promise<Book>>();
/** Read once, however often it is asked for. A reading that failed is tried again. */
function once(key: string, make: () => Promise<Book>): Promise<Book> {
  let book = held.get(key);
  if (!book) {
    book = make();
    book.catch(() => held.delete(key));
    held.set(key, book);
  }
  return book;
}
/** A plant's chain with everything it rests on. */
export const chainOf = (site: ReferenceSite): Promise<Book> =>
  once(site.id, async () => {
    const [chain, goods] = await Promise.all([read(CHAINS, 'sites', site.id), goodsList()]);
    const needs = needsOf(chain);
    const [tables, areas] = await Promise.all([all(TABLES, 'tables', needs.tables), all(AREAS, 'areas', needs.areas)]);
    return new Book(chain, site, { tables, areas, goods });
  });
/** The page of a good, a country, or a good made in one. */
export const worldOf = (ask: Ask): Promise<Book> =>
  once(askKey(ask), async () => {
    const goods = await goodsList();
    return worldBook(ask, { goods, areas: {}, tables: await all(TABLES, 'tables', tablesFor(ask, goods)) }, SITES);
  });
/** What a search can find beside the plants. */
export const named = async (): Promise<{ goods: Good[]; countries: { id: string; name: string }[] }> => {
  const [goods, lands, sent, brought] = await Promise.all([goodsList(), read(TABLES, 'tables', 'world-countries'), read(TABLES, 'tables', 'world-sent'), read(TABLES, 'tables', 'world-brought')]);
  const trades = new Set([...sent.rows, ...brought.rows].map((r) => r.id));
  return { goods, countries: lands.rows.filter((r) => trades.has(r.id)) };
};

function useBook(key: string | null, load: () => Promise<Book>): Book | null | false {
  const [got, setGot] = useState<{ key: string; book: Book | false } | null>(null);
  useEffect(() => {
    if (!key) return;
    let on = true;
    load().then(
      (book) => on && setGot({ key, book }),
      () => on && setGot({ key, book: false }),
    );
    return () => void (on = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got && got.key === key ? got.book : null;
}
/** The chain of the plant looked at: null while it loads or where nobody has written one, false where it could not be read. */
export const useChain = (site: ReferenceSite | null) => useBook(site && hasChain(site.id) ? site.id : null, () => chainOf(site!));
export const useWorldBook = (ask: Ask | null) => useBook(ask && askKey(ask), () => worldOf(ask!));
export const trades = (): Promise<Trade[]> => import('./trades.json').then((m) => m.default as Trade[]);
export { Book } from './work';
export type { Figure, Spoken } from './work';
