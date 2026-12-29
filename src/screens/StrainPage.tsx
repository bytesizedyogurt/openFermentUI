// Strain page — the platform's thesis in one screen: every number the corpus holds about one
// organism, normalized to canonical units, summarized honestly, and traceable back to the span it
// came from.
//
// Statistics are derived from the live store, so a record verified in the
// review queue changes the median and turns its dot green without a reload.
//
// Everything the page lists about the strain (papers, records, media, protocols, scenarios) is
// what the store holds for it. The strain is its entry in the project's strain catalogue
// (lib/catalogues.ts): its name, species, chemical set, the other names papers give it, its note
// and who kept it, edited on the Catalogues screen.
import { HostCeilingCard } from './GeneOSModel';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  Download,
  FlaskConical,
  LineChart,
  Microscope,
  Play,
  ScatterChart,
  Table2,
  X,
} from 'lucide-react';
import type { Protocol } from '@/lib/protocols';
import { keptIn } from '@/lib/catalogues';
import { namesStrain, strainNames } from '@/lib/geneos';
import type { ExtractionRecord } from '@/lib/review';
import { stamp as keptAt, type Scenario } from '@/lib/proforma';
import { ONTOLOGY, ONTOLOGY_BY_ID, fieldName, type FieldId, type ParameterDef } from '@/data/ontology';
import {
  useStore,
  provenanceOf,
  aggregateExclusion,
  isAggregatable,
  EXCLUSION_NOTE,
} from '@/store';
import { href, navigate } from '@/router';
import { convert, fmt, asNumber } from '@/engine/units';
import { CitationChip } from '@/components/Chip';
import { DataTable, type Column, type FacetDef } from '@/components/DataTable';
import { ProvDot, ProvenanceLegend, Tick, type ProvKind } from '@/components/Provenance';
import {
  Button,
  Callout,
  Card,
  EmptyState,
  Explain,
  LinkButton,
  PageHeader,
  SectionTitle,
  cx,
} from '@/components/ui';
import { exportCSV } from '@/lib/csv';

// ── model ──────────────────────────────────────────────────────────────

interface SPoint {
  rec: ExtractionRecord;
  prov: ProvKind;
  /** Value converted into the field's canonical unit, or null if incommensurable. */
  canonical: number | null;
}

const STATUS_FACET_LABEL: Record<string, string> = {
  gold: 'In reference set',
  verified: 'Verified',
  unverified: 'Unverified',
  rejected: 'Rejected',
};

interface FieldGroup {
  def: ParameterDef;
  all: SPoint[];
  live: SPoint[]; // not rejected
  rejected: SPoint[];
  usable: PlotPoint[]; // live and convertible
  rejectedUsable: PlotPoint[];
  /** Usable but held out of the statistics — industry estimates and recitations. */
  held: PlotPoint[];
  heldIndustry: number;
  heldSecondary: number;
  unconvertible: number;
  stats: { n: number; median: number; min: number; max: number } | null;
  verified: number;
  gold: number;
  unverified: number;
}

/** Plain-language reason a set of records sits outside the median and range. */
function heldReason(industry: number, secondary: number): string {
  const parts: string[] = [];
  if (industry > 0) parts.push(`${industry} industry estimate${industry === 1 ? '' : 's'}`);
  if (secondary > 0) parts.push(`${secondary} quoting another paper`);
  return parts.join(' and ');
}

function provOf(r: ExtractionRecord): ProvKind {
  return r.status === 'rejected' ? 'rejected' : provenanceOf(r);
}

/** Convert into the ontology's canonical unit; null when the families disagree. */
function toCanonical(rec: ExtractionRecord, canonicalUnit: string): number | null {
  try {
    const n = asNumber(rec.value);
    if (n === null) return null; // categorical record — not plottable
    const v = convert(n, rec.unit, canonicalUnit);
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function summarize(values: number[]) {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { n: s.length, median, min: s[0], max: s[s.length - 1] };
}

/** Aggregate provenance of a set of records — the strongest tier present. */
function aggregateProv(points: SPoint[]): ProvKind {
  if (points.some((p) => p.prov === 'gold')) return 'gold';
  if (points.some((p) => p.prov === 'verified')) return 'verified';
  return 'unverified';
}

function stamp(ms?: number): string {
  const d = ms === undefined ? new Date() : new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function unitLabel(u: string): string {
  return u === '' ? 'dimensionless' : u;
}

// ── strip plot ─────────────────────────────────────────────────────────

const LANE_H = 11;
const MAX_LANES = 5;
const AXIS_H = 14;
const MIN_GAP = 0.019; // fraction of the axis width before two dots collide
const DENSITY_CAP = 200;
const DENSITY_BINS = 60;

/** Greedy lane assignment: first lane whose last point clears the minimum gap. */
function assignLanes(xs: number[]): number[] {
  const lastInLane: number[] = [];
  const out: number[] = [];
  xs.forEach((x, i) => {
    let lane = -1;
    for (let l = 0; l < lastInLane.length; l++) {
      if (x - lastInLane[l] >= MIN_GAP) {
        lane = l;
        break;
      }
    }
    if (lane === -1) {
      if (lastInLane.length < MAX_LANES) {
        lastInLane.push(x);
        lane = lastInLane.length - 1;
      } else {
        lane = i % MAX_LANES;
      }
    }
    lastInLane[lane] = x;
    out.push(lane);
  });
  return out;
}

interface PlotPoint extends SPoint {
  canonical: number;
}

/**
 * A point whose value converts into its field's canonical unit, so it is drawn and counted; one whose unit does not
 * convert is left out of the plot and the statistics and counted as unconvertible, in words alongside them.
 */
const converted = (p: SPoint): p is PlotPoint => p.canonical !== null;

function StripPlot({
  points,
  def,
  medianValue,
}: {
  points: PlotPoint[];
  def: ParameterDef;
  medianValue: number | null;
}) {
  const [focus, setFocus] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const papers = useStore((s) => s.papers);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const sorted = useMemo(() => [...points].sort((a, b) => a.canonical - b.canonical), [points]);
  const lo = sorted.length ? sorted[0].canonical : 0;
  const hi = sorted.length ? sorted[sorted.length - 1].canonical : 0;
  const span = hi - lo;

  // Map a value into 2…98% so edge dots are never clipped by the container.
  const posOf = (v: number) => (span === 0 ? 50 : 2 + ((v - lo) / span) * 96);

  const lanes = useMemo(
    () => (sorted.length > DENSITY_CAP ? [] : assignLanes(sorted.map((p) => (span === 0 ? 0.5 : (p.canonical - lo) / span)))),
    [sorted, lo, span],
  );

  const dense = sorted.length > DENSITY_CAP;
  const laneCount = lanes.length ? Math.max(...lanes) + 1 : 1;
  const plotH = dense ? 56 : laneCount * LANE_H + AXIS_H + 6;

  const idx = Math.min(focus, Math.max(0, sorted.length - 1));
  const active = hover !== null ? hover : idx;
  const activePoint = sorted[active];
  const activePaper = activePoint ? papers.find((p) => p.id === activePoint.rec.paperId) : undefined;
  const activeExclusion = activePoint ? aggregateExclusion(activePoint.rec) : null;

  const move = (delta: number) => {
    if (sorted.length === 0) return;
    const next = Math.max(0, Math.min(sorted.length - 1, idx + delta));
    setFocus(next);
    btnRefs.current[next]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      move(-sorted.length);
    } else if (e.key === 'End') {
      e.preventDefault();
      move(sorted.length);
    }
  };

  // ── density mode: one bar per bin, past the point where dots stop reading ──
  const bins = useMemo(() => {
    if (!dense) return [];
    const out = Array.from({ length: DENSITY_BINS }, () => ({ count: 0, points: [] as PlotPoint[] }));
    for (const p of sorted) {
      const t = span === 0 ? 0 : (p.canonical - lo) / span;
      const b = Math.min(DENSITY_BINS - 1, Math.floor(t * DENSITY_BINS));
      out[b].count += 1;
      out[b].points.push(p);
    }
    return out;
  }, [dense, sorted, lo, span]);
  const binMax = bins.reduce((m, b) => Math.max(m, b.count), 1);

  if (sorted.length === 0) {
    return (
      <div className="text-caption text-ink-soft py-3">
        No values to plot. The units for this field can&rsquo;t be converted to{' '}
        <span className="font-num">{unitLabel(def.canonicalUnit)}</span>.
      </div>
    );
  }

  return (
    <div>
      <div
        className="relative"
        style={{ height: plotH }}
        role="group"
        aria-label={`${def.name} — ${sorted.length} record${sorted.length === 1 ? '' : 's'} plotted from ${fmt(lo)} to ${fmt(hi)} ${unitLabel(def.canonicalUnit)}`}
        onKeyDown={dense ? undefined : onKeyDown}
      >
        {/* axis */}
        <div
          className="absolute left-0 right-0 border-t border-line"
          style={{ top: plotH - AXIS_H }}
          aria-hidden
        />
        {/* median marker */}
        {medianValue !== null && span > 0 && (
          <div
            className="absolute w-px bg-ink-soft/60"
            style={{ left: `${posOf(medianValue)}%`, top: 0, height: plotH - AXIS_H + 3 }}
            aria-hidden
            title={`Median ${fmt(medianValue)} ${def.canonicalUnit}`}
          />
        )}

        {dense
          ? bins.map((b, i) => {
              if (b.count === 0) return null;
              const h = Math.max(2, (b.count / binMax) * (plotH - AXIS_H - 4));
              const prov = aggregateProv(b.points);
              const binLo = lo + (span * i) / DENSITY_BINS;
              const binHi = lo + (span * (i + 1)) / DENSITY_BINS;
              return (
                <div
                  key={i}
                  className={cx(
                    'absolute rounded-[1px]',
                    prov === 'gold' ? 'bg-gold' : prov === 'verified' ? 'bg-accent' : 'bg-ink-soft',
                  )}
                  style={{
                    left: `${2 + (i / DENSITY_BINS) * 96}%`,
                    width: `${96 / DENSITY_BINS - 0.2}%`,
                    bottom: AXIS_H,
                    height: h,
                    opacity: 0.75,
                  }}
                  title={`${b.count} record${b.count === 1 ? '' : 's'} between ${fmt(binLo)} and ${fmt(binHi)} ${def.canonicalUnit}`}
                />
              );
            })
          : sorted.map((p, i) => {
              const rejected = p.rec.status === 'rejected';
              const excl = aggregateExclusion(p.rec);
              return (
                <button
                  key={p.rec.id}
                  ref={(el) => {
                    btnRefs.current[i] = el;
                  }}
                  type="button"
                  tabIndex={i === idx ? 0 : -1}
                  onFocus={() => setFocus(i)}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => navigate(`/biorepo/paper/${p.rec.paperId}?span=${p.rec.id}`)}
                  className={cx(
                    'absolute -translate-x-1/2 rounded-full leading-none p-0 border-0 bg-transparent',
                    'hover:scale-125 focus-visible:scale-125 transition-transform',
                    rejected && 'opacity-45',
                  )}
                  style={{ left: `${posOf(p.canonical)}%`, top: lanes[i] * LANE_H }}
                  title={`${fmt(p.canonical)} ${def.canonicalUnit} · ${p.rec.paperId} · ${p.rec.id}${
                    excl ? ` · ${EXCLUSION_NOTE[excl]}` : ''
                  }`}
                  aria-label={`${fmt(p.canonical)} ${unitLabel(def.canonicalUnit)}, ${p.rec.paperId}, record ${p.rec.id}, ${
                    rejected ? 'rejected' : p.prov
                  }${excl && !rejected ? ', excluded from the statistics' : ''}. Opens the source text.`}
                >
                  <ProvDot p={p.prov} size={i === active ? 11 : 9} />
                </button>
              );
            })}

        {/* axis end labels */}
        <div
          className="absolute left-0 right-0 flex justify-between text-caption text-ink-soft font-num"
          style={{ top: plotH - AXIS_H + 2 }}
          aria-hidden
        >
          <span>{fmt(lo)}</span>
          {span > 0 && <span>{fmt(hi)}</span>}
        </div>
      </div>

      <div className="mt-1 min-h-[18px] text-caption" aria-hidden>
        {activePoint ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <ProvDot p={activePoint.prov} />
            <span className="font-num text-ink">
              {fmt(activePoint.canonical)} {def.canonicalUnit}
            </span>
            <span className="text-ink-soft">
              {activePaper ? activePaper.title.slice(0, 68) : activePoint.rec.paperId}
              {activePaper && activePaper.title.length > 68 ? '…' : ''}
            </span>
            <span className="font-num text-ink-soft">{activePoint.rec.id}</span>
            {activeExclusion && (
              <span
                className={activeExclusion === 'rejected' ? 'text-signal-error' : 'text-signal-warn'}
              >
                {activeExclusion === 'not-primary' && activePoint.rec.citesRecordId
                  ? `quotes ${activePoint.rec.citesRecordId} (excluded from statistics)`
                  : EXCLUSION_NOTE[activeExclusion]}
              </span>
            )}
          </span>
        ) : (
          <span className="text-ink-soft">Point to a dot, or use the arrow keys, to see its value.</span>
        )}
      </div>

      {dense && (
        <div className="text-caption text-ink-soft mt-1">
          <span className="font-num">{sorted.length}</span> records, shown as density bins because there are more
          than{' '}
          <span className="font-num">{DENSITY_CAP}</span>. Use the table view to see each record.
        </div>
      )}
    </div>
  );
}

// ── one field summary row ──────────────────────────────────────────────

function FieldRow({
  g,
  showRejected,
  onQueue,
}: {
  g: FieldGroup;
  showRejected: boolean;
  onQueue: (ids: string[], label: string) => void;
}) {
  const plotted = useMemo(() => {
    const base = g.usable;
    return showRejected ? [...base, ...g.rejectedUsable] : base;
  }, [g.usable, g.rejectedUsable, showRejected]);

  const unverifiedIds = g.live.filter((p) => p.rec.status === 'unverified').map((p) => p.rec.id);
  const prov = aggregateProv(g.live);

  return (
    <Tick
      p={prov}
      className="py-3 border-b border-line last:border-b-0"
      title={
        prov === 'gold'
          ? 'At least one record for this field is in the reference set'
          : prov === 'verified'
            ? 'At least one record for this field has been verified by a reviewer'
            : 'No record for this field has been reviewed yet'
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(210px,266px)_1fr] gap-x-5 gap-y-2">
        <div className="min-w-0">
          <div className="font-medium leading-snug">{g.def.name}</div>
          <div className="text-caption text-ink-soft font-num">
            {unitLabel(g.def.canonicalUnit)}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
            <span title="Records attributed to this strain, excluding rejected ones">
              n <span className="font-num text-ink">{g.live.length}</span>
            </span>
            <span className="inline-flex items-center gap-1" title="Verified by a reviewer">
              <ProvDot p="verified" />
              <span className="font-num text-ink">{g.verified}</span>
            </span>
            {g.gold > 0 && (
              <span className="inline-flex items-center gap-1" title="In the reference set">
                <ProvDot p="gold" />
                <span className="font-num text-ink">{g.gold}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1" title="Extracted but not yet reviewed">
              <ProvDot p="unverified" />
              <span className="font-num text-ink">{g.unverified}</span>
            </span>
          </div>

          {g.stats ? (
            <div className="mt-1.5 text-caption">
              <div>
                median{' '}
                <span className="font-num text-ink">
                  {fmt(g.stats.median)} {g.def.canonicalUnit}
                </span>
              </div>
              <div className="text-ink-soft">
                range{' '}
                <span className="font-num">
                  {g.stats.min === g.stats.max
                    ? fmt(g.stats.min)
                    : `${fmt(g.stats.min)} – ${fmt(g.stats.max)}`}{' '}
                  {g.def.canonicalUnit}
                </span>
              </div>
            </div>
          ) : g.usable.length > 0 ? (
            <div className="mt-1.5 text-caption text-signal-warn">
              No median. All records with convertible units are excluded from the statistics.
            </div>
          ) : (
            <div className="mt-1.5 text-caption text-signal-warn">
              No median. No values have convertible units.
            </div>
          )}

          {g.held.length > 0 && (
            <div className="mt-1.5 text-caption text-ink-soft">
              <span className="font-num">{g.held.length}</span> record
              {g.held.length === 1 ? ' is' : 's are'} shown but excluded from the median and range:{' '}
              {heldReason(g.heldIndustry, g.heldSecondary)}.
            </div>
          )}

          {g.verified === 0 && (
            <div className="mt-1.5 text-caption text-ink-soft">
              No verified records.{' '}
              <span className="font-num text-ink">{g.unverified}</span> unverified.{' '}
              {unverifiedIds.length > 0 && (
                <button
                  className="text-accent hover:underline"
                  onClick={() => onQueue(unverifiedIds, g.def.name)}
                  title={`Add ${unverifiedIds.length === 1 ? 'this record' : `these ${unverifiedIds.length} records`} to the review queue`}
                >
                  Review them
                </button>
              )}
              {g.stats && (
                <span className="block">
                  The median uses unverified values only.
                </span>
              )}
            </div>
          )}

          {g.unconvertible > 0 && (
            <div className="mt-1.5 text-caption text-signal-warn flex items-start gap-1">
              <AlertTriangle size={12} className="mt-[2px] shrink-0" />
              <span>
                <span className="font-num">{g.unconvertible}</span> record
                {g.unconvertible === 1 ? '' : 's'} in units that can&rsquo;t be converted to{' '}
                <span className="font-num">{unitLabel(g.def.canonicalUnit)}</span> (excluded from the statistics and
                the plot).
              </span>
            </div>
          )}
        </div>

        <div className="min-w-0">
          <StripPlot points={plotted} def={g.def} medianValue={g.stats ? g.stats.median : null} />
        </div>
      </div>
    </Tick>
  );
}

// ── screen ─────────────────────────────────────────────────────────────

export default function StrainPage({ strainId }: { strainId: string }) {
  const strains = useStore((s) => s.strains);
  const papers = useStore((s) => s.papers);
  const records = useStore((s) => s.records);
  const protocols = useStore((s) => s.protocols);
  const scenarios = useStore((s) => s.scenarios);
  const cataloguesRead = useStore((s) => s.cataloguesRead);
  const cataloguesProblem = useStore((s) => s.cataloguesProblem);
  const runs = useStore((s) => s.runs);
  const activeRunId = useStore((s) => s.activeRunId);
  const density = useStore((s) => s.ui.density);
  const startReview = useStore((s) => s.startReview);
  const logActivity = useStore((s) => s.logActivity);
  const toast = useStore((s) => s.toast);

  const [view, setView] = useState<'plots' | 'table'>('plots');
  const [showRejected, setShowRejected] = useState(false);
  const [fieldQuery, setFieldQuery] = useState('');

  const strain = strains.find((s) => s.id === strainId);

  // A record belongs to this strain when its organism tag names it.
  const points = useMemo(() => {
    const out: SPoint[] = [];
    for (const rec of records) {
      if (rec.organism !== strainId) continue;
      const def = ONTOLOGY_BY_ID[rec.field];
      out.push({
        rec,
        prov: provOf(rec),
        canonical: def ? toCanonical(rec, def.canonicalUnit) : null,
      });
    }
    return out;
  }, [records, strainId]);

  // The papers this strain's records were read from.
  const strainPapers = useMemo(() => {
    const ids = new Set(points.map((pt) => pt.rec.paperId));
    return papers.filter((paper) => ids.has(paper.id));
  }, [papers, points]);

  const recordIds = useMemo(() => new Set(points.map((p) => p.rec.id)), [points]);

  const groups = useMemo<FieldGroup[]>(() => {
    const by = new Map<FieldId, SPoint[]>();
    for (const p of points) {
      const arr = by.get(p.rec.field);
      if (arr) arr.push(p);
      else by.set(p.rec.field, [p]);
    }
    return ONTOLOGY.filter((def) => by.has(def.id)).map((def) => {
      const all = by.get(def.id)!;
      const rejected = all.filter((p) => p.rec.status === 'rejected');
      const live = all.filter((p) => p.rec.status !== 'rejected');
      const usable = live.filter(converted);
      const rejectedUsable = rejected.filter(converted);
      // The statistics run over independent evidence only; the held-out records
      // stay in `usable` so they are still drawn and still clickable.
      const aggregatable = usable.filter((p) => isAggregatable(p.rec));
      const held = usable.filter((p) => !isAggregatable(p.rec));
      return {
        def,
        all,
        live,
        rejected,
        usable,
        rejectedUsable,
        held,
        heldIndustry: held.filter((p) => aggregateExclusion(p.rec) === 'industry-estimate').length,
        heldSecondary: held.filter((p) => aggregateExclusion(p.rec) === 'not-primary').length,
        unconvertible: live.length - usable.length,
        stats: summarize(aggregatable.map((p) => p.canonical)),
        verified: live.filter((p) => p.rec.status === 'verified').length,
        gold: live.filter((p) => !!p.rec.gold).length,
        unverified: live.filter((p) => p.rec.status === 'unverified').length,
      };
    });
  }, [points]);

  const visibleGroups = useMemo(() => {
    const q = fieldQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) => g.def.name.toLowerCase().includes(q) || g.def.id.toLowerCase().includes(q),
    );
  }, [groups, fieldQuery]);

  // The table view honours the same field filter and rejected toggle as the plots,
  // so switching between them never changes which records you are looking at.
  const tableRows = useMemo(() => {
    const allowed = new Set(visibleGroups.map((g) => g.def.id));
    return points.filter(
      (p) => allowed.has(p.rec.field) && (showRejected || p.rec.status !== 'rejected'),
    );
  }, [points, visibleGroups, showRejected]);

  const rejectedTotal = points.filter((p) => p.rec.status === 'rejected').length;
  const verifiedTotal = points.filter((p) => p.rec.status === 'verified').length;
  const goldTotal = points.filter((p) => !!p.rec.gold && p.rec.status !== 'rejected').length;

  // ── linked assets ────────────────────────────────────────────────────

  const linkedProtocols = useMemo(
    () => protocols.filter((p) => (p.organisms ?? []).includes(strainId)),
    [protocols, strainId],
  );

  const runList = useMemo(() => Object.values(runs), [runs]);

  const lastRunFor = useCallback(
    (protocolId: string) =>
      runList
        .filter((r) => r.protocolId === protocolId)
        .sort((a, b) => b.startedAt - a.startedAt)[0],
    [runList],
  );

  const currentVersionOf = (p: Protocol) =>
    p.versions.find((v) => v.version === p.currentVersion) ?? p.versions[p.versions.length - 1];

  const linkedScenarios = useMemo<Scenario[]>(() => {
    const names = strain ? strainNames(strain) : [strainId];
    return scenarios.filter((sc) => namesStrain(sc, names));
  }, [scenarios, strain, strainId]);

  // ── media ────────────────────────────────────────────────────────────

  const mediaProtocols = useMemo(() => {
    const scored = linkedProtocols
      .filter((p) => p.category === 'media')
      .map((p) => {
        const v = currentVersionOf(p);
        const cited = v ? (v.materials ?? []).filter((m) => m.sourceRecordId && recordIds.has(m.sourceRecordId)).length : 0;
        return { protocol: p, version: v, cited, materials: v ? (v.materials ?? []).length : 0 };
      });
    return scored.sort((a, b) => b.cited - a.cited || b.materials - a.materials);
  }, [linkedProtocols, recordIds]);

  const components = useMemo(() => {
    const by = new Map<string, SPoint[]>();
    for (const p of points) {
      if (p.rec.field !== 'medium_component_conc') continue;
      if (p.rec.status === 'rejected') continue;
      const tag = p.rec.componentTag ?? 'unnamed component';
      const arr = by.get(tag);
      if (arr) arr.push(p);
      else by.set(tag, [p]);
    }
    const canonicalUnit = ONTOLOGY_BY_ID.medium_component_conc.canonicalUnit;
    return [...by.entries()]
      .map(([tag, ps]) => {
        const usable = ps.filter(converted);
        const aggregatable = usable.filter((p) => isAggregatable(p.rec));
        return {
          tag,
          points: ps,
          stats: summarize(aggregatable.map((p) => p.canonical)),
          held: usable.length - aggregatable.length,
          unconvertible: ps.length - usable.length,
          verified: ps.filter((p) => p.rec.status === 'verified').length,
          prov: aggregateProv(ps),
          canonicalUnit,
        };
      })
      .sort((a, b) => b.points.length - a.points.length || a.tag.localeCompare(b.tag));
  }, [points]);

  // ── actions ──────────────────────────────────────────────────────────

  const queueReview = useCallback(
    (ids: string[], label: string) => {
      if (ids.length === 0) return;
      startReview(ids);
      logActivity({
        at: stamp(),
        icon: 'clipboard-check',
        text: `Review session started — ${label} for ${strainId} (${ids.length} record${ids.length === 1 ? '' : 's'})`,
        href: '#/guild',
        provenance: 'user',
      });
      navigate('/guild');
    },
    [startReview, logActivity, strainId],
  );

  const exportSummary = () => {
    if (groups.length === 0) {
      toast({ text: 'No records to export for this strain', kind: 'warn' });
      return;
    }
    exportCSV(
      `openferment-${strainId}-parameter-summary.csv`,
      [
        'Strain ID',
        'Strain name',
        'Field ID',
        'Field',
        'Canonical unit',
        'n (excludes rejected)',
        'Verified',
        'Gold',
        'Unverified',
        'Rejected (excluded)',
        'Unconvertible (excluded)',
        'Left out of statistics (industry estimate or quoting another record)',
        'Median (canonical)',
        'Min (canonical)',
        'Max (canonical)',
      ],
      groups.map((g) => [
        strainId,
        strain?.name ?? '',
        g.def.id,
        g.def.name,
        g.def.canonicalUnit,
        g.live.length,
        g.verified,
        g.gold,
        g.unverified,
        g.rejected.length,
        g.unconvertible,
        g.held.length,
        g.stats ? g.stats.median : '',
        g.stats ? g.stats.min : '',
        g.stats ? g.stats.max : '',
      ]),
    );
  };

  // ── table view of band 1 ─────────────────────────────────────────────

  const tableColumns: Column<SPoint>[] = [
    {
      key: 'id',
      header: 'Record',
      width: '96px',
      priority: 1,
      render: ({ rec }) => (
        <a
          href={href(`/biorepo/paper/${rec.paperId}?span=${rec.id}`)}
          className="font-num text-accent hover:underline"
          onClick={(e) => e.stopPropagation()}
          title={`Open ${rec.id} anchored in ${rec.paperId}`}
        >
          {rec.id}
        </a>
      ),
      value: ({ rec }) => rec.id,
    },
    {
      key: 'field',
      header: 'Field',
      width: '220px',
      priority: 1,
      render: ({ rec }) => <span className="block truncate">{fieldName(rec.field)}</span>,
      value: ({ rec }) => fieldName(rec.field),
    },
    {
      key: 'canonical',
      header: 'Value (canonical)',
      width: '130px',
      numeric: true,
      priority: 1,
      render: ({ canonical }) =>
        canonical === null ? (
          <span className="text-signal-warn" title="This unit can’t be converted to the standard unit">
            n/a
          </span>
        ) : (
          <span className="font-num">{fmt(canonical)}</span>
        ),
      value: ({ canonical }) => (canonical === null ? '' : canonical),
    },
    {
      key: 'canonicalUnit',
      header: 'Canonical unit',
      width: '116px',
      priority: 2,
      render: ({ rec }) => (
        <span className="font-num text-ink-soft">
          {unitLabel(ONTOLOGY_BY_ID[rec.field]?.canonicalUnit ?? '')}
        </span>
      ),
      value: ({ rec }) => ONTOLOGY_BY_ID[rec.field]?.canonicalUnit ?? '',
    },
    {
      key: 'published',
      header: 'As published',
      width: '140px',
      priority: 2,
      render: ({ rec }) => (
        <span className="font-num">
          {fmt(rec.value)} <span className="text-ink-soft">{rec.unit || '—'}</span>
        </span>
      ),
      value: ({ rec }) => `${rec.value} ${rec.unit}`,
    },
    {
      key: 'status',
      header: 'Status',
      width: '104px',
      priority: 1,
      render: ({ rec, prov }) => (
        <span className="inline-flex items-center gap-1.5">
          <ProvDot p={prov} />
          <span className={cx(rec.status === 'rejected' && 'text-signal-error')}>
            {rec.gold ? 'Gold' : rec.status === 'verified' ? 'Verified' : rec.status === 'rejected' ? 'Rejected' : 'Unverified'}
          </span>
        </span>
      ),
      value: ({ rec }) => (rec.gold ? 'gold' : rec.status),
    },
    {
      key: 'source',
      header: 'Source',
      width: '92px',
      priority: 1,
      render: ({ rec }) => (
        <span onClick={(e) => e.stopPropagation()}>
          <CitationChip paperId={rec.paperId} />
        </span>
      ),
      value: ({ rec }) => rec.paperId,
    },
    {
      key: 'quote',
      header: 'Quoted span',
      priority: 3,
      render: ({ rec }) => (
        <span className="font-serif italic text-ink-soft block truncate" title={rec.quote}>
          “{rec.quote.length > 90 ? `${rec.quote.slice(0, 89)}…` : rec.quote}”
        </span>
      ),
      value: ({ rec }) => rec.quote,
    },
  ];

  const tableFacets: FacetDef<SPoint>[] = [
    {
      key: 'field',
      label: 'Field',
      valuesOf: ({ rec }) => [rec.field],
      // A field the ontology names reads by its name; any other by the record's own words for it.
      labelOf: (v) => fieldName(v),
    },
    {
      key: 'status',
      label: 'Status',
      valuesOf: ({ rec }) => (rec.gold ? [rec.status, 'gold'] : [rec.status]),
      labelOf: (v) => STATUS_FACET_LABEL[v] ?? v,
    },
    { key: 'paper', label: 'Paper', valuesOf: ({ rec }) => [rec.paperId] },
  ];

  // ── states ───────────────────────────────────────────────────────────

  if (!strain && !cataloguesRead && !cataloguesProblem) {
    return (
      <>
        <PageHeader eyebrow="geneOS · Hosts" title={strainId} subtitle="Loading strains…" />
      </>
    );
  }

  if (!strain) {
    return (
      <>
        <PageHeader
          eyebrow="geneOS · Hosts"
          title="Strain not found"
          subtitle={
            cataloguesProblem
              ? `Strains could not be loaded: ${cataloguesProblem}`
              : "This project has no strain with this ID."
          }
        />
        <Card>
          <EmptyState
            icon={<Microscope size={22} />}
            title={`No strain with the id “${strainId}”`}
            body="See Hosts for all strains in this project, or add one in Catalogues."
            action={
              <div className="flex gap-2">
                <LinkButton to="/geneos/hosts">Back to hosts</LinkButton>
                <LinkButton to="/catalogues">Open Catalogues</LinkButton>
              </div>
            }
          />
        </Card>
      </>
    );
  }

  const aliases = strain.aliases ?? [];
  // A person's keep is written by hand; a model's write says whose it is in words.
  const byHand = strain.agent !== 'model';
  const entryWords = (
    <>
      <div className="text-caption uppercase tracking-wide text-ink-soft mb-1">Description</div>
      {strain.note ? (
        <p className="font-serif text-reading">{strain.note}</p>
      ) : (
        <p className="text-body text-ink-soft">No description.</p>
      )}
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 text-caption">
        <dt className="text-ink-soft">Other names</dt>
        <dd data-testid="strain-aliases">{aliases.length > 0 ? aliases.join(', ') : 'none'}</dd>
        {strain.program && (
          <>
            <dt className="text-ink-soft">Chemical set</dt>
            <dd className="font-num">{strain.program}</dd>
          </>
        )}
        <dt className="text-ink-soft">Added</dt>
        <dd>
          {strain.by || '—'}, {keptIn(strain)}
          {strain.at ? `, ${keptAt(strain.at)}` : ''}
          {strain.source ? `, from ${strain.source}` : ''}
        </dd>
      </dl>
      <a className="mt-2 inline-block text-caption text-accent hover:underline" href={href('/catalogues')}>
        Edit in Catalogues
      </a>
    </>
  );

  const bandControls = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <input
          className="input w-[190px] pr-6"
          placeholder="Filter fields…"
          value={fieldQuery}
          onChange={(e) => setFieldQuery(e.target.value)}
          aria-label="Filter parameter fields by name"
        />
        {fieldQuery && (
          <button
            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink"
            onClick={() => setFieldQuery('')}
            aria-label="Clear the field filter"
          >
            <X size={13} />
          </button>
        )}
      </div>
      {rejectedTotal > 0 && (
        <button
          className={cx('btn btn-sm', showRejected && 'chip-active')}
          onClick={() => setShowRejected((v) => !v)}
          aria-pressed={showRejected}
          title="Show rejected records in gray. They are not included in the statistics"
        >
          {showRejected ? 'Hide' : 'Show'} rejected{' '}
          <span className="font-num">({rejectedTotal})</span>
        </button>
      )}
      <div className="flex rounded-input border border-line overflow-hidden" role="group" aria-label="Band view">
        {(
          [
            ['plots', 'Strip plots', ScatterChart],
            ['table', 'View as table', Table2],
          ] as const
        ).map(([mode, label, Icon]) => (
          <button
            key={mode}
            onClick={() => setView(mode)}
            aria-pressed={view === mode}
            className={cx(
              'px-2 py-[3px] text-[11px] inline-flex items-center gap-1',
              view === mode ? 'bg-accent-wash text-ink font-medium' : 'text-ink-soft hover:text-ink',
            )}
          >
            <Icon size={12} /> {label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div data-testid="strain-page" data-strain={strainId}>
      <PageHeader
        eyebrow="geneOS · Hosts"
        title={
          <span>
            {strain.species && (
              <>
                <span className="italic">{strain.species}</span>{' '}
              </>
            )}
            <span className="font-num not-italic">{strain.name}</span>
          </span>
        }
        actions={
          <>
            <Button onClick={exportSummary} title="Export the parameter summary as CSV">
              <Download size={14} /> Export summary
            </Button>
            <LinkButton to="/geneos/hosts">
              <ArrowRight size={14} className="rotate-180" /> All hosts
            </LinkButton>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 mb-3">
        <span className="chip text-ink-soft font-num">{strainId}</span>
      </div>

      <Card className="p-4 mb-5" data-testid="strain-entry">
        {byHand ? (
          <Tick p="curated" title="Entered in Catalogues">
            {entryWords}
          </Tick>
        ) : (
          <div title={`Source: ${keptIn(strain)}`}>{entryWords}</div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mb-4 text-caption text-ink-soft">
        <span>
          <span className="font-num text-ink">{strainPapers.length}</span> papers
        </span>
        <span>
          <span className="font-num text-ink">{points.length}</span> records
        </span>
        <span>
          <span className="font-num text-accent">{verifiedTotal}</span> verified
        </span>
        <span>
          <span className="font-num text-gold">{goldTotal}</span> gold
        </span>
        <ProvenanceLegend />
      </div>

      {/* ── BAND 1 — parameter summary ─────────────────────────────────── */}
      <section className="mb-6" aria-labelledby="band-parameters">
        <SectionTitle right={bandControls}>
          <span id="band-parameters">Parameter summary</span>
        </SectionTitle>
        <p className="text-caption text-ink-soft mb-2 max-w-3xl">
          Values are converted to standard units.{' '}
          <Explain label="How these statistics are computed">
            The median and range exclude rejected records, records with units that can&rsquo;t be converted, industry
            estimates, and values quoted from another paper. Industry estimates and quoted values are still shown on
            the plots. Results update when records are reviewed.
          </Explain>{' '}
          Each dot is one record. Select a dot to open its source text.
        </p>

        {groups.length === 0 ? (
          <Card>
            <EmptyState
              icon={<FlaskConical size={22} />}
              title="No extraction records for this strain"
              body={`No records in this project name ${strain.name}. See Intake for all extracted values.`}
              action={
                <div className="flex gap-2">
                  <LinkButton to="/intake">Open Intake</LinkButton>
                  <LinkButton to="/biorepo">Browse BioRepo</LinkButton>
                </div>
              }
            />
          </Card>
        ) : visibleGroups.length === 0 ? (
          <Card>
            <EmptyState
              icon={<FlaskConical size={22} />}
              title="No matching fields"
              body={`No fields match “${fieldQuery}”.`}
              action={<Button onClick={() => setFieldQuery('')}>Clear the filter</Button>}
            />
          </Card>
        ) : view === 'table' ? (
          <DataTable
            rows={tableRows}
            columns={tableColumns}
            rowKey={({ rec }) => rec.id}
            tickOf={({ prov }) => prov}
            facets={tableFacets}
            dense={density === 'dense'}
            exportName={`openferment-${strainId}-records`}
            exportNote="Standard-unit values are converted from the published values."
            onOpen={({ rec }) => navigate(`/biorepo/paper/${rec.paperId}?span=${rec.id}`)}
            searchOf={({ rec }) =>
              `${rec.id} ${rec.paperId} ${fieldName(rec.field)} ${rec.unit} ${rec.componentTag ?? ''} ${rec.quote}`
            }
            emptyTitle="No records match"
            emptyBody="Clear or change a filter to see records."
            maxHeight="640px"
          />
        ) : (
          <Card className="px-4">
            {visibleGroups.map((g) => (
              <FieldRow key={g.def.id} g={g} showRejected={showRejected} onQueue={queueReview} />
            ))}
          </Card>
        )}

        {rejectedTotal > 0 && !showRejected && view === 'plots' && (
          <p className="text-caption text-ink-soft mt-1.5">
            <span className="font-num">{rejectedTotal}</span> rejected record
            {rejectedTotal === 1 ? '' : 's'} for this strain {rejectedTotal === 1 ? 'is' : 'are'} hidden and not
            included in the statistics.
          </p>
        )}
      </section>

      {/* The ceiling a published model of this host allows. */}
      <HostCeilingCard strainId={strainId} />

      {/* ── BAND 2 — media ─────────────────────────────────────────────── */}
      <section className="mb-6" aria-labelledby="band-media">
        <SectionTitle>
          <span id="band-media">Media</span>
        </SectionTitle>
        <p className="text-caption text-ink-soft mb-2 max-w-3xl">
          Medium composition from extracted records, and media protocols that list {strain.species && <span className="italic">{strain.species} </span>}
          {strain.name}.
        </p>

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-4">
          <Card className="p-4">
            <div className="text-caption uppercase tracking-wide text-ink-soft mb-2">
              Components from papers
            </div>
            {components.length === 0 ? (
              <div className="text-body text-ink-soft">
                No <span className="font-num">medium_component_conc</span> records for this strain.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-body">
                  <caption className="sr-only">
                    Medium components recorded for {strain.name}, median concentration in
                    grams per litre
                  </caption>
                  <thead>
                    <tr className="border-b border-line text-caption text-ink-soft">
                      <th className="text-left font-medium py-1.5 pl-3">Component</th>
                      <th className="text-right font-medium py-1.5">
                        Median <span className="font-num">(g L⁻¹)</span>
                      </th>
                      <th className="text-right font-medium py-1.5">Range</th>
                      <th className="text-right font-medium py-1.5">n</th>
                      <th className="text-left font-medium py-1.5 pl-3">Evidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {components.map((c) => (
                      <tr key={c.tag} className="border-b border-line/70 last:border-b-0 align-middle">
                        <td className="py-1.5">
                          <Tick p={c.prov} title={`Best provenance among ${c.points.length} record${c.points.length === 1 ? '' : 's'}`}>
                            {c.tag}
                          </Tick>
                        </td>
                        <td className="text-right font-num py-1.5">
                          {c.stats ? fmt(c.stats.median) : '—'}
                        </td>
                        <td className="text-right font-num py-1.5 text-ink-soft">
                          {c.stats
                            ? c.stats.min === c.stats.max
                              ? fmt(c.stats.min)
                              : `${fmt(c.stats.min)} – ${fmt(c.stats.max)}`
                            : '—'}
                        </td>
                        <td className="text-right font-num py-1.5">{c.points.length}</td>
                        <td className="py-1.5 pl-3">
                          <span className="inline-flex flex-wrap gap-1">
                            {c.points.slice(0, 3).map((p) => (
                              <CitationChip key={p.rec.id} recordId={p.rec.id} />
                            ))}
                            {c.points.length > 3 && (
                              <span className="text-caption text-ink-soft font-num self-center">
                                +{c.points.length - 3}
                              </span>
                            )}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {components.some((c) => c.unconvertible > 0) && (
                  <div className="text-caption text-signal-warn mt-2 flex items-start gap-1">
                    <AlertTriangle size={12} className="mt-[2px] shrink-0" />
                    <span>
                      Some records have units that can&rsquo;t be converted to{' '}
                      <span className="font-num">g L⁻¹</span> , such as molar concentrations without a molar mass.
                      They are counted but not included in the median.
                    </span>
                  </div>
                )}
                {components.some((c) => c.held > 0) && (
                  <div className="text-caption text-ink-soft mt-2">
                    Industry estimates and values quoted from other papers are counted in n but excluded from the
                    median and range.
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <div className="text-caption uppercase tracking-wide text-ink-soft mb-2">
              Media protocols
            </div>
            {mediaProtocols.length === 0 ? (
              <div className="text-body text-ink-soft">
                No protocol in the <span className="font-num">media</span> category lists this
                organism.{' '}
                <a className="text-accent hover:underline" href={href('/runbooks/protocols')}>
                  Browse all protocols
                </a>
                .
              </div>
            ) : (
              <ul className="space-y-2">
                {mediaProtocols.map(({ protocol, version, cited, materials }, i) => (
                  <li key={protocol.id}>
                    <a
                      href={href(`/runbooks/protocols/${protocol.id}`)}
                      className="block rounded-card border border-line p-2.5 hover:border-accent hover:bg-accent-wash transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-serif font-semibold leading-snug">{protocol.title}</div>
                        {i === 0 && cited > 0 && (
                          <span
                            className="chip chip-active shrink-0 text-caption"
                            title="The medium with the most cited materials for this strain in this project"
                          >
                            most cited
                          </span>
                        )}
                      </div>
                      <div className="text-caption text-ink-soft mt-0.5 font-num">
                        {protocol.id} · v{protocol.currentVersion} · {materials} materials
                      </div>
                      <div className="text-caption text-ink-soft mt-1">
                        {cited > 0 ? (
                          <>
                            <span className="font-num text-ink">{cited}</span> material
                            {cited === 1 ? '' : 's'} cite a record for this strain
                          </>
                        ) : (
                          'No material in this version cites a record for this strain'
                        )}
                      </div>
                      {version?.baseBatch && (
                        <div className="text-caption text-ink-soft font-num mt-0.5">
                          base batch {fmt(version.baseBatch.value)} {version.baseBatch.unit}
                        </div>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </section>

      {/* ── BAND 3 — linked assets ─────────────────────────────────────── */}
      <section className="mb-6" aria-labelledby="band-assets">
        <SectionTitle>
          <span id="band-assets">Linked assets</span>
        </SectionTitle>
        <p className="text-caption text-ink-soft mb-2 max-w-3xl">
          Protocols, scenarios and papers linked to this strain.
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-caption uppercase tracking-wide text-ink-soft mb-2">
              <ClipboardList size={13} /> Protocols
              <span className="font-num">({linkedProtocols.length})</span>
            </div>
            {linkedProtocols.length === 0 ? (
              <div className="text-body text-ink-soft">
                No protocol lists this organism yet.{' '}
                <a className="text-accent hover:underline" href={href('/runbooks/protocols')}>
                  Open Protocols
                </a>
                .
              </div>
            ) : (
              <ul className="space-y-2">
                {linkedProtocols.map((p) => {
                  const run = lastRunFor(p.id);
                  const live = run && !run.finishedAt && activeRunId === run.id;
                  return (
                    <li key={p.id} className="border-b border-line/70 last:border-b-0 pb-2 last:pb-0">
                      <a
                        href={href(`/runbooks/protocols/${p.id}`)}
                        className="font-serif font-semibold hover:text-accent hover:underline"
                      >
                        {p.title}
                      </a>
                      <div className="text-caption text-ink-soft font-num">
                        {p.id} · v{p.currentVersion} · {p.category} · BSL-{p.bsl}
                      </div>
                      {run ? (
                        <div className="text-caption mt-0.5 flex flex-wrap items-center gap-2">
                          <span className="text-ink-soft">
                            last run{' '}
                            <span className="font-num text-ink">{stamp(run.startedAt)}</span>
                            {run.finishedAt ? ' · finished' : ' · in progress'}
                          </span>
                          {live && (
                            <a
                              className="btn btn-sm"
                              href={href(`/runbooks/protocols/${p.id}/run/${run.id}`)}
                              title="Return to the active run"
                            >
                              <Play size={12} /> Resume
                            </a>
                          )}
                        </div>
                      ) : (
                        <div className="text-caption text-ink-soft mt-0.5">
                          no run in this session
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-caption uppercase tracking-wide text-ink-soft mb-2">
              <LineChart size={13} /> Scenarios
              <span className="font-num">({linkedScenarios.length})</span>
            </div>
            {linkedScenarios.length === 0 ? (
              <div className="text-body text-ink-soft">
                No scenario mentions this strain.{' '}
                <a className="text-accent hover:underline" href={href('/proforma')}>
                  Open Proforma
                </a>
                .
              </div>
            ) : (
              <ul className="space-y-2">
                {linkedScenarios.map((sc) => (
                  <li key={sc.id} className="border-b border-line/70 last:border-b-0 pb-2 last:pb-0">
                    <a
                      href={href(`/proforma/scenario/${sc.id}`)}
                      className="font-serif font-semibold hover:text-accent hover:underline"
                    >
                      {sc.name}
                    </a>
                    <div className="text-caption text-ink-soft font-num">
                      {sc.modelId} · {sc.product}
                    </div>
                    <div className="text-caption text-ink-soft mt-0.5">mentioned in the scenario&rsquo;s name, description or product</div>
                  </li>
                ))}
              </ul>
            )}
            <div className="text-caption text-ink-soft mt-2">
              Cost results have not been validated.
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-caption uppercase tracking-wide text-ink-soft mb-2">
              <BookOpen size={13} /> Library
            </div>
            <div className="text-body text-ink-soft flex flex-wrap items-center gap-2">
              <span>
                <span className="font-num text-ink">{strainPapers.length}</span> paper
                {strainPapers.length === 1 ? ' holds' : 's hold'} its records
              </span>
              <a className="text-accent hover:underline" href={href('/biorepo')}>
                Open BioRepo
              </a>
            </div>
          </Card>
        </div>
      </section>

      {points.length > 0 && (
        <Callout kind="info" title="About these statistics">
          Every number above is a summary of{' '}
          <span className="font-num">{points.length}</span> extraction record
          {points.length === 1 ? '' : 's'} drawn from{' '}
          <span className="font-num">{strainPapers.length}</span> paper
          {strainPapers.length === 1 ? '' : 's'} in this project. The medians describe these records only.{' '}
          <a className="text-accent hover:underline" href={href('/intake')}>
            Open the full extraction table
          </a>{' '}
          to see the records.
        </Callout>
      )}

      {points.length > 0 && verifiedTotal === 0 && (
        <div className="mt-3">
          <Callout kind="warn" title="No reviewed records">
            All <span className="font-num">{points.length}</span> records for this strain are unverified.{' '}
            <button
              className="text-accent hover:underline"
              onClick={() =>
                queueReview(
                  points.filter((p) => p.rec.status === 'unverified').map((p) => p.rec.id),
                  'all fields',
                )
              }
            >
              <ClipboardCheck size={12} className="inline align-[-2px]" /> Review all
            </button>
            .
          </Callout>
        </div>
      )}
    </div>
  );
}
