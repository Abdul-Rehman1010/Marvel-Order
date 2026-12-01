/**
 * The schedule planner (package 3.3). Pure: the viewing state, the clock, the budget and the
 * dates are passed in.
 *
 * WATCH QUEUE. The order a mission's readiness titles are best watched in (`watchQueueOrder`):
 * - every title gets an ANCHOR date. A title in the mission's lead universe (the first one, the
 *   MCU) is anchored at its own release date. A title in another universe (X-Men) is anchored at
 *   the earliest anchor among the readiness titles outside its universe that directly require it,
 *   or, when none does, at the release date of the last readiness title of its own universe. So
 *   an X-Men title comes as late as it is needed, not at its 2000s release date;
 * - titles are sorted by anchor, then prerequisites before dependents, then own release date,
 *   then catalogue position;
 * - a last pass makes sure every prerequisite comes before the titles that need it.
 * Today: X-Men (2000) sits just before Multiverse of Madness, and the rest of the X-Men chain is
 * one block ending in Deadpool & Wolverine, in that film's 2024 slot.
 *
 * `watchQueue` is that order filtered to what is still to watch. A skipped title (a skip only
 * unlocks, 2026-12-01) goes to the end of the queue, after every title still needed for unlocking:
 * its time still counts toward readiness, but nothing waits for it.
 *
 * SCHEDULE. `buildSchedule` fills days greedily from a start date: the next unit goes in while the
 * day stays within 115% of that day's budget (weeknights and weekends have their own; Saturday and
 * Sunday are the weekend). A unit longer than the day's budget gets a day to itself. A day with a
 * budget of 0 is left empty. Dates are `YYYY-MM-DD` calendar days with no time zone: the caller
 * passes the viewer's own today.
 */
import { CONTENT, CONTENT_BY_ID, UNIVERSE_CONTENT } from "../catalogue";
import type { ContentItem, Universe } from "../catalogue/types";
import { readinessSet, type Mission } from "../missions";
import { ancestors, directPrerequisites } from "./graph";
import { EMPTY_INDEX, isSkipped, isWatchedComplete, lockReason, progressKey, unitEpisodes, type ViewingIndex, type ViewingState } from "./state";
import { dayIn, recentPace, rowSeconds, shiftDay } from "./stats";

// ---------------------------------------------------------------------------------------------
// Watch queue

const CATALOGUE_POSITION = new Map(CONTENT.map((item, position) => [item.id, position]));
const queueCache = new Map<string, ContentItem[]>();

/** Every readiness title of the mission in watch-queue order (cached; it does not depend on progress). */
export function watchQueueOrder(mission: Mission): ContentItem[] {
  const cached = queueCache.get(mission.id);
  if (cached) return cached;

  const set = readinessSet(mission);
  const inSet = new Set(set.map((item) => item.id));
  const lead = mission.universes[0];
  const lastOfUniverse = new Map<Universe, string>();
  for (const item of set) {
    const last = lastOfUniverse.get(item.universe);
    if (!last || item.releaseDate > last) lastOfUniverse.set(item.universe, item.releaseDate);
  }
  // The readiness titles that directly require each title.
  const directRequirers = new Map<string, ContentItem[]>();
  for (const item of set) {
    for (const id of directPrerequisites(item.id)) {
      if (inSet.has(id)) directRequirers.set(id, [...(directRequirers.get(id) ?? []), item]);
    }
  }
  const anchors = new Map<string, string>();
  const anchorOf = (item: ContentItem, seen: ReadonlySet<string> = new Set()): string => {
    const known = anchors.get(item.id);
    if (known) return known;
    let anchor: string;
    if (item.universe === lead) {
      anchor = item.releaseDate;
    } else {
      const outside = (directRequirers.get(item.id) ?? []).filter((other) => other.universe !== item.universe && !seen.has(other.id));
      const candidates = outside.map((other) => anchorOf(other, new Set([...seen, item.id]))).sort();
      anchor = candidates[0] ?? lastOfUniverse.get(item.universe) ?? item.releaseDate;
    }
    anchors.set(item.id, anchor);
    return anchor;
  };
  const ancestorSets = new Map(set.map((item) => [item.id, new Set(ancestors(item.id))]));

  const sorted = [...set].sort((a, b) => {
    const byAnchor = anchorOf(a).localeCompare(anchorOf(b));
    if (byAnchor) return byAnchor;
    if (ancestorSets.get(b.id)?.has(a.id)) return -1;
    if (ancestorSets.get(a.id)?.has(b.id)) return 1;
    const byRelease = a.releaseDate.localeCompare(b.releaseDate);
    if (byRelease) return byRelease;
    return (CATALOGUE_POSITION.get(a.id) ?? 0) - (CATALOGUE_POSITION.get(b.id) ?? 0);
  });

  // Last pass: a title's prerequisites in the set come before it, in watch order.
  const placed = new Set<string>();
  const order: ContentItem[] = [];
  for (const item of sorted) {
    for (const id of [...ancestors(item.id), item.id]) {
      if (!inSet.has(id) || placed.has(id)) continue;
      placed.add(id);
      order.push(CONTENT_BY_ID.get(id)!);
    }
  }
  queueCache.set(mission.id, order);
  return order;
}

/**
 * The readiness titles still to watch (not fully watched), in watch-queue order, with skipped
 * titles moved to the end.
 */
export function watchQueue(mission: Mission, index: ViewingIndex): ContentItem[] {
  const open = watchQueueOrder(mission).filter((item) => !isWatchedComplete(item, index) && !(item.kind === "series" && item.dataPending));
  return [...open.filter((item) => !isSkipped(item, index)), ...open.filter((item) => isSkipped(item, index))];
}

/** One tickable thing on the plan: a movie or special (`episode` -1), or one episode. */
export type PlanUnit = { item: ContentItem; episode: number; seconds: number; skipped: boolean };

function unitSeconds(item: ContentItem, episode: number): number {
  return episode === -1 ? item.runtimeSec : (item.episodes?.find((entry) => entry.id === episode)?.runtimeSec ?? 0);
}

/** The units of one title still to watch, in order. */
export function remainingUnits(item: ContentItem, index: ViewingIndex): PlanUnit[] {
  const skipped = isSkipped(item, index);
  return unitEpisodes(item)
    .filter((episode) => !index.watched.has(progressKey(item.id, episode)))
    .map((episode) => ({ item, episode, seconds: unitSeconds(item, episode), skipped }));
}

/** Every readiness unit still to watch, in watch-queue order (skipped titles last). */
export function queueUnits(mission: Mission, index: ViewingIndex): PlanUnit[] {
  return watchQueue(mission, index).flatMap((item) => remainingUnits(item, index));
}

// ---------------------------------------------------------------------------------------------
// Dates

const DAY_MS = 86_400_000;
const toTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromTime = (time: number) => new Date(time).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  return fromTime(toTime(date) + days * DAY_MS);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS);
}

/** Saturday or Sunday. */
export function isWeekend(date: string): boolean {
  const day = new Date(toTime(date)).getUTCDay();
  return day === 0 || day === 6;
}

/** The calendar date of `time` in the viewer's time zone (browser) as `YYYY-MM-DD`. */
export function localDate(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** The calendar date of `time` in UTC (what the server and the first client render use). */
export function utcDate(time: number): string {
  return fromTime(time);
}

// ---------------------------------------------------------------------------------------------
// Schedule

/** Minutes of viewing a day: Monday to Friday, and Saturday and Sunday. */
export type Budget = { weekdayMinutes: number; weekendMinutes: number };

export const DEFAULT_BUDGET: Budget = { weekdayMinutes: 120, weekendMinutes: 120 };

/** A day may run this much over its budget before the next unit moves to the next day. */
export const OVERRUN = 1.15;

/** Days are planned at most this far ahead (a tiny budget would otherwise run for years). */
export const MAX_PLAN_DAYS = 730;

export type ScheduleDay = { date: string; units: PlanUnit[]; minutes: number };

export type Schedule = {
  /** Days with something planned, in date order (days with a budget of 0 are left out). */
  days: ScheduleDay[];
  /** The last planned day; `null` when nothing is left to watch, or when not everything could be planned. */
  finishDate: string | null;
  /** Everything is planned on a day before the deadline (true when nothing is left). */
  fitsBeforeDeadline: boolean;
  /**
   * Days between the finish and the deadline, the deadline itself not counted; negative when the
   * plan runs past it. With nothing left: the days from the start to the deadline. With units
   * that could not be planned: `-Infinity`.
   */
  spareDays: number;
  /** Units that could not be planned: the budget is 0 every day, or the plan reached `MAX_PLAN_DAYS`. */
  unplanned: PlanUnit[];
};

export function budgetFor(budget: Budget, date: string): number {
  return Math.max(0, isWeekend(date) ? budget.weekendMinutes : budget.weekdayMinutes);
}

/** The minutes the budget gives from `start` up to the day before `deadline`. */
export function budgetMinutesUntil(budget: Budget, start: string, deadline: string): number {
  let total = 0;
  for (let date = start; date < deadline; date = addDays(date, 1)) total += budgetFor(budget, date);
  return total;
}

export function buildSchedule(units: readonly PlanUnit[], budget: Budget, start: string, deadline: string): Schedule {
  if (units.length === 0) {
    return { days: [], finishDate: null, fitsBeforeDeadline: true, spareDays: Math.max(0, daysBetween(start, deadline)), unplanned: [] };
  }
  const days: ScheduleDay[] = [];
  let next = 0;
  const canPlan = budget.weekdayMinutes > 0 || budget.weekendMinutes > 0;
  for (let offset = 0; canPlan && next < units.length && offset < MAX_PLAN_DAYS; offset += 1) {
    const date = addDays(start, offset);
    const limit = budgetFor(budget, date);
    if (limit <= 0) continue;
    const day: ScheduleDay = { date, units: [], minutes: 0 };
    while (next < units.length) {
      const minutes = units[next].seconds / 60;
      if (minutes > limit) {
        // Longer than the day's budget: a day to itself.
        if (day.units.length === 0) {
          day.units.push(units[next]);
          day.minutes += minutes;
          next += 1;
        }
        break;
      }
      if (day.minutes + minutes > limit * OVERRUN) break;
      day.units.push(units[next]);
      day.minutes += minutes;
      next += 1;
    }
    days.push(day);
  }
  const unplanned = units.slice(next);
  if (unplanned.length) return { days, finishDate: null, fitsBeforeDeadline: false, spareDays: -Infinity, unplanned };
  const finishDate = days.at(-1)!.date;
  return { days, finishDate, fitsBeforeDeadline: finishDate < deadline, spareDays: daysBetween(finishDate, deadline) - 1, unplanned };
}

/** The last planned day holding a title that is not skipped: the finish if the skipped titles wait. */
export function finishWithoutSkipped(schedule: Schedule): string | null {
  for (let position = schedule.days.length - 1; position >= 0; position -= 1) {
    if (schedule.days[position].units.some((unit) => !unit.skipped)) return schedule.days[position].date;
  }
  return null;
}

/**
 * The finish date at a steady `minutesPerDay`, watching from `start` (that day included); `null`
 * when the pace is 0. Nothing left to watch finishes on `start`.
 */
export function projectedFinish(remainingSeconds: number, minutesPerDay: number, start: string): string | null {
  if (remainingSeconds <= 0) return start;
  if (!(minutesPerDay > 0)) return null;
  const days = Math.ceil(remainingSeconds / 60 / minutesPerDay);
  return days > 36_500 ? null : addDays(start, days - 1);
}

// ---------------------------------------------------------------------------------------------
// What fits in N minutes

export type FitSuggestion = PlanUnit & {
  /** Why it is offered: the next one of a universe, or a series already started. */
  source: Universe | "in-progress";
};

/** The next unit of a title that can be watched now (unlocked, released, not done), or null. */
function nextUnit(item: ContentItem, index: ViewingIndex, now: Date | number): PlanUnit | null {
  if (isWatchedComplete(item, index) || lockReason(item, index, now)) return null;
  return remainingUnits(item, index)[0] ?? null;
}

/**
 * For "What fits in N minutes": per universe, the first title that can be watched now and whose
 * next unit fits (required titles first, skipped ones after them, then optional ones), and the next
 * episode of every other series in progress that fits. One suggestion per title.
 */
export function whatFits(index: ViewingIndex, now: Date | number, minutes: number): FitSuggestion[] {
  const fits = (unit: PlanUnit | null): unit is PlanUnit => Boolean(unit && unit.seconds > 0 && unit.seconds / 60 <= minutes);
  const suggestions: FitSuggestion[] = [];
  const seen = new Set<string>();
  for (const universe of ["mcu", "xmen", "street"] as const) {
    const titles = UNIVERSE_CONTENT[universe];
    const required = titles.filter((item) => item.required);
    const ordered = [
      ...required.filter((item) => !isSkipped(item, index)),
      ...required.filter((item) => isSkipped(item, index)),
      ...titles.filter((item) => !item.required),
    ];
    const pick = ordered.map((item) => nextUnit(item, index, now)).find(fits);
    if (pick) {
      suggestions.push({ ...pick, source: universe });
      seen.add(pick.item.id);
    }
  }
  for (const item of CONTENT) {
    if (item.kind !== "series" || seen.has(item.id)) continue;
    const started = (item.episodes ?? []).some((episode) => index.watched.has(progressKey(item.id, episode.id)));
    if (!started) continue;
    const unit = nextUnit(item, index, now);
    if (fits(unit)) {
      suggestions.push({ ...unit, source: "in-progress" });
      seen.add(item.id);
    }
  }
  return suggestions;
}

// ---------------------------------------------------------------------------------------------
// Labels and the calendar file

const episodeCode = (episode: number) => `E${String(episode).padStart(2, "0")}`;

/** "Iron Man", "WandaVision E01" */
export function unitLabel(unit: Pick<PlanUnit, "item" | "episode">): string {
  return unit.episode === -1 ? unit.item.title : `${unit.item.title} ${episodeCode(unit.episode)}`;
}

export type UnitGroup = { item: ContentItem; label: string; seconds: number; skipped: boolean; count: number };

/** A day's units grouped by title: consecutive episodes of one series read "WandaVision E01–E03". */
export function groupUnits(units: readonly PlanUnit[]): UnitGroup[] {
  const groups: { item: ContentItem; episodes: number[]; seconds: number; skipped: boolean }[] = [];
  for (const unit of units) {
    const last = groups.at(-1);
    if (last && last.item.id === unit.item.id && unit.episode !== -1) {
      last.episodes.push(unit.episode);
      last.seconds += unit.seconds;
    } else {
      groups.push({ item: unit.item, episodes: [unit.episode], seconds: unit.seconds, skipped: unit.skipped });
    }
  }
  return groups.map(({ item, episodes, seconds, skipped }) => {
    const label = episodes[0] === -1
      ? item.title
      : episodes.length === 1
        ? `${item.title} ${episodeCode(episodes[0])}`
        : `${item.title} ${episodeCode(episodes[0])}–${episodeCode(episodes.at(-1)!)}`;
    return { item, label, seconds, skipped, count: episodes.length };
  });
}

function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 octets (RFC 5545 §3.1), never inside a character. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    // Continuation lines start with a space, which counts.
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const pad2 = (value: number) => String(value).padStart(2, "0");

/** `YYYYMMDDTHHMMSS`, a floating (local) time: `plusMinutes` after `time` ("20:00") on `date`. */
function floatingTime(date: string, time: string, plusMinutes = 0): string {
  const [hours, minutes] = time.split(":").map(Number);
  const at = new Date(toTime(date) + (hours * 60 + minutes + Math.round(plusMinutes)) * 60_000);
  return `${at.getUTCFullYear()}${pad2(at.getUTCMonth() + 1)}${pad2(at.getUTCDate())}T${pad2(at.getUTCHours())}${pad2(at.getUTCMinutes())}00`;
}

export const DEFAULT_START_TIME = "20:00";

/**
 * An iCalendar file (RFC 5545) with one event per planned day, at `startTime` ("HH:MM", 20:00 by
 * default) in the calendar's own time zone (floating times), lasting the day's minutes. The title
 * lists the day's units.
 */
export function scheduleCalendar(schedule: Schedule, options: { mission: Mission; now: Date | number; startTime?: string }): string {
  const startTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(options.startTime ?? "") ? options.startTime! : DEFAULT_START_TIME;
  const stamp = new Date(options.now).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Doom Flix//Watch plan//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(`${options.mission.shortTitle} watch plan`)}`,
  ];
  for (const day of schedule.days) {
    const groups = groupUnits(day.units);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${day.date.replace(/-/g, "")}-${options.mission.id}-plan@doomflix`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${floatingTime(day.date, startTime)}`,
      `DTEND:${floatingTime(day.date, startTime, Math.max(day.minutes, 15))}`,
      `SUMMARY:${escapeText(groups.map((group) => group.label).join(", "))}`,
      `DESCRIPTION:${escapeText(groups.map((group) => `${group.label} (${Math.round(group.seconds / 60)} min)${group.skipped ? ", skipped: watch it if there is time" : ""}`).join("\n"))}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------------------------
// Burn-down (package 3.4): required hours remaining, day by day

export type BurnPoint = { date: string; seconds: number };

export type BurnDown = {
  /** The chart's first day: the day before the first readiness row, when everything was left. */
  start: string;
  /** The mission date. */
  end: string;
  today: string;
  /** The readiness set's whole runtime. */
  totalSeconds: number;
  /** Time left at the end of each day, from `start` (the whole runtime) to `today`. */
  actual: BurnPoint[];
  /** A straight line from everything left on `start` to nothing left on the mission date. */
  ideal: [BurnPoint, BurnPoint];
  /** From today at the recent pace, to the finish or the mission date, whichever comes first; `null` with no recent pace, nothing left, or no day left. */
  projection: [BurnPoint, BurnPoint] | null;
  /** The recent pace the projection uses, in minutes a day. */
  paceMinutesPerDay: number;
};

/**
 * The readiness burn-down. A watched row counts on the day it was marked in `timeZone`, catch-up
 * rows included (they did leave less to watch); a row with no readable time counts from the start.
 * Skipped titles stay in the time left until they are watched (2026-12-01).
 */
export function burnDown(mission: Mission, state: ViewingState, now: number, timeZone: string): BurnDown {
  const set = readinessSet(mission);
  const inSet = new Set(set.map((item) => item.id));
  const today = dayIn(now, timeZone);
  const totalSeconds = set.reduce((sum, item) => sum + remainingUnits(item, EMPTY_INDEX).reduce((total, unit) => total + unit.seconds, 0), 0);

  const byDay = new Map<string, number>();
  let undated = 0;
  const seen = new Set<string>();
  for (const row of state.rows) {
    const key = progressKey(row.contentId, row.episode);
    if (!inSet.has(row.contentId) || seen.has(key)) continue;
    seen.add(key);
    const seconds = rowSeconds(row);
    const at = Date.parse(row.watchedAt);
    if (!Number.isFinite(at)) undated += seconds;
    else {
      // A row stamped after today (another device's clock) counts today.
      const day = [dayIn(at, timeZone), today].sort()[0];
      byDay.set(day, (byDay.get(day) ?? 0) + seconds);
    }
  }
  const firstDay = [...byDay.keys()].sort()[0];
  const start = shiftDay(firstDay ?? today, -1);

  const actual: BurnPoint[] = [];
  let left = totalSeconds - undated;
  for (let date = start; date <= today; date = shiftDay(date, 1)) {
    left -= byDay.get(date) ?? 0;
    actual.push({ date, seconds: Math.max(0, date === start ? totalSeconds - undated : left) });
  }
  const current = actual.at(-1)!.seconds;
  const end = mission.releaseDate;
  const pace = recentPace(state, now).minutesPerDay;
  let projection: BurnDown["projection"] = null;
  if (pace > 0 && current > 0 && today < end) {
    const daysToZero = current / 60 / pace;
    const daysToEnd = daysBetween(today, end);
    projection = daysToZero <= daysToEnd
      ? [{ date: today, seconds: current }, { date: addDays(today, Math.ceil(daysToZero)), seconds: 0 }]
      : [{ date: today, seconds: current }, { date: end, seconds: Math.max(0, current - pace * 60 * daysToEnd) }];
  }
  return {
    start,
    end,
    today,
    totalSeconds,
    actual,
    ideal: [{ date: start, seconds: totalSeconds }, { date: end, seconds: 0 }],
    projection,
    paceMinutesPerDay: pace,
  };
}
