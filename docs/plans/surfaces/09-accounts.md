# Accounts and permissions

- **After this plan:** Planned, with today’s state.
- **Where it shows:** An Access section in Settings, drawn on its page too.
- **Lane:** C, Review and access. **Cards:** AC-1 to AC-6.
- **Read first:** `docs/plans/surfaces/README.md`, the section Rules for every card.

## First form

A Settings section, Access, at /settings/access, drawn also as the live section of /planned/accounts. Read-only rows: sign-in (none: no accounts; anyone who can open this address can read every project); the name this browser signs with, or "Not given yet"; the open project with its id, creator and creation time; and a table of the names in the project's audit log (name, person or model, number of writes, last write). A small read-only route adds one row: whether the service accepts a change sent from this address, with the guard's own reason when it refuses.

## Later

Sign-in, and per-project read and change rights checked by the service. Blocked on a new access decision replacing ADR-005, including where credentials are kept and whether the service is reached beyond the owner's devices.

## Decisions that wait for Sean

- Whether openFerment gets accounts at all, and the sign-in method; this replaces ADR-005.
- Where credentials or sessions are stored and read (covered by the rule on how keys are stored or read).
- Whether the service is ever exposed beyond 127.0.0.1 and the owner's tailnet.
- Who may read and who may change a project, and whether Guild roles (member, lead, auditor) carry any access right.
- What happens to rows already signed with a typed, unchecked name once accounts exist.
- Whether a read-only route may report the guard's answer for the asking request (tasks 5 and 6); it changes nothing in guard.py, and a refused POST already returns the same reason.

None of these blocks the cards below, unless a card says it waits.

## Traps

Words about access written in the client can drift from guard.py, so rows state only what the store, the audit route or /api/access returned. The audit route serves at most 500 rows: counts are of the newest 500, and the section says so when it reads 500. A browser sends no Origin on a same-site read, so /api/access reports on the Host and the Funnel mark. The names table shows who wrote. It says nothing of who may write. Hold tasks 5 and 6 if the owner wants to decide on the route first.

## What exists today

- ADR-005 (docs/DECISIONS.md:39-43): no accounts; the loopback address and guard.py control access; every row and route belongs to one project.
- core/openferment_core/guard.py: refusal(method, headers) at line 109 lets a change through only under a host the service answers to and a matching Origin; a request through Tailscale Funnel changes nothing; reads stay open (lines 14-20). The middleware answers 403 with the reason (core/openferment_core/api.py:472-480).
- The name: askName() (src/lib/askName.ts:32) asks at the first save; reviewerName() (src/store.ts:318); Settings, Your name and data, holds the input (src/screens/Settings.tsx:321-349). The service refuses an empty or placeholder name (core/openferment_core/biorepo.py:76).
- The project: Project {id, name, description, createdBy, createdAt} (core/openferment_core/models.py:4095-4104), GET /api/projects (api.py:2866), store projects and projectId (src/store.ts:766-770). Each request names one in X-OpenFerment-Project (src/lib/project.ts:16, apiFetch at line 100).
- Audit log: GET /api/audit (api.py:2967), at most 500 rows (core/openferment_core/audit.py:29), returns AuditRow {id, at, agent: model or person, who, module, action, state, target, askId, effort, detail} (models.py:227-268). No file under src/ reads it.
- Review decisions carry a reviewer in the decisions table (core/openferment_core/db/models.py:160); they are not in the audit log.
- About already says there are no accounts (src/screens/Settings.tsx:503). Guild people hold roles member, lead or auditor (models.py:1195); the roles gate bench steps and carry no access right.

## Cards

### AC-1 Add an access client with the audit log's writers

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/lib/access.ts`, `scripts/check-state.ts`
- **Shared with other entries:** `scripts/check-state.ts`. Add your lines and leave the rest as they are.

**Steps.** Create src/lib/access.ts. Export `type AuditRow = components['schemas']['AuditRow']` (from '@/api/types.gen'); `const AUDIT_READ = 500`, with the comment `// GET /api/audit serves at most this many rows (audit.MAX_READ).`; `auditRows = (signal?: AbortSignal) => call<AuditRow[]>('/api/audit?limit=' + AUDIT_READ, { signal })`, with `call` from './http'; and a pure `writers(rows: AuditRow[]): { who: string; agent: AuditRow['agent']; writes: number; last: string }[]` that groups rows by `agent` and `who`, counts each group, keeps its latest `at`, and sorts the latest first. In scripts/check-state.ts add two checks on `writers`, on rows whose every field is a placeholder (`who: 'placeholder-person'`, `at: AT`, `module: 'home'`, `detail: {}`). Run `pnpm gen:components`, which rewrites COMPONENTS.md.

**Done when.** `pnpm check:state` prints ✓ for `audit rows group by who and agent` and `the latest writer reads first`; `pnpm gen:components --check` passes.

### AC-2 Add an Access section to Settings

- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `src/screens/Settings.tsx`, `scripts/smoke.ts`
- **Shared with other entries:** `src/screens/Settings.tsx`, `scripts/smoke.ts`. Add your lines and leave the rest as they are.

**Steps.** In src/screens/Settings.tsx add `{ id: 'access', label: 'Access', icon: KeyRound }` (lucide-react) to `TABS` after `corpus`, export `function AccessSection()`, and render it for `active === 'access'`. It returns `<div className="space-y-6" data-testid="access">` holding a `Card` of `Row`s (line 179). Sign-in: `None. openFerment has no accounts. Anyone who can open this address can read every project.` Your name: `reviewer.trim()`, or `Not given yet. openFerment asks at your first save.` Draw no link to /settings/corpus: the check 'one dialog asks for a name, and nothing a person keeps is linked to Settings for one' in scripts/check-state.ts lets src/components/CommandPalette.tsx alone write that address. Open project: its name and `font-num` id from `projects?.find((p) => p.id === projectId)`, or `None`. Created by and Created (`createdBy`, `stamp(createdAt)` from '@/lib/proforma') when a project is open. Add no input and no button. In scripts/smoke.ts add `{ label: 'Access', to: '/settings/access' }` to `ALSO` (line 48) and `'/settings/access': 'access'` to `DRAWS` (line 61). Update the file's opening comment.

**Done when.** `pnpm typecheck` passes, and `pnpm build && pnpm smoke` prints a ✓ line for Access.

### AC-3 List the audit log's names in the Access section

- **After:** AC-1, AC-2
- **Files:** `src/screens/Settings.tsx`
- **Shared with other entries:** `src/screens/Settings.tsx`. Add your lines and leave the rest as they are.

**Steps.** In `AccessSection` (src/screens/Settings.tsx), under the card, add `<SectionTitle>Names in this project's audit log</SectionTitle>` and a section with `data-testid="access-names"`. Read `const rows = useRead(projectId ? auditRows : null)` (`useRead`, line 400; `auditRows`, `writers` and `AUDIT_READ` from '@/lib/access'). Follow `FailedPlants` (line 431) for the states. No project: `Open a project to list them.` `null`: `Loading`. A string: show it. An empty list: `None yet.` Otherwise a plain table over `writers(rows)`: Name (`who`), Kind (`Person` or `Model or assistant`, from `agent`), Writes (`writes`, `font-num`), Last write (`stamp(last)`). When `rows.length === AUDIT_READ`, add the sentence `Read from the newest 500 rows of the audit log.` Under the table: `Review decisions are signed in the Review queue and are not in this log.` Add no control.

**Done when.** `pnpm typecheck` passes, and `/#/settings/access` in a project draws `[data-testid="access-names"]`; `pnpm build && pnpm smoke` still prints the ✓ line for Access.

### AC-4 Draw the Access section on the Accounts and permissions page

- **After:** F6, AC-2
- **Files:** `src/screens/planned/accounts.tsx`, `src/screens/Settings.tsx`, `src/data/nav.ts`
- **Shared with other entries:** `src/screens/Settings.tsx`, `src/data/nav.ts`. Add your lines and leave the rest as they are.

**Steps.** Export `AccessSection` from src/screens/Settings.tsx if it is not exported. Create src/screens/planned/accounts.tsx with one line under its comment: `export { AccessSection as default } from '../Settings';`. The file’s name registers it: the planned page loads it for the address /planned/accounts (card F6). In src/data/nav.ts, in the `Accounts and permissions` entry, change `today` to `Settings shows the name this browser signs with, the open project and the names in its audit log. Each request names one project.` Leave `state: 'planned'` and `to` as they are. Run `pnpm gen:surfaces` and `pnpm gen:components`.

**Done when.** `pnpm gen:surfaces --check`, `pnpm gen:components --check` and `pnpm check:state` pass. After `pnpm build`, `pnpm smoke` prints ✓ for `#/planned/accounts`, and its planned case finds test id `planned-today` on that page.

### AC-5 Report what the guard says of a change from this address

- **Waits for Sean.** Leave this card until he answers the question under Decisions in the README.
- **After:** the frame (F1 to F7) and the cards above it in this file
- **Files:** `core/openferment_core/models.py`, `core/openferment_core/api.py`, `core/tests/test_request_guard.py`
- **Shared with other entries:** `core/openferment_core/models.py`, `core/openferment_core/api.py`. Add your lines and leave the rest as they are.

**Steps.** In core/openferment_core/models.py, beside `Health` (line 5812), add `class Access(BaseModel)` with `host: str | None`, `changes: bool`, `why: str | None`; docstring: what the guard says of a change sent as this request was. In api.py, after `health` (line 482), add `@app.get("/api/access", response_model=Access)` and `def access(request: Request) -> Access:` with `why = guard.refusal("POST", request.headers)` and `return Access(host=guard.hostname(request.headers.get("host")), changes=why is None, why=why)`. The docstring says the answer covers the Host, the Funnel mark and an Origin when one is sent, and that a browser sends none on a same-site read. Change nothing in guard.py or `UNSCOPED`. In core/tests/test_request_guard.py add three tests using `client.get("/api/access", headers=...)`: the test client's own host (`changes` true), the `guard.FUNNEL` header, and a hostile Host (both false, with `why`). Run `pnpm gen:api`.

**Done when.** `cd core && uv run --all-extras pytest tests/test_request_guard.py tests/test_openapi.py tests/test_route_models.py -q` passes, and `pnpm gen:api --check` passes.

### AC-6 Show the guard's answer in the Access section

- **Waits for Sean.** Leave this card until he answers the question under Decisions in the README.
- **After:** AC-1, AC-2, AC-5
- **Files:** `src/lib/access.ts`, `src/screens/Settings.tsx`
- **Shared with other entries:** `src/screens/Settings.tsx`. Add your lines and leave the rest as they are.

**Steps.** In src/lib/access.ts export `type Access = components['schemas']['Access']` and `accessNow = (signal?: AbortSignal) => call<Access>('/api/access', { signal })`. In `AccessSection` (src/screens/Settings.tsx) add a `Row` labelled `Changes from this address`, after the Sign-in row, with a `<span data-testid="access-changes">` as its content. Read `const access = useRead(accessNow)` (`useRead`, line 400). `null`: `Checking`. A string: show it. `changes` true: `Accepted`, then, when `host` is set, `at` and the host in `font-num`. `changes` false: `Refused:` and `why` as the service wrote it. Write no sentence of your own about the guard's rules: the row says only what the route answered.

**Done when.** `pnpm typecheck` passes, and `/#/settings/access`, opened on the service's own address, draws `[data-testid="access-changes"]` reading `Accepted`.
