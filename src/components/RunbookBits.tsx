// The icon of a runbook's state, shared by the board, a runbook's page and the depositions, so all of them agree. The
// state that waits for a person takes the warning colour.
import { CheckCircle2, Eye, FileText, FlaskConical } from 'lucide-react';
import type { RunbookStatus } from '@/lib/studies';
import { cx } from './ui';

const STATUS_META: Record<RunbookStatus, { Icon: typeof CheckCircle2; color: string }> = {
  draft: { Icon: FileText, color: 'text-ink-soft' },
  running: { Icon: FlaskConical, color: 'text-signal-info' },
  needs_review: { Icon: Eye, color: 'text-signal-warn' },
  complete: { Icon: CheckCircle2, color: 'text-accent' },
};

export function RunbookStatusIcon({ status, size = 15 }: { status: RunbookStatus; size?: number }) {
  const { Icon, color } = STATUS_META[status];
  return <Icon size={size} className={cx('shrink-0', color)} aria-hidden />;
}
