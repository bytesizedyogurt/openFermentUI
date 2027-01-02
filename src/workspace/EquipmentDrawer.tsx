// The equipment list, under the drawing: one row a unit, with the size, count, material, duty and installed cost the
// record states.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { DataTable, type Column } from '@/components/DataTable';
import { getSizes, type UnitSize } from '@/lib/scales';
import { unitRef, type FlowsheetSheet, type SheetUnit, type SheetValue } from '@/lib/sheet';
import { Reading, valueAt } from './bits';
import { columnsOf, lacksUnit } from './format';
import { useReturnedFocus } from './keepFocus';
import { useSheet } from './state';

/** What the sizes route answered for one record. */
type Read = { recordId: string; units?: Map<string, UnitSize>; problem?: string };

interface Row {
  unit: SheetUnit;
  area: string;
  size: UnitSize | undefined;
  /** The values `size.size` refers to. */
  sizes: SheetValue[];
}

const NONE = <span className="text-ink-soft italic whitespace-nowrap">Not recorded</span>;
const LINK = 'min-h-6 text-left whitespace-nowrap hover:underline';
const recordedSize = (v: SheetValue) => [v.label, v.value, lacksUnit(v) ? '(unit not recorded)' : v.unit].filter((w) => w !== null && w !== '').join(' ');

export function EquipmentDrawer({ sheet, height }: { sheet: FlowsheetSheet; height: number }) {
  const s = useSheet();
  const panel = useRef<HTMLElement>(null);
  useReturnedFocus(panel, ['tbody button']);
  const [read, setRead] = useState<Read | null>(null);
  const [tries, setTries] = useState(0);
  const { recordId } = sheet;
  useEffect(() => {
    const ac = new AbortController();
    setRead(null);
    getSizes(recordId, ac.signal)
      .then((list) => !ac.signal.aborted && setRead({ recordId, units: new Map(list.map((u) => [u.unitId, u])) }))
      .catch((e) => !ac.signal.aborted && setRead({ recordId, problem: e instanceof Error ? e.message : String(e) }));
    return () => ac.abort();
  }, [recordId, tries]);
  // Another record on the sheet waits for its own sizes.
  const now = read?.recordId === recordId ? read : null;
  const waiting = now?.units ? null : now?.problem ? 'Sizes not loaded' : 'Loading sizes';

  const rows: Row[] = sheet.units.map((unit) => {
    const size = now?.units?.get(unit.id);
    return { unit, area: sheet.areas.find((a) => a.id === unit.area)?.label ?? '', size, sizes: size?.size.map((ref) => valueAt(sheet, ref)!) ?? [] };
  });
  const duties = columnsOf(rows.flatMap((r) => r.unit.duty ?? []), s.units);
  const costs = columnsOf(rows.flatMap((r) => r.unit.costs.installed ?? []), s.units);

  /** A cell of the three columns the sizes route fills. */
  const sized = (cell: ReactNode) => (waiting ? <span className="text-ink-soft whitespace-nowrap">{waiting}</span> : cell || NONE);
  const amount = (v: SheetValue | null, write: typeof duties) => (v && v.value !== null ? <Reading v={v} as={write(v)} /> : NONE);
  const number = (v: SheetValue | null) => (typeof v?.value === 'number' ? v.value : String(v?.value ?? ''));

  const columns: Column<Row>[] = [
    {
      key: 'unit',
      header: 'Unit',
      render: ({ unit }) => (
        <button type="button" className={`${LINK} font-num min-w-6`} title={`Show ${unit.id} on the flowsheet`} onClick={() => s.goTo(unitRef(unit.id), { focus: true })}>
          {unit.id}
        </button>
      ),
      value: (r) => r.unit.id,
    },
    { key: 'type', header: 'Type', render: (r) => r.unit.type || NONE, value: (r) => r.unit.type },
    { key: 'area', header: 'Plant area', render: (r) => (r.area ? <span className="whitespace-nowrap">{r.area}</span> : NONE), value: (r) => r.area },
    {
      key: 'size',
      header: 'Governing size',
      sortable: false,
      render: (r) =>
        sized(
          r.sizes.length > 0 && (
            <span className="flex flex-wrap gap-x-4">
              {r.sizes.map((v) => (
                <button key={v.ref} type="button" className={LINK} onClick={() => void s.investigate(v.ref)}>
                  <span className="text-ink-soft">{v.label}</span> <Reading v={v} />
                </button>
              ))}
            </span>
          ),
        ),
      value: (r) => waiting ?? r.sizes.map(recordedSize).join('; '),
    },
    {
      key: 'bodies',
      header: 'Bodies',
      numeric: true,
      render: (r) => sized(r.size?.count?.value),
      value: (r) => waiting ?? (r.size?.count ? Number(r.size.count.value) : ''),
    },
    { key: 'material', header: 'Material', render: (r) => sized(r.size?.material?.value), value: (r) => waiting ?? r.size?.material?.value ?? '' },
    { key: 'duty', header: 'Duty', numeric: true, render: (r) => amount(r.unit.duty, duties), value: (r) => number(r.unit.duty) },
    { key: 'dutyUnit', header: 'Recorded duty unit', defaultHidden: true, alwaysExported: true, render: (r) => r.unit.duty?.unit || NONE, value: (r) => r.unit.duty?.unit ?? '' },
    { key: 'cost', header: 'Installed cost', numeric: true, render: (r) => amount(r.unit.costs.installed, costs), value: (r) => number(r.unit.costs.installed) },
    {
      key: 'costUnit',
      header: 'Recorded installed cost unit',
      defaultHidden: true,
      alwaysExported: true,
      render: (r) => r.unit.costs.installed?.unit || NONE,
      value: (r) => r.unit.costs.installed?.unit ?? '',
    },
  ];

  return (
    <section ref={panel} tabIndex={-1} className="of-pane absolute bottom-0 inset-x-0 bg-surface-1 border-t border-line z-[11] flex flex-col" style={{ height }} aria-label="Equipment list" data-testid="equipment-drawer">
      <div className="flex items-center gap-3 px-4 h-10 shrink-0 whitespace-nowrap">
        <h2 className="text-heading font-semibold">Equipment list</h2>
        <span className="text-label text-ink-soft truncate">A positive duty is heat added to the process</span>
        <span className="flex-1" />
        <button type="button" className="p-1.5 -mr-1.5 text-ink-soft hover:text-ink" aria-label="Close the equipment list" onClick={() => s.set({ drawer: null })}>
          <X size={16} />
        </button>
      </div>
      {now?.problem && (
        <div className="px-4 pb-2 text-table-dense" role="alert">
          <p>Sizes could not be loaded. {now.problem}</p>
          <button
            type="button"
            className="btn btn-sm mt-2"
            onClick={() => {
              // The button goes while the sizes load, so the keyboard moves to the drawer first.
              panel.current?.focus({ preventScroll: true });
              setTries((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-auto px-4 pt-1 pb-2 [container-type:size]">
        <DataTable
          dense
          rows={rows}
          columns={columns}
          rowKey={(r) => r.unit.id}
          searchOf={(r) => [r.unit.id, r.unit.type, r.area, r.size?.material?.value].join(' ')}
          exportName="equipment"
          // The rows take the box's height, less the filter and buttons above them.
          maxHeight="calc(100cqh - 44px)"
          emptyTitle={rows.length ? 'No unit matches.' : 'This record lists no units.'}
          emptyBody=""
        />
      </div>
    </section>
  );
}
