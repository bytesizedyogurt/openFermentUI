// Check an export (/proforma/studies/check): an exported zip compared with the manifest inside it
// (POST /api/studies/export/check, studies/export_check.py). The service saves nothing.
import { useRef, useState } from 'react';
import { useStore } from '@/store';
import { stampsIn } from '@/lib/proforma';
import { StudiesDown, StudiesRefused, checkExport, type ExportCheck as Checked, type ExportFileCheck } from '@/lib/studies';
import { Button, Card, PageHeader, StateBlock, cx } from '@/components/ui';
import { DataTable, type Column } from '@/components/DataTable';
import { OwnerTabs } from '@/components/OwnerTabs';
import { STUDIES_TABS } from '@/data/tabs';

/** Each problem in the words `export_check.py` prints. */
const PROBLEMS: Record<Exclude<ExportFileCheck['result'], 'same'>, string> = {
  missing: 'Missing',
  size: 'Size differs',
  sha256: 'SHA-256 differs',
  unlisted: 'Not listed in the manifest',
  repeated: 'Path appears more than once',
};

const problemOf = (e: unknown) => (e instanceof StudiesDown ? `${e.message} ${e.remedy}` : e instanceof Error ? e.message : String(e));

const sizeWords = (bytes: number) => `${bytes.toLocaleString('en-US')} ${bytes === 1 ? 'byte' : 'bytes'}`;

/** One side of a file: its size and SHA-256, or `absent` where that side has no such file. */
function Side({ bytes, sha, absent }: { bytes: number | null; sha: string | null; absent: string }) {
  if (bytes === null) return <span className="text-ink-soft">{absent}</span>;
  return (
    <div className="font-num">
      <div>{sizeWords(bytes)}</div>
      <div className="break-all text-ink-soft">{sha}</div>
    </div>
  );
}

const COLUMNS: Column<ExportFileCheck>[] = [
  { key: 'file', header: 'File', width: '22%', value: (f) => f.path, render: (f) => <span className="font-num break-all">{f.path}</span> },
  {
    key: 'problem',
    header: 'Problem',
    width: '14%',
    value: (f) => (f.result === 'same' ? '' : PROBLEMS[f.result]),
    render: (f) => (f.result === 'same' ? '' : PROBLEMS[f.result]),
  },
  {
    key: 'manifest',
    header: 'In the manifest',
    width: '32%',
    sortable: false,
    value: (f) => (f.manifestBytes === null ? 'No entry' : `${sizeWords(f.manifestBytes)} ${f.manifestSha256}`),
    render: (f) => <Side bytes={f.manifestBytes} sha={f.manifestSha256} absent="No entry" />,
  },
  {
    key: 'zip',
    header: 'In the file',
    width: '32%',
    sortable: false,
    value: (f) => (f.fileBytes === null ? 'No file' : `${sizeWords(f.fileBytes)} ${f.fileSha256}`),
    render: (f) => <Side bytes={f.fileBytes} sha={f.fileSha256} absent="No file" />,
  },
];

function Verdict({ found }: { found: Checked }) {
  const differ = found.files.filter((f) => f.result !== 'same').length;
  const all = found.files.length;
  return (
    <div data-testid="export-check-verdict">
      <p className={cx('font-medium', differ > 0 && 'text-signal-warn')}>
        {differ === 0
          ? all === 1
            ? '1 file matches the manifest.'
            : `All ${all} files match the manifest.`
          : `${differ} ${differ === 1 ? 'file differs' : 'files differ'} from the manifest.`}
      </p>
      <p>
        Project {found.projectName}, exported {stampsIn(found.exportedAt)} by {found.exportedBy}.
      </p>
      <p className="text-ink-soft">
        The manifest travels inside the same file. A match shows the files are complete and unchanged since the manifest was written.
      </p>
    </div>
  );
}

function Files({ found }: { found: Checked }) {
  const differ = found.files.filter((f) => f.result !== 'same');
  const same = found.files.filter((f) => f.result === 'same');
  return (
    <>
      {differ.length > 0 && <DataTable rows={differ} columns={COLUMNS} rowKey={(f) => f.path} bare />}
      {same.length > 0 && (
        <details className="card p-4" data-testid="export-check-matching">
          <summary className="cursor-pointer">
            {same.length} matching {same.length === 1 ? 'file' : 'files'}
          </summary>
          <ul className="mt-2 space-y-0.5 text-caption font-num">
            {same.map((f) => (
              <li key={f.path} className="break-all">
                {f.path}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** The chosen file and what came of checking it; neither answer while the check is under way. */
interface Asked {
  file: File;
  found?: Checked;
  problem?: string;
  /** The service judged the file, so sending the same bytes again gets the same answer. */
  refused?: boolean;
}

export default function ExportCheck() {
  // The app says that no project is open (`NoProject`).
  const none = useStore((s) => !s.projectId && s.projects !== null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const checking = !!asked && !asked.found && asked.problem === undefined;
  const chooser = useRef<HTMLInputElement>(null);
  // Which check is the latest; the answer to an earlier one is dropped.
  const latest = useRef(0);
  const check = (file: File) => {
    const mine = ++latest.current;
    const answer = (a: Asked) => mine === latest.current && setAsked(a);
    setAsked({ file });
    checkExport(file).then(
      (found) => answer({ file, found }),
      (e: unknown) => answer({ file, problem: problemOf(e), refused: e instanceof StudiesRefused && (e.status === 413 || e.status === 422) }),
    );
  };
  // An input that keeps its value fires no change for the same path, so a file edited since would keep its old verdict.
  const forget = (input: HTMLInputElement) => {
    input.value = '';
    latest.current++;
    setAsked(null);
  };
  const again = (file: File) => {
    chooser.current?.focus(); // the button that was pressed leaves the page
    check(file);
  };

  return (
    <div data-testid="export-check">
      <PageHeader title="Check an export" subtitle="Compare an exported file with the manifest inside it." />
      <OwnerTabs tabs={STUDIES_TABS} />
      {none ? null : (
        <div className="space-y-4">
          <Card className="p-4">
            <label className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Export file (.zip)</span>
              <input
                ref={chooser}
                type="file"
                accept=".zip,application/zip"
                className="text-caption"
                onClick={(e) => forget(e.currentTarget)}
                onDrop={(e) => forget(e.currentTarget)}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) check(file);
                }}
                data-testid="export-check-file"
              />
            </label>
            <p className="text-caption text-ink-soft mt-2">
              The same check runs with Python alone: <code className="font-num">python -I export_check.py &lt;file&gt;</code>, from{' '}
              <code className="font-num">core/openferment_core/studies/</code>.
            </p>
          </Card>
          {/* Always on the page: a screen reader announces what changes inside a live region it already holds. */}
          <div role="status">
            {checking && <p className="text-ink-soft">Checking…</p>}
            {asked?.found && <Verdict found={asked.found} />}
          </div>
          {asked?.problem !== undefined && (
            <StateBlock state="failed" title={asked.problem} action={asked.refused ? undefined : <Button onClick={() => again(asked.file)}>Try again</Button>} />
          )}
          {asked?.found && <Files found={asked.found} />}
        </div>
      )}
    </div>
  );
}
