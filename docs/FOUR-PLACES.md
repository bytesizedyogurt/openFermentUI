# Four places, one engineering workspace — progress note

Start 2026-12-26 01:41:53 UTC. Deadline 2026-12-27 01:41:53 UTC. Scope freezes at 00:41:53 UTC.

- Branch: `claude/four-places`, cut from `c59538f` (`claude/flowsheet-repairs`), which is green in CI and is the fallback.
- Last tested commit: `b8e5875` (core suite, `check:state`, all sixteen cases of `check:flowsheet`).
- Next command: `pnpm build && pnpm check:flowsheet`.
- Open: Docker Desktop on a Mac is unproven here (GitHub's Mac has no Docker). No physical trackpad has touched this work:
  every gesture below is an event stream played into Chromium.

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
| Frame time, median, 95th percentile, worst | 16.7, 18.4, 39.5 ms | 16.7, 19.3, 45.3 ms |

## Log

- 2026-12-26 02:15 UTC: the zoom rebuilt (`65ff293`), `check:state` whole, `test_preview.py` and the flowsheet check over it, with a case `zoom` of its own.
