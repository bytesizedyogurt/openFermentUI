// The project's papers, with filters. Every row is a document added in Intake.
import { useMemo } from 'react';
import { Download } from 'lucide-react';
import type { Paper } from '@/lib/review';
import { useStore } from '@/store';
import { href, navigate } from '@/router';
import { DataTable, type Column, type FacetDef } from '@/components/DataTable';
import { ProvenanceLegend, Tick, type ProvKind } from '@/components/Provenance';
import {
  Button,
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
} from '@/components/ui';
import { exportCSV } from '@/lib/csv';
import { OwnerTabs } from '@/components/OwnerTabs';
import { BIOREPO_TABS } from '@/data/tabs';
import { SubsystemShelf } from '@/components/ReferenceView';

const GOLD_FACET_LABEL: Record<string, string> = {
  yes: 'Has gold records',
  no: 'No gold records',
};

interface LibRow {
  paper: Paper;
  extractions: number;
  goldCount: number;
  verifiedCount: number;
  prov: ProvKind;
}

function authorLabel(authors: string[]): string {
  if (authors.length === 0) return '—';
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]}, ${authors[1]}`;
  return `${authors[0]}, ${authors[1]} et al.`;
}

export default function BioRepo() {
  const papers = useStore((s) => s.papers);
  const records = useStore((s) => s.records);
  const density = useStore((s) => s.ui.density);

  const allRows = useMemo<LibRow[]>(() => {
    const byPaper = new Map<string, { total: number; gold: number; verified: number }>();
    for (const r of records) {
      const agg = byPaper.get(r.paperId) ?? { total: 0, gold: 0, verified: 0 };
      agg.total += 1;
      if (r.gold) agg.gold += 1;
      if (r.status === 'verified') agg.verified += 1;
      byPaper.set(r.paperId, agg);
    }
    return papers.map((paper) => {
        const agg = byPaper.get(paper.id) ?? { total: 0, gold: 0, verified: 0 };
        return {
          paper,
          extractions: agg.total,
          goldCount: agg.gold,
          verifiedCount: agg.verified,
          prov: agg.gold > 0 ? 'gold' : agg.verified > 0 ? 'verified' : 'unverified',
        };
      });
  }, [papers, records]);

  const exportSelected = (selected: LibRow[]) => {
    exportCSV(
      'openferment-library-selection.csv',
      [
        'Paper ID',
        'Title',
        'Authors',
        'Year',
        'Journal',
        'Extractions',
        'Gold records',
      ],
      selected.map((r) => [
        r.paper.id,
        r.paper.title,
        r.paper.authors.join('; '),
        r.paper.year,
        r.paper.journal ?? '',
        r.extractions,
        r.goldCount,
      ]),
    );
  };

  // ── columns ──────────────────────────────────────────────────────────
  const columns: Column<LibRow>[] = [
    {
      key: 'id',
      header: 'ID',
      width: '88px',
      priority: 1,
      render: (r) => (
        <Tick p={r.prov} className="inline-block whitespace-nowrap">
          <a
            href={href(`/biorepo/paper/${r.paper.id}`)}
            className="font-num text-accent hover:underline"
            title={r.paper.id}
            onClick={(e) => e.stopPropagation()}
          >
            {r.paper.id.slice(0, 8)}
          </a>
        </Tick>
      ),
      value: (r) => r.paper.id,
    },
    {
      key: 'title',
      header: 'Title',
      priority: 1,
      render: (r) => (
        <a
          href={href(`/biorepo/paper/${r.paper.id}`)}
          className="font-serif hover:text-accent hover:underline block truncate"
          style={{ maxWidth: 340 }}
          title={r.paper.title}
          onClick={(e) => e.stopPropagation()}
        >
          {r.paper.title}
        </a>
      ),
      value: (r) => r.paper.title,
    },
    {
      key: 'authors',
      header: 'Authors',
      width: '124px',
      priority: 2,
      render: (r) => (
        <span
          className="text-ink-soft block truncate"
          style={{ maxWidth: 116 }}
          title={r.paper.authors.join('; ')}
        >
          {authorLabel(r.paper.authors)}
        </span>
      ),
      value: (r) => r.paper.authors.join('; '),
    },
    {
      key: 'year',
      header: 'Year',
      width: '56px',
      numeric: true,
      priority: 2,
      render: (r) => <span className="font-num">{r.paper.year ?? '—'}</span>,
      value: (r) => r.paper.year ?? '',
    },
    {
      key: 'extractions',
      header: 'Extractions',
      width: '82px',
      numeric: true,
      priority: 2,
      render: (r) =>
        r.extractions === 0 ? (
          <span className="font-num text-ink-soft">0</span>
        ) : (
          <a
            href={href(`/intake?paper=${r.paper.id}`)}
            className="font-num text-accent hover:underline"
            title={`Extracted values from ${r.paper.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            {r.extractions}
            {r.goldCount > 0 && <span className="text-gold"> ★{r.goldCount}</span>}
          </a>
        ),
      value: (r) => r.extractions,
    },
  ];

  const facets: FacetDef<LibRow>[] = [
    { key: 'year', label: 'Year', order: 'value-desc', valuesOf: (r) => (r.paper.year === null ? [] : [String(r.paper.year)]) },
    {
      key: 'gold',
      label: 'Reference set',
      valuesOf: (r) => [r.goldCount > 0 ? 'yes' : 'no'],
      labelOf: (v) => GOLD_FACET_LABEL[v] ?? v,
    },
  ];

  // ── header actions ───────────────────────────────────────────────────
  const headerActions = (
    <>
      <LinkButton to="/intake/ingest" variant="primary" size="sm">
        Add documents
      </LinkButton>
    </>
  );

  const header = (
    <>
    <PageHeader
      eyebrow="BioRepo"
      title="Papers"
      subtitle={
        <>
          Papers imported through Intake: <span className="font-num">{allRows.length}</span> paper{allRows.length === 1 ? '' : 's'} with{' '}
          <span className="font-num">{records.length}</span> extraction record{records.length === 1 ? '' : 's'}. Filters combine with AND
          across groups and OR inside a group.
        </>
      }
      actions={headerActions}
    />
    <OwnerTabs tabs={BIOREPO_TABS} />
    </>
  );

  if (allRows.length === 0) {
    return (
      <>
        {header}
        <Card>
          <EmptyState
            title="No papers in the corpus yet"
            body="Import papers in Intake. They appear here with the values extracted from them."
            action={<LinkButton to="/intake/ingest">Add documents</LinkButton>}
          />
        </Card>
      </>
    );
  }

  return (
    <>
      {header}

      <div className="mb-2">
        <ProvenanceLegend />
      </div>

      <DataTable<LibRow>
        rows={allRows}
        columns={columns}
        rowKey={(r) => r.paper.id}
        tickOf={(r) => r.prov}
        dense={density === 'dense'}
        onOpen={(r) => navigate(`/biorepo/paper/${r.paper.id}`)}
        facets={facets}
        searchOf={(r) =>
          `${r.paper.id} ${r.paper.title} ${r.paper.authors.join(' ')}`
        }
        exportName="openferment-library"
        exportNote="CSV exports include a header that explains each provenance level."
        emptyTitle="No papers match"
        emptyBody="No records match these filters."
        bulkActions={(selected) => (
          <>
            <Button size="sm" onClick={() => exportSelected(selected)}>
              <Download size={13} /> Export metadata
            </Button>
          </>
        )}
      />

      <SubsystemShelf owner="BioRepo" />
    </>
  );
}
