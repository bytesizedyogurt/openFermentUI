// What is alongside the map: the place chosen, a person's own place, or the choice of a second plant to compare.
import { X } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { hasChain, type Book } from '../chain';
import type { ViewId } from '../chain/types';
import type { MapPoint } from '../contract';
import { OPERATOR, SITES, familyWord, howExact, marks, operatorWords, type ReferenceSite } from '../sites';
import { documentsOf } from '../chain/asof';
import { AsOf, AsOfDay } from './AsOf';
import { CardLines } from './Chain';
import { useDay } from './day';
import { Sourced } from './Evidence';
import type { LinkedStudy, OwnPlace } from './props';
import { SiteRow } from './SiteList';
import { at } from './words';

export function Panel({ box, label, over, title, under, top, onClose, closes, children, foot, testid }: { box?: Ref<HTMLElement>; label: string; over?: ReactNode; title: string; under?: ReactNode; top?: ReactNode; onClose: () => void; closes: string; children: ReactNode; foot?: ReactNode; testid: string }) {
  return (
    <section ref={box} className="at-beside at-panel of-float" aria-label={label} data-testid={testid}>
      <header className="flex items-start gap-2 pl-4 pr-1.5 pt-2.5 pb-2">
        <div className="flex-1 min-w-0">
          {over && <div className="text-[12px] leading-[18px] text-ink-soft">{over}</div>}
          <h2 tabIndex={-1} className="text-[17px] leading-[23px] font-semibold outline-none" data-heading>
            {title}
          </h2>
          {under && <div className="text-[13.5px] leading-[19px] text-ink-soft">{under}</div>}
        </div>
        <button type="button" className="of-tool -mt-1" onClick={onClose} aria-label={closes}>
          <X size={17} aria-hidden />
        </button>
      </header>
      {top}
      <div className="overflow-y-auto min-h-0 px-1.5 pb-2">{children}</div>
      {foot && <footer className="border-t border-line px-4 py-3">{foot}</footer>}
    </section>
  );
}

export function SitePanel({ site, book, onView, studies, open, onOpen, onClose, onProcess, box }: { site: ReferenceSite; book: Book | null | false; onView: (view: ViewId) => void; studies: LinkedStudy[]; open: string | null; onOpen: (fact: string | null) => void; onClose: () => void; onProcess: () => void; box?: Ref<HTMLElement> }) {
  const day = useDay((s) => s.day);
  const row = (fact: string, label: string, words: ReactNode) => (
    <Sourced site={site} fact={fact} label={label} open={open === fact} onToggle={() => onOpen(open === fact ? null : fact)} says>
      {words}
    </Sourced>
  );
  return (
    <Panel
      box={box}
      testid="site-panel"
      label={site.name}
      over="Plant"
      title={site.name}
      under={site.place}
      onClose={onClose}
      closes={`Close ${site.name}`}
      foot={
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="btn of-lime at-act" onClick={onProcess} data-testid="open-process">
            See the process
          </button>
          <a className="btn at-act" href={at.case(site.id)} data-testid="view-evidence">
            View evidence
          </a>
          <a className="btn at-act col-span-2" href={at.compare(site.id)} data-testid="compare-sites">
            Compare with another plant
          </a>
        </div>
      }
    >
      <div className="px-2.5">
        <AsOf documents={() => documentsOf(site, book || null)} />
      </div>
      {book ? (
        <CardLines book={book} onView={onView} />
      ) : hasChain(site.id) && book === null ? (
        <div className="ch-card-waits" aria-busy="true" />
      ) : (
        <>
          {row('feedstock', 'Feedstock', site.feedstockShort)}
          {(['in', 'out'] as const).map((way) => {
            const mine = site.reach.filter((r) => r.way === way);
            const key = `reach-${way}`;
            return (
              mine.length > 0 && (
                <Sourced key={way} site={site} fact={[...new Set(mine.map((r) => r.fact))]} label={way === 'in' ? 'From' : 'To'} open={open === key} onToggle={() => onOpen(open === key ? null : key)} says>
                  {mine.map((r) => (
                    <span key={r.id} className="block">
                      {r.short}
                      {r.past ? `, ${r.past}` : ''}
                    </span>
                  ))}
                </Sourced>
              )
            );
          })}
          {row('route', 'Process', familyWord(site.family))}
        </>
      )}
      {/* The summary was written on all the documents of today. */}
      {!day && <p className="px-2.5 py-2 text-[13.5px] leading-[20px]">{site.summary}</p>}
      {row(
        'position',
        'Map location',
        <>
          {howExact(site)}
          <span className="block text-[12px] leading-[17px] text-ink-soft">{marks(site)}</span>
          {site.position.review !== 'read in the document' && <span className="block text-[12px] leading-[17px] text-signal-warn">Its source document could not be opened</span>}
        </>,
      )}
      {/* A name learnt from a later document waits with the rest of it. */}
      <div className="ch-held-row">
        <AsOfDay all={[site.operator]} of={(o) => ({ since: o.asOf, undated: !o.asOf })} what="operator’s name">
          {() => row(OPERATOR, 'Operator', operatorWords(site))}
        </AsOfDay>
      </div>
      {studies.length > 0 && (
        <div className="px-2.5 pt-2.5 text-[13.5px] leading-[19px]">
          <YourProjects of={studies} />
        </div>
      )}
    </Panel>
  );
}

/** The projects that name a plant as their place. */
export function YourProjects({ of }: { of: LinkedStudy[] }) {
  return (
    <div data-testid="site-studies">
      <h3 className="font-semibold">Your projects at this plant</h3>
      <ul>
        {of.map((s) => (
          <li key={s.id} className="flex items-center gap-2 min-h-11">
            <span className="flex-1 min-w-0 truncate" title={s.name}>
              {s.name}
            </span>
            <a className="btn btn-sm at-act" href={s.href} aria-label={`Open ${s.name}`}>
              Open
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A person's own place, from inside a project. */
export function OwnPanel({ point, project, onClose, box }: { point: MapPoint; project: OwnPlace; onClose: () => void; box?: Ref<HTMLElement> }) {
  return (
    <Panel
      box={box}
      testid="own-panel"
      label={point.name}
      over="Project"
      title={point.name}
      onClose={onClose}
      closes={`Close ${point.name}`}
    >
      <div className="px-2.5 pb-2 text-[13.5px] leading-[20px]">
        {project.note ?? (point.precision === 'assumed' ? 'Location chosen by a person. It is an assumption. Nothing was measured here.' : 'The location saved with this project. Nothing was measured here.')}
      </div>
    </Panel>
  );
}

/** Choosing the second plant of a comparison, here or on the map. */
export function ChooseSecond({ first, second, onPick, onLook, onClose, box }: { first: ReferenceSite; second: string | null; onPick: (id: string) => void; onLook: (id: string | null) => void; onClose: () => void; box?: Ref<HTMLElement> }) {
  return (
    <Panel box={box} testid="choose-second" label="Choose a second plant" over={`Compare ${first.name} with`} title="Choose a second plant" under="Select from this list or on the map." onClose={onClose} closes="Stop comparing">
      <ul className="divide-y divide-line">
        {SITES.filter((s) => s.id !== first.id).map((s) => (
          <SiteRow key={s.id} site={s} on={s.id === second} onPick={() => onPick(s.id)} onLook={(looking) => onLook(looking ? s.id : null)} />
        ))}
      </ul>
    </Panel>
  );
}

