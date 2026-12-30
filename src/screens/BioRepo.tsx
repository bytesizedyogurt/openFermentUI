// The project's papers, with filters. Every row is a document added in Intake.
import { useMemo } from 'react';
import type { Paper, RecordStatus } from '@/lib/review';
import { useStore } from '@/store';
import { href, navigate } from '@/router';
import { DataTable, type Column, type FacetDef } from '@/components/DataTable';
import { ProvenanceLegend, Tick, type ProvKind } from '@/components/Provenance';
import { Unread, useUnread } from '@/components/NoProject';
import { Card, EmptyState, LinkButton, PageHeader } from '@/components/ui';
import { OwnerTabs } from '@/components/OwnerTabs';
import { BIOREPO_TABS } from '@/data/tabs';

const GOLD_FACET_LABEL: Record<string, string> = {
  yes: 'Has reference values',
  no: 'No reference values',
};

interface LibRow {
  paper: Paper;
  extractions: number;
  goldCount: number;
  /** The strongest mark among the paper's values; null for a paper with none. */
  prov: ProvKind | null;
}

function authorLabel(authors: string[]): string {
  if (authors.length === 0) return '—';
  if (authors.length === 1) return authors[0];
  if (authors.length === 2) return `${authors[0]}, ${authors[1]}`;
  return `${authors[0]}, ${authors[1]} et al.`;
}

export default function BioRepo() {
  const papers = useStore((s) => s.papers);
  const unread = useUnread();
  const records = useStore((s) => s.records);
  const density = useStore((s) => s.ui.density);

  const allRows = useMemo<LibRow[]>(() => {
    const byPaper = new Map<string, { total: number; gold: number; verified: number; rejected: number }>();
    for (const r of records) {
      const agg = byPaper.get(r.paperId) ?? { total: 0, gold: 0, verified: 0, rejected: 0 };
      agg.total += 1;
      if (r.gold) agg.gold += 1;
      if (r.status === 'verified') agg.verified += 1;
      if (r.status === 'rejected') agg.rejected += 1;
      byPaper.set(r.paperId, agg);
    }
    return papers.map((paper) => {
        const agg = byPaper.get(paper.id) ?? { total: 0, gold: 0, verified: 0, rejected: 0 };
        return {
          paper,
          extractions: agg.total,
          goldCount: agg.gold,
          prov: agg.total === 0 ? null : agg.gold > 0 ? 'gold' : agg.verified > 0 ? 'verified' : agg.rejected === agg.total ? 'rejected' : 'unverified',
        };
      });
  }, [papers, records]);

  const countOf = (status: RecordStatus) => records.filter((r) => r.status === status).length;

  // ── columns ──────────────────────────────────────────────────────────
  const columns: Column<LibRow>[] = [
    {
      key: 'id',
      header: 'ID',
      width: '88px',
      defaultHidden: true,
      alwaysExported: true,
      render: (r) => (
        <span className="font-num text-ink-soft" title={r.paper.id}>
          {r.paper.id.slice(0, 8)}
        </span>
      ),
      value: (r) => r.paper.id,
    },
    {
      key: 'title',
      header: 'Title',
      priority: 1,
      render: (r) => {
        const title = (
          <a
            href={href(`/biorepo/paper/${r.paper.id}`)}
            className="font-serif hover:text-accent hover:underline block truncate"
            style={{ maxWidth: 480 }}
            title={r.paper.title}
            onClick={(e) => e.stopPropagation()}
          >
            {r.paper.title}
          </a>
        );
        return r.prov ? <Tick p={r.prov}>{title}</Tick> : <div className="pl-[10px]">{title}</div>;
      },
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
      key: 'journal',
      header: 'Journal',
      defaultHidden: true,
      alwaysExported: true,
      render: (r) => <span className="italic text-ink-soft">{r.paper.journal ?? '—'}</span>,
      value: (r) => r.paper.journal ?? '',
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
    {
      key: 'gold',
      header: 'Gold records',
      numeric: true,
      defaultHidden: true,
      alwaysExported: true,
      render: (r) => r.goldCount,
      value: (r) => r.goldCount,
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

  const header = (
    <>
      <PageHeader
        eyebrow="BioRepo"
        title="Papers"
        subtitle="The project's documents, with the values extracted from each."
        actions={
          <LinkButton to="/intake/ingest" variant="primary" size="sm">
            Add documents
          </LinkButton>
        }
      />
      <OwnerTabs tabs={BIOREPO_TABS} />
    </>
  );

  if (allRows.length === 0) {
    return (
      <>
        {header}
        <Card>
          {unread ? (
            <Unread />
          ) : (
            <EmptyState
              title="No papers yet"
              body="Documents added in Intake appear here with the values extracted from them."
            />
          )}
        </Card>
      </>
    );
  }

  return (
    <>
      {header}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mb-3 text-caption text-ink-soft">
        <span>
          Extracted values: <span className="font-num text-ink">{countOf('verified')}</span> verified,{' '}
          <span className="font-num text-ink">{countOf('unverified')}</span> unverified,{' '}
          <span className="font-num text-ink">{countOf('rejected')}</span> rejected
        </span>
        <ProvenanceLegend used={allRows.flatMap((r) => r.prov ?? [])} />
      </div>

      <DataTable<LibRow>
        rows={allRows}
        columns={columns}
        rowKey={(r) => r.paper.id}
        dense={density === 'dense'}
        onOpen={(r) => navigate(`/biorepo/paper/${r.paper.id}`)}
        facets={facets}
        searchOf={(r) =>
          `${r.paper.id} ${r.paper.title} ${r.paper.authors.join(' ')}`
        }
        exportName="openferment-library"
        emptyTitle="No papers match"
        emptyBody="Clear or change a filter to see papers."
      />
    </>
  );
}
