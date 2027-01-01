# Answers in this project

A person reads every question asked of Postdoc in the project, with what each answer kept, what the checks removed, and what it cost. They decide which answers to open again, and see which model lost the most claims to the checks.

## What a person sees

The page **Answers in this project** is at `/postdoc/answers`. It is listed on the Postdoc card of the Directory, and linked from the list of conversations in Postdoc.

Under the title stands one sentence: “A claim is kept when it passes checks on its form and its sources; read the answer to judge whether it is correct.”

First the table of questions, newest first. Each row is one turn of a conversation the project already stores.

| Column | Words | Reads |
| --- | --- | --- |
| Question | the question, a link to its answer | `turn.question`; `/postdoc/<conversation>?turn=<turn>` |
| Asked | date and time in UTC | `turn.askedAt` |
| Answer | “Answered”, “Declined”, “Running”, “Failed”, “Stopped” or “Interrupted” | `turn.status`; “Declined” when `plan.declined` is set and no claim was kept |
| Model | one name, or two joined with “ → ” when the second took over. “No model called” when the list is empty | `plan.usage.models` |
| Claims kept | a count | `plan.claims.length` |
| Claims removed | a count. Above zero it is a button that opens the reasons | `plan.rejected`, `plan.rejectionReasons` |
| Tools called | a count; the button lists each tool and how often it was called | the steps of kind `tool` in `plan.trace`, or in `turn.steps` when there is no plan |
| Cost (USD) | the amount | `plan.usage.costUsd` with `formatCost` |

The reasons open in a list with the title “Removed by the checks”. The store also writes a reason when a gap or a decline held a number. Those open under “Also removed”, and the count leaves them out.

A turn with no finished plan shows a dash under Model, Claims kept, Claims removed and Cost. The dash reads “Not recorded” on hover and to a screen reader. Zero is written as 0.

Under the table, **Totals by model**:

| Column | Reads |
| --- | --- |
| Model | the same words as above |
| Answers | the answers with a finished plan |
| Claims kept | their sum |
| Claims removed | their sum |
| Cost (USD) | their sum |

An answer that used two models is counted once, under both names together. With no finished answer the section is left out.

Empty: title “No questions yet”, body “Ask Postdoc a question. Its answer is listed here.”, button “Ask Postdoc” (`/postdoc/new`). Loading and failed: `ProjectRead` says them, as on every screen that lists the project’s rows.

In Postdoc, the link “Answers in this project” stands under **New conversation**.

## Cards

### Q-1 Read stored conversations as answers

- **After:** nothing
- **Files:** `src/lib/answers.ts` (new), `scripts/check-state.ts`; generated: `COMPONENTS.md`

**Steps.**

1. Write `answerRows(conversations: LiveConversation[]): AnswerRow[]`, newest first by `askedAt`. A row holds `conversationId`, `turnId`, `question`, `askedAt`, `answer` (the words above), `models` (the joined words, or null), `kept`, `removed`, `cost` (each null with no plan), `reasons`, `alsoRemoved`, and `tools` (`{ name, calls }[]`, in the order first called).
2. Cut the claim’s id from a reason with the pattern `AnswerPlanView.tsx` uses (`/^c\d+: /`). Export that cut from `answers.ts`, and leave the component as it is. A reason goes to `alsoRemoved` when it starts with “a gap dropped” or “the decline dropped” (`held_to_rule_one` in `core/openferment_core/postdoc_agent.py`).
3. Write `totalsByModel(rows): ModelTotal[]` over the rows with a plan, in order of cost, highest first.
4. Run `pnpm gen:components`.

**Done when.** Checks in `check-state.ts`, made from the placeholder plan already there, hold: two models give one row “a → b”; a failed turn gives null counts and its steps still count as tools; three reasons with one dropped gap give two reasons and one `alsoRemoved`; an empty model list gives “No model called”; the totals of two rows equal their sums. `pnpm typecheck` passes.

### Q-2 Draw and register the answers page

- **After:** Q-1, D-3
- **Files:** `src/screens/PostdocAnswers.tsx` (new), `src/App.tsx`, `src/data/nav.ts`, `scripts/smoke.ts`; generated: `COMPONENTS.md`, `docs/SURFACES.md`

**Steps.**

1. Draw `PageHeader` with the title and the sentence, then the rows in `DataTable` (`src/components/DataTable.tsx`), then **Totals by model** in a second `DataTable` under a `SectionTitle`. Read `useStore((s) => s.liveConversations)` and compute both with `useMemo`. Root test id: `postdoc-answers`.
2. Give the first table facets for Answer and Model, `searchOf` the question, and `exportName` “answers”. Every column has a `value` for sorting and the CSV: null counts export as an empty cell, and the reasons are a column of their own with `alwaysExported`.
3. Open the reasons and the tools with `Popover` (`openOnHover={false}`).
4. In `App.tsx`, above the Postdoc line: `if (b === 'answers') return <PostdocAnswers />;`, with “'answers' is a reserved second segment” in the comment. In `partsOf`: `if (a === 'postdoc' && b === 'answers') return ['rows'];`.
5. Add to `VIEWS`: label “Answers in this project”, to `/postdoc/answers`, in `/postdoc`, does “Each question with its checks and its cost”, aliases `['answers', 'questions', 'spending', 'rejected claims', 'past questions']`. Set `now: ['/postdoc/answers']` on Model evaluation, which stays planned. Add `'/postdoc/answers': 'postdoc-answers'` to `DRAWS`. Postdoc has no tab strip, so `tabs.ts` stays as it is. Run `pnpm gen:surfaces` and `pnpm gen:components`.

**Done when.** `pnpm typecheck`, `pnpm check:state` and `pnpm build && pnpm smoke` pass; the smoke opens the page on an empty project and reads “No questions yet”. In a project with answers, the number of rows equals the number of turns in `GET /api/conversations`, and the cost of a row equals the cost on its answer.

### Q-3 Link each row to its answer

- **After:** Q-2
- **Files:** `src/screens/Postdoc.tsx`

**Steps.**

1. Under **New conversation** add `<a href={href('/postdoc/answers')}>Answers in this project</a>`, with the classes of a row of the conversation list. Draw it when the project holds a conversation.
2. Add `data-turn={turn.id}` to the `live-turn` article.
3. Read `route.query.get('turn')`. While it names a turn of the open conversation, the effect that scrolls to `bottomRef` scrolls that article into view with `block: 'start'`. In `ask`, the test that replaces the address also looks for `turn`, as it does for `q`. Sending a question then drops `turn`, and a new answer scrolls to the bottom as now.

**Done when.** In a conversation with three questions, the link of the first row in the answers page opens with that question at the top. Opening the conversation from the list still shows its last answer. `pnpm typecheck` and `pnpm build && pnpm smoke` pass.

## Later

- **Today’s spending beside the composer.** The flowsheet says “Each question uses part of the daily model budget.” The service keeps the day’s total and the budget in `core/openferment_core/spend.py`, and no route returns them. The total covers every project on the machine, so a read-only route for it is the owner’s decision.
- **Scores.** `pnpm eval` keeps its runs in the database with no route. Model evaluation shows them when a comparison of the models is finished.
