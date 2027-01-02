// The project's flowsheet files (SFF, ADR-003): /flowsheets.
//
// Every SFF record the project keeps, newest first (GET /api/flowsheets): the
// file an engine run wrote, a toolkit example kept here, or a
// file a person imported, each a link to its page and its graph. Three ways
// in, each in the person's name:
//
//   a file        an SFF file chosen from this computer
//                 (POST /api/flowsheets/import): read, checked by the toolkit
//                 in the worker, drawn and kept; a file that fails validation
//                 is saved with its findings, and one that is not an SFF
//                 flowsheet is refused in the service's words;
//   an address    the SFF file a public https address serves, beside the
//                 file picker (POST /api/flowsheets/import-url, the only
//                 interface that fetches by address): fetched by the service
//                 as Intake fetches a document, its host checked as a public
//                 address before each request, then saved as a file is, the
//                 address its source; a refusal is shown in the service's
//                 words;
//   an example    one of the toolkit's reference files at the pinned commit
//                 (GET /api/flowsheets/library, POST …/library/{id}): fetched,
//                 its hash checked, checked and saved with origin `library`.
//
// No importer rebuilds a plant from a file: a record is what the file says,
// and a run is made in Proforma.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookOpen, Link2, Upload } from 'lucide-react';
import { href, navigate } from '@/router';
import { askName } from '@/lib/askName';
import { OwnerTabs } from '@/components/OwnerTabs';
import { INTAKE_TABS } from '@/data/tabs';
import { stamp } from '@/lib/proforma';
import { useStore } from '@/store';
import {
  StudiesDown,
  fileTitle,
  flowsheetLibrary,
  importFlowsheet,
  importFlowsheetUrl,
  importLibraryFlowsheet,
  listFlowsheets,
  type SFFFlowsheet,
  type SFFLibraryEntry,
} from '@/lib/studies';
import { Button, Callout, Card, StateBlock, LinkButton, PageHeader } from '@/components/ui';

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy ?? ''}`.trim() : e instanceof Error ? e.message : String(e));

/** Where a record came from, with the reason. */
const ORIGIN_SAYS: Record<SFFFlowsheet['origin'], string> = {
  run: 'run',
  library: 'toolkit example file',
  imported: 'imported file',
};

/** Which way in a file came: chosen from this computer, or served at an https address. */
type Way = 'file' | 'address';

function ImportFile() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState<Way | null>(null);
  const [problem, setProblem] = useState<{ way: Way; words: string } | null>(null);
  const asked = address.trim();
  const keep = (way: Way, kept: () => Promise<SFFFlowsheet>) => {
    setBusy(way);
    setProblem(null);
    kept()
      .then((record) => navigate(`/flowsheets/${record.id}`))
      .catch((e: unknown) => setProblem({ way, words: problemOf(e) }))
      .finally(() => setBusy(null));
  };
  const go = async () => {
    const by = file && (await askName());
    if (file && by) keep('file', () => importFlowsheet(file, by));
  };
  const fetchIt = async (e: FormEvent) => {
    e.preventDefault();
    if (!asked || busy) return;
    const by = await askName();
    if (by) keep('address', () => importFlowsheetUrl(asked, by));
  };
  return (
    <Card className="p-4" data-testid="flowsheets-import">
      <h2 className="text-section-title font-semibold mb-1">Import a flowsheet file</h2>
      <p className="text-caption text-ink-soft mb-2">
        Choose an SFF file or enter its https address. The SFF toolkit validates the file. A file that fails
        validation is still saved with its results.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Flowsheet file"
          className="text-caption"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          data-testid="flowsheets-import-file"
        />
        <Button variant="primary" disabled={!!busy || !file} onClick={go} data-testid="flowsheets-import-go">
          <Upload size={14} /> {busy === 'file' ? 'Checking…' : 'Import file'}
        </Button>
      </div>
      {problem?.way === 'file' && (
        <p className="text-caption text-signal-warn mt-1" data-testid="flowsheets-import-problem">
          {problem.words}
        </p>
      )}
      <form className="flex flex-wrap items-center gap-2 mt-2" onSubmit={(e) => void fetchIt(e)} noValidate aria-label="Import from address">
        <input
          type="url"
          inputMode="url"
          className="input flex-1 min-w-[240px]"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="https:// address of a flowsheet file"
          aria-label="Address of the flowsheet file"
          maxLength={2048}
          data-testid="flowsheets-import-url"
        />
        <Button type="submit" disabled={!!busy || !asked} data-testid="flowsheets-import-url-go">
          <Link2 size={14} /> {busy === 'address' ? 'Importing…' : 'Import from address'}
        </Button>
      </form>
      {problem?.way === 'address' && (
        <p className="text-caption text-signal-warn mt-1" data-testid="flowsheets-import-url-problem">
          {problem.words}
        </p>
      )}
    </Card>
  );
}

function ReferenceFiles({ held }: { held: SFFFlowsheet[] }) {
  const [files, setFiles] = useState<SFFLibraryEntry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; words: string } | null>(null);
  const [listProblem, setListProblem] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    flowsheetLibrary(ctrl.signal)
      .then(setFiles)
      .catch((e: unknown) => !ctrl.signal.aborted && setListProblem(problemOf(e)));
    return () => ctrl.abort();
  }, []);
  const kept = new Set(held.map((r) => r.libraryId));
  const keep = async (f: SFFLibraryEntry) => {
    const by = await askName();
    if (!by) return;
    setBusy(f.id);
    setProblem(null);
    importLibraryFlowsheet(f.id, by)
      .then((record) => navigate(`/flowsheets/${record.id}`))
      .catch((e: unknown) => setProblem({ id: f.id, words: problemOf(e) }))
      .finally(() => setBusy(null));
  };
  return (
    <details className="card p-4" data-testid="flowsheets-library">
      <summary className="cursor-pointer">
        <h2 className="inline text-section-title font-semibold">Toolkit example files</h2>
      </summary>
      {listProblem && <p className="text-caption text-signal-warn">{listProblem}</p>}
      {files === null && !listProblem && <p className="text-body text-ink-soft">Loading the list…</p>}
      {files && (
        <table className="w-full text-caption mt-2">
          <thead>
            <tr className="border-b border-line text-ink-soft">
              {['File', 'Title', 'SFF version', ''].map((h) => (
                <th key={h} className="text-left py-1 pr-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.id} className="border-b border-line/50 align-top" data-testid="flowsheets-library-file" data-file={f.id}>
                <td className="py-1 pr-2 font-num">{f.id}</td>
                <td className="py-1 pr-2">{f.title}</td>
                <td className="py-1 pr-2 font-num">{f.sffVersion ?? '—'}</td>
                <td className="py-1 pr-2">
                  {kept.has(f.id) ? (
                    'In this project'
                  ) : (
                    <Button size="sm" disabled={!!busy} onClick={() => void keep(f)} data-testid="flowsheets-library-keep">
                      {busy === f.id ? 'Saving…' : 'Save'}
                    </Button>
                  )}
                  {problem?.id === f.id && <span className="block text-signal-warn mt-0.5">{problem.words}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}

export default function Flowsheets() {
  const [held, setHeld] = useState<SFFFlowsheet[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const project = useStore((s) => s.projectId);
  useEffect(() => {
    if (!project) return;
    const ctrl = new AbortController();
    listFlowsheets(ctrl.signal)
      .then(setHeld)
      .catch((e: unknown) => !ctrl.signal.aborted && setProblem(problemOf(e)));
    return () => ctrl.abort();
  }, [project]);
  return (
    <div data-testid="flowsheets">
      <PageHeader
        eyebrow="Intake"
        title="Flowsheet files"
        subtitle="Plant flowsheets in the SFF format, from runs, imports and the SFF toolkit."
        actions={
          <LinkButton to="/proforma/studies">
            <BookOpen size={14} /> All runs
          </LinkButton>
        }
      />
      <OwnerTabs tabs={INTAKE_TABS} />
      {problem && (
        <div className="mb-4">
          <Callout kind="warn">
            <span data-testid="flowsheets-problem">{problem}</span>
          </Callout>
        </div>
      )}
      {held && (
        <div className="space-y-4">
          <Card className="p-4" data-testid="flowsheets-held">
            <h2 className="text-section-title font-semibold mb-1">In this project</h2>
            {held.length === 0 ? (
              <StateBlock title="No flowsheet files yet" body="Run a plant in Proforma, import a file or save a toolkit example file." />
            ) : (
              <table className="w-full text-caption">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    {['Title', 'From', 'Valid', 'Units', 'Streams', 'By', 'Saved'].map((h) => (
                      <th key={h} className="text-left py-1 pr-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {held.map((r) => (
                    <tr key={r.id} className="border-b border-line/50 align-top" data-testid="flowsheets-record" data-record={r.id} data-origin={r.origin}>
                      <td className="py-1 pr-2">
                        <a className="underline underline-offset-2 hover:text-accent" href={href(`/flowsheets/${r.id}`)}>
                          {fileTitle(r.title)}
                        </a>
                      </td>
                      <td className="py-1 pr-2">
                        {r.runArtifactId ? (
                          <a className="underline underline-offset-2 hover:text-accent" href={href(`/proforma/runs/${r.runArtifactId}`)}>
                            run
                          </a>
                        ) : (
                          (ORIGIN_SAYS[r.origin] ?? r.origin)
                        )}
                      </td>
                      <td className="py-1 pr-2">
                        {r.validation.valid ? 'yes' : 'no'}, SFF <span className="font-num">{r.validation.schemaVersion}</span>
                      </td>
                      <td className="py-1 pr-2 font-num">{r.units}</td>
                      <td className="py-1 pr-2 font-num">{r.streams}</td>
                      <td className="py-1 pr-2">{/^claude-/.test(r.createdBy) ? `Postdoc (${r.createdBy})` : r.createdBy}</td>
                      <td className="py-1 pr-2 font-num">{stamp(r.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <ImportFile />
          <ReferenceFiles held={held} />
        </div>
      )}
    </div>
  );
}
