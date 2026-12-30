// One shape for each family of process, told apart by its outline only: a silo for grain, a ring of six for cellulose, a
// drop for molasses, half an orange for citrus, a square on its corner for a person's own study.
import type { Family } from '../contract';

const OUTLINE: Record<Family, string> = {
  grain: 'M4 10.5 14 2.5 24 10.5V25H4z',
  cellulosic: 'M14 1.5 25 7.75V20.25L14 26.5 3 20.25V7.75z',
  molasses: 'M14 1.5C18.5 8 23.5 12 23.5 17.3A9.5 9.3 0 0 1 4.5 17.3C4.5 12 9.5 8 14 1.5z',
  citrus: 'M1.8 8.5H26.2C26.2 17.5 21 24.5 14 24.5S1.8 17.5 1.8 8.5z',
  study: 'M14 1.5 26.5 14 14 26.5 1.5 14z',
};
const INSIDE: Record<Family, string> = {
  grain: 'M8.5 14.2H19.5M8.5 19.2H19.5',
  cellulosic: 'M9.4 11.2V16.8M14 8.4V19.6M18.6 11.2V16.8',
  molasses: 'M9.3 17.6A4.7 4.5 0 0 0 14 22',
  citrus: 'M14 11.5V20M10.8 11.5 7.6 17M17.2 11.5 20.4 17',
  study: 'M14 9.5V18.5M9.5 14H18.5',
};
export const FAMILY: Record<Family, string> = { grain: 'grain ethanol', cellulosic: 'cellulosic ethanol', molasses: 'molasses ethanol', citrus: 'citrus pectin', study: 'your project' };

export function Mark({ family, size = 28 }: { family: Family; size?: number }) {
  return (
    <svg className="of-mark" viewBox="0 0 28 28" width={size} height={size} aria-hidden="true" focusable="false">
      <path className="of-mark-body" d={OUTLINE[family]} />
      <path className="of-mark-line" d={INSIDE[family]} />
    </svg>
  );
}
