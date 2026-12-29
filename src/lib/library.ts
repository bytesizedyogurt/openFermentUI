// The installed package's plants, as the browser reads them (GET /api/library,
// engine/library.py's discovery), and the name each plant goes by. Types
// generated from the service's models; only `usePlantNames` asks the service.
import { useEffect } from 'react';
import { create } from 'zustand';
import type { components } from '@/api/types.gen';
import { listEngines } from './studies';

/** The installed package's plants as discovery read them (GET /api/library). */
export type LibraryShelf = components['schemas']['LibraryShelf'];
export type LibraryPlant = components['schemas']['LibraryPlant'];

/**
 * The configurations a plant can be run in here: each one it built in when
 * discovery built it (null for the plant's own), its default first; and the
 * ones that did not build, with the package's words.
 */
export function runnable(plant: LibraryPlant): { configurations: (string | null)[]; failed: { configuration: string | null; error: string }[] } {
  const builds = plant.builds ?? [];
  const built = builds.filter((b) => b.ok).map((b) => b.configuration ?? null);
  const first = plant.defaultConfiguration ?? null;
  const configurations = built.includes(first) ? [first, ...built.filter((c) => c !== first)] : built;
  const failed = builds.filter((b) => !b.ok).map((b) => ({ configuration: b.configuration ?? null, error: b.error ?? 'it did not build' }));
  return { configurations, failed };
}

/**
 * A plant's name: its title, without openFerment's note of what its flowsheet is composed from. The id of a package's
 * plant leads or follows a title that does not contain it. A plant with no title goes by its id.
 */
export function plantTitle({ id, title, kind }: Pick<LibraryPlant, 'id'> & { title?: string | null; kind?: string | null }): string {
  const name = title?.replace(/, composed from .*$/, '');
  if (!name) return id;
  const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const own = name.startsWith(`${id}:`) ? name.slice(id.length + 1).trim() : name;
  if (kind !== 'plant' || letters(own).includes(letters(id))) return own;
  return own === name ? `${name} (${id})` : name;
}

/** Every plant and model the engines list, by its id (GET /api/engines). Empty until a page asks. */
const useThings = create<Record<string, Parameters<typeof plantTitle>[0] & { configurationTitles?: Record<string, string> }>>(() => ({}));
let asked = false;

/** A plant or a model by its name, or by its id while the engines' lists are unread. */
export const plantNamed = (id: string): string => plantTitle(useThings.getState()[id] ?? { id });
/** A configuration by the title its engine gives it, else by its name. */
export const configurationNamed = (plant: string, configuration: string): string => useThings.getState()[plant]?.configurationTitles?.[configuration] ?? configuration;

/** `plantNamed` for a component: it reads the engines' lists once, and draws the component again when they arrive. */
export function usePlantNames(): typeof plantNamed {
  useThings();
  useEffect(() => {
    if (asked) return;
    asked = true;
    listEngines().then(
      (engines) => useThings.setState(Object.fromEntries(engines.flatMap((e) => (e.things ?? []).map((t) => [t.id, t])))),
      () => {
        asked = false;
      },
    );
  }, []);
  return plantNamed;
}

/**
 * The plants a person may run here, each with an entry point or one of openFerment's flowsheets, built in some
 * configuration; and the one offered first: openFerment's own flowsheet, in its default configuration.
 */
export function offered(shelf: LibraryShelf): { plants: LibraryPlant[]; first: LibraryPlant | null } {
  const plants = (shelf.plants ?? []).filter((p) => (p.kind === 'plant' || p.kind === 'flowsheet') && runnable(p).configurations.length > 0);
  return { plants, first: plants.find((p) => p.kind === 'flowsheet') ?? plants[0] ?? null };
}
