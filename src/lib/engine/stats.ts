/**
 * Progress statistics for a set of titles (NEXT_LEVEL_PLAN.md §4.4). Pure.
 *
 * - A series flagged `dataPending` counts for nothing: 0 units, 0 runtime, and it is not one of
 *   the titles that have to be finished. Its episodes cannot be ticked, so counting them would
 *   make 100% unreachable.
 * - A skip only unlocks the titles after it (owner decision, 2026-12-01). A skipped title's
 *   unwatched units stay in the totals, the remaining units and time, and the percentage, until
 *   they are watched. `skippedUnits` / `skippedRuntime` say how much of what remains is skipped.
 *   (From 1.3 to 2026-12-01 skipped units were left out of all of them.)
 * - Percent is by runtime: watched ÷ (watched + remaining). It is capped at 99 until every
 *   counted title is fully watched, and is exactly 100 from then on.
 */
import { CONTENT_BY_ID } from "../catalogue";
import type { ContentItem } from "../catalogue/types";
import { isUnitOf, isWatchedComplete, progressKey, type ViewingIndex, type ViewingState } from "./state";

export type Stats = {
  /** 0–100. 100 exactly when `complete`. */
  percent: number;
  /** 0–1. 1 exactly when `complete`. */
  ratio: number;
  /** Every counted title is fully watched. A skip does not count. */
  complete: boolean;
  /** Units that count: watched + remaining. */
  totalUnits: number;
  watchedUnits: number;
  /** Units still to watch, skipped ones included. */
  remainingUnits: number;
  /** The part of `remainingUnits` that belongs to skipped titles. */
  skippedUnits: number;
  watchedRuntime: number;
  /** Runtime still to watch, skipped titles included. */
  remainingRuntime: number;
  /** The part of `remainingRuntime` that belongs to skipped titles. */
  skippedRuntime: number;
  /** Titles that are skipped and not fully watched. */
  skippedTitles: number;
  movies: number;
  watchedMovies: number;
  series: number;
  watchedSeries: number;
  specials: number;
  watchedSpecials: number;
  totalEpisodes: number;
  watchedEpisodes: number;
  /** Episodes still to watch (skipped ones included). */
  remainingEpisodes: number;
  /** The set includes a series whose episodes are not published yet, so more runtime is coming. */
  pendingRuntime: boolean;
};

const isPending = (item: ContentItem) => item.kind === "series" && Boolean(item.dataPending);

export function getStats(items: readonly ContentItem[], index: ViewingIndex, options: { includeOptional?: boolean } = {}): Stats {
  const tracked = options.includeOptional ? [...items] : items.filter((item) => item.required);
  const counted = tracked.filter((item) => !isPending(item));

  let watchedUnits = 0;
  let remainingUnits = 0;
  let skippedUnits = 0;
  let watchedRuntime = 0;
  let remainingRuntime = 0;
  let skippedRuntime = 0;
  let skippedTitles = 0;
  let totalEpisodes = 0;
  let watchedEpisodes = 0;
  let remainingEpisodes = 0;

  for (const item of counted) {
    const skipped = index.skipped.has(item.id) && !isWatchedComplete(item, index);
    if (skipped) skippedTitles += 1;
    const units =
      item.kind === "series"
        ? (item.episodes ?? []).map((episode) => ({ key: progressKey(item.id, episode.id), runtime: episode.runtimeSec }))
        : [{ key: progressKey(item.id), runtime: item.runtimeSec }];

    for (const unit of units) {
      const isEpisode = item.kind === "series";
      if (isEpisode) totalEpisodes += 1;
      if (index.watched.has(unit.key)) {
        watchedUnits += 1;
        watchedRuntime += unit.runtime;
        if (isEpisode) watchedEpisodes += 1;
      } else {
        remainingUnits += 1;
        remainingRuntime += unit.runtime;
        if (isEpisode) remainingEpisodes += 1;
        if (skipped) {
          skippedUnits += 1;
          skippedRuntime += unit.runtime;
        }
      }
    }
  }

  const complete = counted.every((item) => isWatchedComplete(item, index));
  const countedRuntime = watchedRuntime + remainingRuntime;
  const ratio = complete ? 1 : countedRuntime > 0 ? Math.min(0.99, watchedRuntime / countedRuntime) : 0;

  const ofKind = (kind: ContentItem["kind"]) => counted.filter((item) => item.kind === kind);
  const watchedOfKind = (kind: ContentItem["kind"]) => ofKind(kind).filter((item) => isWatchedComplete(item, index)).length;

  return {
    percent: complete ? 100 : Math.min(99, Math.round(ratio * 100)),
    ratio,
    complete,
    totalUnits: watchedUnits + remainingUnits,
    watchedUnits,
    remainingUnits,
    skippedUnits,
    watchedRuntime,
    remainingRuntime,
    skippedRuntime,
    skippedTitles,
    movies: ofKind("movie").length,
    watchedMovies: watchedOfKind("movie"),
    series: ofKind("series").length,
    watchedSeries: watchedOfKind("series"),
    specials: ofKind("special").length,
    watchedSpecials: watchedOfKind("special"),
    totalEpisodes,
    watchedEpisodes,
    remainingEpisodes,
    pendingRuntime: tracked.some(isPending),
  };
}

const DAY_MS = 86_400_000;

/**
 * How much the user has really been watching: runtime per day over the `days` days up to `now`.
 * Rows marked by catch-up are `backfilled` and left out (§4.1), so marking forty titles at once is
 * not a forty-title day. Rows the catalogue does not recognise are ignored. Package 3.3 builds the
 * "at your recent pace you finish on …" line on it.
 */
export function recentPace(state: ViewingState, now: Date | number, days = 14) {
  const end = typeof now === "number" ? now : now.getTime();
  const start = end - days * DAY_MS;
  let watchedSeconds = 0;
  for (const row of state.rows) {
    if (row.backfilled) continue;
    const at = Date.parse(row.watchedAt);
    if (!(at > start && at <= end)) continue;
    const item = CONTENT_BY_ID.get(row.contentId);
    if (!item || !isUnitOf(item, row.episode)) continue;
    watchedSeconds += item.kind === "series" ? (item.episodes?.find((episode) => episode.id === row.episode)?.runtimeSec ?? 0) : item.runtimeSec;
  }
  return { days, watchedSeconds, minutesPerDay: watchedSeconds / 60 / days };
}
