// The tabs of one tool: links, the active one in the address, so it can be linked, reloaded and left by Back.
import { useEffect, useRef } from 'react';
import { href, useRoute } from '@/router';
import { cx } from './ui';

export interface OwnerTab {
  /** What the tab says. */
  label: string;
  /** The address it opens. */
  to: string;
  /** Count or state, shown quietly alongside the label when there is one. */
  badge?: string | number;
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

/** The tab a key press followed. The screen it opens may draw a strip of its own, which takes the focus back. */
let followed: string | null = null;

export function OwnerTabs({ tabs }: { tabs: OwnerTab[] }) {
  const route = useRoute();
  const active = activeTab(route.path, tabs);
  const current = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (followed !== active) return;
    followed = null;
    current.current?.focus({ preventScroll: true });
  }, [active]);

  return (
    <nav
      className="flex flex-wrap items-center gap-1 -mt-2 mb-5 border-b border-line"
      aria-label="Views"
    >
      {tabs.map((tab) => {
        const isActive = tab.to === active;
        return (
          <a
            key={tab.to}
            ref={isActive ? current : undefined}
            href={href(tab.to)}
            // A key's click has no count of presses.
            onClick={(e) => (followed = e.detail === 0 && !isActive ? tab.to : null)}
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
    </nav>
  );
}
