# Guild, Settings and the remaining tabs

Guild holds the people of a project, their skills and their review work. A person decides which value to review next, who may run a step, and whether to trust a value from the decisions made on it.

## What a person sees

**The strip.** Every Guild page has its title, then one strip. The bar lights Guild, so the pages carry no eyebrow.

| Tab | Address | Page title | Drawn by |
| --- | --- | --- | --- |
| Review | `/guild` | Review queue | `Guild.tsx` |
| Decisions | `/guild/decisions` | Decision log | `GuildDecisions.tsx`, new |
| People | `/guild/people` | People | `GuildPeople.tsx` |
| Skills matrix | `/guild/matrix` | Skills matrix | `GuildMatrix.tsx` |
| Skills | `/guild/skills` | Skills | `GuildSkills.tsx` |
| Checks | `/guild/checks` | Checks | `GuildChecks.tsx`, tab shown to the lead and to assessors |
| Lessons | `/primer` | Lessons, My path, Practice | `Primer.tsx`, `PrimerPath.tsx`, `PrimerPractice.tsx` |
| Activity | `/guild/activity` | Activity | `GuildActivity.tsx`, new |

The three lesson pages light Lessons and add a quiet row of links under the strip: All lessons, My path, Practice. Two pages have no strip: an open lesson, which has its own reading bar, and a check in progress, which fills the screen at the bench.

**Decision log.** When values wait, a line stands above the table: “N values are waiting for review.” with the link “Open the review queue”. Rows are newest first. Filter, sort and “Export CSV” come from `DataTable`.

| Column | Shows |
| --- | --- |
| Decided | Time in UTC |
| Value | The field’s name, a link to the value in the review queue |
| Paper | Short citation, a link to the quote in the paper |
| As published | Value and unit from the paper |
| Decision | Gold, Corrected, Verified or Rejected |
| Correction or reason | The entered value and unit, or the reason for a rejection |
| Reviewer | The name on the decision |

An undone row is struck through, and under its decision stands “Undone by (name), (time)”. The newest row of a value that is not struck through is the decision that stands.

**Activity.** Subtitle: “What was saved, removed or proposed in this project, and by whom.” Columns: When, Who, Kind (Person or Assistant), Action, Target. One line above the table: “Review decisions are in the Decision log.”, with the link.

**Empty pages.** Each says what belongs there and gives the next step. Review queue, Skills, Lessons and Practice keep their present texts, which already do.

| Page | When | Title | Text |
| --- | --- | --- | --- |
| People, Skills matrix | no people | No people yet | Guild records who is trained and assessed for each skill. Add yourself first. The first person becomes the lead, who adds the team and names the first assessors. |
| Skills matrix | people, no skills | No skills yet | Each column is a skill of this project. Add skills in the skill catalogue. |
| Checks | no people | No people yet | In a check, an assessor tests a person’s skills at the bench. Add yourself as lead under People, then add the team. |
| My path | no people | No people yet | My path lists your next training step for each skill. Add yourself as lead under People, then add the team. |
| Decision log | no decisions | No decisions yet | Values accepted, corrected or rejected in the review queue are listed here. |
| Activity | no rows | No activity yet | Saved and removed items, and proposals from Postdoc, are listed here. |

## Cards

Cards that edit `src/data/tabs.ts` or `src/App.tsx` run one at a time, in this order. “The client checks” are `pnpm typecheck`, `pnpm check:state`, and `pnpm build && pnpm smoke`.

### G-1 Draw Guild’s strip on the review queue

- **After:** D-2 (both edit `widthOf`), B-5 (it removes the eyebrows)
- **Files:** `src/data/tabs.ts`, `src/components/GuildBits.tsx`, `src/screens/Guild.tsx`, `src/App.tsx`

**Steps.**

1. In `tabs.ts`, set `GUILD_TABS` to Review, People, Skills matrix, Skills, Checks, Lessons (`/primer`). G-8 and G-9 add the other two with their routes, because an unknown `/guild/…` address opens the queue. Rename the first of `PRIMER_TABS` to “All lessons”. Rewrite both comments.
2. In `GuildBits.tsx`, export `GuildTabs`. Add `LessonTabs()`: `<GuildTabs />`, then `<nav aria-label="Lessons" className="flex gap-4 -mt-2 mb-4 text-table-dense">` with a link for each of `PRIMER_TABS`. The link at `activeTab(route.path, PRIMER_TABS)` has `aria-current="page"` and `text-ink font-medium`; the others `text-ink-soft`.
3. Move `REASONS` from `Guild.tsx` to `GuildBits.tsx` as the export `REJECT_REASONS`. G-8 reads it too.
4. In `Guild.tsx`, add `QueueHeader({ subtitle, actions })`: `PageHeader` titled “Review queue”, then `<GuildTabs />`. Use it in the five places that draw `PageHeader`. While `serviceUp` is null, draw `<StateBlock state="loading" title="Loading the review queue." />` under it.
5. Fix `/guild?record=<id>` for a decided value. The effect stops at `queue.length === 0`, so the address opens “No values to review” once every value is decided. Replace that condition with `serviceUp === null || !records.some((r) => r.id === focusId)`, add both to the dependencies, and call `setOrigin('session')` before `focusReview(focusId)`.
6. In `App.tsx`, pass `route.segments` to `widthOf`. An open lesson is `reading`; `/primer`, `/primer/path` and `/primer/practice` are `wide`, so the strip keeps its left edge on every Guild page.

**Done when.** The strip stands on `/guild` with no values, with values, and after the last one. With every value decided, `/guild?record=<id>` opens that value. The client checks pass.

### G-2 Put the lesson pages under Guild’s strip

- **After:** G-1
- **Files:** `src/screens/Primer.tsx`, `src/screens/PrimerPath.tsx`, `src/screens/PrimerPractice.tsx`, `src/screens/PrimerLesson.tsx`

**Steps.**

1. In the first three, replace `<OwnerTabs tabs={PRIMER_TABS} />` with `<LessonTabs />`. Wrap what follows the tabs in `<div className="max-w-[760px]">`, the width it has now.
2. In `PrimerPath.tsx`, use the My path text above. Keep the button “Add the first person”.
3. In `PrimerLesson.tsx`, the link “Primer” becomes “Lessons”; “Back to Primer” and “Back to the lessons” become “All lessons”. With no people, the text is “No people yet, so your result will not be recorded.” and its link is “Add yourself as lead”, to `/guild/people`.

**Done when.** From `/guild`, one press opens Lessons and a second opens Practice, and the strip does not move. `git grep -n 'Back to Primer' src` finds nothing. The client checks pass.

### G-3 Say what an empty Guild page needs

- **After:** G-1
- **Files:** `src/screens/GuildMatrix.tsx`, `src/screens/GuildPeople.tsx`, `src/screens/GuildChecks.tsx`, `src/components/GuildBits.tsx`

**Steps.**

1. Title the matrix “Skills matrix”. Use the texts above for no people in the three screens.
2. In `GuildMatrix.tsx`, with people and `SKILLS.length === 0`, draw the “No skills yet” card with a `LinkButton` “Edit skills” to `/catalogues/skills`. Today the page draws a table of names with no columns.
3. In `AddPersonForm`, the first button reads “Add yourself as lead”. Delete its caption “The first person added becomes the lead.”, which the card above now says.
4. When the checks fail to load, the text is “You can still use the Skills matrix, People and Skills.”

**Done when.** On a project with no people, `/guild/people`, `/guild/matrix` and `/guild/checks` show these words. `pnpm check:guild` and the client checks pass.

### G-4 Show Protocols on every Runbooks page

- **After:** G-1
- **Files:** `src/data/tabs.ts`, `src/screens/Runbooks.tsx`, `src/screens/Depositions.tsx`, `src/screens/RunbookLedger.tsx`

**Steps.** Use `RUNBOOK_TABS` in the three screens. Delete `RUNBOOK_VIEW_TABS` and the comment that says the protocol list opens at its address alone.

**Done when.** `git grep RUNBOOK_VIEW_TABS` finds nothing. Runbooks, Protocols, Depositions and Prediction ledger show the same four tabs. The client checks pass.

### G-5 Show the skill and lesson catalogues as tabs

- **After:** G-4
- **Files:** `src/data/tabs.ts`, `src/screens/Catalogues.tsx`, `src/App.tsx`

**Steps.**

1. Put all four entries in `CATALOGUE_TABS`: Strains, Products, Skills, Lessons. Delete `ALL_CATALOGUE_TABS`.
2. In `Catalogues.tsx`, delete `all` and both conditions on it. The subtitle is “Strains, products, skills and lessons. An entry can be replaced, and none can be deleted.” The callout for an unknown address names all four.
3. In `App.tsx`, shorten the comment above the `catalogues` case to its four addresses.

**Done when.** `git grep ALL_CATALOGUE_TABS` finds nothing. The four catalogues show the same four tabs. The client checks pass.

### G-6 Give Settings its missing links

- **After:** B-2 (the bar’s Settings link), D-3, E-3, G-3
- **Files:** `src/screens/Settings.tsx`, `src/screens/GuildSkills.tsx`, `src/screens/Directory.tsx`

**Steps.**

1. Under the sections in Settings’ left list, add a button “Keyboard shortcuts” that calls `setUI({ helpOpen: true })`. Style it like the links, with `?` at its right.
2. At the end of Appearance, add a section “Reference” with two rows, Figure grammar and Interface kit, each a link and its blurb from `UNLISTED`. Rename `UNLISTED` to `LINKED` and correct its comment.
3. In About, replace “There are no accounts, cookies or telemetry.” with “There are no cookies or telemetry. Anyone who can open this address can read every project, and the service refuses a change sent through a public Tailscale Funnel address.” The source is the head of `core/openferment_core/guard.py`, which stays as it is.
4. In Guild policy, the text for no people starts “No people yet, so skill checks are inactive.”
5. In `GuildSkills.tsx`, under the header of the list, add the line “Guild policy sets whether a step can go ahead without a qualified operator.”, its first two words a link to `/settings/guild`. Under Holders, “Nobody is on the ledger yet.” becomes “No people yet.”
6. In `Directory.tsx`, delete what is left of the foot of the page.

**Done when.** Presses alone reach the shortcut list, Guild policy, Figure grammar and Interface kit from the bar. The client checks pass.

### G-7 Serve every review decision in order

- **After:** nothing
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/biorepo.py`, `core/openferment_core/api.py`, `core/tests/test_biorepo.py`; generated: `docs/api/openapi.json`, `src/api/types.gen.ts`

**Steps.**

1. Add `DecisionRow` after `ReviewDecision`: `seq: int`, `decision: ReviewDecision`, `record: Candidate | None`, `undoneAt: str | None`, `undoneBy: str | None`. `record` is the extracted value, saved with the decision.
2. Add `decision_log() -> list[DecisionRow]` beside `read`. Read `seq`, `record_id`, `body` and `record` of the project’s decisions by `seq`, as `_standing` does. A row that `_is_withdrawal` accepts is left out of the list. It sets `undoneAt` and `undoneBy` (its `at` and `reviewer`) on each earlier row of the same record that has none.
3. Add `GET /api/biorepo/decisions`, `response_model=list[DecisionRow]`, above the `POST` at the same address.
4. Test with the three writes of `test_every_decision_and_every_undo_stays_a_row_and_the_newest_holds`: two rows, rising `seq`, both undone by the reviewer. A fourth write, verified again, adds a row with `undoneAt` null.

**Done when.** `pnpm gen:api`, `pnpm typecheck`, and pytest on `test_biorepo.py`, `test_route_models.py` and `test_openapi.py` pass.

### G-8 Add the Decision log

- **After:** B-2 (`useWaiting`), E-3 (`src/lib/useRead.ts`), G-5, G-7
- **Files:** `src/screens/GuildDecisions.tsx` (new), `src/App.tsx`, `src/data/tabs.ts`; generated: `COMPONENTS.md`

**Steps.**

1. Outside the component, write `readDecisions = (signal: AbortSignal) => call<DecisionRow[]>('/api/biorepo/decisions', { signal })`. Read it with `useRead(project ? readDecisions : null)`, `project` being the store’s `projectId`, and reverse the rows. With no project, draw the title and the strip alone; `NoProject` stands above them.
2. Draw `PageHeader`, `<GuildTabs />`, the line of waiting values from `useWaiting()` (B-2; no line at zero), then `DataTable` in a `Card` with `data-testid="guild-decisions"`.
3. Cells: `stamp(decision.at)`; `fieldName(record.field)`; `shortCite(paper)`; `fmt(record.value)` with `record.unit`. When the store holds the record, link Value to `/guild?record=<recordId>` and Paper to `/biorepo/paper/<paperId>?span=<recordId>`; otherwise show plain text. With `record` null, Value shows `idTail(recordId)` and As published shows “—”.
4. Decision is “Rejected” by its `status`, else “Gold” with `gold` set, else “Corrected” with `corrected` set, else “Verified”. Correction or reason shows the entered value and unit, or the label from `REJECT_REASONS`, or the stored reason where it has no label.
5. Strike through the cells of an undone row, and write its “Undone by …” line in full strength. Two columns are for the file alone, “Undone at” and “Undone by”, with `defaultHidden` and `alwaysExported`.
6. Facets: Decision, Reviewer. Search field, citation, decision, reason and reviewer. `exportName="decision-log"`.
7. Loading: “Loading the decisions.” Failed: “The decisions did not load.” with the text `useRead` returned.
8. Add the tab Decisions after Review. In the `guild` case of `App.tsx`, add `<GuildDecisions key={route.project} />`, so a switch of project reads again, and name `decisions` in the comment. In `partsOf`, `decisions` waits for `records` alone.

An undo that restores an earlier decision saves that decision again, so it shows as a new row.

**Done when.** Reject a value in the queue, undo it, and open Decisions: one row, struck through, with the name and time. Its Value link opens the value. The CSV holds both undone columns. `pnpm gen:components` and the client checks pass.

### G-9 Add the Activity page

- **After:** G-8, G-11
- **Files:** `src/screens/GuildActivity.tsx` (new), `src/App.tsx`, `src/data/tabs.ts`; generated: `COMPONENTS.md`

**Steps.**

1. Read `GET /api/audit?limit=500` with `useRead` as in G-8 and reverse the rows. The service serves at most that many. When the answer is full, write “The newest 500 entries are listed.” above the table, from the same constant as the request.
2. Cells: `stamp(at)`; `who`; “Assistant” where `agent` is `model`, else “Person”; the action in words; `target`, or “—”. Use `data-testid="guild-activity"`.
3. Action in words: `keep_` becomes “Saved ”, `remove_` becomes “Removed ”, every other underscore a space, the first letter a capital. Where `detail.proposalId` is set, add “, proposed”, “, done” or “, dismissed” from `state`. The stored `action` and `state` go in two columns for the file alone.
4. Where `module` is `guild` and `detail.proposalId` is set, Target reads “Not shown”, in the file too. G-11 leaves it out of the answer.
5. Facets: Kind, Who. Search who, action and target. `exportName="activity"`. Loading: “Loading the activity.” Failed: “The activity did not load.” with the text `useRead` returned.
6. Add the tab Activity last, `<GuildActivity key={route.project} />` in the `guild` case, and `[]` for `activity` in `partsOf`.

**Done when.** The table has one row for each entry `GET /api/audit?limit=500` returns, newest first. After a switch of project on this page, the rows are the new project’s. `pnpm gen:components` and the client checks pass.

### G-10 List Guild’s remaining views

- **After:** D-3, G-2, G-6, G-9
- **Files:** `src/data/nav.ts`, `scripts/smoke.ts`; generated: `docs/SURFACES.md`

**Steps.**

1. D-1 lists Skills matrix, Lessons, Edit skills and Edit lessons. Add five more to `VIEWS`, each with `in: '/guild'`:

   | Label | Address | What a person does there | Other words |
   | --- | --- | --- | --- |
   | Decision log | `/guild/decisions` | See who accepted, corrected or rejected each value | decisions, review history, rejected values |
   | People | `/guild/people` | Add a person and read their training record | team, operators, ledger |
   | Skills | `/guild/skills` | Read a skill’s criteria and who holds it | competencies, holders |
   | Checks | `/guild/checks` | Test a person’s skills at the bench | assessment, competence check |
   | Activity | `/guild/activity` | See what was saved and who saved it | audit, audit log, history of changes |

2. Put Guild’s views in this order: Review queue, Decision log, People, Skills matrix, Skills, Checks, Lessons, Activity, Edit skills, Edit lessons.
3. In `smoke.ts`, add `'/guild/decisions': 'guild-decisions'` and `'/guild/activity': 'guild-activity'` to `DRAWS`.
4. Add `/guild/decisions` to `now` of Signed review, and `/guild/activity` to `now` of Accounts and permissions. Both stay planned.

**Done when.** Guild’s card has ten views and two planned rows, and the Directory fits 1,440 by 900 with every row closed. `pnpm gen:surfaces` and the client checks pass.

### G-11 Hide who a proposed check names in the audit log

- **After:** nothing
- **Files:** `core/openferment_core/audit.py`, `core/openferment_core/api.py`, `core/tests/test_agent_interface.py`; generated: `docs/api/openapi.json`

`GET /api/proposals` leaves out the target of a Guild proposal, so nobody learns of a check before it is run (`proposals.shown`). `GET /api/audit` returns the same target today.

**Steps.**

1. In `audit.py`, add `shown(row)`: for a row with `module` `guild` and a `proposalId` in `detail`, a copy with `target` None and `reason` left out of `detail`. Every other row is as stored. Its docstring names `proposals.shown`.
2. In `audit_read`, return `shown` of each row. With `target` given, leave out the rows whose target `shown` hides, so the filter reveals nothing.
3. Say both in the route’s docstring and run `pnpm gen:api`.
4. Test with a Guild proposal made for a placeholder person: the row is served with no `target`, and asking with that target gives no row.

**Done when.** The test passes, and `pnpm test:core` passes.

## Later

- **Signed review** needs accounts, a version number on a record, a field for the scope of a review, and decisions on who may sign, how many must sign and how an appeal is heard.
- **Accounts and permissions** needs a decision to add a sign-in and to say who may read and change each project.
- A reviewer types a name once in each browser, and “Acting as” is chosen from People. Accounts would join the two.
