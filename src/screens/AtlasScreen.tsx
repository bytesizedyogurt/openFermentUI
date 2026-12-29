// The map as the app shows it: what their own person has to put on it, and the way back to where they were (ADR-021).
import { Noted } from '@/components/Noted';
import { useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useStore } from '@/store';
import { navigate, type Route } from '@/router';
import { Atlas, type AtlasRoute, type LinkedStudy, type OwnPlace } from '@/atlas/Atlas';
import type { MapPoint, MapRegion } from '@/atlas/contract';
import { StartStudy } from '@/atlas/StartStudy';
import { PlaceWords } from '@/components/StudySite';
import { DESTINATIONS } from '@/data/nav';
import type { ContextRecord } from '@/lib/contexts';
import { leavesMap } from '@/workspace/scale/passage';
import { lastProject } from '@/lib/durable';
import { useSheet } from '@/workspace/state';
import { acrossOf, placeOf, useStudyPlaces, type StudyPlace } from '@/lib/studyPlaces';

const pointOf = (id: string, p: Pick<StudyPlace, 'name' | 'latitude' | 'longitude' | 'standing'>): MapPoint => ({
  id,
  kind: 'study',
  name: p.name,
  tag: 'Study',
  family: 'study',
  precision: p.standing === 'verified' ? 'facility point' : 'assumed',
  uncertaintyKm: null,
  latitude: p.latitude,
  longitude: p.longitude,
});
/** What a person keeps round the plant, each drawn as far across as they wrote. */
const regionsOf = (records: ContextRecord[]): MapRegion[] =>
  records.flatMap((r) => {
    const metres = acrossOf(r);
    return metres && r.latitude != null && r.longitude != null ? [{ id: r.id, name: r.name, latitude: r.latitude, longitude: r.longitude, metres }] : [];
  });

/** The project someone opened in this browser before this page, where a service with one project opens that one by itself. */
const REMEMBERED = lastProject();

/** The screen a person left, in the words of the rail. */
function whereWords(from: Route | null, drawn = true): string {
  const first = from?.segments[0];
  if (!first || first === 'sheet') return drawn ? 'the flowsheet' : 'the study';
  return first === 'overview' ? 'the overview' : first === 'settings' ? 'Settings' : (DESTINATIONS.find((d) => d.to === `/${first}`)?.label ?? 'the previous page');
}

export function AtlasScreen({ route, own, from }: { route: AtlasRoute; own: string | null; from: Route | null }) {
  const projects = useStore((s) => s.projects);
  const unread = useStore((s) => !!s.projectsProblem);
  const open = useStore((s) => s.projectId);
  const records = useStore((s) => (s.stateSeen ? s.contexts : null));
  const places = useStudyPlaces();
  const [placing, setPlacing] = useState(false);
  /** Whether the project has a flowsheet to go back to; so until its records say it has none. */
  const drawn = useSheet((s) => s.project !== own || s.records?.length !== 0);
  const nameOf = (id: string) => projects?.find((p) => p.id === id)?.name ?? null;

  // The project is named once its list is read. A list that cannot be read leaves its id.
  const last = open && (projects ? nameOf(open) : unread ? open : null);
  const resume = open && last && (from || open === REMEMBERED) ? { id: open, name: last } : null;
  const studies: LinkedStudy[] = places.flatMap((p) => (p.site ? [{ id: p.projectId, name: p.projectName, site: p.site.id, href: `#/p/${encodeURIComponent(p.projectId)}` }] : []));

  // A study of a reference site is listed with its site. One placed elsewhere has its own point.
  const mine = useMemo(() => places.flatMap((p, i) => (p.site ? [] : [{ ...pointOf(`study-${p.projectId}-${i}`, p), name: p.projectName, href: `#/p/${encodeURIComponent(p.projectId)}` }])), [places]);

  // The open project's own rows say more than the list, and hold what was kept a moment ago.
  const held = own && own === open ? records : null;
  const site = held ? placeOf(held) : null;
  const listed = own ? places.filter((p) => p.projectId === own) : [];
  const project = useMemo<OwnPlace | null>(() => {
    if (!own) return null;
    const backLabel = from ? `Back to ${whereWords(from, drawn)}` : drawn ? 'Open the flowsheet' : 'Open the study';
    const toSheet = !from || whereWords(from) === 'the flowsheet';
    const sheet = () => {
      leavesMap();
      navigate(from && toSheet ? `#${from.hash}` : `/p/${encodeURIComponent(own)}`);
    };
    const back = () => (toSheet ? sheet() : navigate(`#${from!.hash}`));
    const points = held
      ? held.flatMap((r) => (r.kind === 'site' && r.latitude != null && r.longitude != null ? [pointOf(r.id, { name: r.reference || r.id === site?.id ? (nameOf(own) ?? r.name) : r.name, latitude: r.latitude, longitude: r.longitude, standing: r.standing })] : []))
      : listed.map((p, i) => pointOf(`${p.projectId}-${i}`, p.site ? { ...p, name: p.projectName } : p));
    const at = site?.id ?? points[points.length - 1]?.id;
    return {
      id: own,
      name: nameOf(own) ?? own,
      points,
      regions: held ? regionsOf(held) : [],
      back,
      backLabel,
      enter: at ? { id: at, label: from && toSheet ? backLabel : drawn ? 'Open the flowsheet' : 'Open the study', go: sheet } : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, from, held, places, projects, drawn]);

  const notes = projects?.find((p) => p.id === own)?.description;
  // What there is to say of the project's place, or the way to give it one.
  const note = !own || !held ? undefined : site ? (
    <>
      {notes && <p className="mb-1.5 break-words"><Noted text={notes} /></p>}
      <PlaceWords record={site} onMove={() => setPlacing(true)} />
    </>
  ) : (
    <>
      <p>
        <span className="font-semibold">{nameOf(own) ?? own}</span> has no map location yet.
      </p>
      <button type="button" className="btn of-lime mt-2.5 !min-h-[44px] !px-4 !text-[14px]" onClick={() => setPlacing(true)} data-testid="place-this-study">
        <MapPin size={15} aria-hidden /> Place this study on the map
      </button>
    </>
  );

  return (
    <>
      <Atlas route={route} project={project && { ...project, note }} resume={resume} studies={studies} mine={own ? undefined : mine} onPlace={own ? undefined : () => setPlacing(true)} />
      {placing && <StartStudy place={{ name: '' }} {...(own ? { project: { id: own, name: nameOf(own) ?? own }, moves: site ?? undefined, onMade: () => {} } : {})} onClose={() => setPlacing(false)} />}
    </>
  );
}
