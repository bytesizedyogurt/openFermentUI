# Scenario changes from Postdoc

- **After this plan:** Planned, with today’s state.
- **Where it shows:** Scenarios with Postdoc’s estimates, on its page and in the Postdoc tab.
- **Lane:** G, Flowsheet records. **Cards:** SC-1 to SC-5.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A read-only list, 'Scenarios with Postdoc’s estimates': the project's study scenarios that hold at least one value a model set, each with its title, who kept it and when, every estimated input as kept (key, value and unit, model id, the note it rests on), links to its runs, and a link to All runs. It says 'none yet' when Postdoc has kept none, and one sentence states that Postdoc cannot propose a change to a Proforma scenario. It appears in the flowsheet's Postdoc tab before a conversation starts, narrowed to the sheet's plant, and on its page at /planned/scenario-changes. Nothing is added to answers, AskContext or the service.

## Later

A change Postdoc proposes to a Proforma scenario, reviewed and accepted by a named person. Blocked by the owner's standing decision and by the missing proposal field in the service; the client cards in ProposedChanges.tsx wait unused.

## Decisions that wait for Sean

- The owner has said not to build proposed changes inside Postdoc answers, a ProposedChange type in the service, an 'on' field on AskContext, or an influence tool. The fuller version needs that decision reversed or replaced.
- Decide whether a model may ever write to a Proforma scenario; today the service refuses it and a person sets each assumption on the scenario's page.

None of these blocks the cards below, unless a card says it waits.

## Traps

A study scenario is not a Proforma scenario; the heading says 'scenarios with Postdoc’s estimates' and the closing sentence states what cannot be done, so the list does not pass for the planned review. A scenario a person drafted from a suggested value also carries a model estimate and is listed; its `by` names the person.

## What exists today

- Registry entry: src/data/nav.ts:532-541 (kind panel, slot 'Postdoc tab', needs a field for the proposal in the service).
- Client plumbing already drawn and never fed: src/lib/postdoc.ts:27-50 says the service has no model of `changes` and no answer carries them; src/workspace/ProposedChanges.tsx (leave untouched) is mounted at src/workspace/PostdocDock.tsx:164; src/components/AnswerPlanView.tsx:567.
- What the service does hold: Postdoc's tool study_scenario (core/openferment_core/tools/writes.py:554 make_scenario) keeps a study scenario whose values carry origin kind 'model-estimate', by = the model id, note = what it rests on (models.py:801 Origin, :5852 ScenarioValue, :5928 StudyScenario).
- Route GET /api/studies/scenarios (core api.py:1572); client listScenarios() src/lib/studies.ts:198; StudyScenario {id, title, plant, configuration, values[{key, quantity{value, unit, origin{kind, by, at, note}}}], note, runIds, by, at}.
- All runs already shows every scenario with each value's origin: src/screens/ProformaStudies.tsx:208-300 (as-kept value formatting at :199).
- A model's write to a Proforma scenario is refused in words: tools/writes.py:163 ('a Proforma scenario’s assumptions are a named person’s').
- The flowsheet's draft marks a model's value as an estimate: src/workspace/state.ts:88 Change.estimate, :1215; review in src/workspace/DraftReview.tsx.
- Postdoc tab: src/workspace/PostdocDock.tsx:25-100; its opening state lists 'Earlier questions about this record' at :86-97. FlowsheetSheet.plant names the sheet's plant.

## Cards

### SC-1 Add estimatesOf and asKept to the studies client

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/studies.ts`, `src/screens/ProformaStudies.tsx`, `scripts/check-state.ts`
- **Shared with other entries:** `src/lib/studies.ts`, `src/screens/ProformaStudies.tsx`, `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/lib/studies.ts, after the StudyScenario type (line 67), add `export const estimatesOf = (s: Pick<StudyScenario, 'values'>) => s.values.filter((v) => v.quantity.origin?.kind === 'model-estimate');` and `export const asKept = (q: Pick<Quantity, 'value' | 'unit'>): string => `${typeof q.value === 'number' ? Number(q.value.toPrecision(6)) : q.value} ${q.unit}`.trim();`. In src/screens/ProformaStudies.tsx:199 delete the local `const asKept`, use the imported `asKept(q)` in the two returns of `inputOf`, and import it. In scripts/check-state.ts add one check named 'a scenario’s model estimates are the values a model set': build a scenario of two placeholder values (value 1, unit '', keys 'placeholder.a' and 'placeholder.b'), one with origin kind 'person-assumption' and a `by`, one 'model-estimate' with a `by`; expect `estimatesOf` to return only the second key. Use the `check(name, ok, detail)` helper as at line 1789. No real parameter names or numbers.

**Done when.** `pnpm typecheck` passes and `pnpm check:state` prints ✓ for 'a scenario’s model estimates are the values a model set'.

### SC-2 Add the list of scenarios with Postdoc's estimates

- **After:** SC-1
- **Files:** `src/workspace/PostdocScenarios.tsx`

**Steps.** New export `PostdocScenarios({ plant }: { plant?: string | null })`, root `<section data-testid="postdoc-scenarios">`. Fetch `listScenarios(signal)` (src/lib/studies.ts:198) in an effect with an AbortController; keep those with `estimatesOf(s).length > 0` and, when plant is given, `s.plant === plant`. Heading `<h3 className="of-label">Scenarios with Postdoc’s estimates</h3>`. Each scenario: title in font-medium, then `${s.by}, ${stamp(s.at)}` (stamp from '@/lib/proforma'); one row per estimate: `<span title={v.key}>{v.key}</span>`, `asKept(v.quantity)` in `font-num`, `v.quantity.origin?.by`, and the origin's note in text-ink-soft; runs as links `href(`/proforma/runs/${id}`)` reading `Run ${id.slice(0, 6)}`, or 'No runs yet.'. None: `<p data-testid="postdoc-scenarios-none">Postdoc has kept no scenario with its own estimates{plant ? ' on this plant' : ''}.</p>`. Always end with: 'Read only. Postdoc cannot propose a change to a Proforma scenario: the service has no field for the proposal.' and `<a href={href('/proforma/studies')}>All runs</a>`. A failed request shows its message. Do not import or edit ProposedChanges.tsx.

**Done when.** `pnpm typecheck` passes.

### SC-3 Show Postdoc's scenarios in the flowsheet's Postdoc tab

- **After:** SC-2
- **Files:** `src/workspace/PostdocDock.tsx`

**Steps.** In src/workspace/PostdocDock.tsx, inside the returned `<div data-testid="postdoc-dock">`, directly after the 'Earlier questions about this record' block (lines 86-97), add `{!talk && <PostdocScenarios plant={sheet.plant} />}` and import PostdocScenarios from './PostdocScenarios'. Change nothing else in this file: leave the ProposedChanges line (164), the Turn component and the Composer as they are.

**Done when.** `pnpm typecheck` passes; on a flowsheet with the Postdoc tab open and no conversation, `[data-testid=postdoc-dock] [data-testid=postdoc-scenarios]` is present; after a question is asked it is not.

### SC-4 Show Postdoc's scenarios on the Scenario changes page

- **After:** F6, SC-2
- **Files:** `src/screens/planned/scenario-changes.tsx`

**Steps.** Create src/screens/planned/scenario-changes.tsx with the default export ScenarioChanges: `<NoProject />` (src/components/ServiceNotice.tsx:33), then, only when `useStore((s) => s.projectId)` is set, `<Card className="p-4"><PostdocScenarios /></Card>` with no plant, so the whole project is listed. The file’s name registers it: the planned page loads src/screens/planned/scenario-changes.tsx for the address /planned/scenario-changes (card F6). Edit no registry and no smoke map.

**Done when.** `pnpm typecheck` passes. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/scenario-changes`, and its planned case finds test id `planned-today` on that page.

### SC-5 Update the Scenario changes entry's Today line

- **After:** SC-3, SC-4
- **Files:** `src/data/nav.ts`, `docs/SURFACES.md`
- **Shared with other entries:** `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/data/nav.ts:536 set `today: 'Its page and the flowsheet’s Postdoc tab list the scenarios that hold Postdoc’s estimates, each with its note. All runs shows every value’s origin.'`. Keep `to`, `state` and `needs`. No digits. Run `pnpm gen:surfaces`.

**Done when.** `pnpm gen:surfaces --check` and `pnpm check:state` pass.
