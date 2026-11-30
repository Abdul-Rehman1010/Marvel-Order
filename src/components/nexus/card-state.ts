import { dateLabel, nextEpisodeOf, visibleLock } from "@/components/nexus/helpers";
import type { ContentItem } from "@/lib/content";
import {
  isSkipped,
  isWatchedComplete,
  progressKey,
  unskipBlockers,
  watchedUnitCount,
  type ProgressRow,
  type ViewingIndex,
} from "@/lib/engine/state";

/**
 * What one archive entry shows (package 2.7). The card, the compact row and the poster tile all
 * draw from this, so the three view modes can never disagree. In order of precedence:
 *
 * - `watched`: fully watched (also when it was watched out of order, see 1.3);
 * - `skipped`: skipped and not fully watched;
 * - `locked`: an unfinished prerequisite, which the card links to;
 * - `scheduled`: not released yet;
 * - `series`: an open series (`next` is the episode it can mark; none while its episode list is unpublished);
 * - `available`: an open film or special.
 */
export type CardState =
  | { kind: "watched"; outOfOrder: boolean }
  | { kind: "skipped"; canWatch: boolean; blockers: ContentItem[] }
  | { kind: "locked"; prerequisite: ContentItem; outOfOrder: boolean }
  | { kind: "scheduled"; date: string }
  | { kind: "series"; next: number | undefined; pending: boolean }
  | { kind: "available" };

export function cardStateOf(item: ContentItem, viewing: ViewingIndex, now: number, outOfOrder: boolean): CardState {
  const lock = visibleLock(item, viewing, now);
  if (isWatchedComplete(item, viewing)) return { kind: "watched", outOfOrder };
  if (isSkipped(item, viewing)) {
    // A skipped film is watched with the normal marking, so it waits for its lock; a series opens its episodes.
    return { kind: "skipped", canWatch: item.kind === "series" || lock === null, blockers: unskipBlockers(item, viewing) };
  }
  if (lock?.kind === "prerequisite") return { kind: "locked", prerequisite: lock.item, outOfOrder };
  if (lock?.kind === "unreleased") return { kind: "scheduled", date: lock.date };
  if (item.kind === "series") {
    const pending = Boolean(item.dataPending);
    return { kind: "series", next: pending ? undefined : nextEpisodeOf(item, viewing)?.id, pending };
  }
  return { kind: "available" };
}

/** Episodes watched and in total, for a series (0 / 0 for a film). */
export function episodeProgress(item: ContentItem, viewing: ViewingIndex) {
  return item.kind === "series" ? { watched: watchedUnitCount(item, viewing), total: item.episodes?.length ?? 0 } : { watched: 0, total: 0 };
}

/**
 * The unit "Remove watched status" un-watches: the film itself, or a series' first watched
 * episode (un-watching an episode removes the ones after it, so the whole season goes, after the
 * usual confirmation). `undefined` when nothing of the title is watched.
 */
export function removableUnit(item: ContentItem, viewing: ViewingIndex): number | undefined {
  if (item.kind !== "series") return viewing.watched.has(progressKey(item.id, -1)) ? -1 : undefined;
  return item.episodes?.find((episode) => viewing.watched.has(progressKey(item.id, episode.id)))?.id;
}

/** A short status for screen readers and tooltips (the compact rows and poster tiles show it as an icon). */
export function stateLabel(state: CardState, progress: { watched: number; total: number }) {
  switch (state.kind) {
    case "watched":
      return state.outOfOrder ? "Watched out of order" : "Watched";
    case "skipped":
      return "Skipped";
    case "locked":
      return state.outOfOrder ? `Watched out of order, needs ${state.prerequisite.title}` : `Locked, needs ${state.prerequisite.title}`;
    case "scheduled":
      return `Releases ${dateLabel(state.date)}`;
    case "series":
      if (state.pending) return "Episode list not published yet";
      return progress.watched > 0 ? `${progress.watched} of ${progress.total} episodes watched` : "Not started";
    case "available":
      return "Not watched";
  }
}

/** When a title was watched, for "Watched · {date}": its latest row not added by a catch-up. */
export type WatchedOn = { at: string; caughtUp: boolean };

/**
 * Per title, when it was last watched. A title whose rows all came from a catch-up (`backfilled`)
 * has no real date, so it is marked `caughtUp` and shows "Watched earlier".
 */
export function watchedDates(rows: readonly ProgressRow[]): Map<string, WatchedOn> {
  const dates = new Map<string, WatchedOn>();
  for (const row of rows) {
    const current = dates.get(row.contentId);
    if (row.backfilled) {
      if (!current) dates.set(row.contentId, { at: row.watchedAt, caughtUp: true });
      continue;
    }
    if (!current || current.caughtUp || row.watchedAt > current.at) dates.set(row.contentId, { at: row.watchedAt, caughtUp: false });
  }
  return dates;
}
