// Where the open study stands, on its own pages: the place, the site of the directory it refers to, and the way to put it on
// the map when it has none.
import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { StartStudy } from '@/atlas/StartStudy';
import { plural } from '@/workspace/format';
import { useStore } from '@/store';
import type { ContextRecord } from '@/lib/contexts';
import { mayMove } from '@/lib/startStudy';
import { placeOf, positionWords, siteWords, useStudyPlaces } from '@/lib/studyPlaces';

export function PlaceWords({ record, onMove }: { record: ContextRecord; onMove?: () => void }) {
  const { says, newer } = siteWords(record);
  return (
    <>
      <p>
        {says} <span className="font-num whitespace-nowrap">{positionWords({ latitude: record.latitude!, longitude: record.longitude! })}</span>
      </p>
      <p className="text-ink-soft">Plant runs in this study use a general model. They do not represent a specific facility.</p>
      {newer && <p className="text-ink-soft">{newer}</p>}
      {onMove && mayMove(record) && (
        <button type="button" className="underline underline-offset-2 min-h-[24px] max-md:min-h-[44px] text-left" onClick={onMove} data-testid="move-place">
          Move location
        </button>
      )}
    </>
  );
}

export function StudySite({ project }: { project: string }) {
  const record = useStore((s) => (s.stateSeen ? placeOf(s.contexts) : undefined));
  const name = useStore((s) => s.projects?.find((p) => p.id === project)?.name ?? project);
  const [placing, setPlacing] = useState(false);
  const asked = useStudyPlaces().find((p) => p.projectId === project)?.questions ?? [];
  if (record === undefined) return null;
  return (
    <div className="flex items-start gap-2 text-[13.5px] leading-[20px]" data-testid="study-site">
      <MapPin size={15} className="shrink-0 mt-[3px]" aria-hidden />
      <div className="min-w-0">
        {record ? (
          <PlaceWords record={record} onMove={() => setPlacing(true)} />
        ) : (
          <button type="button" className="underline underline-offset-2 min-h-[24px] text-left" onClick={() => setPlacing(true)} data-testid="place-this-study">
            Place this study on the map
          </button>
        )}
        {asked.length > 0 && (
          <details data-testid="study-questions">
            <summary className="cursor-pointer min-h-[24px]">{plural(asked.length, 'question')} from the map</summary>
            <ul className="space-y-1.5 pt-1">
              {asked.map((q) => (
                <li key={q.id}>
                  <a href={q.address} className="underline underline-offset-2">
                    {q.words}
                  </a>
                  <span className="block text-ink-soft">{q.about}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {placing && <StartStudy place={{ name: '' }} project={{ id: project, name }} moves={record ?? undefined} onMade={() => {}} onClose={() => setPlacing(false)} />}
    </div>
  );
}
