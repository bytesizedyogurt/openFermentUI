// Answers in this project: every question asked of Postdoc here, with what its answer kept, what the checks removed,
// the tools it called and what it cost, then the sums by model. The rows come from src/lib/answers.ts.
import { useMemo } from 'react';
import { DataTable, type Column, type FacetDef } from '@/components/DataTable';
import { LinkButton, PageHeader, Popover, SectionTitle, StateBlock } from '@/components/ui';
import { answerRows, totalsByModel, type AnswerRow, type ModelTotal } from '@/lib/answers';
import { useFollowTurns } from '@/lib/askPostdoc';
import { formatCost } from '@/lib/postdoc';
import { shownAt } from '@/lib/proforma';
import { href } from '@/router';
import { useStore } from '@/store';
import { plural } from '@/workspace/format';

const UNRECORDED = 'Not recorded';

/** In place of a value that a turn with no plan has none of. */
const Unrecorded = () => (
  <span title={UNRECORDED}>
    <span aria-hidden>—</span>
    <span className="sr-only">{UNRECORDED}</span>
  </span>
);

const OPENS = 'underline decoration-dotted underline-offset-2 text-accent hover:decoration-solid px-1';

const Reasons = ({ reasons }: { reasons: string[] }) => (
  <ul className="mt-1 space-y-1">
    {reasons.map((reason, i) => (
      <li key={i}>{reason}</li>
    ))}
  </ul>
);

function Removed({ row }: { row: AnswerRow }) {
  const { removed, reasons, alsoRemoved } = row;
  if (removed === null) return <Unrecorded />;
  // A dropped gap or decline leaves the count at 0 and still has a reason to open.
  if (removed === 0 && alsoRemoved.length === 0) return <>0</>;
  return (
    <Popover
      openOnHover={false}
      label={removed > 0 ? 'Removed by the checks' : 'Also removed'}
      trigger={(p) => (
        <button {...p} type="button" className={OPENS} aria-label={`${plural(removed, 'claim')} removed. Show the reasons`}>
          {removed}
        </button>
      )}
    >
      {/* Focusable, so the popover takes the keyboard in, scrolls with it and hands it back. */}
      <div tabIndex={0}>
        {removed > 0 && (
          <>
            <p className="font-medium">Removed by the checks</p>
            <Reasons reasons={reasons} />
          </>
        )}
        {alsoRemoved.length > 0 && (
          <div className={removed > 0 ? 'mt-3' : undefined}>
            <p className="font-medium">Also removed</p>
            <Reasons reasons={alsoRemoved} />
          </div>
        )}
      </div>
    </Popover>
  );
}

function Tools({ tools }: { tools: AnswerRow['tools'] }) {
  if (tools.length === 0) return <>0</>;
  return (
    <Popover
      openOnHover={false}
      label="Tools called"
      trigger={(p) => (
        <button {...p} type="button" className={OPENS} aria-label={`${plural(tools.length, 'tool')} called. Show the tools`}>
          {tools.length}
        </button>
      )}
    >
      <div tabIndex={0}>
        <p className="font-medium">Tools called</p>
        <ul className="mt-1 space-y-1">
          {tools.map((t) => (
            <li key={t.name} className="flex items-baseline justify-between gap-4">
              <span className="font-num break-all">{t.name}</span>
              <span className="shrink-0">{plural(t.calls, 'call')}</span>
            </li>
          ))}
        </ul>
      </div>
    </Popover>
  );
}

const COLUMNS: Column<AnswerRow>[] = [
  {
    key: 'question',
    header: 'Question',
    value: (r) => r.question,
    render: (r) => (
      <a
        className="min-w-[120px] line-clamp-2 break-words text-accent hover:underline"
        href={href(`/postdoc/${r.conversationId}?turn=${r.turnId}`)}
        title={r.question}
      >
        {r.question}
      </a>
    ),
  },
  {
    key: 'asked',
    header: 'Asked',
    value: (r) => r.askedAt,
    // The day and the time each stay whole, and take two lines where the window is narrow.
    render: (r) => {
      const [day, ...time] = shownAt(r.askedAt).split(' ');
      return (
        <span className="font-num">
          <span className="whitespace-nowrap">{day}</span> <span className="whitespace-nowrap">{time.join(' ')}</span>
        </span>
      );
    },
  },
  { key: 'answer', header: 'Answer', value: (r) => r.answer, render: (r) => r.answer },
  { key: 'model', header: 'Model', value: (r) => r.models ?? '', render: (r) => r.models ?? <Unrecorded /> },
  { key: 'kept', header: 'Claims kept', numeric: true, value: (r) => r.kept ?? '', render: (r) => r.kept ?? <Unrecorded /> },
  { key: 'removed', header: 'Claims removed', numeric: true, value: (r) => r.removed ?? '', render: (r) => <Removed row={r} /> },
  {
    key: 'reasons',
    header: 'Reasons',
    defaultHidden: true,
    alwaysExported: true,
    value: (r) => [...r.reasons, ...r.alsoRemoved].join('; '),
    render: (r) => (r.removed === null ? <Unrecorded /> : <Reasons reasons={[...r.reasons, ...r.alsoRemoved]} />),
  },
  { key: 'tools', header: 'Tools called', numeric: true, value: (r) => r.tools.length, render: (r) => <Tools tools={r.tools} /> },
  {
    key: 'cost',
    header: 'Cost',
    headerUnit: 'USD',
    numeric: true,
    value: (r) => r.cost ?? '',
    render: (r) => (r.cost === null ? <Unrecorded /> : formatCost(r.cost)),
  },
];

const FACETS: FacetDef<AnswerRow>[] = [
  { key: 'answer', label: 'Answer', valuesOf: (r) => [r.answer] },
  { key: 'model', label: 'Model', valuesOf: (r) => [r.models ?? UNRECORDED] },
];

const TOTALS: Column<ModelTotal>[] = [
  { key: 'model', header: 'Model', value: (t) => t.model, render: (t) => t.model },
  { key: 'answers', header: 'Answers', numeric: true, value: (t) => t.answers, render: (t) => t.answers },
  { key: 'kept', header: 'Claims kept', numeric: true, value: (t) => t.kept, render: (t) => t.kept },
  { key: 'removed', header: 'Claims removed', numeric: true, value: (t) => t.removed, render: (t) => t.removed },
  { key: 'cost', header: 'Cost', headerUnit: 'USD', numeric: true, value: (t) => t.cost, render: (t) => formatCost(t.cost) },
];

export default function PostdocAnswers() {
  const conversations = useStore((s) => s.liveConversations);
  const rows = useMemo(() => answerRows(conversations), [conversations]);
  const totals = useMemo(() => totalsByModel(rows), [rows]);
  useFollowTurns(conversations);

  return (
    <div data-testid="postdoc-answers">
      <PageHeader
        title="Answers in this project"
        subtitle="A claim is kept when it passes checks on its form and its sources; read the answer to judge whether it is correct."
      />
      {rows.length === 0 ? (
        <StateBlock
          title="No questions yet"
          body="Ask Postdoc a question. Its answer is listed here."
          action={
            <LinkButton to="/postdoc/new" variant="primary">
              Ask Postdoc
            </LinkButton>
          }
        />
      ) : (
        <DataTable
          rows={rows}
          columns={COLUMNS}
          rowKey={(r) => `${r.conversationId}/${r.turnId}`}
          facets={FACETS}
          searchOf={(r) => r.question}
          exportName="answers"
          emptyTitle="No matching rows"
          emptyBody="Change or clear the filter."
        />
      )}
      {totals.length > 0 && (
        <section className="mt-6">
          <SectionTitle>Totals by model</SectionTitle>
          <DataTable rows={totals} columns={TOTALS} rowKey={(t) => t.model} />
        </section>
      )}
    </div>
  );
}
