// One constituent of a stream: its structure where one is known, what the record says about it, and the properties of
// the pure chemical, each with the method it comes from and the temperature it is given at.
import { inUnits } from '../../format';
import { useSheet } from '../../state';
import type { Schematic } from '../types';
import { button, GROUND, CUSTOM, INK, LINE, mono, short, SOFT, wide, Words, wrap } from './ink';
import { constituentOf } from './Molecule';
import { metric, say } from './read';
import { boxOf, Formula, Structure } from './Structure';

const ROW = 35;

/** A method in the room it has: its code goes first, and stays in the title. */
function methodIn(method: string, room: number): string {
  const said = method.charAt(0).toUpperCase() + method.slice(1);
  return wide(said, 11.5) <= room ? said : short(said.replace(/ \([^)]*\)$/, ''), 11.5, room);
}

export function ConstituentCard(p: Schematic) {
  const c = constituentOf(p.stop);
  const units = useSheet((s) => s.units);
  if (!c) return <g />;
  const { w, h } = p.size;
  const beside = w >= 620;
  const cardW = beside ? Math.min(330, w * 0.4) : w;
  const cardH = beside ? Math.min(300, h * 0.56) : Math.min(210, h * 0.36);
  const molecule = p.ladder.stops.find((s) => s.view === 'molecule' && s.path === p.stop.path);
  const go = molecule && c.atoms.length > 0 ? () => p.go(molecule.id) : null;

  // Under the picture, who it is.
  const identity: [string, string][] = [];
  if (c.registryId) identity.push(['CAS number', c.registryId]);
  if (c.molarMass !== null) identity.push(['Molar mass', say({ value: c.molarMass, unit: 'g/mol' }, units)]);

  // The right half: what the record says about it here, the properties, and what is missing.
  const x = beside ? cardW + 34 : 0;
  const room = w - x;
  const used = wrap(inUnits(c.usedBy, units), 13, room, 7);
  const y0 = beside ? 0 : cardH + 78;
  const table = y0 + 26 + used.length * 19 + 20;
  const rows = Math.max(0, Math.min(c.properties.length, Math.floor((h - table - 34 - (c.missing.length ? 56 : 0)) / ROW)));
  const left = room - 132;
  const after = c.properties.length ? table + 32 + rows * ROW : table - 4;
  return (
    <g data-testid="constituent-card">
      <g {...(go ? button(go) : {})} className={go ? 'group' : undefined} aria-label={go ? `Look at one molecule of ${c.name ?? c.id}` : undefined}>
        <rect
          x={1}
          y={1}
          width={cardW - 2}
          height={cardH - 2}
          rx={9}
          fill={GROUND}
          {...(c.atoms.length ? { stroke: LINE, strokeOpacity: 0.45 } : CUSTOM)}
          className={go ? 'group-hover:[stroke-opacity:1] group-focus-visible:[stroke:rgb(var(--violet))] group-focus-visible:[stroke-width:2.5px] group-focus-visible:[stroke-opacity:1]' : undefined}
        />
        {c.atoms.length > 0 ? <Drawing c={c} w={cardW} h={cardH - (go ? 34 : 0)} /> : <NoDrawing words={c.drawnFrom} w={cardW} h={cardH} />}
        {go && (
          <text x={cardW / 2} y={cardH - 15} textAnchor="middle" fontSize={13} fontWeight={600} fill="rgb(var(--violet))" className="group-hover:underline">
            {c.size ? `See one molecule, ${metric(c.size.metres)}` : 'See its structure large'}
          </text>
        )}
      </g>
      {c.formula && <Formula text={c.formula} x={0} y={cardH + 32} size={22} />}
      {identity.map(([label, value], i) => (
        <g key={label} transform={beside ? `translate(0 ${cardH + 60 + i * 23})` : `translate(${150 + i * 190} ${cardH + 30})`} fontSize={13}>
          <text fill={SOFT}>{label}</text>
          <text x={86} fill={INK} style={mono}>{value}</text>
        </g>
      ))}

      <Words x={x} y={y0 + 14} size={13.5} strong>In this stream</Words>
      {used.map((l, i) => (
        <text key={i} x={x} y={y0 + 36 + i * 19} fontSize={13} fill={INK}>{l}</text>
      ))}
      {c.properties.length > 0 && (
        <g data-testid="constituent-properties">
          <Words x={x} y={table + 12} size={13.5} strong>The pure chemical, general reference</Words>
          <path d={`M${x} ${table + 22}H${w}`} stroke={LINE} strokeOpacity={0.35} />
          {c.properties.slice(0, rows).map((q, i) => {
            const y = table + 22 + i * ROW;
            const v = say({ value: q.value, unit: q.unit, key: q.key, label: q.label }, units);
            return (
              <g key={q.key}>
                <text x={x} y={y + 15} fontSize={13} fill={INK}>{short(q.label, 13, left)}</text>
                <text x={x} y={y + 29} fontSize={11.5} fill={SOFT}>{methodIn(q.method, left)}<title>{q.method}</title></text>
                <text x={w} y={y + (q.temperature === null ? 21 : 15)} textAnchor="end" fontSize={13} fontWeight={600} fill={INK} style={mono}>{v}</text>
                {q.temperature !== null && <text x={w} y={y + 29} textAnchor="end" fontSize={11.5} fill={SOFT}>{`at ${say({ value: q.temperature, unit: 'K' }, units)}`}</text>}
                <path d={`M${x} ${y + ROW}H${w}`} stroke={LINE} strokeOpacity={0.14} />
              </g>
            );
          })}
        </g>
      )}
      {c.missing.length > 0 && (
        <g data-testid="constituent-missing">
          <Words x={x} y={after + 24} size={13.5} strong>Left out by the data packages</Words>
          {c.missing.flatMap((m) => wrap(m, 13, room, 3)).map((l, i) => (
            <text key={i} x={x} y={after + 45 + i * 19} fontSize={13} fill={INK}>{l}</text>
          ))}
        </g>
      )}
    </g>
  );
}

function Drawing({ c, w, h }: { c: NonNullable<ReturnType<typeof constituentOf>>; w: number; h: number }) {
  const box = boxOf(c);
  return <Structure d={c} x={w / 2} y={h / 2} bond={Math.min((w - 40) / box.w, (h - 32) / box.h, 62)} />;
}

/** The end of the path for a lump: its place left open, with the reason in it. */
function NoDrawing({ words: why, w, h }: { words: string; w: number; h: number }) {
  const lines = wrap(why, 13, w - 44, 8);
  const top = h / 2 - (lines.length * 18 + 22) / 2;
  return (
    <g data-testid="no-structure">
      <text x={w / 2} y={top + 12} textAnchor="middle" fontSize={14} fontWeight={600} fill={INK}>No structure to draw</text>
      {lines.map((l, i) => (
        <text key={i} x={w / 2} y={top + 38 + i * 18} textAnchor="middle" fontSize={13} fill={SOFT}>{l}</text>
      ))}
    </g>
  );
}
