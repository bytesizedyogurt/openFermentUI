// Settings — appearance, units, the reviewer and the record fields, the export center, and the colophon that tells
// the truth about this build.
import { keepCalm } from '@/lib/durable';
import { useMemo, useState, type ReactNode } from 'react';
import {
  Award,
  Beaker,
  ChartScatter,
  Database,
  Download,
  Info,
  Layers,
  Moon,
  Palette,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  useStore,
  provenanceOf,
  guildView,
  actingIdOf,
  type Density,
  type Theme,
  type UnitMode,
} from '@/store';
import { policyOf } from '@/engine/competence';
import { Tick } from '@/components/Provenance';
import {
  Bar,
  Button,
  Callout,
  Card,
  Explain,
  LinkButton,
  Modal,
  PageHeader,
  SectionTitle,
  cx,
} from '@/components/ui';
import { DataTable, type Column } from '@/components/DataTable';
import { FiguresSection } from './SettingsFigures';
import { QuantityField, Quantity, type QuantityValue } from '@/components/QuantityField';
import { ONTOLOGY, ONTOLOGY_BY_ID, fieldName, isFieldId, type FieldId, type ParameterDef } from '@/data/ontology';
import type { GateMode, GuildPolicy } from '@/lib/guild';
import { convert, fmt, toSI } from '@/engine/units';
import { DISCLOSURE, exportCSV } from '@/lib/csv';
import { href } from '@/router';

const APP_VERSION = '0.1.0';
// The release this tree builds, named once for the About page.
const RELEASE = 'alpha 2.2';

interface SectionDef {
  id: string;
  label: string;
  blurb: string;
  owner?: boolean;
}

const SECTIONS: SectionDef[] = [
  {
    id: 'appearance',
    label: 'Appearance',
    blurb: 'Theme, density and motion. Changes apply immediately.',
  },
  {
    id: 'units',
    label: 'Units & display',
    blurb:
      `Choose units and view the ${ONTOLOGY.length} record fields.`,
  },
  {
    id: 'architecture',
    label: 'Architecture',
    blurb:
      'openFerment components, grouped by function.',
  },
  {
    id: 'corpus',
    label: 'Reviewer & fields',
    blurb: 'Your name, record fields, reference set and browser data.',
    owner: true,
  },
  {
    id: 'guild',
    label: 'Guild policy',
    blurb:
      'Whether steps can continue without a qualified operator, and how often critical skills are checked. Set by the lead for all devices.',
    owner: true,
  },
  {
    id: 'figures',
    label: 'Figure grammar',
    blurb:
      'Chart symbols and line styles for measurements, limits, simulations and provenance.',
  },
  {
    id: 'export',
    label: 'Export center',
    blurb: 'Files exported in this session.',
  },
  {
    id: 'about',
    label: 'About & fidelity',
    blurb: 'Which features work, which use sample content, and which are not implemented.',
  },
];

// ── small shared controls ──────────────────────────────────────────────

function RadioCards<T extends string | number>({
  name,
  label,
  value,
  onChange,
  options,
  className,
}: {
  name: string;
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; desc?: string; preview?: ReactNode }[];
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('grid gap-2', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label
            key={String(o.value)}
            className={cx(
              'card p-3 flex items-start gap-2.5 cursor-pointer transition-colors',
              on ? 'border-accent bg-accent-wash' : 'hover:border-accent/40',
            )}
          >
            <input
              type="radio"
              name={name}
              className="mt-1 shrink-0"
              checked={on}
              onChange={() => onChange(o.value)}
            />
            <span className="min-w-0">
              <span className="block text-body font-medium">{o.label}</span>
              {o.desc && <span className="block text-caption text-ink-soft mt-0.5">{o.desc}</span>}
              {o.preview && <span className="block mt-2">{o.preview}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

// ── Guild policy ──────────────────────────────────────

function GuildPolicySection() {
  const ledger = useStore((s) => guildView(s));
  const actingId = useStore((s) => actingIdOf(s));
  const save = useStore((s) => s.guildSetPolicy);
  const current = policyOf(ledger);
  // Only what the lead has changed is held here; every other field reads the stored policy, so a ledger that arrives
  // after this mounts is shown as it is, and a save never sends back a default nobody chose.
  const [edits, setEdits] = useState<Partial<Pick<GuildPolicy, 'routineGate' | 'criticalGate' | 'checksPerQuarter'>>>({});
  const routineGate = edits.routineGate ?? current.routineGate;
  const criticalGate = edits.criticalGate ?? current.criticalGate;
  const checksPerQuarter = edits.checksPerQuarter ?? current.checksPerQuarter;
  const setRoutine = (v: GateMode) => setEdits((e) => ({ ...e, routineGate: v }));
  const setCritical = (v: GateMode) => setEdits((e) => ({ ...e, criticalGate: v }));
  const setRate = (v: number) => setEdits((e) => ({ ...e, checksPerQuarter: v }));
  const lead = ledger.people.find((p) => p.id === actingId && p.active && p.role === 'lead') ?? null;
  const by = ledger.people.find((p) => p.id === current.updatedBy)?.name;
  const changed =
    routineGate !== current.routineGate || criticalGate !== current.criticalGate || checksPerQuarter !== current.checksPerQuarter;
  const MODES: { value: GateMode; label: string; desc: string }[] = [
    { value: 'advise', label: 'Advise', desc: 'Shows the required skill level. If the operator does not have it, the step can continue and a deviation is recorded.' },
    { value: 'enforce', label: 'Enforce', desc: 'The step can’t continue until a cosigner with the skill is recorded, or someone qualified takes over.' },
  ];
  return (
    <div className="space-y-6 max-w-2xl">
      {ledger.people.length === 0 && (
        <p className="text-body text-ink-soft">
          No one is on the Guild ledger yet, so skill checks are inactive. The first person added becomes the lead and can change these settings.
        </p>
      )}
      <section>
        <h2 className="font-serif text-section-title font-semibold mb-2">Critical skills</h2>
        <RadioCards name="critical-gate" label="Requirement for critical skills" value={criticalGate} onChange={setCritical} options={MODES} />
      </section>
      <section>
        <h2 className="font-serif text-section-title font-semibold mb-2">Routine skills</h2>
        <RadioCards name="routine-gate" label="Requirement for routine skills" value={routineGate} onChange={setRoutine} options={MODES} />
      </section>
      <section>
        <h2 className="font-serif text-section-title font-semibold mb-2">Checks on critical skills</h2>
        <label className="flex flex-wrap items-center gap-3 text-body">
          <span>Minimum witnessed checks per person each quarter</span>
          <input
            type="number"
            min={0}
            max={12}
            step={1}
            className="input w-20 font-num"
            value={checksPerQuarter}
            onChange={(e) => setRate(Math.max(0, Math.min(12, Math.round(Number(e.target.value) || 0))))}
            aria-label="Witnessed checks per quarter"
          />
        </label>
        <p className="text-caption text-ink-soft mt-1">People below this number are added to the suggested checks.</p>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!lead || !changed} onClick={async () => {
            if (await save({ routineGate, criticalGate, checksPerQuarter })) setEdits({});
          }}>
          Save the policy
        </Button>
        <span className="text-caption text-ink-soft">
          {lead ? `Saved as ${lead.name}, the lead.` : 'Only the lead can change these settings. Select your name under Acting as in Guild.'}
          {current.updatedAt && by && ` Last set by ${by} on ${current.updatedAt.slice(0, 10)}.`}
        </span>
      </div>
    </div>
  );
}

function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {colors.map((c) => (
        <span
          key={c}
          className="w-5 h-5 rounded-input border border-line"
          style={{ background: c }}
        />
      ))}
    </span>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 border-b border-line last:border-0">
      <div className="text-caption uppercase tracking-wide text-ink-soft w-[168px] shrink-0">
        {label}
      </div>
      <div className="text-body min-w-0 flex-1">{children}</div>
    </div>
  );
}

// ── appearance ─────────────────────────────────────────────────────────

function AppearanceSection() {
  const theme = useStore((s) => s.ui.theme);
  const density = useStore((s) => s.ui.density);
  const reducedMotion = useStore((s) => s.ui.reducedMotion);
  const setUI = useStore((s) => s.setUI);
  const records = useStore((s) => s.records);
  const previewRecords = records.slice(0, 3);

  const [systemReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle
          right={
            <span className="text-caption text-ink-soft inline-flex items-center gap-1.5">
              <Palette size={13} aria-hidden /> applies immediately
            </span>
          }
        >
          Theme
        </SectionTitle>
        <RadioCards<Theme>
          name="theme"
          label="Theme"
          value={theme}
          onChange={(v) => setUI({ theme: v })}
          className="sm:grid-cols-2"
          options={[
            {
              value: 'bench',
              label: 'Bench',
              desc: 'Light theme.',
              preview: <Swatches colors={['#F4F6F3', '#FFFFFF', '#2E6B4F', '#B07C22', '#1C221E']} />,
            },
            {
              value: 'night',
              label: 'Night Shift',
              desc: 'Dark theme for low light.',
              preview: <Swatches colors={['#101613', '#171E1A', '#6FAE8F', '#D3A24C', '#E6EBE7']} />,
            },
          ]}
        />
      </section>

      <section>
        <SectionTitle>Density</SectionTitle>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px] items-start">
          <RadioCards<Density>
            name="density"
            label="Density"
            value={density}
            onChange={(v) => setUI({ density: v })}
            className="sm:grid-cols-2"
            options={[
              {
                value: 'comfortable',
                label: 'Comfortable',
                desc: '40px rows and 14px table text.',
              },
              {
                value: 'dense',
                label: 'Dense',
                desc: '30px rows and 13px table text. Shortcut: ⇧D.',
              },
            ]}
          />
          <Card className="p-2">
            <div className="text-caption uppercase tracking-wide text-ink-soft px-1 pb-1">
              Preview
            </div>
            <table className="w-full table-fixed" style={{ fontSize: 'var(--table-fs)' }}>
              <tbody>
                {previewRecords.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2}
                      className="px-1 text-caption text-ink-soft"
                      style={{ height: 'var(--row-h)' }}
                    >
                      No records to preview.
                    </td>
                  </tr>
                ) : (
                  previewRecords.map((r) => (
                    <tr key={r.id} className="border-b border-line/70 last:border-0">
                      <td className="px-1" style={{ height: 'var(--row-h)' }}>
                        <Tick p={provenanceOf(r)}>
                          <span className="block truncate" title={r.id}>
                            {fieldName(r.field)}
                          </span>
                        </Tick>
                      </td>
                      <td className="px-1 font-num text-right whitespace-nowrap">
                        {fmt(r.value)} {r.unit}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </div>
      </section>

      <section>
        <SectionTitle>Motion</SectionTitle>
        <Card className="p-3">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 shrink-0"
              checked={reducedMotion}
              onChange={(e) => {
                setUI({ reducedMotion: e.target.checked });
                keepCalm(e.target.checked);
              }}
            />
            <span>
              <span className="block text-body font-medium">Reduce motion (override)</span>
              <span className="block text-caption text-ink-soft mt-0.5">
                Turns off animations even if your system setting allows them. Progress bars and timers still update.
              </span>
            </span>
          </label>
          <div className="text-caption text-ink-soft mt-2 pt-2 border-t border-line">
            System setting:{' '}
            <span className="font-medium text-ink">
              {systemReduced ? 'reduced motion' : 'no motion preference'}
            </span>
            . If your system asks for reduced motion, openFerment already follows it.
          </div>
        </Card>
      </section>

    </div>
  );
}

// ── units ──────────────────────────────────────────────────────────────

/**
 * The playground starts at one of the field's canonical unit: a unit to
 * convert, which states nothing about what any culture or process reaches.
 */
function defaultFor(def: ParameterDef): QuantityValue {
  return { value: 1, unit: def.canonicalUnit };
}

function UnitsSection() {
  const unitMode = useStore((s) => s.ui.unitMode);
  const setUI = useStore((s) => s.setUI);

  const [field, setField] = useState<FieldId>('growth_rate_mu');
  const [qty, setQty] = useState<QuantityValue>(() => defaultFor(ONTOLOGY_BY_ID.growth_rate_mu));

  const def = ONTOLOGY_BY_ID[field];
  const si = toSI(qty.value, qty.unit);
  let canonical: number | null = null;
  try {
    canonical = def.canonicalUnit === '' ? qty.value : convert(qty.value, qty.unit, def.canonicalUnit);
  } catch {
    canonical = null;
  }
  const columns: Column<ParameterDef>[] = [
    {
      key: 'name',
      header: 'Field',
      width: '32%',
      priority: 1,
      render: (d) => (
        <div>
          <div className="leading-snug">{d.name}</div>
          <div className="text-caption text-ink-soft font-num">{d.id}</div>
        </div>
      ),
      value: (d) => d.name,
    },
    {
      key: 'unit',
      header: 'Canonical unit',
      priority: 1,
      render: (d) => (
        <span className="font-num">{d.canonicalUnit || <span className="text-ink-soft">dimensionless</span>}</span>
      ),
      value: (d) => d.canonicalUnit,
    },
    {
      key: 'definition',
      header: 'Definition',
      priority: 3,
      render: (d) => <span className="text-ink-soft">{d.definition}</span>,
      value: (d) => d.definition,
    },
  ];

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle
          right={
            <Explain label="What does the SI setting change?">
              SI shows converted values in tables, citations and protocol references. The published value does not
              change. Point to a value to see it.
            </Explain>
          }
        >
          Preferred display system
        </SectionTitle>
        <RadioCards<UnitMode>
          name="unitmode"
          label="Preferred display system"
          value={unitMode}
          onChange={(v) => setUI({ unitMode: v })}
          className="sm:grid-cols-2"
          options={[
            {
              value: 'published',
              label: 'As published',
              desc: 'Show the units used in the source paper. Use this to check extracted values.',
            },
            {
              value: 'si',
              label: 'SI-normalized',
              desc: 'Convert values to SI units. Use this to compare papers.',
            },
          ]}
        />
        <div className="text-caption text-ink-soft mt-2">
          A doubling time entered as <span className="font-num text-ink">14 h</span> is shown as{' '}
          <Quantity
            value={14}
            unit="h"
            si={toSI(14, 'h')}
            mode={unitMode}
            className="text-ink font-medium"
          />
          .
        </div>
      </section>

      <section>
        <SectionTitle
          right={
            <span className="text-caption text-ink-soft inline-flex items-center gap-1.5">
              <Ruler size={13} aria-hidden /> record fields
            </span>
          }
        >
          Unit converter
        </SectionTitle>
        <Card className="p-3">
          <div className="grid gap-3 md:grid-cols-[240px_minmax(0,1fr)] items-start">
            <div>
              <label htmlFor="play-field" className="block text-caption text-ink-soft mb-1">
                Field
              </label>
              <select
                id="play-field"
                className="input"
                value={field}
                onChange={(e) => {
                  // Each option is a field the ontology names; a value naming no field leaves the field as it is.
                  const next = e.target.value;
                  if (!isFieldId(next)) return;
                  setField(next);
                  setQty(defaultFor(ONTOLOGY_BY_ID[next]));
                }}
              >
                {ONTOLOGY.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <p className="text-caption text-ink-soft mt-1.5 leading-snug">{def.definition}</p>
            </div>

            <div>
              <label htmlFor="play-value" className="block text-caption text-ink-soft mb-1">
                Value and unit
              </label>
              <QuantityField
                id="play-value"
                field={field}
                value={qty}
                onChange={(v) => {
                  if (v) setQty(v);
                }}
              />
              <dl className="mt-2 grid grid-cols-2 gap-2">
                <div className="rounded-input border border-line p-2">
                  <dt className="text-caption text-ink-soft">SI value</dt>
                  <dd className="font-num text-body mt-0.5">
                    {si.unit === '' ? (
                      <>
                        {fmt(si.value)} <span className="text-ink-soft">dimensionless</span>
                      </>
                    ) : (
                      <>
                        {fmt(si.value)} <span className="text-ink-soft">{si.unit}</span>
                      </>
                    )}
                  </dd>
                </div>
                <div className="rounded-input border border-line p-2">
                  <dt className="text-caption text-ink-soft">Standard unit</dt>
                  <dd className="font-num text-body mt-0.5">
                    {canonical === null ? (
                      <span className="text-signal-error">not convertible</span>
                    ) : (
                      <>
                        {fmt(canonical)}{' '}
                        <span className="text-ink-soft">
                          {def.canonicalUnit || 'dimensionless'}
                        </span>
                      </>
                    )}
                  </dd>
                </div>
              </dl>
              <div className="text-caption text-ink-soft mt-2">
                {fieldName(field)} is stored in{' '}
                <span className="font-num text-ink">{def.canonicalUnit || '(dimensionless)'}</span>. Fields do not
                have limits on values.
              </div>
            </div>
          </div>
        </Card>
      </section>

      <section>
        <SectionTitle>Record fields ({ONTOLOGY.length})</SectionTitle>
        {/*
          'curated': these definitions and canonical units are written by hand in
          core/openferment_core/schema/fields.yaml, the only source of the fields, and nothing in this table is
          modeled.
        */}
        <DataTable<ParameterDef>
          rows={ONTOLOGY}
          columns={columns}
          rowKey={(d) => d.id}
          tickOf={() => 'curated'}
          searchOf={(d) => `${d.name} ${d.id} ${d.canonicalUnit} ${d.definition}`}
          exportName="openferment-record-fields"
          exportNote="Fields are defined in core/openferment_core/schema/fields.yaml."
          maxHeight="520px"
          emptyTitle="No fields"
          emptyBody="Field definitions could not be loaded. Reload the page."
        />
      </section>
    </div>
  );
}

// ── corpus (owner) ─────────────────────────────────────────────────────

function CorpusSection() {
  const papers = useStore((s) => s.papers);
  const records = useStore((s) => s.records);
  const protocols = useStore((s) => s.protocols);
  const scenarios = useStore((s) => s.scenarios);
  const clearBrowserData = useStore((s) => s.clearBrowserData);
  const depositions = useStore((s) => s.depositions);
  const [confirm, setConfirm] = useState(false);
  const reviewer = useStore((s) => s.reviewer);
  const setReviewerName = useStore((s) => s.setReviewerName);

  const gold = useMemo(() => records.filter((r) => r.gold), [records]);
  const goldPapers = useMemo(() => new Set(gold.map((r) => r.paperId)).size, [gold]);
  const goldByField = useMemo(() => {
    const m = new Map<FieldId, number>();
    for (const r of gold) m.set(r.field, (m.get(r.field) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [gold]);
  const maxField = goldByField.length > 0 ? goldByField[0][1] : 1;

  return (
    <div className="space-y-6">
      <Callout kind="info" title="Owner settings">
        Changes here apply immediately. Clearing browser data can&rsquo;t be undone.
      </Callout>

      <section>
        <SectionTitle>Your name</SectionTitle>
        <Card className="p-3">
          <Row label="Your name">
            <input
              id="reviewer-name"
              type="text"
              value={reviewer}
              onChange={(e) => setReviewerName(e.target.value)}
              aria-label="Your name"
              autoComplete="name"
              className="w-full max-w-sm rounded border border-line bg-surface px-2 py-1 text-body"
            />
          </Row>
          <p className="text-body text-ink-soft mt-3 max-w-3xl">
            Your name is recorded with your decisions, runs, scenarios and inputs. Anyone with access to the project
            can see it. Review decisions require a name. This browser remembers it.
          </p>
        </Card>
      </section>

      <section>
        <SectionTitle
          right={
            <span className="text-caption text-ink-soft inline-flex items-center gap-1.5">
              <Database size={13} aria-hidden /> reference
            </span>
          }
        >
          Ontology
        </SectionTitle>
        <Card className="p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <div className="text-caption uppercase tracking-wide text-ink-soft">Fields</div>
              <div className="font-num text-display leading-tight">{ONTOLOGY.length}</div>
            </div>
            <div>
              <div className="text-caption uppercase tracking-wide text-ink-soft">
                Documents
              </div>
              <div className="font-num text-display leading-tight">{papers.length}</div>
            </div>
            <div>
              <div className="text-caption uppercase tracking-wide text-ink-soft">Records</div>
              <div className="font-num text-display leading-tight">{records.length}</div>
            </div>
          </div>
          <p className="text-body text-ink-soft mt-3 max-w-3xl">
            Each extracted value belongs to one of these fields and is converted to its standard unit. To add a field,
            edit{' '}
            <code className="font-mono text-caption">core/openferment_core/schema/fields.yaml</code>.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <LinkButton to="/settings/units" size="sm">
              <Ruler size={13} /> Open the field table
            </LinkButton>
            <Button
              size="sm"
              onClick={() =>
                exportCSV(
                  'openferment-record-fields.csv',
                  ['Field id', 'Name', 'Canonical unit', 'Definition'],
                  ONTOLOGY.map((d) => [d.id, d.name, d.canonicalUnit, d.definition]),
                )
              }
            >
              <Download size={13} /> Export ontology
            </Button>
          </div>
        </Card>
      </section>

      <section>
        <SectionTitle
          right={
            <span className="text-caption text-gold inline-flex items-center gap-1.5">
              <Award size={13} aria-hidden /> reviewer annotations
            </span>
          }
        >
          Reference set
        </SectionTitle>
        <Card className="p-3">
          {gold.length === 0 ? (
            <div className="text-body text-ink-soft">
              No records in the reference set. To add one, press <span className="kbd">G</span> in the review queue. Witness
              uses the reference set to score extraction.
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <div className="text-caption uppercase tracking-wide text-ink-soft">
                    Records
                  </div>
                  <div className="font-num text-display leading-tight">{gold.length}</div>
                </div>
                <div>
                  <div className="text-caption uppercase tracking-wide text-ink-soft">
                    Papers covered
                  </div>
                  <div className="font-num text-display leading-tight">
                    {goldPapers}
                    <span className="text-section-title text-ink-soft ml-1.5">
                      / {papers.length}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-caption uppercase tracking-wide text-ink-soft">
                    Fields covered
                  </div>
                  <div className="font-num text-display leading-tight">
                    {goldByField.length}
                    <span className="text-section-title text-ink-soft ml-1.5">
                      / {ONTOLOGY.length}
                    </span>
                  </div>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5">
                {goldByField.map(([f, n]) => (
                  <li key={f} className="grid grid-cols-[minmax(0,1fr)_120px_36px] items-center gap-2">
                    <span className="text-body truncate">{fieldName(f)}</span>
                    <Bar value={n} max={maxField} className="bg-gold" />
                    <span className="font-num text-caption text-right">{n}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3">
                <LinkButton to="/biorepo/witness" size="sm">
                  <Beaker size={13} /> Open Witness
                </LinkButton>
              </div>
            </>
          )}
        </Card>
      </section>

      <section>
        <SectionTitle>This browser&rsquo;s data</SectionTitle>
        <Card className="p-3">
          <p className="text-body text-ink-soft max-w-3xl">
            This browser stores your preferences and any changes not yet saved to the service. Clearing it does not
            affect data on the service.
          </p>
          <div className="mt-3">
            <Button onClick={() => setConfirm(true)}>
              <RotateCcw size={13} /> Clear this browser&rsquo;s data
            </Button>
          </div>
        </Card>
      </section>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Clear this browser’s data">
        <p className="text-body">
          This resets openFerment in this browser. Data on the service and files you downloaded are not affected.
        </p>
        <p className="text-body mt-2">
          Any depositions, review decisions, runbook locks, conversations and Guild entries not yet saved to the
          service will be permanently deleted.
        </p>
        <div className="text-caption text-ink-soft mt-2">
          In this browser now: <span className="font-num">{records.length}</span> record
          {records.length === 1 ? '' : 's'}, <span className="font-num">{protocols.length}</span> protocol
          {protocols.length === 1 ? '' : 's'}, <span className="font-num">{scenarios.length}</span> scenario
          {scenarios.length === 1 ? '' : 's'}, <span className="font-num">{depositions.length}</span> deposition
          {depositions.length === 1 ? '' : 's'}.
        </div>
        <div className="flex items-center justify-end gap-2 mt-4">
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              clearBrowserData();
              setConfirm(false);
            }}
          >
            <RotateCcw size={13} /> Clear this browser&rsquo;s data
          </Button>
        </div>
      </Modal>
    </div>
  );
}

// ── export center ──────────────────────────────────────────────────────

interface ExportRow {
  key: string;
  name: string;
  at: string;
  rows: number;
}

function ExportSection() {
  const exports = useStore((s) => s.exports);

  const rows = useMemo<ExportRow[]>(
    () => exports.map((e, i) => ({ ...e, key: `${i}-${e.name}-${e.at}` })),
    [exports],
  );

  const columns: Column<ExportRow>[] = [
    {
      key: 'name',
      header: 'File',
      priority: 1,
      render: (r) => <span className="font-num">{r.name}</span>,
      value: (r) => r.name,
    },
    {
      key: 'at',
      header: 'Generated',
      priority: 1,
      render: (r) => <span className="font-num">{r.at}</span>,
      value: (r) => r.at,
    },
    {
      key: 'rows',
      header: 'Rows',
      numeric: true,
      priority: 1,
      render: (r) => r.rows,
      value: (r) => r.rows,
    },
  ];

  const totalRows = rows.reduce((n, r) => n + r.rows, 0);

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle
          right={
            <span className="text-caption text-ink-soft font-num">
              {rows.length} files · {totalRows} rows
            </span>
          }
        >
          This session's exports
        </SectionTitle>
        <DataTable<ExportRow>
          rows={rows}
          columns={columns}
          rowKey={(r) => r.key}
          tickOf={() => 'user'}
          searchOf={(r) => `${r.name} ${r.at}`}
          exportName="openferment-export-log"
          maxHeight="420px"
          emptyTitle="Nothing exported yet"
          emptyBody="CSV exports appear here."
        />
        <Callout kind="warn" title="Provenance in exported files">
          CSV files begin with a <span className="font-num">{DISCLOSURE.length}</span>-line header that
          explains each provenance level. For example, unverified values have not been checked by a reviewer, and
          simulation results are marked as modeled. Text and Markdown exports include a similar header.
        </Callout>
      </section>
    </div>
  );
}

// ── about / colophon ───────────────────────────────────────────────────

type Fidelity = 'Full' | 'Authored' | 'Visual';

/** `fidelity` has the full honest phrase; `fidelityKind` reduces it to a badge colour. */
const FIDELITY_ROWS: { feature: string; fidelity: string; notes: string }[] = [
  {
    feature: 'Navigation, routing, deep links, command palette',
    fidelity: 'Full',
    notes:
      'Each screen has its own link. The command palette searches papers, parameters, protocols and actions.',
  },
  {
    feature: 'Theme, density, reduced motion',
    fidelity: 'Full',
    notes: 'Changes apply to all screens immediately.',
  },
  {
    feature: 'Data tables, including CSV export',
    fidelity: 'Full',
    notes:
      'Tables support sorting, filters, column visibility, keyboard navigation and CSV export.',
  },
  {
    feature: 'Search over the project’s documents',
    fidelity: 'Full, through the service when it is running',
    notes:
      'Sci RAG Kit searches the project’s documents and answers a question with the passages it cites. The search index is on the service’s machine. If the service is down, search does not work.',
  },
  {
    feature: 'Citations and source text',
    fidelity: 'Full',
    notes:
      'Citations open the source passage with the quote highlighted.',
  },
  {
    feature: 'Unit-aware fields and the SI toggle',
    fidelity: 'Full',
    notes: `Parsing, dimension checking and conversion work for all ${ONTOLOGY.length} record fields, including temperature offsets and the conversions that are not allowed.`,
  },
  {
    feature: 'Review queue',
    fidelity: 'Full, through the service when it is running',
    notes:
      'Decisions are saved after the service checks them. If the service is down, they are saved in this browser until it responds.',
  },
  {
    feature: 'Validation metrics',
    fidelity: 'Full, through the service when it is running',
    notes:
      'Witness compares extracted values with reviewer annotations. It needs an extraction run and at least one annotation.',
  },
  {
    feature: 'Leave-one-out evaluation',
    fidelity: 'Visual + explainer',
    notes: 'Not implemented.',
  },
  {
    feature: 'Organism strip plots',
    fidelity: 'Full',
    notes: 'Uses this project’s records and updates when records change.',
  },
  {
    feature: 'Protocol scaling and materials math',
    fidelity: 'Full',
    notes:
      'Amounts scale with batch size, with rounding for each material and stock-solution volumes.',
  },
  {
    feature: 'Deposition timers and summary',
    fidelity: 'Full',
    notes: 'Timers, checks, deviations and the run summary are in the browser.',
  },
  {
    feature: 'Protocol version diff',
    fidelity: 'Full',
    notes: 'Compares materials and steps between two versions.',
  },
  {
    feature: 'Protocol editor',
    fidelity: 'Full for editing and reordering; some validation examples',
    notes:
      'You can edit, reorder and save new versions. Some validation warnings are examples.',
  },
  {
    feature: 'Simulation results',
    fidelity: 'Full, through the service when it is running',
    notes:
      'A library plant or an openFerment flowsheet runs on BioSTEAM. The run is saved with its inputs and their sources, its tables, its SFF file and the software versions.',
  },
  {
    feature: 'Scenario compare',
    fidelity: 'Full',
    notes: 'Compares the newest runs of pinned scenarios.',
  },
  {
    feature: 'Agent chat',
    fidelity: 'Full, through the service when it is running',
    notes:
      'Postdoc uses its tools, then answers with a plan in which every number has a source and every estimate is marked. Conversations are saved on the service, so a follow-up remembers them. If the service is down, Postdoc says how to start it.',
  },
  {
    feature: 'Ingest pipeline',
    fidelity: 'Full, through the service when it is running',
    notes:
      'Intake collects a paper by its PMCID, DOI, PMID, OSTI or SGD id, an uploaded file or pasted text. It splits the text into passages and indexes them for search. Extraction is a separate step. If the service is down, nothing is collected.',
  },
  {
    feature: 'Learn lessons and checkpoints',
    fidelity: 'Full',
    notes:
      'This version comes with no lessons. Navigation, live embeds, quiz grading and progress tracking work for any lesson in the project’s catalogue. Passing a lesson is recorded in the ledger.',
  },
  {
    feature: 'Guided tour',
    fidelity: 'Full',
    notes: 'Six stops on the live screens.',
  },
  {
    feature: 'Jobs tray',
    fidelity: 'Full for fetches and extractions',
    notes:
      'Progress for imports and extractions comes from the service. Progress for other jobs is simulated in the browser.',
  },
  {
    feature: 'Authentication, API keys, sharing',
    fidelity: 'Visual',
    notes: 'There are no accounts, API tokens or sharing. Your name identifies your work but does not sign you in.',
  },
  {
    feature: 'PDF display',
    fidelity: 'Visual',
    notes:
      'The reader shows a document as the passages saved for it. PDFs are not displayed.',
  },
];

const FIDELITY_STYLE: Record<Fidelity, string> = {
  Full: 'text-accent border-accent/45',
  Authored: 'text-signal-info border-signal-info/45',
  Visual: 'text-signal-warn border-signal-warn/45',
};

function fidelityKind(f: string): Fidelity {
  // A feature that runs for real (a model call, the service's own metrics) is Full, however its label begins.
  if (f.startsWith('Full') || f.startsWith('Real')) return 'Full';
  if (f.startsWith('Authored')) return 'Authored';
  return 'Visual';
}

function AboutSection() {
  const papers = useStore((s) => s.papers);
  const records = useStore((s) => s.records);

  const counts = useMemo(() => {
    const c: Record<Fidelity, number> = { Full: 0, Authored: 0, Visual: 0 };
    for (const r of FIDELITY_ROWS) c[fidelityKind(r.fidelity)]++;
    return c;
  }, []);

  // Counted from the open project rather than written down.
  const decided = useMemo(() => {
    let verified = 0;
    let gold = 0;
    for (const r of records) {
      if (r.gold) gold++;
      else if (r.status === 'verified') verified++;
    }
    return { verified, gold };
  }, [records]);

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle>About this project</SectionTitle>
        <Callout kind="warn" title="Data and results">
          <ul className="space-y-1.5 mt-1">
            <li>
              <span className="font-medium">openFerment includes no project data.</span> The open
              project holds <span className="font-num">{papers.length}</span> documents and{' '}
              <span className="font-num">{records.length}</span> extraction records. Of the records, <span className="font-num">{decided.verified}</span> are verified by a reviewer,{' '}
              <span className="font-num">{decided.gold}</span> are in the reference set, and the others are
              unverified. Check a value against its source before you cite it.
            </li>
            <li>
              <span className="font-medium">Extracted values need review.</span> They are unverified
              until a reviewer accepts or edits them. Witness compares them with reviewer annotations.
            </li>
            <li>
              <span className="font-medium">Projects are stored on the service.</span> Documents, records, decisions,
              runs, studies and conversations are stored in the service database. This browser stores preferences and
              unsaved changes. There are no accounts.
            </li>
            <li>
              <span className="font-medium">BioSTEAM calculates process economics.</span> A minimum selling price is
              a model result that depends on its inputs and assumptions. Check them before you use a price for
              planning.
            </li>
            <li>
              <span className="font-medium">Postdoc uses an AI model.</span>{' '}
              Numbers in its answers show their source: a record, a calculated result or an estimate by the AI model.
              Postdoc is unavailable when the service is down.
            </li>
          </ul>
        </Callout>
      </section>

      <section>
        <SectionTitle
          right={
            <Button
              size="sm"
              onClick={() =>
                exportCSV(
                  'openferment-fidelity-matrix.csv',
                  ['Feature', 'Fidelity', 'Notes'],
                  FIDELITY_ROWS.map((r) => [r.feature, r.fidelity, r.notes]),
                )
              }
            >
              <Download size={13} /> Export
            </Button>
          }
        >
          Feature status
        </SectionTitle>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-ink-soft mb-2">
          <span className="inline-flex items-center gap-1.5">
            <span className="chip text-accent border-accent/45">Full</span>
            works with project data:{' '}
            <span className="font-num">{counts.Full}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="chip text-signal-info border-signal-info/45">Authored</span>
            uses sample content:{' '}
            <span className="font-num">{counts.Authored}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="chip text-signal-warn border-signal-warn/45">Visual</span>
            not implemented:{' '}
            <span className="font-num">{counts.Visual}</span>
          </span>
        </div>
        <Card className="overflow-x-auto">
          <table className="w-full border-collapse" style={{ fontSize: 'var(--table-fs)' }}>
            <caption className="sr-only">
              Status of each feature in openFerment
            </caption>
            <thead>
              <tr className="bg-surface-1 border-b border-line">
                <th className="text-left text-caption font-medium text-ink-soft px-3 py-2 w-[28%]">
                  Feature
                </th>
                <th className="text-left text-caption font-medium text-ink-soft px-3 py-2 w-[22%]">
                  Fidelity
                </th>
                <th className="text-left text-caption font-medium text-ink-soft px-3 py-2">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody>
              {FIDELITY_ROWS.map((r) => {
                const kind = fidelityKind(r.fidelity);
                return (
                  <tr key={r.feature} className="border-b border-line/70 last:border-0 align-top">
                    <td className="px-3 py-2">{r.feature}</td>
                    <td className="px-3 py-2">
                      <span className={cx('chip', FIDELITY_STYLE[kind])}>{r.fidelity}</span>
                    </td>
                    <td className="px-3 py-2 text-ink-soft">{r.notes}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </section>

      <section>
        <SectionTitle
          right={
            <span className="text-caption text-ink-soft inline-flex items-center gap-1.5">
              <Info size={13} aria-hidden /> details
            </span>
          }
        >
          Version and configuration
        </SectionTitle>
        <Card className="p-3">
          <Row label="App version">
            <span className="font-num">openFerment {APP_VERSION}</span> — {RELEASE}, the base
          </Row>
          <Row label="Project">
            <span className="font-num">{papers.length}</span> documents, {' '}
            <span className="font-num">{records.length}</span> extraction records,{' '}
            <span className="font-num">{ONTOLOGY.length}</span> record fields
          </Row>
          <Row label="Extractor">
            Extraction run claude-1. Results are unverified until reviewed.
          </Row>
          <Row label="Agent">
            Postdoc, through openferment-core. Models are set in the service&rsquo;s routing table.
          </Row>
          <Row label="Retrieval">
            Sci RAG Kit indexes and searches project documents on the service.
          </Row>
          <Row label="Storage">
            Projects are stored in the service database. Preferences and unsaved changes are stored in this browser
            (IndexedDB). openFerment uses no cookies or telemetry.
          </Row>
          <Row label="Type">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block w-[3px] h-4 rounded-[1px]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(to bottom, rgb(var(--signal-warn)) 0 3px, transparent 3px 6px)',
                }}
                aria-hidden
              />
              {RELEASE}: runs on one computer for one user.
            </span>
          </Row>
        </Card>
      </section>
    </div>
  );
}

// ── screen ─────────────────────────────────────────────────────────────

export default function Settings({ section }: { section: string }) {
  const active = SECTIONS.some((s) => s.id === section) ? section : 'appearance';
  const def = SECTIONS.find((s) => s.id === active)!;

  return (
    <div>
      <PageHeader eyebrow="Settings" title={def.label} subtitle={def.blurb} />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[208px_minmax(0,1fr)] items-start">
        <nav aria-label="Settings sections" className="min-w-0">
          <ul className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
            {SECTIONS.map((s) => {
              const on = s.id === active;
              return (
                <li key={s.id}>
                  <a
                    href={href(`/settings/${s.id}`)}
                    aria-current={on ? 'page' : undefined}
                    className={cx(
                      'flex items-center gap-2 rounded-btn px-2.5 py-1.5 text-body whitespace-nowrap transition-colors',
                      on
                        ? 'bg-accent-wash text-accent font-medium'
                        : 'text-ink-soft hover:text-ink hover:bg-ink-soft/[0.06]',
                    )}
                  >
                    {s.id === 'appearance' && <Sun size={14} aria-hidden />}
                    {s.id === 'units' && <Ruler size={14} aria-hidden />}
                    {s.id === 'corpus' && <Database size={14} aria-hidden />}
                    {s.id === 'guild' && <ShieldCheck size={14} aria-hidden />}
                    {s.id === 'figures' && <ChartScatter size={14} aria-hidden />}
                    {s.id === 'export' && <Download size={14} aria-hidden />}
                    {s.id === 'about' && <Moon size={14} aria-hidden />}
                    {s.id === 'architecture' && <Layers size={14} aria-hidden />}
                    <span className="truncate">{s.label}</span>
                    {s.owner && (
                      <span className="text-[10px] uppercase tracking-wide text-ink-soft border border-line rounded-input px-1">
                        owner
                      </span>
                    )}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          {active === 'appearance' && <AppearanceSection />}
          {active === 'units' && <UnitsSection />}
          {active === 'corpus' && <CorpusSection />}
          {active === 'guild' && <GuildPolicySection />}
          {active === 'figures' && <FiguresSection />}
          {active === 'export' && <ExportSection />}
          {active === 'about' && <AboutSection />}
        </div>
      </div>
    </div>
  );
}
