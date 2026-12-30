// Extract one document's values: a model call, made when a person presses it.
import { Loader2, Sparkles } from 'lucide-react';
import type { Paper } from '@/lib/review';
import { useStore } from '@/store';
import { Button } from './ui';

export function ExtractButton({ paper }: { paper: Paper }) {
  const extract = useStore((s) => s.extractPaperLive);
  const serviceUp = useStore((s) => s.serviceUp);
  const busy = useStore((s) => s.jobs.some((j) => j.status === 'running' && j.kind === 'extraction' && j.subject === paper.id));
  const again = Boolean(paper.extraction);
  return (
    <Button
      size="sm"
      disabled={busy || serviceUp === false}
      onClick={() => void extract(paper.id, again)}
      title={again ? 'Extract again. New results replace this extraction. Review decisions stay' : undefined}
    >
      {busy ? <Loader2 size={12} className="animate-spin" aria-hidden /> : <Sparkles size={12} aria-hidden />}
      {busy ? 'Extracting…' : again ? 'Extract again' : 'Extract'}
    </Button>
  );
}
