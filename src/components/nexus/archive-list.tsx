import { ChevronDown, Search } from "lucide-react";

import { TimelineCard, TimelinePoster, TimelineRow, type ArchiveItemProps } from "@/components/nexus/timeline-card";
import { phaseKey, type CollapsedPhases, type ViewMode } from "@/lib/client/prefs";
import type { ContentItem, Universe } from "@/lib/content";
import { isSatisfied, type ViewingIndex } from "@/lib/engine/state";

/** One phase heading and the titles under it, in list order. */
export type PhaseGroup = {
  phase: string;
  key: string;
  items: ContentItem[];
  /** Titles of this phase that are watched or skipped, out of all of them (whatever the filters show). */
  satisfied: number;
  total: number;
};

/**
 * Groups the shown titles under their phase headings (package 2.7). The counts are over the whole
 * phase in this universe, so "Phase One · 6/6" means the same with or without a filter.
 */
export function phaseGroups(universe: Universe, items: readonly ContentItem[], shown: readonly ContentItem[], viewing: ViewingIndex): PhaseGroup[] {
  const totals = new Map<string, { satisfied: number; total: number }>();
  for (const item of items) {
    const entry = totals.get(item.phase) ?? { satisfied: 0, total: 0 };
    entry.total += 1;
    if (isSatisfied(item, viewing)) entry.satisfied += 1;
    totals.set(item.phase, entry);
  }
  const groups: PhaseGroup[] = [];
  for (const item of shown) {
    const last = groups.at(-1);
    if (last && last.phase === item.phase) {
      last.items.push(item);
    } else {
      const { satisfied, total } = totals.get(item.phase) ?? { satisfied: 0, total: 0 };
      groups.push({ phase: item.phase, key: phaseKey(universe, item.phase), items: [item], satisfied, total });
    }
  }
  return groups;
}

/** The phases whose titles are all watched or skipped: they start collapsed. */
export function satisfiedPhases(universe: Universe, items: readonly ContentItem[], viewing: ViewingIndex): ReadonlySet<string> {
  const open = new Set<string>();
  const all = new Set<string>();
  for (const item of items) {
    all.add(item.phase);
    if (!isSatisfied(item, viewing)) open.add(item.phase);
  }
  return new Set([...all].filter((phase) => !open.has(phase)).map((phase) => phaseKey(universe, phase)));
}

/** Whether a phase group shows its titles: a stored choice wins, otherwise finished phases start closed. */
export function isPhaseCollapsed(key: string, choices: CollapsedPhases, startCollapsed: ReadonlySet<string>) {
  return choices[key] ?? startCollapsed.has(key);
}

const slug = (key: string) => key.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const ITEM_BY_MODE = { cards: TimelineCard, compact: TimelineRow, posters: TimelinePoster } as const;

export function ArchiveList({
  universe,
  items,
  shown,
  filtering,
  mode,
  viewing,
  collapsed,
  startCollapsed,
  onCollapse,
  itemProps,
  onResetFilters,
}: {
  universe: Universe;
  /** Every title of the tab, in watch order. */
  items: readonly ContentItem[];
  /** The titles the filters and search leave. */
  shown: readonly ContentItem[];
  /** A filter or a search is active: every group shows, and the headings do not collapse. */
  filtering: boolean;
  mode: ViewMode;
  viewing: ViewingIndex;
  collapsed: CollapsedPhases;
  startCollapsed: ReadonlySet<string>;
  onCollapse: (key: string, collapsed: boolean) => void;
  itemProps: (item: ContentItem) => ArchiveItemProps;
  onResetFilters: () => void;
}) {
  const Item = ITEM_BY_MODE[mode];
  const groups = phaseGroups(universe, items, shown, viewing);
  return (
    <section id="timeline-panel" role="tabpanel" aria-labelledby={`${universe}-tab`} className={`timeline-panel mode-${mode}`}>
      {groups.map((group) => {
        const closed = !filtering && isPhaseCollapsed(group.key, collapsed, startCollapsed);
        const id = `phase-${slug(group.key)}`;
        const count = `${group.satisfied}/${group.total}`;
        const countTitle = `${group.satisfied} of ${group.total} titles watched or skipped`;
        const countClass = `era-count${group.satisfied === group.total ? " done" : ""}`;
        return (
          <section key={group.key} className={`phase-group${closed ? " is-collapsed" : ""}`} aria-labelledby={`${id}-heading`}>
            <h3 className="era-heading" id={`${id}-heading`}>
              {filtering ? (
                <span className="era-label">
                  <span>{group.phase}</span>{" "}
                  <span className={countClass} title={countTitle}>· {count}</span>
                </span>
              ) : (
                <button type="button" className="era-label" aria-expanded={!closed} aria-controls={id} onClick={() => onCollapse(group.key, !closed)} title={countTitle}>
                  <ChevronDown size={15} aria-hidden="true" />
                  <span>{group.phase}</span>{" "}
                  <span className={countClass}>· {count}</span>
                </button>
              )}
              <i aria-hidden="true" />
            </h3>
            <div id={id} className={`timeline-grid ${mode}`} hidden={closed}>
              {!closed && group.items.map((item) => <Item key={item.id} {...itemProps(item)} />)}
            </div>
          </section>
        );
      })}
      {!shown.length && (
        <div className="empty-state">
          <Search size={28} />
          <h3>No transmissions found</h3>
          <p>Try another title or clear the active filters.</p>
          <button type="button" onClick={onResetFilters}>Reset archive view</button>
        </div>
      )}
    </section>
  );
}
