// @vitest-environment jsdom
/**
 * Package 3.4: streaks and daily activity (src/lib/engine/stats.ts), achievements
 * (src/lib/engine/achievements.ts), the burn-down (src/lib/engine/schedule.ts), the Stats panel and
 * the achievement moment.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { AchievementMoment, MOMENT_MS } from "@/components/nexus/achievement-moment";
import { activityLevel, activityWeeks, burnTableRows, StatsPanel } from "@/components/nexus/stats-panel";
import { CONTENT, MCU_CONTENT, UNIVERSE_CONTENT } from "@/lib/content";
import { achievements, newlyEarned, STONES } from "@/lib/engine/achievements";
import { burnDown } from "@/lib/engine/schedule";
import { indexOf, unitEpisodes, type ProgressRow, type ViewingState } from "@/lib/engine/state";
import { dailyActivity, dayIn, streaks, watchTotals } from "@/lib/engine/stats";
import { DOOMSDAY, missionStats } from "@/lib/missions";

import { item, watchedState } from "../helpers/viewing";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const KARACHI = "Asia/Karachi"; // UTC+5, no daylight saving
const row = (contentId: string, watchedAt: string, backfilled = false, episode = -1): ProgressRow => ({ contentId, episode, watchedAt, backfilled });
const state = (...rows: ProgressRow[]): ViewingState => ({ rows, skips: [] });

/** Every unit of the listed titles, watched at `at`. */
function watchedAt(ids: readonly string[], at: string, backfilled = false): ProgressRow[] {
  return ids.flatMap((id) => unitEpisodes(item(id)).map((episode) => row(id, at, backfilled, episode)));
}

describe("days and streaks", () => {
  it("puts a row on the viewer's own day: the same instant is two different days in two zones", () => {
    const at = Date.parse("2026-11-30T20:30:00Z");
    expect(dayIn(at, "UTC")).toBe("2026-11-30");
    expect(dayIn(at, KARACHI)).toBe("2026-12-01");
  });

  it("counts a streak across midnight in the viewer's zone, not in UTC", () => {
    // 23:30 and 00:30 Karachi time: two days there, one day in UTC.
    const history = state(row("iron-man", "2026-11-30T18:30:00Z"), row("incredible-hulk", "2026-11-30T19:30:00Z"));
    expect(streaks(history, "2026-12-01", KARACHI)).toEqual({ current: 2, longest: 2 });
    expect(streaks(history, "2026-11-30", "UTC")).toEqual({ current: 1, longest: 1 });
  });

  it("keeps the current streak alive until the end of today, and breaks it after a day off", () => {
    const history = state(row("iron-man", "2026-11-28T12:00:00Z"), row("incredible-hulk", "2026-11-29T12:00:00Z"), row("iron-man-2", "2026-11-30T12:00:00Z"));
    expect(streaks(history, "2026-11-30", "UTC")).toEqual({ current: 3, longest: 3 });
    expect(streaks(history, "2026-12-01", "UTC")).toEqual({ current: 3, longest: 3 }); // nothing yet today
    expect(streaks(history, "2026-12-02", "UTC")).toEqual({ current: 0, longest: 3 });
  });

  it("leaves rows marked by catch-up (backfilled) out of activity and streaks, but not out of the totals", () => {
    const history = state(
      ...watchedAt(["iron-man", "incredible-hulk", "iron-man-2"], "2026-11-30T12:00:00Z", true),
      row("thor", "2026-12-01T12:00:00Z"),
    );
    expect([...dailyActivity(history, "UTC")]).toEqual([["2026-12-01", item("thor").runtimeSec]]);
    expect(streaks(history, "2026-12-01", "UTC")).toEqual({ current: 1, longest: 1 });
    const totals = watchTotals(history, indexOf(history), CONTENT);
    expect(totals.titles).toBe(4);
    expect(totals.seconds).toBe(["iron-man", "incredible-hulk", "iron-man-2", "thor"].reduce((sum, id) => sum + item(id).runtimeSec, 0));
  });

  it("ignores rows with no readable time or that the catalogue does not know", () => {
    const history = state(row("iron-man", ""), row("not-a-title", "2026-12-01T12:00:00Z"), row("wandavision", "2026-12-01T12:00:00Z", false, 99));
    expect(dailyActivity(history, "UTC").size).toBe(0);
    expect(watchTotals(history, indexOf(history), CONTENT)).toEqual({ seconds: item("iron-man").runtimeSec, titles: 1, episodes: 0 });
  });
});

describe("achievements", () => {
  const TODAY = "2026-12-01";
  const earnedIds = (history: ViewingState) => achievements(history, indexOf(history), TODAY, "UTC").filter((entry) => entry.earned).map((entry) => entry.id);

  it("lists six stones, the two archives, Completionist and three streaks, none earned at the start", () => {
    const list = achievements(state(), indexOf(state()), TODAY, "UTC");
    expect(list.map((entry) => entry.id)).toEqual([
      "stone:phase-one", "stone:phase-two", "stone:phase-three", "stone:phase-four", "stone:phase-five", "stone:phase-six",
      "xmen", "street", "completionist", "streak:3", "streak:7", "streak:14",
    ]);
    expect(list.every((entry) => !entry.earned)).toBe(true);
  });

  it.each(STONES.map(({ phase, name }, position) => [name, phase, position] as const))("the %s needs every required title of %s, fully watched", (name, phase, position) => {
    const phaseIds = MCU_CONTENT.filter((entry) => entry.required && entry.phase === phase).map((entry) => entry.id);
    const all = watchedState(phaseIds);
    expect(earnedIds(all)).toContain(`stone:${phase.toLowerCase().replace(/ /g, "-")}`);
    expect(achievements(all, indexOf(all), TODAY, "UTC")[position].title).toBe(name);
    // One title short (or only skipped) is not enough.
    const short = watchedState(phaseIds.slice(1));
    const skipped: ViewingState = { ...short, skips: [{ contentId: phaseIds[0], reason: "manual", skippedAt: "2026-12-01T00:00:00Z" }] };
    expect(earnedIds(short)).not.toContain(`stone:${phase.toLowerCase().replace(/ /g, "-")}`);
    expect(earnedIds(skipped)).not.toContain(`stone:${phase.toLowerCase().replace(/ /g, "-")}`);
  });

  it("Mutant and Proud, Hell's Kitchen and Completionist", () => {
    const xmen = UNIVERSE_CONTENT.xmen.filter((entry) => entry.required).map((entry) => entry.id);
    const street = UNIVERSE_CONTENT.street.filter((entry) => entry.required).map((entry) => entry.id);
    const optional = CONTENT.filter((entry) => !entry.required && !(entry.kind === "series" && entry.dataPending)).map((entry) => entry.id);
    expect(earnedIds(watchedState(xmen))).toEqual(["xmen"]);
    expect(earnedIds(watchedState(street))).toEqual(["street"]);
    expect(earnedIds(watchedState(optional))).toEqual(["completionist"]);
    expect(earnedIds(watchedState(optional.slice(1)))).toEqual([]);
  });

  it("streak badges at 3, 7 and 14 days; catch-up days do not count", () => {
    const days = (count: number, backfilled = false) =>
      state(...Array.from({ length: count }, (_, day) => row(MCU_CONTENT[day].id, `2026-11-${String(10 + day).padStart(2, "0")}T12:00:00Z`, backfilled)));
    expect(earnedIds(days(2))).toEqual([]);
    expect(earnedIds(days(3))).toEqual(["streak:3"]);
    expect(earnedIds(days(7))).toContain("streak:7");
    expect(earnedIds(days(14))).toEqual(expect.arrayContaining(["streak:3", "streak:7", "streak:14"]));
    expect(earnedIds(days(14, true)).filter((id) => id.startsWith("streak"))).toEqual([]);
  });

  it("newlyEarned is what the action added", () => {
    const phaseOne = MCU_CONTENT.filter((entry) => entry.required && entry.phase === "Phase One").map((entry) => entry.id);
    const before = watchedState(phaseOne.slice(0, -1));
    const after = watchedState(phaseOne);
    const earned = newlyEarned(achievements(before, indexOf(before), TODAY, "UTC"), achievements(after, indexOf(after), TODAY, "UTC"));
    expect(earned.map((entry) => entry.title)).toEqual(["Space Stone"]);
    expect(newlyEarned(achievements(after, indexOf(after), TODAY, "UTC"), achievements(after, indexOf(after), TODAY, "UTC"))).toEqual([]);
  });
});

describe("the burn-down", () => {
  const NOW = Date.parse("2026-12-01T12:00:00Z");

  it("starts the day before the first watch with everything left, steps down by day, and ends at today's time left", () => {
    const history = state(...watchedAt(["iron-man"], "2026-11-28T12:00:00Z"), ...watchedAt(["incredible-hulk", "iron-man-2"], "2026-11-30T12:00:00Z"));
    const data = burnDown(DOOMSDAY, history, NOW, "UTC");
    const total = missionStats(DOOMSDAY, indexOf(state())).remainingRuntime;
    expect(data.totalSeconds).toBe(total);
    expect(data.start).toBe("2026-11-27");
    expect(data.actual.map((point) => point.date)).toEqual(["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(data.actual.map((point) => point.seconds)).toEqual([
      total,
      total - item("iron-man").runtimeSec,
      total - item("iron-man").runtimeSec,
      missionStats(DOOMSDAY, indexOf(history)).remainingRuntime,
      missionStats(DOOMSDAY, indexOf(history)).remainingRuntime,
    ]);
    expect(data.ideal).toEqual([{ date: "2026-11-27", seconds: total }, { date: "2026-12-18", seconds: 0 }]);
    // Recent pace: Hulk and Iron Man 2 (Iron Man too) over 14 days, projected to the mission date.
    expect(data.projection![0]).toEqual({ date: "2026-12-01", seconds: data.actual.at(-1)!.seconds });
    expect(data.projection![1].date).toBe("2026-12-18");
    // The table view: the start, each day it changed, today, the mission date.
    expect(burnTableRows(data).map((entry) => entry.date)).toEqual(["2026-11-27", "2026-11-28", "2026-11-30", "2026-12-01", "2026-12-18"]);
  });

  it("counts catch-up rows (they leave less to watch), but they give no pace to project", () => {
    const history = state(...watchedAt(["iron-man", "incredible-hulk"], "2026-12-01T09:00:00Z", true));
    const data = burnDown(DOOMSDAY, history, NOW, "UTC");
    expect(data.actual.at(-1)!.seconds).toBe(missionStats(DOOMSDAY, indexOf(history)).remainingRuntime);
    expect(data.projection).toBeNull();
  });

  it("with nothing watched it is a flat line from yesterday", () => {
    const data = burnDown(DOOMSDAY, state(), NOW, "UTC");
    expect(data.actual).toEqual([{ date: "2026-11-30", seconds: data.totalSeconds }, { date: "2026-12-01", seconds: data.totalSeconds }]);
  });
});

describe("the Stats panel", () => {
  it("shows the totals, the streaks, the achievements, the chart, the bars and the activity grid", () => {
    const history = state(...watchedAt(MCU_CONTENT.filter((entry) => entry.required && entry.phase === "Phase One").map((entry) => entry.id), "2026-11-30T12:00:00Z"));
    render(<StatsPanel mission={DOOMSDAY} state={history} index={indexOf(history)} now={Date.parse("2026-12-01T12:00:00Z")} today="2026-12-01" timeZone="UTC" onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Your road to Doomsday" });
    expect(within(dialog).getByText("Titles watched").nextSibling?.textContent).toBe("6");
    expect(within(dialog).getByText("Current streak").nextSibling?.textContent).toBe("1 day");
    const badges = within(dialog).getByRole("list", { name: "Achievements" });
    expect(within(badges).getAllByRole("listitem")).toHaveLength(12);
    expect(badges.querySelector(".badge.earned")?.textContent).toContain("Space Stone");
    expect(within(dialog).getByRole("progressbar", { name: "Phase One" }).getAttribute("aria-valuenow")).toBe("100");
    expect(within(dialog).getByRole("group", { name: /^Burn-down chart\./ })).toBeTruthy();
    expect(within(dialog).getByRole("img", { name: /1 day with something watched/ })).toBeTruthy();

    // The chart reads out a day from the keyboard.
    const plot = within(dialog).getByRole("group", { name: /^Burn-down chart\./ });
    fireEvent.focus(plot);
    expect(within(plot).getByRole("status").textContent).toContain("time left");
  });

  it("activity weeks run Monday to Sunday and end with this week; levels step at 30, 60 and 120 minutes", () => {
    const weeks = activityWeeks("2026-12-01"); // a Tuesday
    expect(weeks).toHaveLength(12);
    expect(weeks.at(-1)![0]).toBe("2026-11-30");
    expect(weeks[0][0]).toBe("2026-09-14");
    expect([0, 30 * 60, 31 * 60, 60 * 60, 120 * 60, 121 * 60].map(activityLevel)).toEqual([0, 1, 2, 2, 3, 4]);
  });
});

describe("the achievement moment", () => {
  it("names what was earned and closes by itself, or with Continue", () => {
    vi.useFakeTimers();
    try {
      const history = watchedState(MCU_CONTENT.filter((entry) => entry.required && entry.phase === "Phase One").map((entry) => entry.id));
      const earned = achievements(history, indexOf(history), "2026-12-01", "UTC").filter((entry) => entry.earned);
      const onClose = vi.fn();
      render(<AchievementMoment earned={earned} onClose={onClose} />);
      expect(screen.getByRole("dialog", { name: "Space Stone" }).textContent).toContain("INFINITY STONE EARNED");
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
      expect(onClose).toHaveBeenCalledTimes(1);
      act(() => vi.advanceTimersByTime(MOMENT_MS));
      expect(onClose).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
