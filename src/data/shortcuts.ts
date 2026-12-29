// The key list, by where the keys work.
export const SHORTCUTS: { context: string; keys: { key: string; does: string }[] }[] = [
  {
    context: 'Everywhere',
    keys: [
      { key: '⌘K or /', does: 'Find' },
      { key: 'G then M', does: 'Map' },
      { key: 'G then D', does: 'Directory' },
      { key: 'G then H', does: 'Flowsheet of the open project' },
      { key: '⇧D', does: 'Dense or comfortable rows' },
      { key: '⇧T', does: 'Light or dark appearance' },
      { key: '?', does: 'Keyboard shortcuts' },
    ],
  },
  {
    context: 'Flowsheet',
    keys: [
      { key: 'V P', does: 'Pick, probe' },
      { key: '⇧ drag', does: 'Select several units, from an empty place' },
      { key: '1 to 6', does: 'Process, temperature, flow, duty, cost, evidence' },
      { key: '← ↑ ↓ →', does: 'Select the next item in that direction. With ⇧, pan the flowsheet' },
      { key: ', .', does: 'Step along the pipes of the selected item' },
      { key: 'Enter', does: 'Open the selected area, or show the selected unit or stream in the panel' },
      { key: '[ ]', does: 'Follow upstream or downstream' },
      { key: 'N', does: 'Neighbours of the selected unit' },
      { key: 'F', does: 'Fit the flowsheet' },
      { key: '+ − 0', does: 'Zoom in, out, full size' },
      { key: 'B', does: 'Previous view' },
      { key: 'S C U', does: 'Stream table, compare, utility loops' },
      { key: 'I A', does: 'Inspector, ask Postdoc' },
      { key: 'W D', does: 'Open the wider view, or a closer view of the selected item' },
      { key: '⌘Z ⇧⌘Z', does: 'Undo or redo an edit to the draft' },
      { key: 'Esc', does: 'Go back one step' },
    ],
  },
  {
    context: 'Wider and closer views',
    keys: [
      { key: 'W D', does: 'The next wider or closer view' },
      { key: '+ −', does: 'Zoom in or out. Views change with the zoom level' },
      { key: '← ↑ ↓ →', does: 'Pan by a tenth of the view' },
      { key: 'F', does: 'Fit this view' },
      { key: 'H', does: 'When zooming, change view or stay here' },
      { key: 'B', does: 'Previous view' },
      { key: 'Esc', does: 'Return to the flowsheet' },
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
    context: 'Review queue',
    keys: [
      { key: 'a', does: 'Accept' },
      { key: 'r', does: 'Reject (opens reason picker)' },
      { key: 'e', does: 'Edit value' },
      { key: 's', does: 'Skip' },
      { key: '⇧a', does: 'Accept and add to the reference set' },
      { key: 'u', does: 'Undo last decision' },
      { key: 'j / k', does: 'Next / previous record' },
    ],
  },
  {
    context: 'Postdoc',
    keys: [
      { key: 'Enter', does: 'Send' },
      { key: '⇧Enter', does: 'Newline' },
    ],
  },
];
