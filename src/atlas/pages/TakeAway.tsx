// A case to take away: the plant's chain, its tables, its sources and the general model's record in one file that opens in any
// browser with no service (chain/casefile.ts). The file is made here, in the page, and goes to the person only.
import { Download } from 'lucide-react';
import { useState } from 'react';
import { cx } from '@/components/ui';
import { download } from '@/lib/csv';
import { useQuestions } from '@/lib/questions';
import { HELD, world, type Ground } from '../base';
import { chainOf } from '../chain';
import { EDITION, type ReferenceSite } from '../sites';
import { ask, previewHeld } from '../site/previews';
import { useDay } from './day';

/** How long the file waits for a model that is still being built. */
const WAITS = 25_000;
const today = () => new Date().toLocaleDateString('en-CA');

export function TakeAway({ site, className }: { site: ReferenceSite; className?: string }) {
  const [state, setState] = useState<'ready' | 'making' | 'failed'>('ready');
  const questions = useQuestions(site.id);
  const make = async () => {
    setState('making');
    try {
      const plant = site.model?.library;
      const near = HELD.find((h) => h.kind === 'region' && site.position.longitude > h.box[0] && site.position.longitude < h.box[2] && site.position.latitude > h.box[1] && site.position.latitude < h.box[3]);
      const [{ caseFile }, book, ...grounds] = await Promise.all([import('../chain/casefile'), chainOf(site), world().then((m) => m.default as Ground), ...(near ? [near.load().then((m) => m.default as Ground)] : [])]);
      if (plant) await Promise.race([ask(plant), new Promise((done) => setTimeout(done, WAITS))]);
      const { day } = useDay.getState();
      const made = today();
      download(`${site.id}-case-${day ?? made}.html`, caseFile({ site, book, made, edition: EDITION, day, questions: questions.map(({ study: _study, by: _by, ...q }) => q), preview: plant ? previewHeld(plant) : null, grounds }), 'text/html');
      setState('ready');
    } catch {
      setState('failed');
    }
  };
  return (
    <button type="button" className={cx('btn at-act', className)} onClick={() => void make()} disabled={state === 'making'} title={`Download one HTML file with this plant’s supply and market data, tables${site.model ? ', sources and example model' : ' and sources'}. It opens without openFerment.`} data-testid="take-away">
      <Download size={15} aria-hidden /> {state === 'making' ? 'Preparing file…' : state === 'failed' ? 'Export failed. Try again' : 'Export case file'}
    </button>
  );
}
