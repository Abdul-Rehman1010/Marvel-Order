/**
 * Achievements (package 3.4). Derived from the viewing state every time, never stored: removing
 * progress takes an achievement away again. Pure; the day and time zone for the streaks are passed in.
 *
 * - Six Infinity Stones, one for the required titles of each MCU phase (One to Six), fully
 *   watched. Phase Six includes the finale, so its stone comes with Avengers: Doomsday.
 * - "Mutant and Proud": every required X-Men title. "Hell's Kitchen": every required
 *   Street-Level title. "Completionist": every optional title (a series whose episodes are not
 *   published yet cannot be finished, so it is left out).
 * - Streak badges at 3, 7 and 14 days in a row (the longest streak ever, rows marked by catch-up
 *   left out).
 * A skip never counts: these are about watching.
 */
import { CONTENT, MCU_CONTENT, UNIVERSE_CONTENT } from "../catalogue";
import type { ContentItem } from "../catalogue/types";
import { isWatchedComplete, type ViewingIndex, type ViewingState } from "./state";
import { streaks } from "./stats";

export type AchievementKind = "stone" | "universe" | "completionist" | "streak";

export type Achievement = {
  /** Stable key: `stone:phase-one`, `xmen`, `street`, `completionist`, `streak:7`. */
  id: string;
  kind: AchievementKind;
  /** "Space Stone" */
  title: string;
  /** What earns it: "Every required title of Phase One". */
  detail: string;
  earned: boolean;
  /** How far along: titles watched (or days in a row) out of what is needed. */
  done: number;
  total: number;
};

/** The stones in the order the films introduce them, one per phase. */
export const STONES = [
  { phase: "Phase One", name: "Space Stone" },
  { phase: "Phase Two", name: "Mind Stone" },
  { phase: "Phase Three", name: "Reality Stone" },
  { phase: "Phase Four", name: "Power Stone" },
  { phase: "Phase Five", name: "Time Stone" },
  { phase: "Phase Six", name: "Soul Stone" },
] as const;

export const STREAK_BADGES = [3, 7, 14] as const;

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const isPending = (item: ContentItem) => item.kind === "series" && Boolean(item.dataPending);

function titlesAchievement(id: string, kind: AchievementKind, title: string, detail: string, items: readonly ContentItem[], index: ViewingIndex): Achievement {
  const done = items.filter((item) => isWatchedComplete(item, index)).length;
  return { id, kind, title, detail, earned: items.length > 0 && done === items.length, done, total: items.length };
}

/** Every achievement, earned or not, in display order: the stones, the two archives, Completionist, the streaks. */
export function achievements(state: ViewingState, index: ViewingIndex, today: string, timeZone: string): Achievement[] {
  const list: Achievement[] = STONES.map(({ phase, name }) =>
    titlesAchievement(
      `stone:${slug(phase)}`,
      "stone",
      name,
      `Every required title of ${phase}`,
      MCU_CONTENT.filter((item) => item.required && item.phase === phase),
      index,
    ),
  );
  list.push(titlesAchievement("xmen", "universe", "Mutant and Proud", "Every required X-Men title", UNIVERSE_CONTENT.xmen.filter((item) => item.required), index));
  list.push(titlesAchievement("street", "universe", "Hell's Kitchen", "Every required Street-Level title", UNIVERSE_CONTENT.street.filter((item) => item.required), index));
  list.push(titlesAchievement("completionist", "completionist", "Completionist", "Every optional title", CONTENT.filter((item) => !item.required && !isPending(item)), index));
  const { longest } = streaks(state, today, timeZone);
  for (const days of STREAK_BADGES) {
    list.push({ id: `streak:${days}`, kind: "streak", title: `${days}-day streak`, detail: `Something watched ${days} days in a row`, earned: longest >= days, done: Math.min(longest, days), total: days });
  }
  return list;
}

/** The achievements earned in `after` that were not earned in `before`, in display order. */
export function newlyEarned(before: readonly Achievement[], after: readonly Achievement[]): Achievement[] {
  const had = new Set(before.filter((entry) => entry.earned).map((entry) => entry.id));
  return after.filter((entry) => entry.earned && !had.has(entry.id));
}
