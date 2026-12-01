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

// ---------------------------------------------------------------------------------------------
// History (package 3.4): what was watched on which day, streaks and totals.

const DAY_FORMATS = new Map<string, Intl.DateTimeFormat>();

/**
 * The calendar day (`YYYY-MM-DD`) an instant falls on in `timeZone` (an IANA name such as
 * "Asia/Karachi", or "UTC"). The client passes the viewer's own zone after hydration and "UTC"
 * before, like the countdown (2.4 step C).
 */
export function dayIn(time: number, timeZone: string): string {
  let format = DAY_FORMATS.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    DAY_FORMATS.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(time).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** `date` moved by `days` calendar days. */
export function shiftDay(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The runtime of one stored row; 0 for a row the catalogue does not recognise. */
export function rowSeconds(row: { contentId: string; episode: number }): number {
  const item = CONTENT_BY_ID.get(row.contentId);
  if (!item || !isUnitOf(item, row.episode)) return 0;
  return item.kind === "series" ? (item.episodes?.find((episode) => episode.id === row.episode)?.runtimeSec ?? 0) : item.runtimeSec;
}

/**
 * Seconds watched on each day in `timeZone`, from rows that are not backfilled (catch-up marks
 * what was watched before, not on that day). Rows with no readable time, or that the catalogue
 * does not recognise, are left out.
 */
export function dailyActivity(state: ViewingState, timeZone: string): Map<string, number> {
  const days = new Map<string, number>();
  for (const row of state.rows) {
    if (row.backfilled) continue;
    const at = Date.parse(row.watchedAt);
    const item = CONTENT_BY_ID.get(row.contentId);
    if (!Number.isFinite(at) || !item || !isUnitOf(item, row.episode)) continue;
    const day = dayIn(at, timeZone);
    days.set(day, (days.get(day) ?? 0) + rowSeconds(row));
  }
  return days;
}

export type Streaks = {
  /** Days in a row with something watched, ending today, or yesterday when nothing is watched today yet. */
  current: number;
  /** The most days in a row ever. */
  longest: number;
};

/** Streaks: local days (in `timeZone`) with at least one row that is not backfilled. */
export function streaks(state: ViewingState, today: string, timeZone: string): Streaks {
  const active = new Set(dailyActivity(state, timeZone).keys());
  let longest = 0;
  for (const day of active) {
    if (active.has(shiftDay(day, -1))) continue; // not the first day of a run
    let length = 1;
    while (active.has(shiftDay(day, length))) length += 1;
    longest = Math.max(longest, length);
  }
  let current = 0;
  let day = active.has(today) ? today : shiftDay(today, -1);
  while (active.has(day)) {
    current += 1;
    day = shiftDay(day, -1);
  }
  return { current, longest };
}

export type WatchTotals = {
  /** Runtime of every watched unit, catch-up included. */
  seconds: number;
  /** Titles fully watched. */
  titles: number;
  /** Episodes watched. */
  episodes: number;
};

/** What the archive holds: every recognised watched row, whenever and however it was marked. */
export function watchTotals(state: ViewingState, index: ViewingIndex, items: readonly ContentItem[]): WatchTotals {
  let seconds = 0;
  let episodes = 0;
  const seen = new Set<string>();
  for (const row of state.rows) {
    const key = progressKey(row.contentId, row.episode);
    if (seen.has(key)) continue;
    seen.add(key);
    const runtime = rowSeconds(row);
    const item = CONTENT_BY_ID.get(row.contentId);
    if (!item || !isUnitOf(item, row.episode)) continue;
    seconds += runtime;
    if (item.kind === "series") episodes += 1;
  }
  return { seconds, titles: items.filter((item) => isWatchedComplete(item, index)).length, episodes };
}
