/**
 * Doomsday Wrapped (package 3.5): the numbers of one viewer's road to a mission. Pure: the clock
 * and time zone are passed in, so the client (the viewer's zone) and the share card (the zone the
 * client sends, else UTC) agree.
 *
 * - Totals count every watched unit, catch-up included (as Stats does).
 * - First and latest watch, days active, the longest streak and the biggest single day come from
 *   rows marked as they were watched: catch-up rows (backfilled) record a past viewing, not a day.
 * - Readiness is the mission's (3.1); "skipped" counts the titles still skipped.
 */
import { CONTENT, CONTENT_BY_ID } from "../catalogue";
import type { ContentItem } from "../catalogue/types";
import { missionFinale, missionStats, type Mission } from "../missions";
import { achievements, type Achievement } from "./achievements";
import { indexOf, isSkipped, isUnitOf, isWatchedComplete, type ViewingState } from "./state";
import { dailyActivity, dayIn, streaks, watchTotals, type WatchTotals } from "./stats";

export type WrappedWatch = { date: string; item: ContentItem; episode: number };

export type Wrapped = {
  totals: WatchTotals;
  /** The earliest and latest rows marked as watched (not by catch-up); `null` when there are none. */
  firstWatch: WrappedWatch | null;
  latestWatch: WrappedWatch | null;
  /** Days with something watched (not by catch-up). */
  daysActive: number;
  longestStreak: number;
  /** The day with the most watched; `null` when nothing was. */
  biggestDay: { date: string; seconds: number } | null;
  readinessPercent: number;
  readinessComplete: boolean;
  /** Titles still skipped. */
  skipped: number;
  /** The achievements earned, in display order. */
  earned: Achievement[];
  finaleWatched: boolean;
};

export function wrapped(mission: Mission, state: ViewingState, now: number, timeZone: string): Wrapped {
  const index = indexOf(state);
  const today = dayIn(now, timeZone);

  type Stamped = { at: number; row: ViewingState["rows"][number] };
  let first = null as Stamped | null;
  let latest = null as Stamped | null;
  for (const row of state.rows) {
    if (row.backfilled) continue;
    const at = Date.parse(row.watchedAt);
    const item = CONTENT_BY_ID.get(row.contentId);
    if (!Number.isFinite(at) || !item || !isUnitOf(item, row.episode)) continue;
    if (!first || at < first.at) first = { at, row };
    if (!latest || at > latest.at) latest = { at, row };
  }
  const watch = (entry: Stamped | null): WrappedWatch | null =>
    entry ? { date: dayIn(entry.at, timeZone), item: CONTENT_BY_ID.get(entry.row.contentId)!, episode: entry.row.episode } : null;

  const activity = dailyActivity(state, timeZone);
  let biggestDay: Wrapped["biggestDay"] = null;
  for (const [date, seconds] of activity) {
    if (!biggestDay || seconds > biggestDay.seconds || (seconds === biggestDay.seconds && date < biggestDay.date)) biggestDay = { date, seconds };
  }
  const readiness = missionStats(mission, index);

  return {
    totals: watchTotals(state, index, CONTENT),
    firstWatch: watch(first),
    latestWatch: watch(latest),
    daysActive: activity.size,
    longestStreak: streaks(state, today, timeZone).longest,
    biggestDay,
    readinessPercent: readiness.percent,
    readinessComplete: readiness.complete,
    skipped: CONTENT.filter((item) => isSkipped(item, index)).length,
    earned: achievements(state, index, today, timeZone).filter((entry) => entry.earned),
    finaleWatched: isWatchedComplete(missionFinale(mission), index),
  };
}

/** A time zone name the runtime accepts, else "UTC" (the share card takes it from the query string). */
export function safeTimeZone(value: string | null | undefined): string {
  if (!value) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}
