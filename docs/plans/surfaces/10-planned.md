# What stays planned

These 16 surfaces wait for a record, a dataset or a decision that the application does not have. Each one shows as a row on
its Directory card and as a “Planned” row in Find. The row says what it will do, what to use now, and what it waits for.

D-1 in `00-directory.md` writes these entries. A later card adds an address to `now` when it builds the view.

| Name | Card | What it will do | Use now | Waiting for | Other words |
| --- | --- | --- | --- | --- | --- |
| More sites and industries | Map | Study another documented plant or product | Goods | Sources under the licences the map accepts | new site, add a plant, industries |
| Checks on a figure | Map | See who checked a figure’s arithmetic, assumptions and outcome | | Accounts | verify a figure, reviewed figure |
| Map figure as an assumption | Map | Copy a figure from the map into a scenario as your own assumption | | A decision to let a map figure enter a scenario | use a figure, copy a figure |
| Regional capability | Map | Find suppliers, repair, water connections and shared utilities near a site | | Public datasets, each total tied to its source | suppliers, infrastructure, water connection |
| Site layout in three dimensions | Map | See how a plant’s equipment stands on its site | | Geometry records for the equipment | plot plan, 3d, layout |
| Revision history | Flowsheet | See the revisions of a run and what changed between them | Run history, once H-3 lands | Revision ids on a study | versions, history |
| Permits and operating history | Flowsheet | Read a unit’s permits, maintenance and failures | | Record types for permits, maintenance and failures | permit, maintenance, downtime, compliance |
| Physical fit | Flowsheet | Check that equipment fits its space and can be reached | Equipment list, once H-6 lands | Geometry stored apart from the drawing, a fit check in the service | clearance, access, plot space |
| Place and connect units | Flowsheet | Add a unit to a flowsheet and connect its streams | New train, Flowsheet files | A flowsheet builder in the service | add a unit, connect, flowsheet builder |
| Scenario changes from Postdoc | Flowsheet | Review a change Postdoc proposes to a Proforma scenario | Postdoc | A field for the proposal in the service | propose a change, suggestions |
| Findings | BioRepo | Publish a conclusion, its corrections and where to challenge it | | Accounts, permission to publish | publish, conclusion, corrections |
| Model evaluation | Postdoc | Compare the language models Postdoc uses, with their scores and spending | Answers in this project, once `08-answers.md` lands | A finished comparison of the models | eval, language models, spending |
| Uncertainty | Proforma | See the range of each result and the inputs that widen it | Result ranges, once `04-all-runs.md` lands | A method for uncertainty | monte carlo, confidence interval, error bars |
| Studies | All runs | Keep a question, its alternatives and the decision with the runs that support them | Comparisons, once `04-all-runs.md` lands | Question, decision and revision fields on the study record | study, decision, alternatives |
| Signed review | Guild | State the scope of a review, sign a version, record a dissent and appeal | Review queue | Accounts, decisions on who may review and how an appeal is heard | signature, sign, dissent, appeal |
| Accounts and permissions | Guild | Sign in, and set who may read or change a project | Your name and data (`/settings/corpus`) | A decision on access | sign in, login, password, permissions |

`/settings/corpus` is the one `now` address outside the cards and views. The check in D-1 accepts addresses under `/settings`.

## Rules for a planned row

1. It leaves this list when its screen does what “What it will do” says.
2. A view that does part of the job ships under the plain name of what it shows, and its address joins “Use now”.
3. The text holds no number, no date, no decision number and no promise of when.

## What each one needs from the owner or the record

| Waiting for | Surfaces that wait |
| --- | --- |
| Accounts: who a person is, kept by the service | Checks on a figure, Findings, Signed review, Accounts and permissions |
| A change to ADR-024 | Map figure as an assumption |
| A method for uncertainty, added to ADR-006 | Uncertainty |
| Geometry records, apart from the drawing | Physical fit, Site layout in three dimensions |
| A study record with a question, a decision and revision ids | Studies, Revision history |
| Record types for permits, maintenance and failures | Permits and operating history |
| A builder that writes a flowsheet file in the service | Place and connect units |
| Public datasets under accepted licences | More sites and industries, Regional capability |
| A field for a proposal on a scenario | Scenario changes from Postdoc |
| A finished comparison of the models | Model evaluation |

Accounts unblocks the most. It is an “ask first” decision in `CLAUDE.md`, because it changes who can reach the service.
