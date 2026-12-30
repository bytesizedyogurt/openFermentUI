// The tabs of one tool. The active tab is in the address, so it can be linked, reloaded and left by Back.
import { href, useRoute } from '@/router';
import { cx } from './ui';

export interface OwnerTab {
  /** What the tab says. */
  label: string;
  /** The address it opens. */
  to: string;
  /** Count or state, shown quietly alongside the label when there is one. */
  badge?: string | number;
  /** Why a planned view is greyed (`plannedWords`). A tab with it opens nothing. */
  planned?: string;
}

/**
 * Which tab a path is inside.
 *
 * Longest match wins, so `/runbooks/protocols/PR-TAP-01` selects Protocols
 * rather than Runbooks — a detail page belongs to the tab it was reached
 * through, and highlighting the parent instead would tell the reader they are
 * somewhere they are not.
 */
export function activeTab(path: string, tabs: OwnerTab[]): string {
  let best = tabs[0]?.to ?? '';
  let bestLength = -1;
  for (const tab of tabs) {
    const matches = path === tab.to || path.startsWith(tab.to + '/');
    if (matches && tab.to.length > bestLength) {
      best = tab.to;
      bestLength = tab.to.length;
    }
  }
  return best;
}

export function OwnerTabs({ tabs }: { tabs: OwnerTab[] }) {
  const route = useRoute();
  const active = activeTab(route.path, tabs);

  return (
    <div
      className="flex flex-wrap items-center gap-1 -mt-2 mb-5 border-b border-line"
      role="tablist"
      aria-label="Views"
    >
      {tabs.map((tab) => {
        const isActive = tab.to === active;
        if (tab.planned) {
          return (
            <span
              key={tab.to}
              className="px-3 py-1.5 text-body text-ink-soft/50 cursor-default"
              title={tab.planned}
              role="tab"
              aria-selected={false}
              aria-disabled
            >
              {tab.label}
            </span>
          );
        }
        return (
          <a
            key={tab.to}
            href={href(tab.to)}
            role="tab"
            aria-selected={isActive}
            aria-current={isActive ? 'page' : undefined}
            className={cx(
              'px-3 py-1.5 text-body border-b-2 -mb-px transition-colors inline-flex items-baseline gap-1.5',
              isActive
                ? 'border-accent text-accent font-medium'
                : 'border-transparent text-ink-soft hover:text-ink',
            )}
          >
            {tab.label}
            {tab.badge !== undefined && (
              <span className="font-num text-caption text-ink-soft">{tab.badge}</span>
            )}
          </a>
        );
      })}
    </div>
  );
}
