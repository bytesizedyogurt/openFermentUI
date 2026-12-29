// The library plant alongside a reference site, as the directory names it, and the words for what a unit or a step does.
import { SITES, type BesideModel as Beside, type Job } from '../sites';

export interface BesideModel extends Omit<Beside, 'library'> {
  /** The plant the service is asked to draw, by the library's own name. */
  plant: string;
}
const BESIDE = new Map(SITES.flatMap(({ id, model }): [string, BesideModel][] => (model ? [[id, { ...model, plant: model.library }]] : [])));
export const modelOf = (site: string): BesideModel | null => BESIDE.get(site) ?? null;

export const JOB_WORDS: Record<Job, string> = {
  feed: 'Receive feedstock',
  prepare: 'Prepare feedstock',
  pretreat: 'Pretreat the fibre',
  hydrolyse: 'Release sugars',
  ferment: 'Ferment',
  extract: 'Recover product',
  separate: 'Separate and dry the product',
  product: 'Store the product',
  coproduct: 'Process by-products',
  supply: 'Utilities and waste treatment',
};
/** The same in a word or two, for a card with little room. */
export const JOB_SHORT: Record<Job, string> = {
  feed: 'feedstock',
  prepare: 'preparation',
  pretreat: 'pretreatment',
  hydrolyse: 'free sugar',
  ferment: 'fermentation',
  extract: 'extraction',
  separate: 'separation',
  product: 'storage',
  coproduct: 'by-products',
  supply: 'utilities',
};
export const JOBS = Object.keys(JOB_WORDS) as Job[];
