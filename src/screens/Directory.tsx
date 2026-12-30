// The Directory (ADR-025): every tool on one page, each opened in the open project.
import { NoProject } from '@/components/NoProject';
import { cx } from '@/components/ui';
import { TOOLS } from '@/data/nav';
import { plural } from '@/workspace/format';
import { useStore } from '@/store';

export default function Directory() {
  const projectId = useStore((s) => s.projectId);
  const waiting = useStore((s) => s.records.filter((r) => r.status === 'unverified').length);
  const setUI = useStore((s) => s.setUI);
  const opens = (to: string) => `#${projectId ? `/p/${encodeURIComponent(projectId)}` : ''}${to}`;
  return (
    <div className="max-w-[1200px] mx-auto pt-4" data-testid="directory">
      <h1 className="font-serif text-page-title font-semibold leading-tight mb-4">Directory</h1>
      <NoProject />
      <ul className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(224px,1fr))]">
        {TOOLS.map((t) => (
          <li key={t.to}>
            <a className="card h-full min-h-[116px] p-4 flex gap-3 hover:!border-accent/60" href={opens(t.to)} data-testid="tool-card">
              <span className={cx('w-9 h-9 shrink-0 rounded-md grid place-items-center', t.label === 'Postdoc' ? 'bg-violet/10 text-violet' : 'bg-accent-wash text-accent')}>
                <t.icon size={18} aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] leading-[20px] font-semibold">{t.label}</span>
                <span className="block mt-0.5 text-[13px] leading-[18px] text-ink-soft">{t.does}</span>
                {t.to === '/guild' && waiting > 0 && <span className="block mt-1 text-[13px] leading-[18px]">{plural(waiting, 'value')} waiting</span>}
              </span>
            </a>
          </li>
        ))}
      </ul>
      <div className="mt-6 pt-4 border-t border-line flex gap-6 text-[13.5px]">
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
