// Home's opening (execution prompt §8.5): the person's projects and a way to
// make one, Postdoc's ask box, the open project's recent conversations, and
// what is running in it now, as live cards (TraceCards). Something is on
// screen at once, and the page stays visibly alive while work runs.
import { useEffect, useRef, useState } from 'react';
import { Check, MessageSquarePlus, Plus } from 'lucide-react';
import { useStore } from '@/store';
import { href, navigate } from '@/router';
import { NameHere } from '@/workspace/DraftReview';
import { TraceCards } from './TraceCards';
import { stamp } from '@/lib/proforma';
import { Button, Card, SectionTitle, cx } from './ui';

/** A first project's two steps, the next one marked: who a person is, then what the project is called. */
export function FirstProject() {
  const reviewer = useStore((s) => s.reviewer.trim());
  const setReviewerName = useStore((s) => s.setReviewerName);
  // Until this browser's own store has been read, a name may be on its way from it.
  const read = useStore((s) => s.guildHydrated);
  const createProject = useStore((s) => s.createProject);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (read && reviewer) field.current?.focus();
  }, [read, reviewer]);
  if (!read) return null;

  const make = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    createProject({ name: name.trim() }).catch((err: unknown) => {
      setProblem(err instanceof Error ? err.message : String(err));
      setBusy(false);
    });
  };
  const missing = !reviewer ? 'Enter your name first.' : !name.trim() ? 'Type a name for the project.' : null;
  const ready = !!reviewer && !busy;
  return (
    <Card className="p-5 space-y-5" data-testid="first-project">
      <section aria-labelledby="first-name">
        <h2 id="first-name" className="font-semibold text-body flex items-center gap-1.5">
          1. Your name {reviewer && <Check size={15} className="text-accent" aria-label="done" />}
        </h2>
        {reviewer ? (
          <p className="text-body mt-1">
            {reviewer}{' '}
            <button type="button" className="ml-2 text-caption text-ink-soft underline underline-offset-2 hover:text-ink" onClick={() => setReviewerName('')}>
              Change
            </button>
          </p>
        ) : (
          <>
            <p className="text-caption text-ink-soft mt-0.5">Type your name. Projects and runs are kept in it, and this browser remembers it.</p>
            <NameHere lead />
          </>
        )}
      </section>
      <form onSubmit={make} data-testid="new-project">
        <label className="font-semibold text-body" htmlFor="new-project-name">
          2. Your project
        </label>
        <div className="mt-1.5 flex gap-2">
          <input ref={field} id="new-project-name" className="input min-h-[36px] flex-1 min-w-0" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Project name" />
          <Button type="submit" className={cx(ready && 'of-lime')} disabled={!ready || !!missing} aria-describedby="new-project-missing">
            <Plus size={14} aria-hidden /> {busy ? 'Creating it' : 'Create project'}
          </Button>
        </div>
        <p id="new-project-missing" className="text-caption text-ink-soft mt-1.5 min-h-[18px]" data-testid="new-project-missing">
          {missing ?? 'It opens on its flowsheet, where you run the first plant.'}
        </p>
        {problem && <p className="text-caption text-signal-warn" role="alert">{problem}</p>}
      </form>
    </Card>
  );
}

export function HomeStart() {
  const projects = useStore((s) => s.projects);
  const projectId = useStore((s) => s.projectId);
  const createProject = useStore((s) => s.createProject);
  // Until this browser's own store has been read, a name may be on its way from it.
  const nameless = useStore((s) => s.guildHydrated && !s.reviewer.trim());
  const conversations = useStore((s) => s.liveConversations);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [question, setQuestion] = useState('');

  const make = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setProblem(null);
    createProject({ name: name.trim() }).catch((err: unknown) => setProblem(err instanceof Error ? err.message : String(err)));
  };
  const ask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || !projectId) return;
    navigate(`/p/${encodeURIComponent(projectId)}/postdoc?q=${encodeURIComponent(question.trim())}`);
  };

  return (
    <section className="mb-7 space-y-5" data-testid="home-start">
      <div>
        <SectionTitle>Your projects</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {(projects ?? []).map((p) => (
            <a key={p.id} href={`#/p/${encodeURIComponent(p.id)}`} data-testid="home-project" className="block">
              <Card className={cx('p-3 h-full hover:border-accent', p.id === projectId && 'border-accent')}>
                <div className="font-semibold text-body truncate">{p.name}</div>
                <div className="text-caption text-ink-soft truncate">{p.description || p.id}</div>
              </Card>
            </a>
          ))}
          <Card className="p-3">
            <form onSubmit={make} className="space-y-2" data-testid="new-project">
              <label className="text-caption uppercase tracking-wide text-ink-soft" htmlFor="new-project-name">
                New project
              </label>
              <div className="flex gap-2">
                <input id="new-project-name" className="input min-h-[36px] flex-1" value={name}
                  onChange={(e) => setName(e.target.value)} placeholder="What it studies" />
                <Button type="submit" disabled={!name.trim() || nameless}>
                  <Plus size={14} aria-hidden /> Make it
                </Button>
              </div>
              {problem && <p className="text-caption text-signal-warn">{problem}</p>}
            </form>
            {nameless && (
              <div className="mt-2 text-caption text-ink-soft">
                Enter your name first: a project is made in a person&rsquo;s name.
                <NameHere />
              </div>
            )}
          </Card>
        </div>
      </div>
      {projectId && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <SectionTitle>Ask Postdoc</SectionTitle>
            <form onSubmit={ask} className="flex gap-2" data-testid="home-ask">
              <input className="input min-h-[40px] flex-1" value={question} onChange={(e) => setQuestion(e.target.value)}
                placeholder="A question about this project" aria-label="A question for Postdoc" />
              <Button type="submit" disabled={!question.trim()}>
                <MessageSquarePlus size={14} aria-hidden /> Ask
              </Button>
            </form>
            {conversations.length > 0 && (
              <ul className="space-y-1" data-testid="home-conversations">
                {conversations.slice(0, 5).map((c) => (
                  <li key={c.id} className="text-body flex items-baseline gap-2">
                    <a
                      className="truncate hover:text-accent"
                      href={href(`/postdoc/${c.id}`)}
                      title={c.title || c.turns[0]?.question || c.id}
                    >
                      {c.title || c.turns[0]?.question || c.id}
                    </a>
                    <span className="text-caption text-ink-soft shrink-0">
                      <span className="font-num">{c.turns.length}</span> question{c.turns.length === 1 ? '' : 's'} ·{' '}
                      <span className="font-num">{stamp(c.startedAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="min-w-0">
            <SectionTitle>Running now</SectionTitle>
            <TraceCards project={projectId} only="job" limit={6} />
          </div>
        </div>
      )}
    </section>
  );
}
