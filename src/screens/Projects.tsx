// Intake's list of projects, and the one form that makes a project. It is outside every project, so it opens with none.
import { useState, type FormEvent } from 'react';
import { OwnerTabs } from '@/components/OwnerTabs';
import { ProposalsCard } from '@/components/ProposalsCard';
import { Button, Card, PageHeader, StateBlock, cx } from '@/components/ui';
import { INTAKE_TABS } from '@/data/tabs';
import { askName } from '@/lib/askName';
import { useStore } from '@/store';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Projects() {
  const projects = useStore((s) => s.projects);
  const projectId = useStore((s) => s.projectId);
  return (
    <div data-testid="projects">
      <PageHeader eyebrow="Intake" title="Projects" subtitle="A project holds its own documents, plants, runs and conversations." />
      {projectId && <OwnerTabs tabs={INTAKE_TABS} />}
      <div className="grid gap-5 items-start xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {projects ? (
            projects.length > 0 && (
              <ul className="space-y-2" aria-label="Projects">
                {projects.map((p) => (
                  <li key={p.id} className={cx('card px-4 py-3 flex items-center gap-4', p.id === projectId && '!border-accent')} aria-current={p.id === projectId || undefined} data-testid="project-row">
                    <div className="min-w-0 flex-1">
                      <div className="text-heading font-semibold truncate" title={p.name}>
                        {p.name}
                      </div>
                      {p.description && (
                        <div className="text-table-dense text-ink-soft truncate" title={p.description}>
                          {p.description}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 text-table-dense text-ink-soft">
                      created <span className="font-num">{day(p.createdAt)}</span>
                    </span>
                    <a className="btn shrink-0" href={`#/p/${encodeURIComponent(p.id)}`} aria-label={`Open ${p.name}`} data-testid="open-project">
                      Open
                    </a>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <StateBlock state="loading" title="Loading the projects." />
          )}
          {projectId && <ProposalsCard />}
        </div>
        {projects && <NewProject first={projects.length === 0} />}
      </div>
    </div>
  );
}

function NewProject({ first }: { first: boolean }) {
  const createProject = useStore((s) => s.createProject);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = !!name.trim() && !busy;
  const make = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !(await askName())) return;
    setBusy(true);
    setProblem(null);
    try {
      await createProject({ name: name.trim(), description: description.trim() });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };
  return (
    <Card className="p-4">
      <form className="space-y-3" onSubmit={(e) => void make(e)} data-testid="new-project">
        <h2 className="font-semibold text-heading">New project</h2>
        <label className="block text-table-dense">
          Name
          <input id="new-project-name" className="input w-full min-h-[36px] mt-1" autoFocus={first} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block text-table-dense">
          Description (optional)
          <textarea className="input w-full min-h-[64px] mt-1" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <Button type="submit" className={cx(ready && 'btn-primary')} disabled={!ready}>
          {busy ? 'Creating' : 'Create'}
        </Button>
        {problem && (
          <p className="text-table-dense text-signal-error" role="alert">
            {problem}
          </p>
        )}
      </form>
    </Card>
  );
}
