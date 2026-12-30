// Settings: how this browser draws the application, the name a person signs with and what the browser holds, and what
// is running. Guild policy, Figure grammar and the Interface kit open at their addresses.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Database, Info, RotateCcw, Sun, type LucideIcon } from 'lucide-react';
import { version } from '../../package.json';
import { useStore, provenanceOf, guildView, actingIdOf, type Density, type Theme } from '@/store';
import { policyOf } from '@/engine/competence';
import { Tick } from '@/components/Provenance';
import { Button, Callout, Card, Modal, PageHeader, SectionTitle, cx } from '@/components/ui';
import { FiguresSection } from './SettingsFigures';
import { KitSection } from './SettingsKit';
import { fieldName } from '@/data/ontology';
import type { GateMode, GuildPolicy } from '@/lib/guild';
import { runnable } from '@/lib/library';
import { keepSwitch } from '@/lib/durable';
import { ServiceDown } from '@/lib/http';
import { PostdocDown, postdocHealth } from '@/lib/postdoc';
import { libraryShelf } from '@/lib/studies';
import { fmt } from '@/engine/units';
import { plural } from '@/workspace/format';
import { href } from '@/router';

const TABS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: 'appearance', label: 'Appearance', icon: Sun },
  { id: 'corpus', label: 'Your name and data', icon: Database },
  { id: 'about', label: 'About', icon: Info },
];

/** The pages reached by their address alone. */
const UNLISTED: Record<string, { label: string; blurb: string }> = {
  guild: {
    label: 'Guild policy',
    blurb:
      'Whether steps can continue without a qualified operator, and how often critical skills are checked. Set by the lead for all devices.',
  },
  figures: {
    label: 'Figure grammar',
    blurb: 'Chart symbols and line styles for measurements, limits, simulations and provenance.',
  },
  kit: {
    label: 'Interface kit',
    blurb: 'The type, colours, controls and states the screens share, in the theme you have chosen.',
  },
};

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
  const planned = useStore((s) => s.ui.planned);
  const setUI = useStore((s) => s.setUI);
  const records = useStore((s) => s.records);
  const previewRecords = records.slice(0, 3);

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle>Theme</SectionTitle>
        <RadioCards<Theme>
          name="theme"
          label="Theme"
          value={theme}
          onChange={(v) => setUI({ theme: v })}
          className="grid-cols-2"
          options={[
            {
              value: 'bench',
              label: 'Light',
              preview: <Swatches colors={['#F4F6F3', '#FFFFFF', '#2E6B4F', '#B07C22', '#1C221E']} />,
            },
            {
              value: 'night',
              label: 'Dark',
              preview: <Swatches colors={['#101613', '#171E1A', '#6FAE8F', '#D3A24C', '#E6EBE7']} />,
            },
          ]}
        />
      </section>

      <section>
        <SectionTitle>Density</SectionTitle>
        <div className="grid gap-3 grid-cols-[minmax(0,1fr)_260px] items-start">
          <RadioCards<Density>
            name="density"
            label="Density"
            value={density}
            onChange={(v) => setUI({ density: v })}
            className="grid-cols-2"
            options={[
              { value: 'comfortable', label: 'Comfortable' },
              { value: 'dense', label: 'Dense' },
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
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              className="shrink-0"
              checked={reducedMotion}
              onChange={(e) => {
                setUI({ reducedMotion: e.target.checked });
                keepSwitch('calm', e.target.checked);
              }}
            />
            <span className="text-body font-medium">Reduce motion</span>
          </label>
        </Card>
      </section>

      <section>
        <SectionTitle right={<a className="text-table-dense text-accent hover:underline" href={href('/settings/kit')}>Interface kit</a>}>
          Planned work
        </SectionTitle>
        <Card className="p-3">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              className="shrink-0"
              checked={planned}
              onChange={(e) => {
                setUI({ planned: e.target.checked });
                keepSwitch('planned', e.target.checked);
              }}
            />
            <span className="text-body font-medium">Show planned tools and views</span>
          </label>
        </Card>
      </section>
    </div>
  );
}

// ── your name and data ─────────────────────────────────────────────────

function NameAndDataSection() {
  const records = useStore((s) => s.records);
  const scenarios = useStore((s) => s.scenarios);
  const clearBrowserData = useStore((s) => s.clearBrowserData);
  const depositions = useStore((s) => s.depositions);
  const [confirm, setConfirm] = useState(false);
  const reviewer = useStore((s) => s.reviewer);
  const setReviewerName = useStore((s) => s.setReviewerName);

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle>Your name</SectionTitle>
        <Card className="p-3">
          <input
            id="reviewer-name"
            type="text"
            value={reviewer}
            onChange={(e) => setReviewerName(e.target.value)}
            aria-label="Your name"
            autoComplete="name"
            className="input w-full max-w-sm"
          />
          <p className="text-body text-ink-soft mt-3 max-w-3xl">
            Your name is recorded with your decisions, runs, scenarios and inputs. Anyone with access to the project
            can see it. Review decisions require a name. This browser remembers it.
          </p>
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
          {records.length === 1 ? '' : 's'}, <span className="font-num">{scenarios.length}</span> scenario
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

// ── about ──────────────────────────────────────────────────────────────

/** What the service answers `ask`, null while it is awaited, or the failure in words. An `ask` of null waits. */
function useRead<T extends object>(ask: ((signal: AbortSignal) => Promise<T>) | null): T | string | null {
  const [read, setRead] = useState<T | string | null>(null);
  useEffect(() => {
    if (!ask) return;
    const ctrl = new AbortController();
    ask(ctrl.signal).then(setRead, (e: unknown) => {
      if (!ctrl.signal.aborted) setRead(e instanceof ServiceDown || e instanceof PostdocDown ? `${e.message} ${e.remedy}` : String(e));
    });
    return () => ctrl.abort();
  }, [ask]);
  return read;
}

function PostdocModel() {
  const health = useRead(postdocHealth);
  if (health === null) return <>Loading</>;
  if (typeof health === 'string') return <>{health}</>;
  return (
    <>
      <span className="font-num">{health.model}</span>
      {health.fallbackModel && health.fallbackModel !== health.model && (
        <>
          , or if unavailable <span className="font-num">{health.fallbackModel}</span>
        </>
      )}
      {!health.hasKey && '. No API key is set, so Postdoc cannot answer.'}
    </>
  );
}

/** The plants, and the configurations of a plant, that BioSTEAM could not build here, each with the package's reason on it. */
function FailedPlants() {
  const project = useStore((s) => s.projectId);
  const shelf = useRead(project ? libraryShelf : null);
  if (!project) return <>Open a project to list them.</>;
  if (shelf === null) return <>Loading</>;
  if (typeof shelf === 'string') return <>{shelf}</>;
  const plants = shelf.plants.map((plant) => ({ plant, failed: runnable(plant).failed })).filter((x) => x.failed.length > 0);
  if (plants.length === 0) return <>None</>;
  return (
    <ul className="space-y-1">
      {plants.map(({ plant, failed }) => {
        const title = plant.title ?? plant.id;
        return (
          <li key={plant.id}>
            {failed.map((f, i) => (
              <span key={f.configuration ?? ''} title={f.error}>
                {i > 0 ? '; ' : title}
                {i === 0 && f.configuration && ': '}
                {f.configuration}
              </span>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

function AboutSection() {
  const papers = useStore((s) => s.papers);
  const records = useStore((s) => s.records);
  const project = useStore((s) => s.projectId);

  // Counted from the open project, each record in one group.
  const counts = useMemo(() => {
    const gold = records.filter((r) => r.gold).length;
    const of = (status: string) => records.filter((r) => !r.gold && r.status === status).length;
    const groups: [number, string][] = [[of('unverified'), 'unverified'], [of('verified'), 'verified by a reviewer'], [gold, 'in the reference set'], [of('rejected'), 'rejected']];
    return groups.filter(([n]) => n > 0).map(([n, words]) => `${n} ${words}`);
  }, [records]);

  return (
    <div className="space-y-6">
      <Card className="p-3" data-testid="about">
        <Row label="Version">
          openFerment <span className="font-num">{version}</span>
        </Row>
        <Row label="Postdoc’s model">
          <PostdocModel />
        </Row>
        <Row label="Plants that failed to build">
          <FailedPlants />
        </Row>
      </Card>

      <section>
        <SectionTitle>Data and results</SectionTitle>
        <Callout kind="warn">
          <ul className="space-y-1.5">
            {project && (
              <li>
                The open project holds {plural(papers.length, 'document')} and {plural(records.length, 'extracted value')}
                {records.length > 0 && `: ${counts.join(', ')}`}. Check a value against its source before you cite it.
              </li>
            )}
            <li>
              <span className="font-medium">Extracted values need review.</span> They are unverified
              until a reviewer accepts or edits them. Extraction scores compare them with reviewer annotations.
            </li>
            <li>
              <span className="font-medium">Projects are stored on the service.</span> Documents, records, decisions,
              runs, scenarios and conversations are stored in the service database. This browser stores preferences
              and unsaved changes. There are no accounts, cookies or telemetry.
            </li>
            <li>
              <span className="font-medium">BioSTEAM calculates process economics.</span> A minimum selling price is
              a model result that depends on its inputs and assumptions. Check them before you use a price for
              planning.
            </li>
            <li>
              <span className="font-medium">Postdoc uses an AI model.</span>{' '}
              Numbers in its answers show their source: a record, a calculated result or an estimate by the AI model.
            </li>
          </ul>
        </Callout>
      </section>
    </div>
  );
}

// ── screen ─────────────────────────────────────────────────────────────

export default function Settings({ section }: { section: string }) {
  const unlisted = UNLISTED[section];
  const active = unlisted || TABS.some((s) => s.id === section) ? section : 'appearance';

  return (
    <div>
      <PageHeader eyebrow="Settings" title={unlisted?.label ?? TABS.find((s) => s.id === active)!.label} subtitle={unlisted?.blurb} />

      <div className="grid grid-cols-[208px_minmax(0,1fr)] gap-6 items-start">
        <nav aria-label="Settings sections">
          <ul className="flex flex-col gap-1">
            {TABS.map((s) => {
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
                    <s.icon size={14} aria-hidden />
                    {s.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          {active === 'appearance' && <AppearanceSection />}
          {active === 'corpus' && <NameAndDataSection />}
          {active === 'guild' && <GuildPolicySection />}
          {active === 'figures' && <FiguresSection />}
          {active === 'kit' && <KitSection />}
          {active === 'about' && <AboutSection />}
        </div>
      </div>
    </div>
  );
}
