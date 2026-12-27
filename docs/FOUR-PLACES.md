# Four places, one engineering workspace — progress note

Start 2026-12-26 01:41:53 UTC. Deadline 2026-12-27 01:41:53 UTC. Scope freezes at 00:41:53 UTC.

- Branch: `claude/four-places`, cut from `c59538f` (`claude/flowsheet-repairs`), which is green in CI and is the fallback.
- Last tested commit: `4bee4ca`, green in CI. What follows it changes documents alone. Its checks are under "Checks" below.
- Next command: `pnpm build && pnpm check:atlas && pnpm check:flowsheet`.
- Scope is closed. What stays open is under "Limits".

## The three most disorienting gestures, before

Recorded on the production build of `c59538f` with its client branches joined, 1280 by 800, inspector open, project with the
corn stover plant, wheel streams played at a trackpad's rate (one event every 16 ms, then dying momentum).

1. **One more swipe out from the plant fence.** Start: the plant fence, reached by swiping out from H301. Expected: a little
   more surroundings, the plant still there. Actual: one swipe crossed the standard atmosphere at 134 ms and stood on a drawing
   of the Earth at 288 ms. Why: each view opened the next as soon as the zoom passed its edge, and momentum counted as intent.
2. **One swipe in over bare paper beside a column.** Start: D402 at its own size, pointer on empty paper. Expected: closer to
   the point under the pointer. Actual: the column's stages opened at 318 ms and its shell wall at 765 ms, each centred on a
   part the pointer was nowhere near. Why: the step inward asked for a size alone and chose its own centre.
3. **A small pinch, and a change of mind.** Start: D402, then an outward pinch reversed. Expected: the point under the pointer
   stays, and the picture turns with the hand. Actual: the point moved 53.6, 14.8 and 34.5 px in three small zooms, and a
   reversal just after a crossing was swallowed. Why: a glide of its own ran beside the hand, and a cooldown ate events.

## What replaced it

One module reads every wheel, pinch and touch (`src/lib/gesture.ts`) and one gesture has one owner, from its first event to its
last breath of momentum.

- A gesture takes at most one step between views. A second needs a new gesture, whatever the momentum.
- The point under the pointer is fixed, as arithmetic: each event moves the camera about it, with no glide beside the hand.
- A turn of the hand turns the picture with the next frame, and what the last step still owed is paid first, so in and out cancel.
- A closer view opens only where its subject is under the pointer or in sight. Elsewhere the zoom stops and names where to look.
- Outward from the fence is the map. The atmosphere, the planet, a crystal and a molecule open by a press on the scale.
- A view opens out of its thing's own place on the sheet and closes back into it. A hand during either takes the frame it sees.

| Measure, same streams | Before | After |
| --- | --- | --- |
| Views crossed by one swipe out from the fence | 2 (atmosphere, Earth) | 1 (the map) |
| Views crossed by one swipe in over bare paper at D402 | 2 | 0, and the next view is named |
| Anchor error, sheet, mixed stream of 50 events, four seeds | — | 0.00 px |
| Anchor error, D402, three small zooms | 53.6, 14.8, 34.5 px | 0.97, 1.03, 1.07 px (read off a drawn plate's edge) |
| Drift after ten cycles in and out, sheet and D402 | — | 0.00 px, same scale |
| Reversal | swallowed after a crossing | the first smaller frame 17, 29 and 78 ms after the turning event in three plays (the last with other work on the machine) |
| First changed frame after the first event | — | 19 to 36 ms |
| Frame time on the sheet, median, 95th percentile, worst of five streams | 16.6, 19.3, 24.6 ms | 16.7, 17.9, 20.6 ms |
| Frame time at D402, the same five streams | 16.7, 20.0, 23.4 ms | 16.7, 19.3, 21.2 ms |
| Three swipes out from H301, the third one alone | 6 views in 611 ms, ending at the atmosphere | 1 view, the map |
| Drawing left on the glass between two views of D402 | bare for about 100 ms | whole in each of 210 frames |

The frame rate was good before and is good now. What changed is where a gesture goes. The map is drawn in software here: its
95th percentile is 26 to 62 ms and its worst frame 51 to 135 ms. A machine with a graphics processor should do better, which is
a guess until one is measured.

## Journeys

"Pass" means played into Chromium on the production build against the real service, by the case named.

| Journey | State | Proof |
| --- | --- | --- |
| 1. A blank profile opens on the map; four plants, sources, Back, Show all; no write before a name | Pass | `check:atlas` `first-screen`, `search`, `evidence`, `history`, `return`, `map-keyboard` |
| 1. A name asked at the first save, Cancel keeps everything, the study found after a restart | Pass | `name-cancelled`, `name-saved`, `study-from-a-site`, `study-at-a-point` |
| 1. Two plants compared, published and modelled told apart | Pass | `compare`, `compare-truth`, `differ`, `example-model` |
| 2. Streams, reversals, pinches, ten cycles, a hand that interrupts a flight | Pass, synthetic input | `map-anchor`, `map-cycles`, `map-reversal`, `map-pinch`, `map-hand-over`; `check:flowsheet` `zoom` |
| 2. Nothing piles up over 30 trips | Pass | elements 1068 to 1069, listeners 240 to 236, heap 7.9 to 11.1 MB |
| 3. Map to sheet to D402 to trays and back | Pass | `map-passage`, `zoom`, `scales`, `sheet-and-map` |
| 3. Weirs 45, 45 and 50 mm; shells 21.81 and 23.76 m | Pass | `scales`, and the runs' own outputs |
| 3. H301 with no lengths, a stream's water, a sparse import | Pass | `scales`, `zoom`, `sparse-record` |
| 4. H301 pinned, left, returned to, reopened twice; a late reply never shown | Pass, 0.000 px over nine symbols, 0 stale frames | `reopen`, `late-zoom` |
| 4. 48 and 45 °C compared with the panel shut, all nine symbols in sight without Fit | Pass | `compare-framed`, `loop-places` |
| 4. A lost reply found again; a spacing of zero refused before the solver | Pass | `lost-reply`, `spacing` |
| 5. The gates | Pass | "Checks" below |
| The five tasks in plain words, by pointer and by key | Pass as an engineering inspection | `docs/INTERACTION-AUDIT.md` |
| Safari, a trackpad, a phone in the hand, a person new to the page | Unverified | None was at hand |
| Docker Desktop on a Mac, the Mac's own prompts, the browser opening by itself | Unverified | Rehearsed on Linux with Docker; a real Mac without Docker in CI |

Presses: 1 to open a plant, 2 to a fact's source, 3 to a comparison, 1 to the map from a sheet and 1 back.

## Checks

On 26 December 2026, on this tree:

- `pnpm check:atlas`: 42 of 42 cases.
- `pnpm check:flowsheet`: 20 of 20 cases.
- `pnpm test:core`: 3,655 passed, 1 skipped. `test:sim`: 147. `test:lit`: 10.
- `check:state`, `check:plan`, `check:secrets`, `check:licences`, typecheck and `pnpm smoke`: green.
- `pnpm verify`: exit 0, all sixteen stages. `pnpm prove`: 104 of 104 checks, no model call.
- The launcher, rehearsed on Linux with Docker under the Mac's own bash 3.2: an older checkout updated by the handoff's commands,
  its volume, its `core/.env`, its project and a loose file all kept; and a fresh copy in a folder with spaces in its name.

## Limits

1. **The least convincing transition is the plant's fence to the map.** The drawing shrinks into its point and fades while the map
   comes up under it. A schematic has no size on the ground, so the two pictures share one point and nothing else, and the eye is
   asked to accept that.
2. From the plant drawn by areas, a swipe into an area magnifies its block and the next one trades the block for its equipment in
   one frame.
3. On a portrait phone a pinch that starts at the whole world moves the point under the fingers by up to 12 px, since the map has
   come to its own top and bottom edge.
4. Letters are set in pixels, so a larger default text size in the browser leaves them as they are. Browser zoom enlarges them.
5. A comparison left open is closed by a reload. Both runs stay in the runs list, and a comparison that was kept stays kept.
6. With a plant's panel open on a phone, the filter buttons are out of sight until it closes.
7. Two of the owner's leads could be read by nobody here, since their sites refuse automatic reading: the RSB audit report and the
   Indian environmental clearance file. They are shown as leads, unread.

## Proposed, and unbuilt

- The same drawing for the plant by areas and by equipment, so an area opens in place.
- A comparison in the page's address, so a reload and a link both bring it back.

## Log

- 2026-12-26 02:15 UTC: the zoom rebuilt (`65ff293`), `check:state` whole, `test_preview.py` and the flowsheet check over it, with a case `zoom` of its own.
- 2026-12-26 05:30 UTC: the reviews' findings repaired (`a7d10b2`, green in CI). The recording of the hardest zoom then showed a
  bare glass for about 100 ms between D402 and its trays. The last drawing now stays under the next until that one covers it, and
  the case `zoom` reads the glass in every frame.
- 2026-12-26 06:15 UTC: `4bee4ca` passes `verify`, `prove`, CI and both launcher rehearsals. Handed over with 19 of the 24 hours unspent.
