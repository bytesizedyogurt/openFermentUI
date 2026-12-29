// Add to this project (ADR-002): a paper, a report or a strain entry by its
// identifier, a file, or pasted text, collected into the open project's corpus
// in Sci RAG Kit.
//
// Every addition is signed with the person's name and saved on the project's
// link with the reason given. Not collected is shown as the service said it,
// reason and all; nothing is retried behind the reader's back.
import { useState, type FormEvent } from 'react';
import { ClipboardPaste, FileUp, Link2, Loader2 } from 'lucide-react';
import { useStore } from '@/store';
import { askName } from '@/lib/askName';
import { IntakeDown } from '@/lib/intake';
import {
  LICENCE_CLASSES,
  collect,
  outcomeWords,
  pasteDocument,
  uploadDocument,
  type CollectOutcome,
} from '@/lib/literature';
import { Button, Card, SectionTitle, cx } from '@/components/ui';

type Mode = 'identifier' | 'file' | 'paste';

const MODES: { mode: Mode; label: string; icon: typeof Link2 }[] = [
  { mode: 'identifier', label: 'Identifier', icon: Link2 },
  { mode: 'file', label: 'File', icon: FileUp },
  { mode: 'paste', label: 'Paste', icon: ClipboardPaste },
];

function said(e: unknown): string {
  return e instanceof IntakeDown ? `${e.message} ${e.remedy}` : String(e instanceof Error ? e.message : e);
}

export function CollectCard() {
  const serviceUp = useStore((s) => s.serviceUp);
  const hydrateOverlay = useStore((s) => s.hydrateOverlay);
  const [mode, setMode] = useState<Mode>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [licenceClass, setLicenceClass] = useState('unknown');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<CollectOutcome | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The browser keeps a file field's own choice: a new key after an addition empties it.
  const [added, setAdded] = useState(0);

  const ready =
    mode === 'identifier' ? identifier.trim() !== '' : mode === 'file' ? file !== null : title.trim() !== '' && text.trim() !== '';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    const by = await askName();
    if (!by) return;
    setBusy(true);
    setLast(null);
    setProblem(null);
    try {
      const outcome =
        mode === 'identifier'
          ? await collect({ identifier: identifier.trim(), by, reason })
          : mode === 'file' && file
            ? await uploadDocument(file, { by, title, licenceClass, reason })
            : await pasteDocument({ title, text, url, by, licenceClass, licence: '', reason });
      setLast(outcome);
      if (outcome.status !== 'failed') {
        setIdentifier('');
        setFile(null);
        setAdded((n) => n + 1);
        setTitle('');
        setText('');
        setUrl('');
        setReason('');
        // The overlay brings the document as a paper: the list, BioRepo and
        // the reader see it without a reload.
        await hydrateOverlay();
      }
    } catch (e) {
      setProblem(said(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-3">
      <SectionTitle>Add to this project</SectionTitle>

      <div className="flex gap-1 mb-2" role="tablist" aria-label="Import method">
        {MODES.map(({ mode: m, label, icon: Icon }) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            className={cx('btn btn-sm', mode === m && 'btn-primary')}
            onClick={() => {
              if (m === mode) return;
              setMode(m);
              setFile(null);
              setLast(null);
              setProblem(null);
            }}
          >
            <Icon size={14} aria-hidden /> {label}
          </button>
        ))}
      </div>

      <form className="space-y-2" onSubmit={submit} aria-label="Add a document">
        {mode === 'identifier' && (
          <input
            className="input w-full"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="PMC…, DOI, PMID:…, OSTI:… or an SGD address"
            title="A PMC number, a DOI, PMID:…, OSTI:…, or an osti.gov or yeastgenome.org address"
            aria-label="Identifier"
            maxLength={500}
          />
        )}
        {mode === 'file' && (
          <input
            key={added}
            className="input w-full"
            type="file"
            accept=".pdf,.xml,.md,.markdown,.txt,.html,.htm"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-label="File"
          />
        )}
        {mode !== 'identifier' && (
          <input
            className="input w-full"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={mode === 'paste' ? 'Title' : 'Title (the file name when left empty)'}
            aria-label="Title"
            maxLength={500}
          />
        )}
        {mode === 'paste' && (
          <>
            <textarea
              className="input w-full min-h-[96px]"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="The text"
              aria-label="Text"
            />
            <input
              className="input w-full"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Source (optional)"
              aria-label="Source"
              maxLength={2000}
            />
          </>
        )}
        {mode !== 'identifier' && (
          <select
            className="input w-full"
            value={licenceClass}
            onChange={(e) => setLicenceClass(e.target.value)}
            aria-label="Licence"
          >
            {LICENCE_CLASSES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.value === 'unknown' ? 'Licence not stated' : c.label}
              </option>
            ))}
          </select>
        )}
        <input
          className="input w-full"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for adding (optional)"
          aria-label="Reason for adding"
          maxLength={2000}
        />
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" size="sm" disabled={busy || !ready || serviceUp === false}>
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : null}
            {busy ? 'Adding…' : 'Add document'}
          </Button>
        </div>
      </form>

      {last && (
        <p
          className={cx('text-caption mt-2', last.status === 'failed' ? 'text-signal-error' : 'text-ink')}
          role="status"
        >
          {/* Most of the service's reasons for a document it did not add quote what was asked for. */}
          {last.status === 'failed' && last.reason?.includes(last.identifier) ? last.reason : `${last.title || last.identifier}: ${outcomeWords(last)}`}
          {last.status === 'failed' && last.transient ? ' Try again later.' : ''}
        </p>
      )}
      {problem && (
        <p className="text-caption text-signal-error mt-2" role="alert">
          {problem}
        </p>
      )}
    </Card>
  );
}
