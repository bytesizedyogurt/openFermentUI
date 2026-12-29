// Provenance badge (explicit) and evidence tick (ambient) — both derive from
// one `provenance` value so they can never disagree.
import type { ReactNode } from 'react';
import { Award, ShieldCheck, CircleDashed, UserPen, FlaskConical, Ban, BookMarked, Microscope, TrendingUp, Calculator } from 'lucide-react';
import type { Provenance } from '@/lib/studies';
import { aggregateExclusion } from '@/store';
import { Explain, cx } from './ui';

export type ProvKind = Provenance | 'rejected';

const META: Record<ProvKind, { label: string; Icon: typeof Award; color: string; tick: string }> = {
  measured: {
    label: 'Measured · first-party',
    Icon: Microscope,
    color: 'text-gold',
    tick: 'tick-measured',
  },
  gold: { label: 'Gold · reviewer annotation', Icon: Award, color: 'text-gold', tick: 'tick-gold' },
  verified: { label: 'Verified against source', Icon: ShieldCheck, color: 'text-accent', tick: 'tick-verified' },
  curated: {
    label: 'Curated · entered by hand',
    Icon: BookMarked,
    color: 'text-accent/70',
    tick: 'tick-curated',
  },
  computed: {
    label: 'Computed · calculation available',
    Icon: Calculator,
    color: 'text-signal-info',
    tick: 'tick-computed',
  },
  'industry-estimate': {
    label: 'Industry estimate · a vendor’s figure',
    Icon: TrendingUp,
    color: 'text-ink-soft',
    tick: 'tick-industry-estimate',
  },
  unverified: {
    label: 'Extracted · unverified',
    Icon: CircleDashed,
    color: 'text-ink-soft',
    tick: 'tick-unverified',
  },
  user: { label: 'User-entered', Icon: UserPen, color: 'text-signal-info', tick: 'tick-user' },
  assumed: { label: 'Assumed · depends on an assumption', Icon: FlaskConical, color: 'text-signal-warn', tick: 'tick-assumed' },
  rejected: { label: 'Rejected', Icon: Ban, color: 'text-signal-error', tick: 'tick-rejected' },
};

export function provMeta(p: ProvKind) {
  return META[p];
}

/** Ambient form: the 3px notched left border used in tables and stats. */
export function Tick({
  p,
  children,
  className,
  title,
}: {
  p: ProvKind;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <div className={cx('tick', META[p].tick, className)} title={title ?? META[p].label}>
      <span className="sr-only">{META[p].label}. </span>
      {children}
    </div>
  );
}

/** Explicit form: icon + label, used in detail views and popovers. */
export function ProvenanceBadge({
  p,
  confidence,
  compact,
}: {
  p: ProvKind;
  confidence?: number;
  compact?: boolean;
}) {
  const { label, Icon, color } = META[p];
  const text =
    p === 'unverified' && confidence !== undefined ? `${label} · ${confidence.toFixed(2)}` : label;
  return (
    <span className={cx('chip', compact && 'text-[11px] py-0', color)} title={text}>
      <Icon size={12} aria-hidden />
      {text}
    </span>
  );
}

/** Just the colored dot — for dense strip plots and legends. */
export function ProvDot({ p, size = 8 }: { p: ProvKind; size?: number }) {
  const bg: Record<ProvKind, string> = {
    measured: 'bg-gold',
    gold: 'bg-gold',
    verified: 'bg-accent',
    curated: 'bg-accent/45',
    // A computed value's point is a hollow square.
    computed: 'border-[1.5px] border-signal-info bg-transparent',
    'industry-estimate': 'bg-ink-soft/60',
    unverified: 'bg-ink-soft',
    user: 'bg-signal-info',
    assumed: 'bg-signal-warn',
    rejected: 'bg-signal-error',
  };
  return (
    <span
      className={cx('inline-block', p === 'computed' ? 'rounded-none' : 'rounded-full', bg[p])}
      style={{ width: size, height: size }}
      aria-label={META[p].label}
    />
  );
}

/** The levels in the order the legend shows them. */
const LEGEND_ORDER: ProvKind[] = ['measured', 'gold', 'verified', 'curated', 'computed', 'unverified', 'industry-estimate', 'user', 'assumed'];
/** The same order for the marks a table shows, with the one a rejected record takes. */
const MARK_ORDER: ProvKind[] = [...LEGEND_ORDER, 'rejected'];

/**
 * Whether a verified primary record at this level enters a median, a range
 * or a count: `aggregateExclusion()` answers, so the legend states the rule
 * the aggregates apply.
 */
const entersAggregates = (p: Provenance): boolean =>
  aggregateExclusion({ provenance: p, status: 'verified', isPrimary: true }) === null;

/**
 * The legend, and — behind a disclosure — what each level means for aggregates.
 *
 * OF-BLD-010 §5 puts the provenance table here, because a legend that names
 * nine levels without saying which of them are held out of a median is
 * telling a reader half of what the tick means. Each row's label is the
 * level's own and its last column is computed by `aggregateExclusion()`, so
 * the table and the aggregates have one source.
 *
 * Collapsed by default. Nine levels inline is the compact form eight screens
 * already rely on; the table is for the reader who stops to ask.
 *
 * With `used`, the marks drawn on the page, the legend names those alone, and
 * a page with no mark has no legend.
 */
export function ProvenanceLegend({ used }: { used?: Iterable<ProvKind> }) {
  const drawn = used && new Set(used);
  const marks = drawn ? MARK_ORDER.filter((p) => drawn.has(p)) : LEGEND_ORDER;
  if (marks.length === 0) return null;
  const rows = marks.filter((p): p is Provenance => p !== 'rejected').map((p) => ({
    p,
    label: META[p].label,
    counted: entersAggregates(p),
  }));
  const excluded = rows.filter((r) => !r.counted);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-soft">
      {marks.map((p) => (
        <span key={p} className="inline-flex items-center gap-1.5">
          <ProvDot p={p} />
          {META[p].label}
        </span>
      ))}
      {excluded.length > 0 && (
        <Explain label="Marks excluded from averages" width={460}>
          <div className="text-body">
            <p className="mb-2 text-ink">
              Each mark shows where a number came from. Levels marked No are excluded from averages. An industry estimate
              is a vendor&rsquo;s figure, and a computed value is derived from values that are already counted.
            </p>
            <table className="w-full border-collapse text-body">
              <thead>
                <tr className="border-b border-line">
                  {['Level', 'Shown as', 'In aggregates'].map((c) => (
                    <th key={c} className="text-caption font-medium text-ink-soft px-1.5 py-1 text-left">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.p} className="border-b border-line/60 last:border-0">
                    <td className="font-num px-1.5 py-1 text-ink whitespace-nowrap">{r.p}</td>
                    <td className="px-1.5 py-1 text-ink-soft">{r.label}</td>
                    <td className={cx('px-1.5 py-1 font-num', r.counted ? 'text-ink-soft' : 'text-signal-warn')}>
                      {r.counted ? 'Yes' : 'No'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Explain>
      )}
    </div>
  );
}
