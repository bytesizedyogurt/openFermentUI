import { useAlone } from './alone';

/** One switch for the layout and for a unit: with it on, nothing is at a size a drawing rule worked out. */
export function AloneSwitch() {
  const { on, set } = useAlone();
  return (
    <label className="st-alone">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} data-testid="recorded-alone" /> Recorded sizes alone
    </label>
  );
}
