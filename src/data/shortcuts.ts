// Keyboard shortcut map (OF-DES-001 Appendix A, OF-BLD-008 §5).
//
// The rail chord keys are initials of the names a user reads, so the chord is
// learnable from the rail itself rather than from this sheet: i for Intake,
// b for BioRepo, f for fermOS, g for Guild. Four cannot be initials and are
// not: Postdoc takes 'o' because 'p' reads as a word nobody types; Proforma
// takes 'c' for cost; Primer keeps 'n'; Catalogues takes 'a', since Proforma
// holds 'c'. Every key distinct, which is the actual requirement.
export const SHORTCUTS: { context: string; keys: { key: string; does: string }[] }[] = [
  {
    context: 'Global',
    keys: [
      { key: '⌘K', does: 'Command palette' },
      { key: '/', does: 'Find a unit, stream, run or command' },
      { key: 'g then h/i/b/o/e/f/u/c/r/n/g/a', does: 'Go to the sheet or one of the eleven destinations' },
      { key: 'g then m', does: 'Go to the map' },
      { key: '⇧D', does: 'Toggle density' },
      { key: '⇧T', does: 'Toggle theme' },
      { key: '?', does: 'This shortcut sheet' },
    ],
  },
  {
    context: 'Sheet',
    keys: [
      { key: 'V H P R', does: 'Pick, pan, probe, circle several units' },
      { key: '1 to 6', does: 'Process, temperature, flow, duty, cost, evidence' },
      { key: '← ↑ ↓ →', does: 'Move to the next thing that way; with ⇧, move the drawing' },
      { key: ', .', does: 'Step along the pipes of what is selected' },
      { key: 'Enter', does: 'Open the selected area, or read a selected unit or stream in the panel' },
      { key: '[ ]', does: 'Follow upstream or downstream' },
      { key: 'N', does: 'Neighbours of the selected unit' },
      { key: 'F', does: 'Fit the drawing' },
      { key: '+ − 0', does: 'Zoom in, out, full size' },
      { key: 'B', does: 'Previous view' },
      { key: 'S C U', does: 'Stream table, compare, utility loops' },
      { key: 'I A', does: 'Inspector, ask Postdoc' },
      { key: 'W D', does: 'Look wider than the plant, or closer into what is selected' },
      { key: '⌘Z ⇧⌘Z', does: 'Undo or redo an edit to the draft' },
      { key: 'Esc', does: 'Back out one step' },
    ],
  },
  {
    context: 'Wider and closer views',
    keys: [
      { key: 'W D', does: 'The next wider or closer view' },
      { key: '+ −', does: 'Magnify, see more; the next view takes over at its size' },
      { key: '← ↑ ↓ →', does: 'Move the view by a tenth' },
      { key: 'F', does: 'Fit this view' },
      { key: 'H', does: 'Hold this view, or let the views change by themselves' },
      { key: 'T', does: 'Marks at 1, 2 and 5 on the ruler' },
      { key: 'B', does: 'The view before' },
      { key: 'Esc', does: 'Return to the sheet as you left it' },
    ],
  },
  {
    context: 'Tables',
    keys: [
      { key: '↑ ↓', does: 'Move between rows' },
      { key: 'Enter', does: 'Open focused row' },
      { key: 'e', does: 'Export current filtered view' },
    ],
  },
  {
    context: 'Guild — the review queue',
    keys: [
      { key: 'a', does: 'Accept' },
      { key: 'r', does: 'Reject (opens reason picker)' },
      { key: 'e', does: 'Edit value' },
      { key: 's', does: 'Skip' },
      { key: 'g', does: 'Flag for gold set' },
      { key: 'u', does: 'Undo last decision' },
      { key: 'j / k', does: 'Next / previous record' },
    ],
  },
  {
    context: 'Deposition',
    keys: [
      { key: 'Space', does: 'Mark step complete' },
      { key: 't', does: 'Start / stop timer' },
      { key: 'n', does: 'Add deviation note' },
      { key: '← →', does: 'Previous / next step' },
    ],
  },
  {
    context: 'Postdoc',
    keys: [
      { key: 'Enter', does: 'Send' },
      { key: '⇧Enter', does: 'Newline' },
    ],
  },
  {
    context: 'Proforma',
    keys: [
      { key: 'p', does: 'Pin scenario to compare' },
      { key: 'c', does: 'Open compare' },
      { key: '[ ]', does: 'Nudge the active slider' },
    ],
  },
];
