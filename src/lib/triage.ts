/**
 * Essential-path triage (package 3.2). Pure: the clock, the budget and the viewing state are
 * passed in.
 *
 * - The FULL path is the mission's readiness set; the ESSENTIAL path is its essential titles
 *   (`src/lib/catalogue/tiers.ts`).
 * - "Switching to the Essential path" is one `bulk` action that skips, with reason "triage", every
 *   recommended readiness title not yet fully watched (and not already skipped). Skips need no order
 *   and work on locked titles, so the essential titles after them unlock at once.
 * - A skip only unlocks (owner decision, 2026-12-01): readiness and "Required time left" still count
 *   skipped titles until they are watched. So the Essential path's hours are its own figure,
 *   computed here from the essential titles still to watch.
 * - "Back to the full path" un-skips every triage skip the un-skip rule allows (2.2: not while a
 *   watched later title relies on it) and lists the rest.
 */
import { CONTENT_BY_ID } from "./catalogue";
import { isEssential } from "./catalogue/tiers";
import type { ContentItem } from "./catalogue/types";
import type { Action } from "./engine/reducer";
import { indexOf, isSkipped, isWatchedComplete, unskipBlockers, type ViewingIndex, type ViewingState } from "./engine/state";
import { getStats } from "./engine/stats";
import { readinessSet, type Mission } from "./missions";

export type PathSummary = {
  /** Titles on the path that are not fully watched, in readiness order. */
  toWatch: ContentItem[];
  /** Runtime still to watch on the path, in seconds (skipped titles on it included). */
  remainingSeconds: number;
  /** Minutes a day needed to finish by the mission date; `null` when no day is left. */
  minutesPerDay: number | null;
  /** The remaining runtime fits in `availableHours`. */
  fits: boolean;
};

export type TriageComparison = {
  full: PathSummary;
  essential: PathSummary;
  /** The recommended titles switching would skip. */
  wouldSkip: ContentItem[];
  /** Titles skipped by triage now: the viewer is on the Essential path when this is not empty. */
  triageSkipped: ContentItem[];
};

export function essentialSet(mission: Mission): ContentItem[] {
  return readinessSet(mission).filter(isEssential);
}

function summarise(titles: ContentItem[], index: ViewingIndex, daysLeft: number, availableHours: number): PathSummary {
  const stats = getStats(titles, index);
  const minutes = stats.remainingRuntime / 60;
  return {
    toWatch: titles.filter((item) => !isWatchedComplete(item, index)),
    remainingSeconds: stats.remainingRuntime,
    minutesPerDay: daysLeft > 0 ? minutes / daysLeft : null,
    fits: minutes <= availableHours * 60,
  };
}

/** The recommended readiness titles switching would skip: not fully watched and not skipped yet. */
export function titlesToSkip(mission: Mission, index: ViewingIndex): ContentItem[] {
  return readinessSet(mission).filter((item) => !isEssential(item) && !isWatchedComplete(item, index) && !index.skipped.has(item.id));
}

/** Titles the viewer skipped through triage (reason "triage") that are still skipped. */
export function triageSkips(state: ViewingState): ContentItem[] {
  const index = indexOf(state);
  return state.skips
    .filter((skip) => skip.reason === "triage")
    .flatMap((skip) => CONTENT_BY_ID.get(skip.contentId) ?? [])
    .filter((item) => isSkipped(item, index));
}

export function compareTriage(mission: Mission, state: ViewingState, daysLeft: number, availableHours: number): TriageComparison {
  const index = indexOf(state);
  return {
    full: summarise(readinessSet(mission), index, daysLeft, availableHours),
    essential: summarise(essentialSet(mission), index, daysLeft, availableHours),
    wouldSkip: titlesToSkip(mission, index),
    triageSkipped: triageSkips(state),
  };
}

/** The one action "Switch to the Essential path" dispatches; `null` when there is nothing to skip. */
export function switchToEssentialAction(mission: Mission, index: ViewingIndex): Action | null {
  const ids = titlesToSkip(mission, index).map((item) => item.id);
  return ids.length ? { type: "bulk", watch: [], skip: ids, skipReason: "triage", backfilled: false } : null;
}

/**
 * "Back to the full path": the triage skips that can be un-skipped now, and those that cannot
 * because a watched later title relies on them (with the first such title, for the message).
 */
export function backToFullPath(state: ViewingState): { unskip: ContentItem[]; blocked: { item: ContentItem; blockers: ContentItem[] }[] } {
  const index = indexOf(state);
  const unskip: ContentItem[] = [];
  const blocked: { item: ContentItem; blockers: ContentItem[] }[] = [];
  for (const item of triageSkips(state)) {
    const blockers = unskipBlockers(item, index);
    if (blockers.length) blocked.push({ item, blockers });
    else unskip.push(item);
  }
  return { unskip, blocked };
}
