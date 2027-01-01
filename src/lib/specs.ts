/// <reference types="vite/client" />
// The documents `/engines/specifications` draws, the first by default. The build puts each text in a file of its own,
// read when it is opened.
export const SPECS = [
  { slug: 'engine-contract', name: 'Engine contract', load: () => import('../../docs/api/engines.md?raw') },
  { slug: 'file-format', name: 'File format (SFF)', load: () => import('../../docs/api/sff.md?raw') },
];
