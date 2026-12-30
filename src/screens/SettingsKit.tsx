// The interface kit, at /settings/kit: every named size, radius, shadow and colour, and the shared controls, drawn from
// the classes and components the screens use. Sizes are read off the drawn sample.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '@/store';
import { Inbox } from 'lucide-react';
import { OwnerTabs } from '@/components/OwnerTabs';
import { PlannedCard } from '@/components/PlannedCard';
import { ProvenanceLegend } from '@/components/Provenance';
import { Button, Callout, Card, SectionTitle, StateBlock, cx } from '@/components/ui';
import { HELD, plannedWords } from '@/data/nav';
import { href } from '@/router';

const TYPE = ['text-hero', 'text-display', 'text-page-title', 'text-section-title', 'text-reading', 'text-heading', 'text-body', 'text-control', 'text-table-dense', 'text-label', 'text-caption', 'text-small'];
const FACES = [
  { cls: 'font-sans', use: 'IBM Plex Sans: titles, labels, controls' },
  { cls: 'font-serif', use: 'Spectral: papers, lessons and other reading text' },
  { cls: 'font-mono', use: 'IBM Plex Mono: tags, ids and values' },
];
const RADII = ['rounded-tag', 'rounded-input', 'rounded-btn', 'rounded-card', 'rounded-panel'];
const SHADOWS = [
  { cls: 'shadow-float', use: 'A card over the map or the flowsheet' },
  { cls: 'shadow-overlay', use: 'A menu, a sheet or a dialog' },
  { cls: 'shadow-tip', use: 'A reading under the pointer' },
];
const COLOURS: { use: string; cls: string[] }[] = [
  { use: 'The page, a card and the flowsheet’s paper', cls: ['bg-surface-0', 'bg-surface-1', 'bg-sheet'] },
  { use: 'Text, secondary text and borders', cls: ['bg-ink', 'bg-ink-soft', 'bg-line'] },
  { use: 'A link, the selected item on a page, verified evidence', cls: ['bg-accent', 'bg-accent-wash'] },
  { use: 'The next action, and the lit place in the bar', cls: ['bg-lime'] },
  { use: 'The thing under investigation: a probe, a question to Postdoc, a difference between two runs', cls: ['bg-violet', 'bg-violet-wash'] },
  { use: 'A bench measurement', cls: ['bg-gold'] },
  { use: 'An assumption, a failure or rejection, and a computed result', cls: ['bg-signal-warn', 'bg-signal-error', 'bg-signal-info'] },
  { use: 'Process flow, and a stream that closes a recycle', cls: ['bg-[rgb(var(--pipe))]', 'bg-[rgb(var(--pipe-return))]'] },
  { use: 'The bar, a selected segment, a tag on the drawing', cls: ['bg-frame', 'bg-frame-2', 'bg-frame-line', 'bg-frame-ink', 'bg-frame-soft'] },
];
const PLANNED = HELD.find((p) => p.state === 'planned')!;
const nameOf = (cls: string) => cls.replace(/^(text|rounded|shadow|bg)-/, '').replace(/\[rgb\(var\(--(.+)\)\)\]/, '$1');

/** A sample with its class name and what the browser computed for it. */
function Measured({ cls, read, children }: { cls: string; read: (s: CSSStyleDeclaration) => string; children: (ref: React.RefObject<HTMLDivElement>) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState('');
  useLayoutEffect(() => setSaid(read(getComputedStyle(ref.current!))), [read]);
  return (
    <div className="flex items-center gap-4">
      <span className="w-40 shrink-0 text-caption text-ink-soft">
        <span className="font-num text-ink">{nameOf(cls)}</span> {said}
      </span>
      {children(ref)}
    </div>
  );
}
const typeOf = (s: CSSStyleDeclaration) => `${parseFloat(s.fontSize)} on ${parseFloat(s.lineHeight)}`;
const radiusOf = (s: CSSStyleDeclaration) => `${parseFloat(s.borderTopLeftRadius)} px`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[160px_minmax(0,1fr)] gap-4 items-start">
      <div className="text-caption text-ink-soft pt-1.5">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function KitSection() {
  const [segment, setSegment] = useState('First');
  const shown = useStore((s) => s.ui.planned);
  return (
    <div className="space-y-8 max-w-[900px]" data-testid="kit">
      <section>
        <SectionTitle>Type</SectionTitle>
        <div className="space-y-2">
          {TYPE.map((cls) => (
            <Measured key={cls} cls={cls} read={typeOf}>
              {(ref) => <div ref={ref} className={cls}>Beer column to stripper</div>}
            </Measured>
          ))}
          {FACES.map((f) => (
            <Row key={f.cls} label={f.cls.replace('font-', '')}>
              <span className={cx('text-reading', f.cls)}>{f.use}</span>
            </Row>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle>Colour</SectionTitle>
        <ul className="space-y-2">
          {COLOURS.map((c) => (
            <li key={c.use} className="flex items-center gap-4 text-body">
              <span className="w-[260px] shrink-0 flex gap-1.5">
                {c.cls.map((cls) => <i key={cls} className={cx('w-11 h-7 rounded-input border border-line', cls)} title={nameOf(cls)} />)}
              </span>
              {c.use}
            </li>
          ))}
        </ul>
        <div className="mt-4"><ProvenanceLegend /></div>
      </section>

      <section>
        <SectionTitle>Radius and shadow</SectionTitle>
        <div className="grid grid-cols-2 gap-x-8 gap-y-3">
          <div className="space-y-2">
            {RADII.map((cls) => (
              <Measured key={cls} cls={cls} read={radiusOf}>
                {(ref) => <div ref={ref} className={cx('w-20 h-9 border border-ink-soft', cls)} />}
              </Measured>
            ))}
          </div>
          <div className="space-y-3">
            {SHADOWS.map((s) => (
              <div key={s.cls} className={cx('rounded-card border border-line bg-surface-1 px-3 py-2 text-body', s.cls)}>
                <span className="font-num text-caption">{nameOf(s.cls)}</span> {s.use}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <SectionTitle>Controls</SectionTitle>
        <div className="space-y-3">
          <Row label="Next action, one per screen"><button type="button" className="btn btn-primary">Run</button></Row>
          <Row label="Other actions">
            <span className="flex gap-2">
              <Button>Export</Button>
              <Button size="sm">Export</Button>
              <Button disabled>Export</Button>
              <button type="button" className="btn btn-violet">Ask</button>
            </span>
          </Row>
          <Row label="Segments: the mode of one view">
            <div className="of-float p-[2px] inline-flex" role="radiogroup" aria-label="Sample segments">
              {['First', 'Second'].map((x) => (
                <button key={x} type="button" role="radio" aria-checked={segment === x} className="of-tool !h-7" onClick={() => setSegment(x)}>{x}</button>
              ))}
            </div>
          </Row>
          <Row label="Tabs: the page inside a tool">
            <OwnerTabs
              tabs={[
                { label: 'Interface kit', to: '/settings/kit' },
                { label: 'Figure grammar', to: '/settings/figures' },
                { label: PLANNED.label, to: PLANNED.to, planned: plannedWords(PLANNED) },
              ]}
            />
          </Row>
          <Row label="Field"><input className="input w-60" aria-label="Sample field" defaultValue="Text" /></Row>
          <Row label="Chip and key"><span className="flex gap-2 items-center"><span className="chip">Chip</span><kbd className="kbd">K</kbd></span></Row>
          <Row label="Containers">
            <div className="flex gap-4">
              <Card className="p-3 text-body">On a page</Card>
              <div className="of-float p-3 text-body">Over a canvas</div>
            </div>
          </Row>
          <Row label="Callouts">
            <div className="space-y-2">
              <Callout kind="info">Information that changes what the reader does.</Callout>
              <Callout kind="warn">An assumption or a limitation.</Callout>
            </div>
          </Row>
        </div>
      </section>

      <section>
        <SectionTitle>States</SectionTitle>
        <div className="space-y-3">
          <Row label="Loading"><StateBlock state="loading" title="Loading the runs." /></Row>
          <Row label="Empty"><Card><StateBlock icon={<Inbox size={20} />} title="No scenarios yet" action={<Button>New scenario</Button>} /></Card></Row>
          <Row label="Missing value"><span className="text-body text-ink-soft">not recorded</span></Row>
          <Row label="Zero"><span className="text-body font-num">0</span></Row>
          <Row label="Unavailable"><StateBlock state="unavailable" title="Postdoc has no API key." /></Row>
          <Row label="Failed"><StateBlock state="failed" title="The run failed." body="The reason the service gives." action={<Button>Run it again</Button>} /></Row>
          <Row label="Read only"><p className="text-body text-ink-soft">Read only. You can trace and pin values.</p></Row>
          <Row label="Planned"><div className="w-[280px]"><PlannedCard place={PLANNED} href={shown ? href(PLANNED.to) : undefined} /></div></Row>
        </div>
      </section>
    </div>
  );
}
