// Where a project is on the map: at one of the plants, or at a point a person finds or presses. The form says what it will
// save before it saves it.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Crosshair, MapPin, Minus, Plus, Search } from 'lucide-react';
import type { AtlasMapHandle, LatLon, MapPoint } from './contract';
import { AtlasMap } from './AtlasMap';
import { HELD, world } from './base';
import { toEarth, toMap, underGlass } from './map/project';
import { EDITION, SITES, find, howExact, plain, pointOf, siteOf } from './sites';
import { askName } from '@/lib/askName';
import { siteRecord, saveLocation, type Ground } from '@/lib/location';
import { ServiceDown } from '@/lib/http';
import type { ContextRecord } from '@/lib/contexts';
import { useSettled } from '@/lib/settled';
import { editionWords, placeName as nameOfPlace, positionIn, positionWords, readStudyPlaces } from '@/lib/studyPlaces';
import { cx } from '@/components/ui';

/** A place on the map: one of the directory's plants with its edition, or a point a person chose. */
interface Chosen {
  site?: { id: string; edition: string };
  name: string;
  at?: LatLon;
}
interface Props {
  project: { id: string; name: string };
  onClose: () => void;
  /** The place the project has now, when it is moved. */
  moves?: ContextRecord;
}

/** What a person typed for a point, kept while another is chosen, and the id of its record: a press later saves the same one. */
interface Draft {
  notes?: string;
  record?: string;
}

const UNHEARD = { lost: 'The service’s response was lost', silent: 'The service stopped responding' };
const tail = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0');

export function SetLocation({ project, moves, onClose }: Props) {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // A project being moved starts from the place it has.
  const [picked, setPicked] = useState<Chosen | null>(() =>
    !moves ? null : moves.reference && siteOf(moves.reference.site) ? { site: { id: moves.reference.site, edition: EDITION }, name: moves.name } : { name: moves.name, at: { latitude: moves.latitude!, longitude: moves.longitude! } },
  );
  const typed = useRef<Draft>({});
  const settled = useSettled(chosen ? 'form' : 'point');
  const box = useRef<HTMLDivElement>(null);
  const title = useId();
  // The dialog belongs to the address it was opened on, and goes when the address does. A location being saved keeps it, so the
  // person sees how that ends.
  const saving = useRef(false);
  const moved = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const away = () => {
      moved.current = true;
      if (!saving.current) close.current();
    };
    window.addEventListener('hashchange', away);
    return () => window.removeEventListener('hashchange', away);
  }, []);
  // The keyboard comes in, stays in, and goes back to what was pressed.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    return () => {
      if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => box.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true }), [chosen]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault();
      // One layer at a time: the form gives back the choice of a point. A location being saved holds the form until that ends.
      if (saving.current) return;
      if (chosen) setChosen(null);
      else onClose();
    }
    if (e.key !== 'Tab') return;
    const all = [...box.current!.querySelectorAll<HTMLElement>('input, button, textarea, a[href], [tabindex="0"]')].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
    const end = e.shiftKey ? all[0] : all[all.length - 1];
    if (document.activeElement !== end) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
  };
  return createPortal(
    <div className={cx('fixed inset-0 z-[60] flex', chosen ? 'items-center justify-center p-4 bg-black/40' : 'bg-surface-0')} data-testid="location-layer" onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()} onClickCapture={settled}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className={chosen ? 'of-float bg-surface-1 w-[min(540px,100%)] max-h-full overflow-y-auto' : 'relative w-full h-full flex flex-col'}
        onKeyDown={onKeyDown}
        data-testid={chosen ? 'location-form' : 'location-map'}
      >
        {chosen ? (
          <Form {...{ project, moves, onClose, saving, moved }} titleId={title} place={chosen} back={() => setChosen(null)} typed={typed.current} />
        ) : (
          <Pick titleId={title} project={project} moving={!!moves} picked={picked} onPick={setPicked} onUse={setChosen} onClose={onClose} />
        )}
      </div>
    </div>,
    document.body,
  );
}

// ── what is saved ────────────────────────────────────────────────────

interface FormProps extends Props {
  place: Chosen;
  titleId: string;
  back: () => void;
  typed: Draft;
  /** Set from the press that saves the location until it is saved, fails or is called off. */
  saving: React.MutableRefObject<boolean>;
  /** The address has changed since the dialog opened. */
  moved: React.MutableRefObject<boolean>;
}
function Form({ place, project, moves, onClose, back, titleId, typed, saving, moved }: FormProps) {
  const site = place.site ? siteOf(place.site.id) : null;
  const [placeName, setPlaceName] = useState(place.name || 'Project site');
  const [notes, setNotes] = useState(typed.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** How the service's answer went missing, when it did: what was asked for may then have been done. */
  const [lost, setLost] = useState<false | keyof typeof UNHEARD>(false);
  const where = site?.position ?? place.at;
  if (!where) return null;
  const ground: Ground = site ? { site, edition: place.site!.edition } : { at: where, name: placeName.trim() || 'Project site' };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    try {
      const by = await askName();
      if (!by) {
        if (moved.current) onClose();
        return;
      }
      setBusy(true);
      setProblem(null);
      setLost(false);
      typed.record ??= moves?.id ?? `site-${tail()}${tail()}`;
      await saveLocation({ project: project.id, recordId: typed.record, ground, note: notes, moves }, by);
      await readStudyPlaces();
      onClose();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setLost(err instanceof ServiceDown && err.kind !== 'error' ? err.kind : false);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const preview = siteRecord({ recordId: 'x', ground, note: '' }, 'you', '');
  const label = moves ? 'What will change' : 'What will be saved';
  return (
    <form onSubmit={save} noValidate>
      <header className="px-5 pt-4">
        <h2 id={titleId} className="text-[22px] leading-[25px] font-semibold">
          {moves ? 'Move location' : 'Set a map location'}
        </h2>
        <p className="text-[13.5px] leading-[20px] text-ink-soft">{site ? `${site.name}, ${site.place}` : `At ${positionWords(where)}`}</p>
      </header>
      <div className="px-5 pt-3 pb-5 space-y-4">
        {!site && (
          <label className="block">
            <span className="block text-[13.5px] leading-[18px] font-semibold">Location name</span>
            <input className="input w-full mt-1 !min-h-[44px] !text-[15px]" data-first="" value={placeName} maxLength={200} disabled={busy} onChange={(e) => setPlaceName(e.target.value)} data-testid="location-name" />
          </label>
        )}
        {!moves && (
          <label className="block">
            <span className="block text-[13.5px] leading-[18px] font-semibold">
              Notes <span className="font-normal text-ink-soft">(optional)</span>
            </span>
            <textarea className="input w-full mt-1 min-h-[60px] !text-[13.5px]" data-first={site ? '' : undefined} value={notes} maxLength={2000} disabled={busy || !!lost} onChange={(e) => setNotes((typed.notes = e.target.value))} data-testid="location-notes" />
          </label>
        )}
        <section className="rounded-lg border border-line p-3.5 text-[13.5px] leading-[20px]" aria-label={label} data-testid="location-preview">
          <h3 className="of-label">{label}</h3>
          <ul className="mt-1.5 space-y-1.5">
            {moves && (
              <Line>
                The current location, {nameOfPlace(moves)}, will be replaced by the one below. Runs and results will not change.
              </Line>
            )}
            <Line>
              {site ? (
                <>
                  Location, assumed to be the published point for {site.name}: <span className="font-num">{positionWords(where)}</span> ({howExact(site).toLowerCase()}), from{' '}
                  {preview.sourceUrl ? (
                    <a className="underline underline-offset-2" href={preview.sourceUrl} target="_blank" rel="noreferrer">
                      {preview.source}
                    </a>
                  ) : (
                    preview.source
                  )}
                  .{site.position.review !== 'read in the document' && <span className="text-signal-warn"> That document could not be opened, so this point is unchecked.</span>}
                </>
              ) : (
                <>
                  Location, assumed by you: <span className="font-num">{positionWords(where)}</span>.
                </>
              )}
            </Line>
            {site && (
              <Line>
                A reference to {site.name}, one of the {editionWords(place.site!.edition)}. Later editions do not change this project.
              </Line>
            )}
          </ul>
          <p className="mt-2 text-ink-soft">{site ? `openFerment has no verified model of ${site.name}. Runs in this project use a general model.` : 'The project is not linked to any plant or business near this point.'}</p>
        </section>
        {problem && (
          <p className="text-[13.5px] leading-[20px] text-signal-error" role="alert" data-testid="location-problem">
            {lost ? `${UNHEARD[lost]}, so the location may already be saved. “${moves ? 'Move here' : 'Try again'}” saves the same location.` : problem}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn of-lime !min-h-[44px] !px-4 !text-[13.5px]" aria-disabled={busy} data-testid="location-save">
            {moves ? (busy ? 'Moving…' : 'Move here') : busy ? 'Saving…' : problem ? 'Try again' : 'Save location'}
          </button>
          <button type="button" className="btn !min-h-[44px] !px-4 !text-[13.5px]" onClick={back} disabled={busy}>
            <ArrowLeft size={15} aria-hidden /> Choose another point
          </button>
          <button type="button" className="btn !min-h-[44px] !px-4 !text-[13.5px]" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}

function Line({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="shrink-0 mt-[8px] w-[5px] h-[5px] mx-[5px] rounded-full bg-ink-soft" aria-hidden />
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}

// ── choosing a point ─────────────────────────────────────────────────

interface Hit extends LatLon {
  key: string;
  name: string;
  says: string;
  site?: string;
  /** How close the map comes to it, as the width of the world in pixels. */
  k: number;
}
type Word = [kind: string, name: string, longitude: number, latitude: number];
const KIND: Record<string, string> = { country: 'Country', state: 'State or province', capital: 'Capital city', town: 'City or town' };
const CLOSE: Record<string, number> = { country: 3000, state: 9000 };
const NEAR = 60_000;

function Pick({ picked, moving, onPick, onUse, onClose, project, titleId }: { moving: boolean; picked: Chosen | null; onPick: (p: Chosen | null) => void; onUse: (p: Chosen) => void; onClose: () => void; project: Props['project']; titleId: string }) {
  const [asked, setAsked] = useState('');
  const [words, setWords] = useState<Word[]>([]);
  const glass = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const map = useRef<AtlasMapHandle>(null);
  useEffect(() => {
    let gone = false;
    // The world's names first, then those of the ground held closer, each name at its place once.
    const read = [world(), ...HELD.map((h) => h.load())].map((asked) => asked.then((m) => (m.default as { words?: Word[] }).words ?? [], (): Word[] => []));
    void Promise.all(read).then((all) => {
      if (gone) return;
      const [far, ...near] = all;
      const known = new Map<string, Word[]>();
      const fresh = (w: Word) => {
        const name = plain(w[1]);
        const same = known.get(name) ?? [];
        if (!name || same.some((x) => Math.hypot(x[2] - w[2], x[3] - w[3]) < 0.4)) return false;
        known.set(name, [...same, w]);
        return true;
      };
      setWords([...far, ...near.flat().filter((w) => w[0] === 'town')].filter(fresh));
    });
    return () => {
      gone = true;
    };
  }, []);

  // A project being moved is in sight from the start.
  useEffect(() => {
    if (moving) map.current?.frame(picked?.site?.id ?? 'chosen', { glide: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const typed = positionIn(asked);
  const q = plain(asked);
  const hits: Hit[] = typed
    ? [{ key: 'typed', name: positionWords(typed), says: 'The point you typed', k: NEAR, ...typed }]
    : q.length < 2
      ? []
      : [
          ...find(asked).map(({ site: s }) => ({ key: s.id, name: s.name, says: `Plant, ${s.place}`, site: s.id, k: NEAR, latitude: s.position.latitude, longitude: s.position.longitude })),
          ...words.filter((w) => plain(w[1]).startsWith(q)).slice(0, 7).map((w) => ({ key: `${w[0]}${w[1]}${w[2]}`, name: w[1], says: `${KIND[w[0]] ?? 'City or town'}, ${positionWords({ latitude: w[3], longitude: w[2] })}`, k: CLOSE[w[0]] ?? NEAR, longitude: w[2], latitude: w[3] })),
        ].slice(0, 8);
  const at = picked?.at ?? null;
  const site = picked?.site ? siteOf(picked.site.id) : null;
  const choose = (h: Hit) => {
    onPick(h.site ? { site: { id: h.site, edition: EDITION }, name: h.name } : { name: h.key === 'typed' ? '' : h.name, at: { latitude: h.latitude, longitude: h.longitude } });
    setAsked('');
    map.current?.go({ ...toMap(h.longitude, h.latitude), k: h.k });
  };
  const pressed = () => {
    const cam = map.current?.camera();
    const r = glass.current?.getBoundingClientRect();
    if (!cam || !r || !press.current) return;
    onPick({ name: '', at: toEarth(underGlass({ x: press.current.x - r.left, y: press.current.y - r.top }, cam, { w: r.width, h: r.height })) });
  };
  // The words of the chosen point lie over the foot of the map, so the place and the map's own words stand clear of them.
  const foot = useRef<HTMLElement>(null);
  const [room, setRoom] = useState({ top: 68, right: EDGE, bottom: 0, left: EDGE });
  useLayoutEffect(() => {
    const box = foot.current;
    if (!box) return;
    const measure = () => setRoom((r) => (r.bottom === box.offsetHeight + 2 * EDGE ? r : { ...r, bottom: box.offsetHeight + 2 * EDGE }));
    measure();
    const eyes = new ResizeObserver(measure);
    eyes.observe(box);
    return () => eyes.disconnect();
  }, []);
  const middle = () => {
    const cam = map.current?.camera();
    if (cam) onPick({ name: '', at: toEarth(cam) });
  };
  const points: MapPoint[] = [
    ...SITES.map((s) => pointOf(s)),
    ...(at ? [{ id: 'chosen', kind: 'study' as const, name: picked!.name || 'Your point', tag: positionWords(at, 3), family: 'study' as const, precision: 'assumed' as const, uncertaintyKm: null, ...at }] : []),
  ];
  return (
    <>
      <header className="of-frame-bar flex items-center gap-3 px-3 min-h-14 shrink-0">
        <div className="flex-1 min-w-0 py-1.5">
          <h2 id={titleId} className="text-[15px] leading-[20px] font-semibold truncate">
            {moving ? `Move ${project.name}` : `Place ${project.name} on the map`}
          </h2>
          <p className="text-[12px] leading-[17px] text-[rgb(var(--frame-soft))]">Select a point on the map or search for a place.</p>
        </div>
        <button type="button" className="of-frame-btn" onClick={onClose} data-testid="place-cancel">
          Cancel
        </button>
      </header>
      <div className="relative flex-1 min-h-0" ref={glass}>
        <div className="absolute inset-0" onPointerDownCapture={(e) => (press.current = { x: e.clientX, y: e.clientY })} onPointerUpCapture={(e) => (press.current = { x: e.clientX, y: e.clientY })}>
          <AtlasMap
            points={points}
            selected={at ? 'chosen' : (site?.id ?? null)}
            room={room}
            handle={map}
            onSelect={(id) => {
              if (id === 'chosen') return;
              const s = siteOf(id);
              if (s) onPick({ site: { id: s.id, edition: EDITION }, name: s.name });
              else pressed();
            }}
          />
        </div>
        {!picked && <Crosshair size={22} strokeWidth={1.5} className="absolute z-[4] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-70" aria-hidden />}
        <div className="absolute z-[6] top-3 left-3 w-[min(360px,calc(100%-24px))] space-y-2">
          <div className="of-float flex items-center gap-2 pl-3 pr-1 focus-within:outline focus-within:outline-2 focus-within:outline-accent">
            <Search size={16} className="shrink-0 text-ink-soft" aria-hidden />
            <input
              className="flex-1 min-w-0 min-h-[44px] bg-transparent text-[13.5px] !outline-none !shadow-none"
              data-first=""
              type="search"
              value={asked}
              onChange={(e) => setAsked(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && asked) {
                  e.preventDefault();
                  setAsked('');
                }
                if (e.key === 'Enter' && hits[0]) choose(hits[0]);
              }}
              placeholder="Town, region, or 42.36, −93.63"
              aria-label="Search for a place, or enter latitude and longitude"
              data-testid="place-search"
            />
          </div>
          {asked && (
            <ul className="of-float max-h-[min(330px,45vh)] overflow-y-auto p-1" aria-label="Places found" data-testid="place-hits">
              {hits.map((h) => (
                <li key={h.key}>
                  <button type="button" className="w-full text-left rounded-md px-2.5 py-1.5 min-h-[44px] hover:bg-ink/5" onClick={() => choose(h)}>
                    <span className="block text-[13.5px] leading-[19px] font-medium truncate">{h.name}</span>
                    <span className="block text-[12px] leading-[16px] text-ink-soft truncate">{h.says}</span>
                  </button>
                </li>
              ))}
              {!hits.length && <li className="px-2.5 py-2 text-[13.5px] leading-[19px] text-ink-soft">{q.length < 2 ? 'Enter at least two characters.' : /^[\s\d.,;°−+-]+$/.test(asked) ? 'Enter latitude first, from −90 to 90, then longitude, from −180 to 180.' : 'No matching place. Select a point on the map, or enter a latitude and longitude.'}</li>}
            </ul>
          )}
        </div>
        <div className="absolute z-[5] right-3 top-3 of-float flex flex-col p-0.5">
          <button type="button" className="of-tool" onClick={() => map.current?.zoom(2)} aria-label="Zoom in">
            <Plus size={16} aria-hidden />
          </button>
          <button type="button" className="of-tool" onClick={() => map.current?.zoom(1 / 2)} aria-label="Zoom out">
            <Minus size={16} aria-hidden />
          </button>
        </div>
        <section ref={foot} className="absolute z-[5] bottom-3 left-3 w-[min(420px,calc(100%-24px))] of-float p-4" aria-live="polite" aria-label="Selected location" data-testid="place-chosen">
          {!picked && (
            <>
              <p className="text-[13.5px] leading-[20px]">No location selected. To use the keyboard, move the map and use its center.</p>
              <button type="button" className="btn mt-2 !min-h-[44px]" onClick={middle} data-testid="place-middle">
                <Crosshair size={15} aria-hidden /> Use map center
              </button>
            </>
          )}
          {at && (
            <>
              <p className="flex items-center gap-2 text-[15px] leading-[21px] font-semibold">
                <MapPin size={16} className="shrink-0" aria-hidden /> <span className="font-num" data-testid="place-position">{positionWords(at)}</span>
              </p>
              <p className="mt-1 text-[13.5px] leading-[20px]">
                {picked!.name && `Map location for ${picked!.name}. `}This is an assumed location. The map does not show who owns or operates anything nearby.
              </p>
            </>
          )}
          {site && (
            <>
              <p className="text-[15px] leading-[21px] font-semibold">{site.name}</p>
              <p className="mt-1 text-[13.5px] leading-[20px]">{site.place}. The project will cite this plant’s documents.</p>
            </>
          )}
          {picked && (
            <button type="button" className="btn of-lime mt-3 !min-h-[44px] !px-4 !text-[13.5px]" onClick={() => onUse(picked)} data-testid="place-use">
              {site ? `Use ${site.name}` : 'Use this point'}
            </button>
          )}
        </section>
      </div>
    </>
  );
}

const EDGE = 12;
