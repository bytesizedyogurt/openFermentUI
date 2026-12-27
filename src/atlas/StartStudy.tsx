// Starting a study from a place: at a reference site, or at a point a person finds or presses on the map. The form says
// everything it will make before it makes it. Given a project, it puts that project's study on the map.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Crosshair, MapPin, Minus, Plus, Search, X } from 'lucide-react';
import type { AtlasMapHandle, LatLon, MapPoint } from './contract';
import { AtlasMap } from './AtlasMap';
import { HELD, world } from './base';
import { toEarth, toMap, underGlass } from './map/project';
import { EDITION, SITES, find, howExact, plain, pointOf, siteOf } from './sites';
import { askName } from '@/lib/askName';
import { projectId, siteRecord, makeStudy, type Ground, type StudyPlan } from '@/lib/startStudy';
import { ServiceDown } from '@/lib/http';
import type { ContextRecord } from '@/lib/contexts';
import { useSettled } from '@/lib/settled';
import { editionWords, placeName as nameOfPlace, positionIn, positionWords, readStudyPlaces } from '@/lib/studyPlaces';
import { useStore } from '@/store';
import { cx } from '@/components/ui';

/** Where a study is to be placed: at a reference site, or at a point a person chose. With neither, they choose it on the map. */
export interface StudyPlace {
  /** The directory's site and edition, for a study of a reference site. */
  site?: { id: string; edition: string };
  name: string;
  at?: LatLon;
  /** A question it starts from: the name and the notes the form opens with. */
  asks?: { name: string; notes: string };
}
interface Props {
  place: StudyPlace;
  onClose: () => void;
  /** The project the place is for. Left out, a project is made. */
  project?: { id: string; name: string };
  /** The study stands: where to go. Left out, its project opens. */
  onMade?: (project: string) => void;
  /** The place the project has now, when it is moved. */
  moves?: ContextRecord;
}

/** What a person typed for a study of one site, and how far its making came. This page keeps it while the dialog is closed. */
interface Draft {
  name?: string;
  notes?: string;
  /** The ids chosen for it, and the project once it stands: a press later goes on with the same one. */
  ids?: { project: string; record: string };
  stands?: { id: string; name: string };
}
const drafts = new Map<string, Draft>();

const UNHEARD = { lost: 'The service’s answer did not arrive', silent: 'The service stopped answering' };
const tail = () => Math.random().toString(36).slice(2, 6).padEnd(4, '0');

export function StartStudy(props: Props) {
  const { place, onClose } = props;
  const [chosen, setChosen] = useState<StudyPlace | null>(place.site || place.at ? place : null);
  // A study being moved starts from the place it has.
  const { moves } = props;
  const [picked, setPicked] = useState<StudyPlace | null>(() =>
    !moves ? null : moves.reference && siteOf(moves.reference.site) ? { site: { id: moves.reference.site, edition: EDITION }, name: moves.name } : { name: moves.name, at: { latitude: moves.latitude!, longitude: moves.longitude! } },
  );
  /** What was typed for a point of the person's own, kept while another point is chosen. */
  const typed = useRef<Draft>({});
  const settled = useSettled(chosen ? 'form' : 'point');
  const box = useRef<HTMLDivElement>(null);
  const title = useId();
  // The dialog belongs to the address it was opened on, and goes when the address does. A study being made keeps it, so the
  // person sees how that ends.
  const making = useRef(false);
  const moved = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const away = () => {
      moved.current = true;
      if (!making.current) close.current();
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
  const back = chosen && !place.site && !place.at && !typed.current.stands ? () => setChosen(null) : null;
  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape' && !e.defaultPrevented) {
      e.preventDefault();
      // One layer at a time: the form gives back the choice of a point. A study being made holds the form until that ends.
      if (making.current) return;
      if (back) back();
      else onClose();
    }
    if (e.key !== 'Tab') return;
    const all = [...box.current!.querySelectorAll<HTMLElement>('input, button, textarea, a[href], [tabindex="0"]')].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null);
    const end = e.shiftKey ? all[0] : all[all.length - 1];
    if (document.activeElement !== end) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0])?.focus();
  };
  const shared = { titleId: title, onClose };
  const kept = !props.project && chosen?.site?.id;
  return createPortal(
    <div className={cx('fixed inset-0 z-[60] flex', chosen ? 'items-center justify-center p-4 bg-black/40 max-sm:items-end max-sm:p-0' : 'bg-surface-0')} data-testid="start-study-layer" onMouseDown={(e) => e.target === e.currentTarget && e.preventDefault()} onClickCapture={settled}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        className={chosen ? 'of-float bg-surface-1 w-[min(540px,100%)] max-h-full overflow-y-auto' : 'relative w-full h-full flex flex-col'}
        onKeyDown={onKeyDown}
        data-testid={chosen ? 'start-study-form' : 'place-study'}
      >
        {chosen ? (
          <Form {...shared} {...props} place={chosen} back={back} draftOf={kept || null} typed={typed.current} making={making} moved={moved} />
        ) : (
          <Pick {...shared} project={props.project} moving={!!moves} picked={picked} onPick={setPicked} onUse={setChosen} />
        )}
      </div>
    </div>,
    document.body,
  );
}

// ── what is made ─────────────────────────────────────────────────────

interface FormProps extends Props {
  titleId: string;
  back: (() => void) | null;
  /** The site what is typed is kept for, while this page stands. */
  draftOf: string | null;
  typed: Draft;
  /** Set from the press that makes the study until it stands, fails or is called off. */
  making: React.MutableRefObject<boolean>;
  /** The address has changed since the dialog opened. */
  moved: React.MutableRefObject<boolean>;
}
function Form({ place, project: given, moves, onClose, onMade, back, titleId, draftOf, typed, making: going, moved }: FormProps) {
  const [draft] = useState<Draft>(() => (draftOf ? (drafts.get(draftOf) ?? {}) : typed));
  const keep = (part: Draft) => {
    Object.assign(draft, part);
    if (draftOf) drafts.set(draftOf, draft);
  };
  const site = place.site ? siteOf(place.site.id) : null;
  const [name, setName] = useState(draft.name ?? given?.name ?? place.asks?.name ?? (site ? `${site.name} study` : place.name ? `${place.name} study` : 'New study'));
  const [placeName, setPlaceName] = useState(place.name || 'Study site');
  const [notes, setNotes] = useState(draft.notes ?? place.asks?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The answer to the last press was lost on its way, so what it asked for may stand. */
  /** How the service's answer went missing, when it did: what was asked for may then have been done. */
  const [lost, setLost] = useState<false | keyof typeof UNHEARD>(false);
  // Once the project stands, what is left goes into it.
  const [stands, setStands] = useState<{ id: string; name: string } | null>(given ?? draft.stands ?? null);
  const where = site?.position ?? place.at;
  const halfway = !!stands && !given;
  if (!where) return null;
  const ground: Ground = site ? { site, edition: place.site!.edition } : { at: where, name: placeName.trim() || 'Study site' };

  const make = async (e: React.FormEvent) => {
    e.preventDefault();
    if (going.current || !name.trim()) return;
    going.current = true;
    try {
      const by = await askName();
      if (!by) {
        if (moved.current) onClose();
        return;
      }
      setBusy(true);
      setProblem(null);
      setLost(false);
      const ids = draft.ids ?? { project: given?.id ?? projectId(name, tail()), record: moves?.id ?? `site-${tail()}${tail()}` };
      keep({ ids });
      const plan: StudyPlan = {
        project: { id: ids.project, name, description: given ? '' : notes, made: !!stands },
        recordId: ids.record,
        ground,
        note: given ? notes : '',
        moves,
      };
      await makeStudy(plan, by, (p) => {
        setStands({ id: p.id, name: p.name });
        keep({ stands: { id: p.id, name: p.name } });
        // The page knows the project before it opens it.
        useStore.setState((s) => ({ projects: [...(s.projects ?? []).filter((x) => x.id !== p.id), p] }));
      });
      if (draftOf) drafts.delete(draftOf);
      await readStudyPlaces();
      if (onMade) onMade(plan.project.id);
      else window.location.hash = `/p/${encodeURIComponent(plan.project.id)}`;
      onClose();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setLost(err instanceof ServiceDown && err.kind !== 'error' ? err.kind : false);
    } finally {
      going.current = false;
      setBusy(false);
    }
  };
  const again = moves ? 'Move it here' : 'Try again';
  const said = halfway
    ? `The project ${stands!.name} was made. ${lost ? `${UNHEARD[lost]}, so its place may have been kept. Finish it goes on with the same one.` : `Its place was not kept: ${problem}`}`
    : given
      ? lost
        ? `${UNHEARD[lost]}, so the place may have been kept. ${again} goes on with the same one.`
        : problem
      : lost
        ? `${UNHEARD[lost]}, so the study may have been made. Try again goes on with the same one.`
        : `Nothing was made. ${problem}`;
  const preview = siteRecord({ recordId: 'x', ground, note: '' }, 'you', '');
  return (
    <form onSubmit={make} noValidate>
      <header className="flex items-start gap-2 pl-5 pr-2 pt-4">
        <div className="flex-1 min-w-0">
          <h2 id={titleId} className="text-[22px] leading-[25px] font-semibold">
            {moves ? 'Move this study' : given ? 'Place this study on the map' : 'Start a study'}
          </h2>
          <p className="text-[13.5px] leading-[20px] text-ink-soft">{site ? `${site.name}, ${site.place}` : `At ${positionWords(where)}`}</p>
        </div>
        <button type="button" className="of-tool -mt-1" onClick={onClose} disabled={busy} aria-label="Close">
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="px-5 pt-3 pb-5 space-y-4">
        {!given && (
          <label className="block">
            <span className="block text-[13.5px] leading-[18px] font-semibold">Name of the study</span>
            <input className="input w-full mt-1 !min-h-[44px] !text-[15px]" data-first={site ? '' : undefined} value={name} maxLength={120} disabled={halfway || busy || !!lost} aria-invalid={!name.trim()} onChange={(e) => (setName(e.target.value), keep({ name: e.target.value }))} data-testid="study-name" />
          </label>
        )}
        {!site && (
          <label className="block">
            <span className="block text-[13.5px] leading-[18px] font-semibold">Name of the place</span>
            <input className="input w-full mt-1 !min-h-[44px] !text-[15px]" data-first="" value={placeName} maxLength={200} disabled={busy} onChange={(e) => setPlaceName(e.target.value)} data-testid="study-place-name" />
          </label>
        )}
        {!moves && <label className="block">
          <span className="block text-[13.5px] leading-[18px] font-semibold">
            Notes <span className="font-normal text-ink-soft">(optional)</span>
          </span>
          <textarea className="input w-full mt-1 min-h-[60px] !text-[13.5px]" data-first={site && given ? '' : undefined} value={notes} maxLength={2000} disabled={halfway || busy || !!lost} onChange={(e) => (setNotes(e.target.value), keep({ notes: e.target.value }))} placeholder="What you want to find out" data-testid="study-notes" />
        </label>}
        <section className="rounded-lg border border-line p-3.5 text-[13.5px] leading-[20px]" aria-label={moves ? 'What this changes' : 'What this makes'} data-testid="study-preview">
          <h3 className="of-label">{moves ? 'What this changes' : 'What this makes'}</h3>
          <ul className="mt-1.5 space-y-1.5">
            {!given && <Line done={halfway}>A project named {stands?.name ?? (name.trim() || 'New study')}, kept by this service. Anyone who opens this address can read it.</Line>}
            {moves && (
              <Line>
                The place it has now, {nameOfPlace(moves)}, gives way to the one below. Its runs and results stay as they are.
              </Line>
            )}
            <Line>
              {site ? (
                <>
                  Its place, assumed to be the point the directory gives for {site.name}: <span className="font-num">{positionWords(where)}</span> ({howExact(site).toLowerCase()}), from{' '}
                  {preview.sourceUrl ? (
                    <a className="underline underline-offset-2" href={preview.sourceUrl} target="_blank" rel="noreferrer">
                      {preview.source}
                    </a>
                  ) : (
                    preview.source
                  )}
                  .{site.position.review !== 'read in the document' && <span className="text-signal-warn"> That document could not be opened, so nobody has checked the point in it.</span>}
                </>
              ) : (
                <>
                  Its place, assumed by you: <span className="font-num">{positionWords(where)}</span>.
                </>
              )}
            </Line>
            {site && (
              <Line>
                A reference to {site.name}, one of the {editionWords(place.site!.edition)}. A later edition leaves this study as it is.
              </Line>
            )}
          </ul>
          <p className="mt-2 text-ink-soft">
            {site ? `No facility model comes with it: none has been verified for ${site.name}.` : 'No plant or business near the point is joined to it, and no facility model comes with it.'}
          </p>
        </section>
        {problem && (
          <div className="text-[13.5px] leading-[20px]" role="alert" data-testid="study-problem">
            <p className="text-signal-error">{said}</p>
            {halfway && (
              <a
                className="underline underline-offset-2"
                href={`#/p/${encodeURIComponent(stands!.id)}`}
                onClick={() => {
                  // It stands as a project of its own now, and the next study here starts afresh.
                  if (draftOf) drafts.delete(draftOf);
                  onClose();
                }}
              >
                Open it without a place
              </a>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn of-lime !min-h-[44px] !px-4 !text-[13.5px]" aria-disabled={busy || !name.trim()} data-testid="study-make">
            {busy ? (moves ? 'Moving it' : 'Making it') : halfway ? 'Finish it: keep the place' : problem && !moves ? 'Try again' : moves ? 'Move it here' : given ? 'Place it here' : 'Make the study'}
          </button>
          {back && !halfway && (
            <button type="button" className="btn !min-h-[44px] !px-4 !text-[13.5px]" onClick={back} disabled={busy}>
              <ArrowLeft size={15} aria-hidden /> Choose another point
            </button>
          )}
          <button type="button" className="btn !min-h-[44px] !px-4 !text-[13.5px]" onClick={onClose} disabled={busy}>
            {halfway ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </form>
  );
}

function Line({ children, done }: { children: React.ReactNode; done?: boolean }) {
  return (
    <li className="flex gap-2">
      {done ? <Check size={15} className="shrink-0 mt-[3px]" aria-label="Made" /> : <span className="shrink-0 mt-[8px] w-[5px] h-[5px] mx-[5px] rounded-full bg-ink-soft" aria-hidden />}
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

function Pick({ picked, moving, onPick, onUse, onClose, project, titleId }: { moving: boolean; picked: StudyPlace | null; onPick: (p: StudyPlace | null) => void; onUse: (p: StudyPlace) => void; onClose: () => void; project?: { id: string; name: string }; titleId: string }) {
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

  // A study being moved is in sight from the start.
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
          ...find(asked).map(({ site: s }) => ({ key: s.id, name: s.name, says: `Reference site, ${s.place}`, site: s.id, k: NEAR, latitude: s.position.latitude, longitude: s.position.longitude })),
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
            {project ? (moving ? `Move ${project.name}` : `Place ${project.name} on the map`) : 'Place a study'}
          </h2>
          <p className="text-[12px] leading-[17px] text-[rgb(var(--frame-soft))]">Press the map where it stands, or look for a place.</p>
        </div>
        <button type="button" className="of-frame-btn max-md:!h-11" onClick={onClose} data-testid="place-cancel">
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
              placeholder="A town, a region, or 42.36, −93.63"
              aria-label="Look for a place, or type its latitude and longitude"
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
              {!hits.length && <li className="px-2.5 py-2 text-[13.5px] leading-[19px] text-ink-soft">{q.length < 2 ? 'Go on typing.' : /^[\s\d.,;°−+-]+$/.test(asked) ? 'A latitude runs from −90 to 90 and a longitude from −180 to 180. Type the latitude first.' : 'No place of that name is on this map. Press the map, or type a latitude and a longitude.'}</li>}
            </ul>
          )}
        </div>
        <div className="absolute z-[5] right-3 top-3 max-sm:top-[68px] of-float flex flex-col p-0.5">
          <button type="button" className="of-tool" onClick={() => map.current?.zoom(2)} aria-label="Closer">
            <Plus size={16} aria-hidden />
          </button>
          <button type="button" className="of-tool" onClick={() => map.current?.zoom(1 / 2)} aria-label="Farther">
            <Minus size={16} aria-hidden />
          </button>
        </div>
        <section ref={foot} className="absolute z-[5] bottom-3 left-3 w-[min(420px,calc(100%-24px))] of-float p-4" aria-live="polite" aria-label="The point chosen" data-testid="place-chosen">
          {!picked && (
            <>
              <p className="text-[13.5px] leading-[20px]">No point chosen yet. With the keyboard, move the map and take its middle.</p>
              <button type="button" className="btn mt-2 !min-h-[44px]" onClick={middle} data-testid="place-middle">
                <Crosshair size={15} aria-hidden /> Use the middle of the map
              </button>
            </>
          )}
          {at && (
            <>
              <p className="flex items-center gap-2 text-[15px] leading-[21px] font-semibold">
                <MapPin size={16} className="shrink-0" aria-hidden /> <span className="font-num" data-testid="place-position">{positionWords(at)}</span>
              </p>
              <p className="mt-1 text-[13.5px] leading-[20px]">
                {picked!.name && `The point this map gives for ${picked!.name}. `}You assume the study stands here. The map says nothing of who owns or runs what is near it.
              </p>
            </>
          )}
          {site && (
            <>
              <p className="text-[15px] leading-[21px] font-semibold">{site.name}</p>
              <p className="mt-1 text-[13.5px] leading-[20px]">A reference site. The study will name it and the edition it was read in.</p>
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
