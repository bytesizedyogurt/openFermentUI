// What the library's general model draws, alongside what is published of a plant. Its numbers come from the model's own sheet
// as it is in this session, in the model's own colour, and none of them is a figure of the chain (ADR-022, ADR-024).
import { ChevronRight } from 'lucide-react';
import { show } from '@/workspace/format';
import type { Part } from '../chain/types';
import { Waiting } from '../site/Waiting';
import { into, to } from '../site/ladder';
import { usePreview } from '../site/previews';
import { SITES } from '../sites';

export function ModelDraws({ site: id, part: p }: { site: string; part: Extract<Part, { as: 'model' }> }) {
  const model = SITES.find((s) => s.id === id)?.model;
  const held = usePreview(model?.library ?? null);
  if (!model) return null;
  const streams = held?.preview?.sheet?.streams;
  const rows = p.streams.flatMap((s) => {
    const flow = streams?.find((x) => x.id === s.id)?.values.find((v) => v.ref.endsWith(':massFlow'));
    return typeof flow?.value === 'number' ? [{ ...s, flow: show(flow.value, flow.unit ?? '') }] : [];
  });
  return (
    <div className="st-model ch-model" data-testid="model-draws">
      <p>{p.says}</p>
      {streams ? (
        <dl>
          {rows.map((r) => (
            <div key={r.id} data-testid="model-stream" data-stream={r.id}>
              <dt>{r.says}</dt>
              <dd className="tabular-nums">
                {r.flow.text} {r.flow.unit}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <Waiting held={held} />
      )}
      <p className="ch-soft">{model.name[0].toUpperCase() + model.name.slice(1)}, from the BioSTEAM library, at the library’s default size. It represents no specific facility.</p>
      <button type="button" className="of-tool" onClick={() => into(to.model(id))} data-testid="model-opens">
        Open example model <ChevronRight size={14} aria-hidden />
      </button>
    </div>
  );
}
