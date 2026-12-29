// What people ask alongside a figure: the questions standing there, a place to raise one, and the ways one leaves. Nothing
// goes out by itself: a message is copied, or GitHub opens with it filled in, and its writer sends it.
import { MessageCircleQuestion } from 'lucide-react';
import { createContext, useContext, useId, useState, type FormEvent } from 'react';
import { askName } from '@/lib/askName';
import { issueLink, keepInStudy, messageOf, raise, takeBack, type Raised } from '@/lib/questions';
import { useStudyPlaces } from '@/lib/studyPlaces';
import { plural } from '@/workspace/format';
import { dateWord } from '../sites';

/** The questions of the page in hand, by the figure each is alongside. */
export const Asked = createContext<Map<string, Raised[]>>(new Map());
export const byFigure = (all: Raised[]): Map<string, Raised[]> => {
  const out = new Map<string, Raised[]>();
  for (const q of all) out.set(q.figure, [...(out.get(q.figure) ?? []), q]);
  return out;
};

export interface About {
  /** The page: a plant, a good or a country. */
  subject: string;
  page: string;
  figure: string;
  /** The figure as it reads now. */
  about: string;
  /** The documents it depends on. */
  evidence: string[];
}
export function Questions({ of }: { of: About }) {
  const all = useContext(Asked).get(of.figure) ?? [];
  const [writing, setWriting] = useState(false);
  const [words, setWords] = useState('');
  const [lost, setLost] = useState(false);
  const id = useId();
  const keep = (e: FormEvent) => {
    e.preventDefault();
    if (!words.trim()) return;
    const address = window.location.hash.replace(/([?&])asof=[^&]*&?/, '$1').replace(/[?&]$/, '');
    setLost(!raise({ subject: of.subject, figure: of.figure, address, about: of.about, words: words.trim() }));
    setWords('');
    setWriting(false);
  };
  return (
    <section data-testid="questions">
      <h3>Questions</h3>
      {all.length > 0 && (
        <ul className="ch-questions">
          {all.map((q) => (
            <One key={q.id} of={of} q={q} />
          ))}
        </ul>
      )}
      {lost && <p className="text-signal-warn">This browser is not saving data between visits. Copy your question before you leave this page.</p>}
      {writing ? (
        <form onSubmit={keep} className="ch-ask">
          <label htmlFor={id}>What is your question about this?</label>
          <textarea id={id} rows={3} maxLength={4000} value={words} onChange={(e) => setWords(e.target.value)} autoFocus data-testid="question-words" />
          <div>
            <button type="submit" className="btn of-lime at-act" disabled={!words.trim()} data-testid="question-keep">
              Save question
            </button>
            <button type="button" className="btn at-act" onClick={() => setWriting(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="ch-more" onClick={() => setWriting(true)} data-testid="question-raise">
          <MessageCircleQuestion size={14} className="inline mr-1.5 -mt-0.5" aria-hidden />
          Add a question
        </button>
      )}
    </section>
  );
}

function One({ of, q }: { of: About; q: Raised }) {
  const studies = useStudyPlaces().filter((p) => p.site?.id === of.subject);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const message = messageOf(q, of.page, of.evidence);
  const signed = async (what: (by: string) => Promise<void>) => {
    const by = await askName();
    if (!by) return;
    setBusy(true);
    try {
      await what(by);
    } catch (e) {
      setSaid(e instanceof Error ? e.message : 'The service rejected the question.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <li data-testid="question" data-study={q.study?.id}>
      <p className="whitespace-pre-wrap break-words">{q.words}</p>
      <p className="ch-soft">
        {q.by === 'unnamed' ? '' : `${q.by}, `}
        {dateWord(q.at.slice(0, 10))}. {q.study ? <>Saved in the study {q.study.name}.</> : 'Saved in this browser until you move it to a study.'}
        {q.about !== of.about && <> This question was asked about an earlier value: {q.about}.</>}
      </p>
      <p className="ch-question-ways">
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard?.writeText(`${message.title}\n\n${message.body}`).then(
              () => setSaid('Copied.'),
              () => setSaid('Copying is blocked in this browser.'),
            )
          }
          data-testid="question-copy"
        >
          Copy as a message
        </button>
        <a href={issueLink(message)} target="_blank" rel="noreferrer" title="Opens a GitHub issue with the question filled in. If you submit it, anyone who can read the repository can read it." data-testid="question-send">
          Open on GitHub
        </a>
        {!q.study &&
          studies.map((s) => (
            <button key={s.projectId} type="button" disabled={busy} onClick={() => void signed((by) => keepInStudy(q, s.projectId, by))} data-testid="question-study">
              Save to {s.projectName}
            </button>
          ))}
        <button type="button" disabled={busy} onClick={() => void (q.study ? signed((by) => takeBack(q, by)) : takeBack(q, ''))} data-testid="question-remove">
          Remove
        </button>
      </p>
      {said && <p role="status">{said}</p>}
    </li>
  );
}

/** What was asked anywhere on this page, each the way to its figure. */
export function AllQuestions({ onOpen }: { onOpen: (figure: string) => void }) {
  const asked = [...useContext(Asked).values()].flat();
  if (!asked.length) return null;
  return (
    <section className="ch-part" data-testid="all-questions">
      <div className="ch-head">
        <h3>Questions</h3>
        <span>{plural(asked.length, 'question')}, each linked to its figure</span>
      </div>
      <ul className="ch-used">
        {asked.map((q) => (
          <li key={q.id}>
            <button type="button" onClick={() => onOpen(q.figure)}>
              <span className="ch-soft">{q.about}</span>
              <span>{q.words}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
