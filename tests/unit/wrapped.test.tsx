// @vitest-environment jsdom
/**
 * Package 3.5: Doomsday Wrapped (src/lib/engine/wrapped.ts and the view), and the billboard's
 * Wrapped button. The share card route is tested in tests/api/share-card.test.ts.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { UpNextHero } from "@/components/nexus/up-next-hero";
import { shareCardUrl, WrappedView } from "@/components/nexus/wrapped-view";
import { MCU_CONTENT } from "@/lib/content";
import { indexOf, unitEpisodes, type ProgressRow, type ViewingState } from "@/lib/engine/state";
import { safeTimeZone, wrapped } from "@/lib/engine/wrapped";
import { DOOMSDAY, readinessSet } from "@/lib/missions";

import { item } from "../helpers/viewing";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const NOW = Date.parse("2026-12-05T12:00:00Z");
const row = (contentId: string, watchedAt: string, backfilled = false, episode = -1): ProgressRow => ({ contentId, episode, watchedAt, backfilled });
const all = (id: string, watchedAt: string, backfilled = false) => unitEpisodes(item(id)).map((episode) => row(id, watchedAt, backfilled, episode));

/** Catch-up for Phase One on the 1st, then three days of real watching, the 3rd the biggest. */
const HISTORY: ViewingState = {
  rows: [
    ...MCU_CONTENT.filter((entry) => entry.required && entry.phase === "Phase One").flatMap((entry) => all(entry.id, "2026-12-01T10:00:00Z", true)),
    row("iron-man-3", "2026-12-02T20:00:00Z"),
    row("thor-dark-world", "2026-12-03T19:00:00Z"),
    ...all("wandavision", "2026-12-03T21:00:00Z").slice(0, 4),
    row("winter-soldier", "2026-12-04T20:00:00Z"),
  ],
  skips: [{ contentId: "guardians-1", reason: "manual", skippedAt: "2026-12-04T21:00:00Z" }],
};

describe("the Wrapped numbers", () => {
  it("first and latest watch, days active, streak and biggest day leave catch-up out; totals keep it", () => {
    const data = wrapped(DOOMSDAY, HISTORY, NOW, "UTC");
    expect(data.firstWatch).toMatchObject({ date: "2026-12-02", episode: -1 });
    expect(data.firstWatch!.item.id).toBe("iron-man-3");
    expect(data.latestWatch!.item.id).toBe("winter-soldier");
    expect(data.daysActive).toBe(3);
    expect(data.longestStreak).toBe(3);
    const wanda = item("wandavision").episodes!.slice(0, 4).reduce((sum, episode) => sum + episode.runtimeSec, 0);
    expect(data.biggestDay).toEqual({ date: "2026-12-03", seconds: item("thor-dark-world").runtimeSec + wanda });
    // Phase One (6 titles, by catch-up) and three films are fully watched; four episodes.
    expect(data.totals.titles).toBe(9);
    expect(data.totals.episodes).toBe(4);
    expect(data.skipped).toBe(1);
    expect(data.earned.map((entry) => entry.title)).toEqual(["Space Stone", "3-day streak"]);
    expect(data.finaleWatched).toBe(false);
    expect(data.readinessComplete).toBe(false);
  });

  it("with nothing watched there is no first watch, no biggest day, nothing earned", () => {
    const data = wrapped(DOOMSDAY, { rows: [], skips: [] }, NOW, "UTC");
    expect({ first: data.firstWatch, latest: data.latestWatch, biggest: data.biggestDay, earned: data.earned, days: data.daysActive }).toEqual({ first: null, latest: null, biggest: null, earned: [], days: 0 });
  });

  it("knows when the finale is watched", () => {
    const ids = [...readinessSet(DOOMSDAY).map((entry) => entry.id), "avengers-doomsday"];
    const state: ViewingState = { rows: ids.flatMap((id) => all(id, "2026-12-18T20:00:00Z")), skips: [] };
    const data = wrapped(DOOMSDAY, state, Date.parse("2026-12-18T22:00:00Z"), "UTC");
    expect(data.finaleWatched).toBe(true);
    expect(data.readinessComplete).toBe(true);
    expect(data.readinessPercent).toBe(100);
  });

  it("accepts only time zones the runtime knows", () => {
    expect(safeTimeZone("Asia/Karachi")).toBe("Asia/Karachi");
    expect(safeTimeZone("Not/AZone")).toBe("UTC");
    expect(safeTimeZone(null)).toBe("UTC");
  });
});

describe("the Wrapped view", () => {
  it("shows the numbers and the card, with the username only when asked", () => {
    render(<WrappedView mission={DOOMSDAY} state={HISTORY} now={NOW} timeZone="UTC" onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Your road to Avengers: Doomsday" });
    expect(within(dialog).getByText("First watch").parentElement!.textContent).toContain("Iron Man 3");
    expect(within(dialog).getByText("Biggest day").parentElement!.textContent).toContain("December 3, 2026");
    expect(within(within(dialog).getByRole("list", { name: "Achievements earned" })).getAllByRole("listitem")).toHaveLength(2);

    const card = within(dialog).getByRole("img", { name: /^Share card:/ }) as HTMLImageElement;
    expect(card.getAttribute("src")).toBe("/api/share-card?variant=wrapped&tz=UTC");
    fireEvent.click(within(dialog).getByLabelText("Show my username"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Progress" }));
    expect(card.getAttribute("src")).toBe("/api/share-card?variant=progress&tz=UTC&name=1");
  });

  it("builds the card address", () => {
    expect(shareCardUrl("wrapped", "Asia/Karachi", false)).toBe("/api/share-card?variant=wrapped&tz=Asia%2FKarachi");
  });
});

describe("the billboard offers Wrapped", () => {
  it("only when given the way to open it", () => {
    const props = {
      universe: "mcu" as const,
      items: MCU_CONTENT,
      next: item("avengers-doomsday"),
      viewing: indexOf({ rows: [], skips: [] }),
      now: Date.parse("2026-12-18T12:00:00Z"),
      doomsdayComplete: true,
      finaleWatched: false,
      nextByUniverse: {},
      inProgressSeries: [],
      watchUrl: undefined,
      saving: false,
      clock: null,
      onMark: vi.fn(),
      onOpen: vi.fn(),
      onOpenItem: vi.fn(),
    };
    const { rerender } = render(<UpNextHero {...props} />);
    expect(screen.queryByRole("button", { name: /Doomsday Wrapped/ })).toBeNull();
    const onOpenWrapped = vi.fn();
    rerender(<UpNextHero {...props} onOpenWrapped={onOpenWrapped} />);
    fireEvent.click(screen.getByRole("button", { name: /Doomsday Wrapped/ }));
    expect(onOpenWrapped).toHaveBeenCalledTimes(1);
  });
});
