// Extracted values: every value taken from the project's documents, with filters, a unit switch and an export that
// carries each row's provenance. The record fields the values belong to are listed under the table.
import { useCallback, useMemo, useState } from 'react';
import { ClipboardCheck, Download, Table2 } from 'lucide-react';
import { publishedOf, type ExtractionRecord } from '@/lib/review';
import { ONTOLOGY, fieldName, type ParameterDef } from '@/data/ontology';
import { useStore, provenanceOf } from '@/store';
import { href, navigate, useRoute } from '@/router';
import { unitFamily } from '@/engine/units';
import { DataTable, type Column, type FacetDef } from '@/components/DataTable';
import { CitationChip } from '@/components/Chip';
import { Unread, useUnread } from '@/components/NoProject';
import { idTail, shortTitle } from '@/lib/cite';
import { ProvenanceLegend, type ProvKind } from '@/components/Provenance';
import { Quantity } from '@/components/QuantityField';
import {
  Bar,
  Button,
  Card,
  EmptyState,
  LinkButton,
  PageHeader,
  cx,
} from '@/components/ui';
import { exportCSV } from '@/lib/csv';
import { OwnerTabs } from '@/components/OwnerTabs';
import { INTAKE_TABS } from '@/data/tabs';

// ── row model ──────────────────────────────────────────────────────────

interface ExRow {
  rec: ExtractionRecord;
  /** What the paper published, which a correction leaves as it is (`publishedOf`). */
  published: ReturnType<typeof publishedOf>;
  prov: ProvKind;
  family: string;
  band: string;
  updated: string;
}

function bandOf(confidence: number): string {
  if (confidence < 0.7) return '<0.7';
  if (confidence <= 0.85) return '0.7–0.85';
  return '>0.85';
}

const FAMILY_LABEL: Record<string, string> = {
  rate: 'Rate (h⁻¹)',
  time: 'Time (h)',
  massConc: 'Mass concentration (g L⁻¹)',
  mass: 'Mass (g)',
  volume: 'Volume (L)',
  percent: 'Percent (%)',
  yield: 'Yield (g g⁻¹)',
  volProd: 'Volumetric productivity',
  specProd: 'Specific productivity',
  odDcw: 'OD→DCW factor',
  temp: 'Temperature (°C)',
  light: 'Photon flux',
  ph: 'Dimensionless (pH)',
  molar: 'Molar (mol L⁻¹)',
  vvm: 'Gas flow (vvm)',
  rpm: 'Agitation (rpm)',
  length: 'Length (m)',
  costUSDVolume: 'Price per volume (USD gal⁻¹)',
  fold: 'Fold change (×)',
  unrecognised: 'Unrecognised unit',
};

const STATUS_FACET_LABEL: Record<string, string> = {
  unverified: 'Unverified',
  verified: 'Verified',
  rejected: 'Rejected',
  gold: 'In reference set',
};

function provOf(r: ExtractionRecord): ProvKind {
  return r.status === 'rejected' ? 'rejected' : provenanceOf(r);
}

function lastAudit(r: ExtractionRecord): string {
  const a = r.audit[r.audit.length - 1];
  return a ? a.at : '—';
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function StatusCell({ r }: { r: ExtractionRecord }) {
  if (r.status === 'rejected') {
    return (
      <span
        className="chip text-signal-error border-signal-error/40"
        title={r.rejectReason ? `Rejected — ${r.rejectReason}` : 'Rejected during review'}
      >
        Rejected
      </span>
    );
  }
  if (r.gold) {
    return (
      <span className="chip text-gold border-gold/45" title="Gold: a reviewer entered this value from the source text">
        Gold
      </span>
    );
  }
  if (r.status === 'verified') {
    return (
      <span className="chip text-accent border-accent/40" title="Verified by a reviewer">
        Verified
      </span>
    );
  }
  return (
    <span className="chip text-ink-soft" title="Extracted but not yet reviewed">
      Unverified
    </span>
  );
}

// ── record fields ──────────────────────────────────────────────────────

const FIELD_COLUMNS: Column<ParameterDef>[] = [
  { key: 'name', header: 'Field', width: '26%', render: (d) => d.name, value: (d) => d.name },
  {
    key: 'id',
    header: 'Field id',
    width: '22%',
    render: (d) => <span className="font-num text-ink-soft">{d.id}</span>,
    value: (d) => d.id,
  },
  {
    key: 'unit',
    header: 'Canonical unit',
    render: (d) => <span className="font-num">{d.canonicalUnit || <span className="text-ink-soft">dimensionless</span>}</span>,
    value: (d) => d.canonicalUnit,
  },
  {
    key: 'definition',
    header: 'Definition',
    render: (d) => <span className="text-ink-soft">{d.definition}</span>,
    value: (d) => d.definition,
  },
];

/** The fields a value can belong to, each with its unit and definition. */
function Fields() {
  return (
    <details className="mt-6" data-testid="record-fields">
      <summary className="cursor-pointer font-serif text-section-title font-semibold">
        Fields <span className="font-num text-ink-soft">{ONTOLOGY.length}</span>
      </summary>
      <div className="mt-3">
        {/* The definitions and units are written by hand in core/openferment_core/schema/fields.yaml. */}
        <DataTable<ParameterDef>
          rows={ONTOLOGY}
          columns={FIELD_COLUMNS}
          rowKey={(d) => d.id}
          searchOf={(d) => `${d.name} ${d.id} ${d.canonicalUnit} ${d.definition}`}
          exportName="openferment-record-fields"
          maxHeight="520px"
          emptyTitle="No fields match"
          emptyBody="Clear or change the filter to see fields."
        />
      </div>
    </details>
  );
}

// ── screen ─────────────────────────────────────────────────────────────

export default function Intake() {
  const unread = useUnread();
  const route = useRoute();
  const paperParam = route.query.get('paper');

  const records = useStore((s) => s.records);
  const papers = useStore((s) => s.papers);
  const unitMode = useStore((s) => s.ui.unitMode);
  const density = useStore((s) => s.ui.density);
  const setUI = useStore((s) => s.setUI);
  const startReview = useStore((s) => s.startReview);
  const toast = useStore((s) => s.toast);

  // null until the table reports its first facet/search result, so the header
  // never briefly claims "0 in view" before the table has had a chance to say.
  const [filteredRows, setFilteredRows] = useState<ExRow[] | null>(null);

  const scopedPaper = paperParam ? papers.find((p) => p.id === paperParam) : undefined;

  // The table, its facets, its counts and the review session it starts hold every record; a `?paper=` link
  // names a paper and has its records only.
  const allRows = useMemo<ExRow[]>(
    () =>
      records
        .filter((rec) => !paperParam || rec.paperId === paperParam)
        .map((rec) => ({
        rec,
        published: publishedOf(rec),
        prov: provOf(rec),
        family: unitFamily(rec.unit) ?? 'unrecognised',
        band: bandOf(rec.confidence),
        updated: lastAudit(rec),
      })),
    [records, paperParam],
  );

  // ?paper=SP-004 narrows the whole table before the facets ever see it.
  const rows = useMemo(
    () => (paperParam ? allRows.filter((r) => r.rec.paperId === paperParam) : allRows),
    [allRows, paperParam],
  );

  // Identity-stable so DataTable's effect never drives a render loop.
  const handleFiltered = useCallback((next: ExRow[]) => {
    setFilteredRows((prev) =>
      prev !== null && prev.length === next.length && prev.every((r, i) => r.rec === next[i].rec)
        ? prev
        : next,
    );
  }, []);

  const inView = filteredRows ?? rows;
  const filteredUnverified = inView.filter((r) => r.rec.status === 'unverified');

  // ── header actions ───────────────────────────────────────────────────

  const startSession = () => {
    const ids = filteredUnverified.map((r) => r.rec.id);
    if (ids.length === 0) return;
    startReview(ids);
    navigate('/guild');
  };

  const exportBoth = () => {
    const source = inView;
    if (source.length === 0) {
      toast({ text: 'No rows to export. Change the filters', kind: 'warn' });
      return;
    }
    exportCSV(
      paperParam ? `openferment-extractions-${paperParam}.csv` : 'openferment-extractions.csv',
      [
        'Record ID',
        'Paper ID',
        'Paper title',
        'Field ID',
        'Field',
        'Organism',
        'Component tag',
        'Value (as published)',
        'Unit (as published)',
        'Value (SI)',
        'Unit (SI)',
        'Corrected value',
        'Corrected unit',
        'Unit family',
        'Confidence',
        'Confidence band',
        'Status',
        'Provenance',
        'Gold value',
        'Gold unit',
        'Reviewer',
        'Reject reason',
        'Extractor run',
        'Quote',
        'Section ID',
        'Last updated',
      ],
      source.map(({ rec, prov, family, band, updated, published }) => [
        rec.id,
        rec.paperId,
        papers.find((p) => p.id === rec.paperId)?.title ?? '',
        rec.field,
        fieldName(rec.field),
        rec.organism ?? '',
        rec.componentTag ?? '',
        published.value,
        published.unit,
        published.si.value,
        published.si.unit,
        rec.corrected?.value ?? '',
        rec.corrected?.unit ?? '',
        FAMILY_LABEL[family] ?? family,
        rec.confidence,
        band,
        rec.status,
        prov,
        rec.gold?.value ?? '',
        rec.gold?.unit ?? '',
        rec.reviewer ?? '',
        rec.rejectReason ?? '',
        rec.extractorRun,
        rec.quote,
        rec.sectionId,
        updated,
      ]),
    );
  };

  // ── columns ──────────────────────────────────────────────────────────

  const si = unitMode === 'si';

  const columns: Column<ExRow>[] = [
    {
      key: 'id',
      header: 'Record',
      width: '96px',
      defaultHidden: true,
      render: ({ rec }) => (
        <a
          href={href(`/biorepo/paper/${rec.paperId}?span=${rec.id}`)}
          className="font-num text-accent hover:underline whitespace-nowrap"
          title={rec.id}
          onClick={(e) => e.stopPropagation()}
        >
          {idTail(rec.id)}
        </a>
      ),
      value: ({ rec }) => rec.id,
    },
    {
      key: 'field',
      header: 'Field',
      width: '230px',
      priority: 1,
      render: ({ rec }) => (
        <span className="block truncate" title={fieldName(rec.field)}>
          {fieldName(rec.field)}
        </span>
      ),
      value: ({ rec }) => fieldName(rec.field),
    },
    {
      key: 'value',
      header: si ? 'Value (SI)' : 'Value (as published)',
      width: '110px',
      numeric: true,
      priority: 1,
      // Always converts from the stored pair, never from a displayed string. The paper's value is in the
      // cell, and a reviewer's correction shows beneath it in the same unit mode.
      render: ({ rec, published }) => (
        <span className="inline-flex flex-col items-end">
          <Quantity value={published.value} unit="" si={{ value: published.si.value, unit: '' }} mode={unitMode} />
          {rec.corrected && (
            <span className="text-caption text-accent whitespace-nowrap" data-testid="intake-corrected" title="A reviewer’s correction">
              → <Quantity value={rec.corrected.value} unit={rec.corrected.unit} si={rec.si} mode={unitMode} />
            </span>
          )}
        </span>
      ),
      value: ({ published }) => (si ? published.si.value : published.value),
    },
    {
      key: 'unit',
      header: 'Unit',
      width: '116px',
      priority: 1,
      render: ({ published }) => (
        <span className="font-num text-ink-soft whitespace-nowrap">{(si ? published.si.unit : published.unit) || '—'}</span>
      ),
      value: ({ published }) => (si ? published.si.unit : published.unit) || '—',
    },
    {
      key: 'paper',
      header: 'Source',
      width: '132px',
      priority: 1,
      render: ({ rec }) => (
        <span className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <CitationChip paperId={rec.paperId} />
        </span>
      ),
      value: ({ rec }) => rec.paperId,
    },
    {
      key: 'span',
      header: 'Quoted span',
      priority: 2,
      render: ({ rec }) => (
        <a
          href={href(`/biorepo/paper/${rec.paperId}?span=${rec.id}`)}
          className="font-serif italic text-ink-soft hover:text-accent hover:underline block truncate"
          title={rec.quote}
          onClick={(e) => e.stopPropagation()}
        >
          “{truncate(rec.quote, 96)}”
        </a>
      ),
      value: ({ rec }) => rec.quote,
    },
    {
      key: 'organism',
      header: 'Organism',
      width: '150px',
      priority: 3,
      defaultHidden: true,
      render: ({ rec }) =>
        rec.organism ? (
          <span className="italic truncate block">{rec.organism}</span>
        ) : (
          <span className="text-ink-soft">—</span>
        ),
      value: ({ rec }) => rec.organism ?? '',
    },
    {
      key: 'confidence',
      header: 'Confidence',
      width: '104px',
      numeric: true,
      priority: 2,
      render: ({ rec }) => (
        <span
          className="inline-flex items-center gap-1.5 justify-end w-full"
          title={`Extractor confidence ${rec.confidence.toFixed(2)}`}
        >
          <span className="w-10 shrink-0">
            <Bar
              value={rec.confidence}
              className={cx(
                rec.confidence < 0.7 && 'bg-signal-warn',
                rec.confidence > 0.85 && 'bg-accent',
              )}
            />
          </span>
          <span className="font-num tabular-nums">{rec.confidence.toFixed(2)}</span>
        </span>
      ),
      value: ({ rec }) => rec.confidence,
    },
    {
      key: 'status',
      header: 'Status',
      width: '104px',
      priority: 1,
      render: ({ rec }) => <StatusCell r={rec} />,
      value: ({ rec }) => (rec.gold ? 'gold' : rec.status),
    },
    {
      key: 'reviewer',
      header: 'Reviewer',
      width: '96px',
      priority: 3,
      render: ({ rec }) =>
        rec.reviewer ? <span className="whitespace-nowrap">{rec.reviewer}</span> : <span className="text-ink-soft">—</span>,
      value: ({ rec }) => rec.reviewer ?? '',
    },
    {
      key: 'updated',
      header: 'Updated',
      width: '124px',
      priority: 3,
      render: ({ updated }) => <span className="font-num text-ink-soft whitespace-nowrap">{updated}</span>,
      value: ({ updated }) => updated,
    },
  ];

  const facets: FacetDef<ExRow>[] = [
    {
      key: 'field',
      label: 'Field',
      valuesOf: ({ rec }) => [rec.field],
      labelOf: (v) => fieldName(v as ExtractionRecord['field']),
    },
    {
      key: 'organism',
      label: 'Organism',
      valuesOf: ({ rec }) => [rec.organism ?? '—unspecified—'],
      labelOf: (v) => (v === '—unspecified—' ? 'Not stated' : v),
    },
    {
      key: 'status',
      label: 'Status',
      // A gold record also matches its own status, so the facet is additive.
      valuesOf: ({ rec }) => (rec.gold ? [rec.status, 'gold'] : [rec.status]),
      labelOf: (v) => STATUS_FACET_LABEL[v] ?? v,
    },
    {
      key: 'paper',
      label: 'Paper',
      valuesOf: ({ rec }) => [rec.paperId],
      labelOf: (v) => shortTitle(papers.find((p) => p.id === v)?.title ?? v, 40),
    },
    { key: 'band', label: 'Confidence', valuesOf: ({ band }) => [band] },
    {
      key: 'family',
      label: 'Unit family',
      valuesOf: ({ family }) => [family],
      labelOf: (v) => FAMILY_LABEL[v] ?? v,
    },
  ];

  // ── toolbar: the shared unit switch + the deep-link scope chip ────────

  const toolbar = (
    <>
      <div
        className="flex items-center gap-1.5"
        role="group"
        aria-label="Unit display for the value and unit columns"
      >
        <span className="text-caption text-ink-soft">Units</span>
        <div className="flex rounded-input border border-line overflow-hidden">
          {(
            [
              ['published', 'As published'],
              ['si', 'SI'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => setUI({ unitMode: mode })}
              aria-pressed={unitMode === mode}
              title={
                mode === 'published'
                  ? 'Show values exactly as the paper reported them'
                  : 'Convert values to SI units. Also applies in the paper reader'
              }
              className={cx(
                'px-2 py-[3px] text-[11px]',
                unitMode === mode
                  ? 'bg-accent-wash text-ink font-medium'
                  : 'text-ink-soft hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {paperParam && (
        <span className="chip chip-active">
          Scoped to <span title={paperParam}>{scopedPaper ? shortTitle(scopedPaper.title, 40) : paperParam}</span>
          <button
            className="text-ink-soft hover:text-ink ml-1"
            onClick={() => navigate('/intake')}
            aria-label="Show every record"
            title="Show every record"
          >
            ×
          </button>
        </span>
      )}
    </>
  );

  // ── states ───────────────────────────────────────────────────────────

  if (rows.length === 0) {
    return (
      <>
        <PageHeader
          eyebrow="Intake"
          title="Extracted values"
          subtitle="Values from the project's documents, with the source text for each."
        />
        <OwnerTabs tabs={INTAKE_TABS} />
        <Card>
          {unread ? (
            <Unread />
          ) : (
            <EmptyState
              icon={<Table2 size={22} />}
              title={paperParam && !scopedPaper ? 'Document not found' : 'No extracted values yet'}
              body={
                paperParam
                  ? scopedPaper
                    ? `Open ${scopedPaper.title} to extract its values.`
                    : 'The document this address names is not in this project.'
                  : 'Add a document and extract its values. They appear here for review.'
              }
              action={
                paperParam ? (
                  <div className="flex gap-2">
                    <Button onClick={() => navigate('/intake')}>Show every record</Button>
                    {scopedPaper && (
                      <LinkButton to={`/biorepo/paper/${scopedPaper.id}`}>Open the paper</LinkButton>
                    )}
                  </div>
                ) : (
                  <LinkButton to="/intake/ingest">Add documents</LinkButton>
                )
              }
            />
          )}
        </Card>
        <Fields />
      </>
    );
  }

  const goldCount = rows.filter((r) => r.rec.gold).length;
  const unverifiedCount = rows.filter((r) => r.rec.status === 'unverified').length;

  return (
    <>
      <PageHeader
        eyebrow="Intake"
        title="Extracted values"
        subtitle="Values from the project's documents, with the source text for each. Review a value before you use it."
        actions={
          <>
            <Button
              variant="primary"
              onClick={startSession}
              disabled={filteredUnverified.length === 0}
              title={
                filteredUnverified.length === 0
                  ? 'No unverified records match these filters'
                  : `Queue the ${filteredUnverified.length} unverified record${
                      filteredUnverified.length === 1 ? '' : 's'
                    } currently in view`
              }
            >
              <ClipboardCheck size={14} /> Start review session
              <span className="font-num">({filteredUnverified.length})</span>
            </Button>
            <Button onClick={exportBoth} title="CSV with both unit forms and the provenance of every row">
              <Download size={14} /> Export CSV
            </Button>
          </>
        }
      />
      <OwnerTabs tabs={INTAKE_TABS} />

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mb-3 text-caption text-ink-soft">
        <span>
          <span className="font-num text-ink">{unverifiedCount}</span> awaiting review
        </span>
        <span>
          <span className="font-num text-gold">{goldCount}</span> in the reference set
        </span>
        <ProvenanceLegend used={rows.map((r) => r.prov)} />
      </div>

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={({ rec }) => rec.id}
        tickOf={({ prov }) => prov}
        facets={facets}
        dense={density === 'dense'}
        toolbar={toolbar}
        onFilteredChange={handleFiltered}
        onOpen={({ rec }) => navigate(`/biorepo/paper/${rec.paperId}?span=${rec.id}`)}
        searchOf={({ rec }) =>
          `${rec.id} ${rec.paperId} ${fieldName(rec.field)} ${rec.field} ${rec.unit} ${
            rec.si.unit
          } ${rec.organism ?? ''} ${rec.componentTag ?? ''} ${rec.quote}`
        }
        emptyTitle="No records match"
        emptyBody="Clear or change a filter to see records."
        exportNote={`Double-click a row (or press Enter) to open the quoted span inside the paper.${
          unitMode === 'si' ? ' SI values are converted from the published value and unit.' : ''
        }`}
      />

      <Fields />
    </>
  );
}
