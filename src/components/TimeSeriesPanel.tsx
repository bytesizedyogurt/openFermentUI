// A deposition's readings as time series.
//
// Per measure, each reading with its hours into the run, which a person types
// while the deposition runs; the role a series plays (biomass, product,
// substrate), which a person assigns because a Measure has no such marker; and
// readings logged elsewhere, attached as CSV while it runs. A closed
// deposition keeps its readings and their hours as they closed (the service
// refuses a change, project_state.py), so its hours read as text. Nothing here
// fits anything: fermOS reads these series.
import { useState } from 'react';
import { measuresOf, type Deposition, type Runbook, type SeriesRole } from '@/lib/studies';
import { useStore } from '@/store';
import { seriesOf } from '@/engine/series';
import { Button } from './ui';
import { TrajectoryBand } from './figures';

const ROLES: (SeriesRole | '')[] = ['', 'biomass', 'product', 'substrate'];

export function TimeSeriesPanel({ deposition, runbook }: { deposition: Deposition; runbook: Runbook }) {
  const setSampleTime = useStore((s) => s.setSampleTime);
  const setSeriesRole = useStore((s) => s.setSeriesRole);
  const attachReadings = useStore((s) => s.attachReadings);
  const [csv, setCsv] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const times = deposition.sampleTimes ?? {};
  const open = deposition.state === 'running';
  const series = seriesOf(deposition, runbook);
  const measures = measuresOf(runbook).filter((m) => deposition.entries.some((e) => e.measureId === m.id));

  return (
    <div className="space-y-4" data-testid="time-series">
      {series.length > 0 && (
        <TrajectoryBand
          title="Measurements over time"
          series={series.map((x) => ({ role: x.role ?? x.measureId, label: x.label, unit: x.unit, readings: x.points.map((p) => ({ t: p.t, value: p.value })) }))}
          csvName={`series-${deposition.id}`}
        />
      )}
      {measures.length === 0 && <p className="text-body text-ink-soft">No measurements yet. Enter them at the bench or import a CSV below.</p>}
      {measures.map((m) => {
        const s = series.find((x) => x.measureId === m.id);
        return (
          <div key={m.id} data-testid="series-measure">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium text-body">
                {m.label} <span className="text-caption text-ink-soft font-num">{m.unit}</span>
              </span>
              <label className="text-caption text-ink-soft">
                Series role{' '}
                <select
                  className="input py-0.5"
                  aria-label={`Series role for ${m.label}`}
                  value={deposition.seriesRoles?.[m.id] ?? ''}
                  onChange={(e) => setSeriesRole(deposition.id, m.id, (e.target.value || null) as SeriesRole | null)}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r || 'none'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-caption text-ink-soft">
              {s
                ? `A series of ${s.points.length} readings in time order.`
                : open
                  ? 'Not a series yet. Add a time to at least two measurements.'
                  : 'No series: fewer than two of its measurements have a time.'}
            </p>
            <ul className="mt-1 space-y-1">
              {deposition.entries
                .filter((e) => e.measureId === m.id)
                .map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-2 text-body">
                    {open ? (
                      <label className="text-caption text-ink-soft">
                        <span className="sr-only">Time (h) for {e.raw}</span>
                        <input
                          className="input w-20 py-0.5 font-num"
                          type="number"
                          step="any"
                          aria-label={`Time in hours for ${e.id}`}
                          defaultValue={times[e.id] ?? ''}
                          onBlur={(ev) => setSampleTime(deposition.id, e.id, ev.target.value === '' ? null : Number(ev.target.value))}
                        />{' '}
                        h
                      </label>
                    ) : (
                      <span className="text-caption text-ink-soft font-num" data-testid="series-hours">
                        {times[e.id] !== undefined ? `${times[e.id]} h` : 'no time'}
                      </span>
                    )}
                    <span className="font-num">
                      {e.value} {e.unit}
                    </span>
                    {!e.confirmed && <span className="text-caption text-signal-warn">unconfirmed</span>}
                    <span className="text-caption text-ink-soft truncate max-w-[40ch]">“{e.raw}”</span>
                  </li>
                ))}
            </ul>
          </div>
        );
      })}
      {open && (
        <div>
          <label className="block text-caption text-ink-soft mb-1" htmlFor={`csv-${deposition.id}`}>
            Import measurements (CSV): <span className="font-num">time_h, measure, value, unit</span>, one measurement per
            line. Lines that match no planned measure are saved as observations.
          </label>
          <textarea id={`csv-${deposition.id}`} className="input w-full font-num" rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} />
          <div className="mt-1 flex items-center gap-2">
            <Button
              disabled={!csv.trim()}
              onClick={() => {
                const r = attachReadings(deposition.id, csv);
                setSaid(`${r.attached} reading${r.attached === 1 ? '' : 's'} imported and not yet confirmed. ${r.kept} line${r.kept === 1 ? '' : 's'} saved as observation${r.kept === 1 ? '' : 's'}.`);
                setCsv('');
              }}
            >
              Import measurements
            </Button>
            {said && (
              <span className="text-caption text-ink-soft" data-testid="attach-result">
                {said}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
