// The Directory (ADR-025): every tool on one page, each opened in the open project.
import { NoProject } from '@/components/ServiceNotice';
import { PlannedCard } from '@/components/PlannedCard';
import { cx } from '@/components/ui';
import { GROUPS, HELD, TOOLS, type HeldPlace, type Place } from '@/data/nav';
import { plural } from '@/workspace/format';
import { useStore } from '@/store';

const GRID = 'grid gap-3 grid-cols-[repeat(auto-fill,minmax(224px,1fr))]';

export default function Directory() {
  const projectId = useStore((s) => s.projectId);
  const waiting = useStore((s) => s.records.filter((r) => r.status === 'unverified').length);
  const planned = useStore((s) => s.ui.planned);
  const setUI = useStore((s) => s.setUI);
  const opens = (to: string) => `#${projectId ? `/p/${encodeURIComponent(projectId)}` : ''}${to}`;
  const card = (t: Place) => (
    <li key={t.to}>
      <a className="card h-full min-h-[116px] p-4 flex gap-3 hover:!border-accent/60" href={opens(t.to)} data-testid="tool-card">
        <span className={cx('w-9 h-9 shrink-0 rounded-btn grid place-items-center', t.label === 'Postdoc' ? 'bg-violet/10 text-violet' : 'bg-accent-wash text-accent')}>
          <t.icon size={18} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-heading font-semibold">{t.label}</span>
          <span className="block mt-0.5 text-table-dense text-ink-soft">{t.does}</span>
          {t.to === '/guild' && waiting > 0 && <span className="block mt-1 text-table-dense">{plural(waiting, 'value')} waiting</span>}
        </span>
      </a>
    </li>
  );
  const held = (p: HeldPlace) => (
    <li key={p.to}>
      <PlannedCard place={p} href={opens(p.to)} />
    </li>
  );
  const headed: { head: string; tools: Place[]; held: HeldPlace[] }[] = [
    ...GROUPS.map((g) => ({ head: g, tools: TOOLS.filter((t) => t.group === g), held: HELD.filter((p) => p.group === g) })),
    { head: 'Map', tools: [], held: HELD.filter((p) => p.home === 'map') },
    { head: 'Flowsheet', tools: [], held: HELD.filter((p) => p.home === 'flowsheet') },
  ];
  return (
    <div data-testid="directory">
      <h1 className="font-serif text-page-title font-semibold leading-tight mb-4">Directory</h1>
      <NoProject />
      {planned ? (
        headed.map((g) => (
          <section key={g.head} className="mb-6">
            <h2 className="text-heading font-semibold mb-2">{g.head}</h2>
            <ul className={GRID}>
              {g.tools.map(card)}
              {g.held.map(held)}
            </ul>
          </section>
        ))
      ) : (
        <ul className={GRID}>{TOOLS.map(card)}</ul>
      )}
      <div className="mt-6 pt-4 border-t border-line flex gap-6 text-control leading-5">
        <a className="hover:text-accent" href={opens('/settings')}>
          Settings
        </a>
        <button type="button" className="hover:text-accent" onClick={() => setUI({ helpOpen: true })}>
          Keyboard shortcuts
        </button>
      </div>
    </div>
  );
}
