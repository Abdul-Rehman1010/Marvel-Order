/**
 * Package 3.3: the schedule planner (src/lib/engine/schedule.ts). The watch queue, the greedy day
 * fill (budget boundaries, long films, weekend budget, finish date, empty queue), the pace
 * projection, "what fits", the calendar file and the stored budget.
 */
import { describe, expect, it } from "vitest";

import { parseBudget } from "@/lib/client/prefs";
import { ancestors } from "@/lib/engine/graph";
import { indexOf, isSkipped, lockReason, type ViewingState } from "@/lib/engine/state";
import {
  budgetMinutesUntil,
  buildSchedule,
  finishWithoutSkipped,
  groupUnits,
  projectedFinish,
  queueUnits,
  scheduleCalendar,
  watchQueue,
  watchQueueOrder,
  whatFits,
  type Budget,
  type PlanUnit,
} from "@/lib/engine/schedule";
import { DOOMSDAY, missionStats, readinessSet } from "@/lib/missions";

import { NOW, item, watchedState } from "../helpers/viewing";

/** The order the plan names: MCU by release, X-Men (2000) just before Multiverse of Madness, the X-Men block at Deadpool & Wolverine's 2024 slot. */
const EXPECTED_QUEUE = [
  "iron-man", "incredible-hulk", "iron-man-2", "thor", "captain-america-first-avenger", "avengers", "iron-man-3", "thor-dark-world",
  "winter-soldier", "guardians-1", "age-of-ultron", "ant-man", "civil-war", "doctor-strange", "guardians-2", "spider-man-homecoming",
  "thor-ragnarok", "black-panther", "infinity-war", "ant-man-wasp", "captain-marvel", "endgame", "far-from-home", "wandavision",
  "falcon-winter-soldier", "loki-1", "black-widow", "shang-chi", "hawkeye", "no-way-home",
  "xmen-2000", "multiverse-of-madness",
  "ms-marvel", "love-and-thunder", "wakanda-forever", "quantumania", "guardians-3", "loki-2", "the-marvels",
  "x2", "last-stand", "origins-wolverine", "first-class", "the-wolverine", "days-future-past", "deadpool", "logan", "deadpool-2", "deadpool-wolverine",
  "agatha", "brave-new-world", "thunderbolts", "fantastic-four-first-steps", "brand-new-day", "visionquest",
];

const TWO_HOURS: Budget = { weekdayMinutes: 120, weekendMinutes: 120 };
// 2026-12-01 is a Tuesday; the 5th and 6th are the first weekend.
const TUESDAY = "2026-12-01";
const DEADLINE = DOOMSDAY.releaseDate;

/** Synthetic units of the given lengths in minutes (the title does not matter to the fill). */
function units(...minutes: number[]): PlanUnit[] {
  return minutes.map((length, position) => ({ item: item("iron-man"), episode: position + 1, seconds: length * 60, skipped: false }));
}

const minutesPerDay = (days: { units: PlanUnit[] }[]) => days.map((day) => day.units.map((unit) => unit.seconds / 60));

describe("the watch queue", () => {
  it("is exactly the plan's order, and every prerequisite comes before the titles that need it", () => {
    const order = watchQueueOrder(DOOMSDAY).map((entry) => entry.id);
    expect(order).toEqual(EXPECTED_QUEUE);
    expect(order).toHaveLength(readinessSet(DOOMSDAY).length);
    order.forEach((id, position) => {
      for (const prerequisite of ancestors(id)) {
        if (order.includes(prerequisite)) expect(order.indexOf(prerequisite), `${prerequisite} before ${id}`).toBeLessThan(position);
      }
    });
    expect(order.indexOf("multiverse-of-madness") - order.indexOf("xmen-2000")).toBe(1);
  });

  it("leaves out what is watched, keeps a series' remaining episodes, and puts skipped titles last", () => {
    const state: ViewingState = {
      ...watchedState(["iron-man", ["wandavision", [1, 2, 3]]]),
      skips: [{ contentId: "thor", reason: "triage", skippedAt: NOW.toISOString() }],
    };
    const index = indexOf(state);
    const queue = watchQueue(DOOMSDAY, index);
    expect(queue[0].id).toBe("incredible-hulk");
    expect(queue.at(-1)!.id).toBe("thor");
    expect(queue.some((entry) => entry.id === "iron-man")).toBe(false);

    const planned = queueUnits(DOOMSDAY, index);
    expect(planned.filter((unit) => unit.item.id === "wandavision").map((unit) => unit.episode)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(planned.at(-1)).toMatchObject({ episode: -1, skipped: true });
    expect(planned.at(-1)!.item.id).toBe("thor");
    // The units add up to readiness's time left.
    expect(planned.reduce((sum, unit) => sum + unit.seconds, 0)).toBe(missionStats(DOOMSDAY, index).remainingRuntime);
  });
});

describe("the day fill", () => {
  it("fills a day up to 115% of its budget, and no further", () => {
    expect(minutesPerDay(buildSchedule(units(60, 60), TWO_HOURS, TUESDAY, DEADLINE).days)).toEqual([[60, 60]]);
    // 138 minutes is exactly 115% of 2 hours: still one day.
    expect(minutesPerDay(buildSchedule(units(100, 38), TWO_HOURS, TUESDAY, DEADLINE).days)).toEqual([[100, 38]]);
    expect(minutesPerDay(buildSchedule(units(100, 39), TWO_HOURS, TUESDAY, DEADLINE).days)).toEqual([[100], [39]]);
    const schedule = buildSchedule(units(45, 45, 45, 45), TWO_HOURS, TUESDAY, DEADLINE);
    expect(schedule.days.map((day) => [day.date, day.minutes])).toEqual([["2026-12-01", 135], ["2026-12-02", 45]]);
  });

  it("gives a unit longer than the budget a day to itself", () => {
    // Endgame-length (181 minutes) on a 2-hour budget.
    expect(minutesPerDay(buildSchedule(units(30, 181, 30), TWO_HOURS, TUESDAY, DEADLINE).days)).toEqual([[30], [181], [30]]);
    // Over the budget but within 115%: still alone, before and after.
    expect(minutesPerDay(buildSchedule(units(130, 5), TWO_HOURS, TUESDAY, DEADLINE).days)).toEqual([[130], [5]]);
    expect(minutesPerDay(buildSchedule(units(5, 130), TWO_HOURS, TUESDAY, DEADLINE).days)).toEqual([[5], [130]]);
  });

  it("uses the weekend budget on Saturday and Sunday, and skips days with a budget of 0", () => {
    const budget: Budget = { weekdayMinutes: 60, weekendMinutes: 240 };
    // Friday, then Saturday takes four hours.
    const schedule = buildSchedule(units(60, 60, 60, 60, 60, 60), budget, "2026-12-04", DEADLINE);
    expect(schedule.days.map((day) => [day.date, day.units.length])).toEqual([["2026-12-04", 1], ["2026-12-05", 4], ["2026-12-06", 1]]);

    const weekendsOnly = buildSchedule(units(60, 60), { weekdayMinutes: 0, weekendMinutes: 60 }, TUESDAY, DEADLINE);
    expect(weekendsOnly.days.map((day) => day.date)).toEqual(["2026-12-05", "2026-12-06"]);
  });

  it("gives the finish date and the days to spare against the deadline", () => {
    const early = buildSchedule(units(120, 120, 120), TWO_HOURS, TUESDAY, DEADLINE);
    expect(early).toMatchObject({ finishDate: "2026-12-03", fitsBeforeDeadline: true, spareDays: 14, unplanned: [] });

    // The day before the deadline is the last day that fits.
    const lastDay = buildSchedule(units(120, 120), TWO_HOURS, "2026-12-16", DEADLINE);
    expect(lastDay).toMatchObject({ finishDate: "2026-12-17", fitsBeforeDeadline: true, spareDays: 0 });
    const onTheDay = buildSchedule(units(120, 120, 120), TWO_HOURS, "2026-12-16", DEADLINE);
    expect(onTheDay).toMatchObject({ finishDate: "2026-12-18", fitsBeforeDeadline: false, spareDays: -1 });

    // The whole readiness set at 2 hours a day from 1 December does not fit.
    const all = buildSchedule(queueUnits(DOOMSDAY, indexOf({ rows: [], skips: [] })), TWO_HOURS, TUESDAY, DEADLINE);
    expect(all.fitsBeforeDeadline).toBe(false);
    expect(all.spareDays).toBeLessThan(0);
    expect(all.days.flatMap((day) => day.units)).toHaveLength(103);
  });

  it("with nothing left: no days, no finish, it fits, and every day is spare", () => {
    expect(buildSchedule([], TWO_HOURS, TUESDAY, DEADLINE)).toEqual({ days: [], finishDate: null, fitsBeforeDeadline: true, spareDays: 17, unplanned: [] });
  });

  it("with a budget of 0 every day nothing can be planned", () => {
    const schedule = buildSchedule(units(30), { weekdayMinutes: 0, weekendMinutes: 0 }, TUESDAY, DEADLINE);
    expect(schedule).toMatchObject({ days: [], finishDate: null, fitsBeforeDeadline: false });
    expect(schedule.unplanned).toHaveLength(1);
  });

  it("finishWithoutSkipped is the last day holding a title that is not skipped", () => {
    const planned = [...units(120), { ...units(120)[0], skipped: true }];
    const schedule = buildSchedule(planned, TWO_HOURS, TUESDAY, DEADLINE);
    expect(schedule.finishDate).toBe("2026-12-02");
    expect(finishWithoutSkipped(schedule)).toBe("2026-12-01");
  });

  it("counts the budget until the deadline, weekends included", () => {
    // 1–17 December: 13 weekdays and 4 weekend days.
    expect(budgetMinutesUntil({ weekdayMinutes: 120, weekendMinutes: 240 }, TUESDAY, DEADLINE)).toBe(13 * 120 + 4 * 240);
    expect(budgetMinutesUntil(TWO_HOURS, DEADLINE, DEADLINE)).toBe(0);
  });
});

describe("the recent-pace projection", () => {
  it("finishes after the days the pace needs, counting today", () => {
    expect(projectedFinish(120 * 60, 60, TUESDAY)).toBe("2026-12-02");
    expect(projectedFinish(121 * 60, 60, TUESDAY)).toBe("2026-12-03");
    expect(projectedFinish(0, 0, TUESDAY)).toBe(TUESDAY);
    expect(projectedFinish(60, 0, TUESDAY)).toBeNull();
  });
});

describe("what fits", () => {
  it("offers only units that can be watched now and fit, one per title", () => {
    const state = watchedState(["iron-man", ["defenders-daredevil-1", [1, 2]]]);
    const index = indexOf(state);
    for (const minutes of [30, 60, 120]) {
      const suggestions = whatFits(index, NOW, minutes);
      for (const suggestion of suggestions) {
        expect(suggestion.seconds / 60).toBeLessThanOrEqual(minutes);
        expect(lockReason(suggestion.item, index, NOW)).toBeNull();
      }
      expect(new Set(suggestions.map((suggestion) => suggestion.item.id)).size).toBe(suggestions.length);
    }
    // 2 hours: the MCU's next required film (The Incredible Hulk, 112 minutes), and Daredevil's third episode.
    const twoHours = whatFits(index, NOW, 120);
    expect(twoHours.find((suggestion) => suggestion.source === "mcu")?.item.id).toBe("incredible-hulk");
    expect(twoHours.some((suggestion) => suggestion.item.id === "defenders-daredevil-1" && suggestion.episode === 3)).toBe(true);
  });

  it("prefers required titles that are not skipped", () => {
    const state: ViewingState = { ...watchedState(["iron-man"]), skips: [{ contentId: "incredible-hulk", reason: "manual", skippedAt: NOW.toISOString() }] };
    const index = indexOf(state);
    const mcu = whatFits(index, NOW, 130).find((suggestion) => suggestion.source === "mcu")!;
    expect(isSkipped(mcu.item, index)).toBe(false);
    expect(mcu.item.id).toBe("iron-man-2");
  });
});

describe("the calendar file", () => {
  function unfold(text: string) {
    return text.replace(/\r\n /g, "");
  }

  it("is a valid iCalendar file: one event a day at 20:00 floating time, CRLF lines of at most 75 octets", () => {
    const state = watchedState(["iron-man"]);
    const schedule = buildSchedule(queueUnits(DOOMSDAY, indexOf(state)), TWO_HOURS, TUESDAY, DEADLINE);
    const text = scheduleCalendar(schedule, { mission: DOOMSDAY, now: NOW });

    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const lines = unfold(text).split("\r\n").filter(Boolean);
    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(lines.at(-1)).toBe("END:VCALENDAR");
    expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(schedule.days.length);
    expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(schedule.days.length);

    const first = lines.slice(lines.indexOf("BEGIN:VEVENT"), lines.indexOf("END:VEVENT") + 1);
    expect(first).toContain("DTSTART:20261201T200000");
    const firstDay = schedule.days[0];
    const end = new Date(Date.UTC(2026, 11, 1, 20, Math.round(firstDay.minutes)));
    expect(first).toContain(`DTEND:${end.toISOString().slice(0, 16).replace(/[-:]/g, "")}00`);
    expect(first).toContain("DTSTAMP:20261115T120000Z");
    expect(first.find((line) => line.startsWith("UID:"))).toBe("UID:20261201-doomsday-plan@doomflix");
    // The title lists the day's units, commas escaped.
    expect(first.find((line) => line.startsWith("SUMMARY:"))).toBe(`SUMMARY:${groupUnits(firstDay.units).map((group) => group.label).join("\\, ")}`);
  });

  it("uses the chosen start time, and groups a day's episodes of one series", () => {
    const planned: PlanUnit[] = [1, 2, 3].map((episode) => ({ item: item("wandavision"), episode, seconds: 30 * 60, skipped: false }));
    const schedule = buildSchedule(planned, TWO_HOURS, TUESDAY, DEADLINE);
    const text = unfold(scheduleCalendar(schedule, { mission: DOOMSDAY, now: NOW, startTime: "18:30" }));
    expect(text).toContain("DTSTART:20261201T183000");
    expect(text).toContain("DTEND:20261201T200000");
    expect(text).toContain("SUMMARY:WandaVision E01–E03");
    // A bad time falls back to 20:00.
    expect(unfold(scheduleCalendar(schedule, { mission: DOOMSDAY, now: NOW, startTime: "8pm" }))).toContain("DTSTART:20261201T200000");
  });
});

describe("the stored budget", () => {
  it("reads the stored budget, else the old nightly figure, else 2 hours a day", () => {
    expect(parseBudget(JSON.stringify({ weekdayMinutes: 60, weekendMinutes: 180 }))).toEqual({ weekdayMinutes: 60, weekendMinutes: 180 });
    expect(parseBudget(null, "180")).toEqual({ weekdayMinutes: 180, weekendMinutes: 180 });
    expect(parseBudget("not json", null)).toEqual({ weekdayMinutes: 120, weekendMinutes: 120 });
    expect(parseBudget(JSON.stringify({ weekdayMinutes: -5, weekendMinutes: 60 }))).toEqual({ weekdayMinutes: 120, weekendMinutes: 120 });
    expect(parseBudget(JSON.stringify({ weekdayMinutes: 5000, weekendMinutes: 0 }))).toEqual({ weekdayMinutes: 720, weekendMinutes: 0 });
  });
});
