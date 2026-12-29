# Progress

Current status and next steps. Keep this under 1,000 words. Replace old entries instead of adding to them.
Git history has the rest: `git log --oneline -30`.

## Status, 29 December 2026

Alpha 2.2 is on `main`, with the flowsheet workspace, the map and the industry views. The new desktop interface is on
`claude/one-frame`: one bar, the Directory, and the tools cut to their working controls (ADR-025).

Working today:

- **One bar and a Directory**: the map, the Directory and the open project in one press, and each of the ten tools in two.
- **Map**: five documented plants, with their supply, industry, markets and water.
- **Ten tools**: Proforma, All runs, fermOS, pureOS, geneOS, Intake, BioRepo, Review queue, Runbooks and Postdoc.
- **Flowsheet workspace**: trace a value, change an input, compare two runs on one drawing.
- **Postdoc**: answers with cited claims, through the app or MCP. Needs an API key.
- **Mac launcher**: `Start openFerment.command`, for Apple Silicon with Docker Desktop.

## Next

1. Review `claude/one-frame` and merge it.
2. Fix the open defects in `docs/KNOWN-ISSUES.md`, starting with the S2 and the S3 wrong numbers.
3. Finish the model comparison. The Anthropic account hit its usage limit on 8 November, so it stopped
   partway. `docs/reports/model-routing-2026-11.md` lists the remaining commands under "To finish it".
4. Run the literature report with a model:
   `pnpm lit:graph --project ethanol --by <name>`, then
   `pnpm lit:report --project ethanol --by <name> --judge --render`.
5. Run `pnpm build && pnpm prove --live`.

## Waiting on Sean

- **Mac mini install.** Follow `docs/runbooks/live-host-install.md`. The scripts have never run on macOS.
- **Review the Ethanol project.** 457 extracted values need a decision in BioRepo.
- **Two unmerged branches.** `wip/pass-draft` (6 commits, drafts and comparisons) and `wip/pass-scales`
  (3 commits, the scale views). Both stop mid-task. Merge or delete them.
- **Two tags.** `alpha-1.0` (`d19224f`) and `alpha-2.1` (`fa1b744`) were never pushed.
- **Two fixes that change how keys are read** (H9-01 and H11-08 in the known issues).
- **Three open questions:**
  1. A run that uses one bench measurement and one weaker record is labelled `measured`.
     Should it take the weaker label?
  2. May Postdoc or an MCP client give the service a web address to import a flowsheet from?
     Today only a person can.
  3. Should the host scripts accept a quoted or `export`ed key line in `core/.env`?
- **Licence.** None chosen yet.
- **Try it by hand.** No trackpad, Safari or Firefox has been tested.

## Set aside

Protocols, Primer, and Guild's matrix, people, skills and checks keep their addresses. The bar, the Directory and Find
leave them out.

## Ideas not started

- Three marks on each map figure: who checked the arithmetic, the assumptions and the outcome.
  Worth building once accounts exist.
- Let a person copy a map figure into a scenario as their own assumption. Needs a decision first.
- Let Postdoc propose a change to a scenario inside an answer. The service has no field for it.
- Component tests on recorded service responses.
