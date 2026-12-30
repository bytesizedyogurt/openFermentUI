// geneOS's Strains view: a card for each strain in the project's strain catalogue (lib/catalogues.ts), named as its
// entry names it, with how many papers, verified records and scenarios the project holds for it.
import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, FlaskConical, ShieldCheck } from 'lucide-react';
import type { Strain } from '@/lib/catalogues';
import { namesStrain, strainNames } from '@/lib/geneos';
import type { ExtractionRecord } from '@/lib/review';
import { useStore } from '@/store';
import { ProvDot, ProvenanceLegend, Tick, type ProvKind } from '@/components/Provenance';
import {
  Bar,
  Callout,
  Card,
  EmptyState,
  LinkButton,
  cx,
} from '@/components/ui';

/** What the project holds for one strain. */
interface Held {
  strain: Strain;
  papers: number;
  records: number;
  verified: number;
  gold: number;
  unverified: number;
  scenarios: number;
  prov: ProvKind;
}

/**
 * A record counts for a strain when its organism tag names it: anchoring resolves the wording a paper uses to a
 * strain's id by the name and the other names its entry keeps (validate.strain_id on the service).
 */
function recordsFor(records: ExtractionRecord[], strainId: string): ExtractionRecord[] {
  return records.filter((r) => r.organism === strainId);
}

const COUNT_LABEL = {
  papers: 'Papers',
  verified: 'Verified records',
  scenarios: 'Scenarios',
} as const;

function HeldCount({
  label,
  n,
  max,
  title,
}: {
  label: string;
  n: number;
  max: number;
  title: string;
}) {
  return (
    <div title={title}>
      <div className={cx('font-num text-section-title leading-none', n === 0 && 'text-ink-soft')}>
        {n}
      </div>
      <div className="text-caption text-ink-soft mt-0.5 leading-tight">{label}</div>
      <div className="mt-1">
        <Bar
          value={n}
          max={Math.max(1, max)}
          className={n === 0 ? 'bg-ink-soft/30' : undefined}
        />
      </div>
    </div>
  );
}

function StrainCard({ c, maxes }: { c: Held; maxes: Record<string, number> }) {
  const s = c.strain;
  const aliases = s.aliases ?? [];

  return (
    <Card className="p-4 flex flex-col gap-3" data-testid="strain-card" data-strain={s.id}>
      <div>
        {s.species ? (
          <>
            <h2 className="font-serif text-section-title font-semibold italic leading-snug">{s.species}</h2>
            <div className="font-num text-body mt-0.5">{s.name}</div>
          </>
        ) : (
          <h2 className="font-serif text-section-title font-semibold leading-snug">{s.name}</h2>
        )}

        {aliases.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Other names">
            {aliases.map((a) => (
              <span key={a} className="chip text-ink-soft" title="Another name papers give this strain">
                {a}
              </span>
            ))}
          </div>
        )}

        {s.note && <p className="mt-2 text-body text-ink-soft line-clamp-3">{s.note}</p>}
      </div>

      <Tick
        p={c.prov}
        className="mt-auto pt-1"
        title={
          c.prov === 'gold'
            ? 'This strain has records in the reference set'
            : c.prov === 'verified'
              ? 'This strain has reviewer-verified records'
              : 'No records for this strain have been reviewed'
        }
      >
        <div className="text-caption uppercase tracking-wide text-ink-soft mb-1.5">
          In this project
        </div>
        <div className="grid grid-cols-3 gap-3">
          <HeldCount
            label={COUNT_LABEL.papers}
            n={c.papers}
            max={maxes.papers}
            title="Papers with a record for this strain"
          />
          <HeldCount
            label={COUNT_LABEL.verified}
            n={c.verified}
            max={maxes.verified}
            title="Extraction records for this strain that a reviewer has verified"
          />
          <HeldCount
            label={COUNT_LABEL.scenarios}
            n={c.scenarios}
            max={maxes.scenarios}
            title="Scenarios that mention this strain in their name, description or product"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-soft">
          <span>
            <span className="font-num text-ink">{c.records}</span> records
          </span>
          {c.gold > 0 && (
            <span className="inline-flex items-center gap-1">
              <ProvDot p="gold" />
              <span className="font-num text-ink">{c.gold}</span> in the reference set
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <ProvDot p="unverified" />
            <span className="font-num text-ink">{c.unverified}</span> unverified
          </span>
        </div>

        {c.verified === 0 && (
          <div className="mt-1.5 text-caption text-signal-warn">
            {c.records === 0
              ? 'No records in this project name this strain.'
              : 'No verified records. All values for this strain are unreviewed.'}
          </div>
        )}
      </Tick>

      <div className="pt-1 border-t border-line">
        <LinkButton to={`/geneos/hosts/${s.id}`} variant="primary">
          Open <ArrowRight size={14} />
        </LinkButton>
      </div>
    </Card>
  );
}

// ── screen ─────────────────────────────────────────────────────────────

type SortKey = 'records' | 'name';

export default function Organisms() {
  const strains = useStore((s) => s.strains);
  const read = useStore((s) => s.cataloguesRead);
  const problem = useStore((s) => s.cataloguesProblem);
  const papers = useStore((s) => s.papers);
  const records = useStore((s) => s.records);
  const scenarios = useStore((s) => s.scenarios);

  const [sort, setSort] = useState<SortKey>('records');

  const held = useMemo<Held[]>(() => {
    return strains.map((strain) => {
      const recs = recordsFor(records, strain.id);
      const live = recs.filter((r) => r.status !== 'rejected');
      const gold = live.filter((r) => !!r.gold).length;
      const verified = live.filter((r) => r.status === 'verified').length;
      const unverified = live.filter((r) => r.status === 'unverified').length;
      // The papers the strain's records were read from.
      const paperCount = new Set(recs.map((r) => r.paperId)).size;
      const scenarioCount = scenarios.filter((sc) => namesStrain(sc, strainNames(strain))).length;
      const prov: ProvKind = gold > 0 ? 'gold' : verified > 0 ? 'verified' : 'unverified';
      return {
        strain,
        papers: paperCount,
        records: recs.length,
        verified,
        gold,
        unverified,
        scenarios: scenarioCount,
        prov,
      };
    });
  }, [strains, records, scenarios]);

  const maxes = useMemo(
    () => ({
      papers: Math.max(1, ...held.map((c) => c.papers)),
      verified: Math.max(1, ...held.map((c) => c.verified)),
      scenarios: Math.max(1, ...held.map((c) => c.scenarios)),
    }),
    [held],
  );

  const ordered = useMemo(() => {
    const list = [...held];
    if (sort === 'name') {
      list.sort(
        (a, b) =>
          (a.strain.species ?? '').localeCompare(b.strain.species ?? '') ||
          a.strain.name.localeCompare(b.strain.name),
      );
    } else {
      list.sort(
        (a, b) =>
          b.verified - a.verified ||
          b.records - a.records ||
          a.strain.name.localeCompare(b.strain.name),
      );
    }
    return list;
  }, [held, sort]);

  const totals = useMemo(
    () => ({
      records: held.reduce((n, c) => n + c.records, 0),
      verified: held.reduce((n, c) => n + c.verified, 0),
      gold: held.reduce((n, c) => n + c.gold, 0),
    }),
    [held],
  );

  if (strains.length === 0) {
    return (
      <>
        {problem && (
          <div className="mb-4">
            <Callout kind="warn" title="Strains could not be loaded">
              <span data-testid="hosts-problem">{problem}</span>
            </Callout>
          </div>
        )}
        {!read && !problem ? (
          <p className="text-body text-ink-soft" data-testid="hosts-reading">
            Loading strains…
          </p>
        ) : (
          <Card>
            <EmptyState
              icon={<FlaskConical size={22} />}
              title="No strains yet"
              body="A strain's card counts its papers, records and scenarios in this project."
              action={<LinkButton to="/catalogues">Add a strain in Catalogues</LinkButton>}
            />
          </Card>
        )}
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-4 text-caption text-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <BookOpen size={13} />
          <span className="font-num text-ink">{papers.length}</span> papers in the project
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck size={13} />
          <span className="font-num text-accent">{totals.verified}</span> verified records
          <span className="text-ink-soft">of</span>
          <span className="font-num text-ink">{totals.records}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ProvDot p="gold" />
          <span className="font-num text-gold">{totals.gold}</span> in the reference set
        </span>
        <div className="ml-auto flex items-center gap-2">
        {strains.length > 1 && (
        <div className="flex rounded-input border border-line overflow-hidden" role="group" aria-label="Card order">
          {(
            [
              ['records', 'By records', 'Sort by verified records, then by all records'],
              ['name', 'By name', 'Alphabetical by species, then by name'],
            ] as const
          ).map(([key, label, title]) => (
            <button
              key={key}
              onClick={() => setSort(key)}
              aria-pressed={sort === key}
              title={title}
              className={cx(
                'px-2.5 py-[5px] text-[12px]',
                sort === key ? 'bg-accent-wash text-ink font-medium' : 'text-ink-soft hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        )}
        <LinkButton to="/catalogues">Edit strains in Catalogues</LinkButton>
        </div>
      </div>

      {problem && (
        <div className="mb-4">
          <Callout kind="warn" title="Strains could not be updated">
            {problem} The cards show the last loaded data.
          </Callout>
        </div>
      )}

      {totals.records > 0 && (
        <div className="mb-4">
          <ProvenanceLegend />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {ordered.map((c) => (
          <StrainCard key={c.strain.id} c={c} maxes={maxes} />
        ))}
      </div>

      <p className="mt-4 text-caption text-ink-soft">
        A scenario counts when its name, description or product contains one of the strain&rsquo;s names. Bars are
        relative to the strain with the highest count.
      </p>
    </>
  );
}
