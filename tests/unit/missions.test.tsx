// @vitest-environment jsdom
/**
 * Package 3.1: the mission model (src/lib/missions.ts), the finale checkpoint Avengers: Doomsday,
 * and what changes when the countdown reaches zero. The clock is always passed in: a fixed `now`
 * before, on and after release day.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { DoomClock, hasArrived } from "@/components/nexus/doom-clock";
import { PosterImage } from "@/components/nexus/poster-image";
import { StatusStrip } from "@/components/nexus/status-strip";
import { UpNextHero } from "@/components/nexus/up-next-hero";
import { lastReleasedRequired, selectableTitles } from "@/lib/client/catch-up";
import { actionToasts } from "@/lib/client/feedback";
import { CONTENT, MCU_CONTENT, XMEN_CONTENT, type ContentItem } from "@/lib/content";
import { formatRuntimeOf } from "@/lib/engine/format";
import { ancestors } from "@/lib/engine/graph";
import { milestonesReached } from "@/lib/engine/milestones";
import { applyAction } from "@/lib/engine/reducer";
import { isReleased } from "@/lib/engine/release";
import { EMPTY_STATE, indexOf, lockReason, type ViewingState } from "@/lib/engine/state";
import { getStats } from "@/lib/engine/stats";
import {
  ACTIVE_MISSION,
  countsTowardReadiness,
  DOOMSDAY,
  isMissionFinale,
  MISSIONS,
  missionCaption,
  missionFinale,
  missionMoment,
  missionStats,
  readinessSet,
} from "@/lib/missions";

import { item, watchedState } from "../helpers/viewing";

beforeAll(() => {
  // jsdom has no matchMedia; the reduced-motion hook asks it.
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const FINALE = item("avengers-doomsday");
/** One millisecond before release, the release moment itself (00:00 UTC), and a day later. */
const BEFORE = new Date("2026-12-17T23:59:59.999Z");
const ON = new Date("2026-12-18T00:00:00.000Z");
const AFTER = new Date("2026-12-19T12:00:00.000Z");

const readyState = (): ViewingState => watchedState(readinessSet(DOOMSDAY).map((entry) => entry.id));

describe("the mission model", () => {
  it("has one mission, Avengers: Doomsday, which the dashboard shows", () => {
    expect(MISSIONS).toEqual([DOOMSDAY]);
    expect(ACTIVE_MISSION).toBe(DOOMSDAY);
    expect(DOOMSDAY).toEqual({
      id: "doomsday",
      title: "Avengers: Doomsday",
      shortTitle: "Doomsday",
      finaleContentId: "avengers-doomsday",
      releaseDate: "2026-12-18",
      universes: ["mcu", "xmen"],
    });
    expect(missionFinale(DOOMSDAY)).toBe(FINALE);
    expect(missionMoment(DOOMSDAY)).toBe(ON.getTime());
    expect(missionCaption(DOOMSDAY)).toBe("AVENGERS: DOOMSDAY · DEC 18 2026");
  });

  it("the finale is an MCU Phase Six film released on the mission date, required, with its runtime TBD", () => {
    expect(FINALE).toMatchObject({ kind: "movie", universe: "mcu", phase: "Phase Six", releaseDate: "2026-12-18", required: true, runtimeSec: 0 });
    expect(MCU_CONTENT.at(-1)).toBe(FINALE);
    expect(formatRuntimeOf(FINALE.runtimeSec)).toBe("TBD");
    expect(isMissionFinale(FINALE)).toBe(true);
    expect(isMissionFinale(item("endgame"))).toBe(false);
  });

  it("the readiness set is every required MCU and X-Men title before the mission date, without the finale", () => {
    const set = readinessSet(DOOMSDAY);
    const expected = [...MCU_CONTENT, ...XMEN_CONTENT].filter((entry) => entry.required && entry.id !== FINALE.id);
    expect(set.map((entry) => entry.id)).toEqual(expected.map((entry) => entry.id));
    expect(set.every((entry) => entry.releaseDate < DOOMSDAY.releaseDate)).toBe(true);
    expect(set.some((entry) => entry.universe === "street")).toBe(false);
    expect(countsTowardReadiness(DOOMSDAY, FINALE)).toBe(false);
    expect(countsTowardReadiness(DOOMSDAY, item("logan"))).toBe(true);
    expect(countsTowardReadiness(DOOMSDAY, item("eternals"))).toBe(false); // optional
  });

  it("readiness numbers are unchanged by the package: 47 movies and 56 episodes", () => {
    // Before 3.1 readiness was getStats over every MCU and X-Men title; the finale is the only title
    // added, so the same call without it is the old number. (50 episodes from Secret Invasion becoming
    // optional until Hawkeye's 6 joined, both on 2026-12-01; 56 is also the plan's number.)
    const stats = missionStats(DOOMSDAY, indexOf(EMPTY_STATE));
    const before = getStats([...MCU_CONTENT, ...XMEN_CONTENT].filter((entry) => entry.id !== FINALE.id), indexOf(EMPTY_STATE));
    expect(stats).toEqual(before);
    expect({ movies: stats.movies + stats.specials, episodes: stats.totalEpisodes, units: stats.totalUnits }).toEqual({ movies: 47, episodes: 56, units: 103 });
  });

  it("the finale needs exactly the readiness set, MCU and X-Men alike", () => {
    expect(new Set(ancestors(FINALE.id))).toEqual(new Set(readinessSet(DOOMSDAY).map((entry) => entry.id)));
  });
});

describe("before, on and after release day", () => {
  it("the finale stays locked by its prerequisites until readiness is complete, whatever the date", () => {
    const almost = watchedState(readinessSet(DOOMSDAY).map((entry) => entry.id).filter((id) => id !== "deadpool-wolverine"));
    for (const now of [BEFORE, ON, AFTER]) {
      expect(lockReason(FINALE, indexOf(almost), now), now.toISOString()).toEqual({ kind: "prerequisite", item: item("deadpool-wolverine") });
    }
  });

  it("a skip clears the finale's lock but not readiness: only watching does (2026-12-01)", () => {
    const ids = readinessSet(DOOMSDAY).map((entry) => entry.id).filter((id) => id !== "hawkeye");
    const state: ViewingState = { ...watchedState(ids), skips: [{ contentId: "hawkeye", reason: "manual", skippedAt: BEFORE.toISOString() }] };
    expect(lockReason(FINALE, indexOf(state), AFTER)).toBeNull();
    const stats = missionStats(DOOMSDAY, indexOf(state));
    expect(stats).toMatchObject({ complete: false, percent: 97, remainingUnits: 6, skippedUnits: 6 }); // 293 of 8,703 minutes left
    expect(stats.remainingRuntime).toBe(item("hawkeye").runtimeSec);
  });

  it("with readiness complete it is unreleased until 00:00 UTC on the mission date, then open", () => {
    const index = indexOf(readyState());
    expect(lockReason(FINALE, index, BEFORE)).toEqual({ kind: "unreleased", date: "2026-12-18" });
    expect(lockReason(FINALE, index, ON)).toBeNull();
    expect(lockReason(FINALE, index, AFTER)).toBeNull();
  });

  it("the server refuses it before release and accepts it on the day; readiness does not move", () => {
    const state = readyState();
    const early = applyAction(state, { type: "watch", contentId: FINALE.id, episode: -1 }, BEFORE);
    expect(early.ok ? "accepted" : early.code).toBe("unreleased");

    const onTime = applyAction(state, { type: "watch", contentId: FINALE.id, episode: -1 }, ON);
    expect(onTime.ok).toBe(true);
    if (!onTime.ok) return;
    const before = missionStats(DOOMSDAY, indexOf(state));
    const after = missionStats(DOOMSDAY, indexOf(onTime.state));
    expect(after).toEqual(before);
    expect(after).toMatchObject({ percent: 100, complete: true });
  });

  it("the catch-up wizard never offers the finale, before or after release", () => {
    for (const now of [BEFORE, AFTER]) {
      expect(selectableTitles("mcu", now).map((entry) => entry.id)).not.toContain(FINALE.id);
      expect(lastReleasedRequired("mcu", now)).toBe("visionquest");
    }
  });
});

describe("milestones and toasts", () => {
  it("Doomsday protocol completes with the readiness set, not with the finale", () => {
    const almost = watchedState(readinessSet(DOOMSDAY).map((entry) => entry.id).filter((id) => id !== "deadpool-wolverine"));
    const ready = readyState();
    expect(milestonesReached(indexOf(almost), indexOf(ready)).map((milestone) => milestone.id)).toContain("doomsday");

    const watched = watchedState([...readinessSet(DOOMSDAY).map((entry) => entry.id), FINALE.id]);
    const reached = milestonesReached(indexOf(ready), indexOf(watched)).map((milestone) => milestone.id);
    expect(reached).not.toContain("doomsday");
    // The finale completes Phase Six and the MCU's required list.
    expect(reached).toEqual(["phase:Phase Six", "universe:mcu"]);
  });

  it("a catch-up reports readiness over the readiness set", () => {
    const ids = readinessSet(DOOMSDAY).map((entry) => entry.id);
    const action = { type: "bulk" as const, watch: ids, skip: [], backfilled: true };
    const outcome = applyAction(EMPTY_STATE, action, BEFORE);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const [toast] = actionToasts(action, indexOf(EMPTY_STATE), indexOf(outcome.state), BEFORE);
    expect(toast.kind === "unlock" ? "" : toast.title).toContain("readiness now 100%");
  });
});

describe("the clock", () => {
  const zero = { days: 0, hours: 0, minutes: 0, seconds: 0 };

  it("counts down with the mission's caption, and reads DOOMSDAY IS HERE at zero", () => {
    render(<DoomClock countdown={{ days: 16, hours: 9, minutes: 5, seconds: 2 }} />);
    expect(screen.getByText("DOOMSDAY ARRIVES", { exact: false })).toBeTruthy();
    expect(screen.getByText("AVENGERS: DOOMSDAY · DEC 18 2026")).toBeTruthy();
    expect(screen.getByText("16 days, 9 hours, 5 minutes, 2 seconds until Avengers: Doomsday")).toBeTruthy();
    expect(screen.queryByText("DOOMSDAY IS HERE")).toBeNull();
    cleanup();

    const { container } = render(<DoomClock countdown={zero} compact />);
    expect(screen.getByText("DOOMSDAY IS HERE")).toBeTruthy();
    expect(screen.getByText("Avengers: Doomsday is here")).toBeTruthy();
    expect(container.querySelector(".doom-clock.arrived")).toBeTruthy();
  });

  it("is not arrived before hydration (no countdown yet) or with any time left", () => {
    expect(hasArrived(null)).toBe(false);
    expect(hasArrived({ ...zero, seconds: 1 })).toBe(false);
    expect(hasArrived(zero)).toBe(true);
  });

  it("the pace chip goes once the countdown reaches zero", () => {
    const stats = missionStats(DOOMSDAY, indexOf(EMPTY_STATE));
    const strip = (days: number) =>
      render(<StatusStrip doomsdayStats={stats} doomsdayComplete={false} daysUntilDoomsday={days} trackStats={stats} universe="mcu" onOpenPlan={() => {}} />);
    strip(17);
    expect(screen.getByRole("button", { name: /\/day/ })).toBeTruthy();
    cleanup();
    strip(0);
    expect(screen.queryByRole("button", { name: /\/day/ })).toBeNull();
  });
});

describe("the billboard", () => {
  function hero(next: ContentItem | undefined, state: ViewingState, now: Date, options: { universe?: "mcu" | "xmen"; finaleWatched?: boolean } = {}) {
    const onMark = vi.fn();
    const onOpenItem = vi.fn();
    const index = indexOf(state);
    render(
      <UpNextHero
        universe={options.universe ?? "mcu"}
        items={options.universe === "xmen" ? XMEN_CONTENT : MCU_CONTENT}
        next={next}
        viewing={index}
        now={now.getTime()}
        doomsdayComplete={missionStats(DOOMSDAY, index).complete}
        finaleWatched={options.finaleWatched ?? false}
        nextByUniverse={{}}
        inProgressSeries={[]}
        watchUrl={undefined}
        saving={false}
        clock={<span>clock</span>}
        onMark={onMark}
        onOpen={vi.fn()}
        onOpenItem={onOpenItem}
      />,
    );
    return { onMark, onOpenItem };
  }

  it("before release: the finale, with its release date and nothing to mark", () => {
    hero(FINALE, readyState(), BEFORE);
    expect(screen.getByRole("heading", { name: "Avengers: Doomsday" })).toBeTruthy();
    expect(screen.getByText("THE FINALE", { exact: false })).toBeTruthy();
    expect(screen.getByText(/Releases Dec 18, 2026/)).toBeTruthy();
    expect(screen.getByText("TBD")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /watched/ })).toBeNull();
  });

  it("on and after release, with readiness complete: Mark Avengers: Doomsday watched", () => {
    for (const now of [ON, AFTER]) {
      const { onMark } = hero(FINALE, readyState(), now, { universe: "xmen" });
      const button = screen.getByRole("button", { name: "Mark Avengers: Doomsday watched" });
      expect(button.textContent).toContain("Mark Avengers: Doomsday watched");
      fireEvent.click(button);
      expect(onMark).toHaveBeenCalledWith(FINALE, -1);
      cleanup();
    }
  });

  it("with readiness incomplete it sends the viewer to the missing title instead", () => {
    const almost = watchedState(readinessSet(DOOMSDAY).map((entry) => entry.id).filter((id) => id !== "deadpool-wolverine"));
    const { onOpenItem } = hero(FINALE, almost, AFTER);
    fireEvent.click(screen.getByRole("button", { name: /Go to Deadpool & Wolverine/ }));
    expect(onOpenItem).toHaveBeenCalledWith(item("deadpool-wolverine"));
    expect(screen.queryByRole("button", { name: "Mark Avengers: Doomsday watched" })).toBeNull();
  });

  it("once the finale is watched the road reads complete", () => {
    hero(undefined, watchedState([...readinessSet(DOOMSDAY).map((entry) => entry.id), FINALE.id]), AFTER, { finaleWatched: true });
    expect(screen.getByRole("heading", { name: "Avengers: Doomsday watched" })).toBeTruthy();
  });
});

describe("placeholder art", () => {
  it("draws the finale as a generated placeholder with its title, and real art as an image", () => {
    const { container } = render(
      <div>
        <PosterImage item={FINALE} sizes="96px" alt="Avengers: Doomsday poster" />
        <PosterImage item={item("iron-man")} sizes="96px" alt="Iron Man poster" />
      </div>,
    );
    const placeholder = container.querySelector('[data-placeholder="avengers-doomsday"]')!;
    expect(placeholder.textContent).toContain("Avengers: Doomsday");
    expect(screen.getByRole("img", { name: "Avengers: Doomsday poster" })).toBe(placeholder);
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Iron Man poster" }).tagName).toBe("IMG");
  });

  it("every other title has art; only the finale is drawn as a placeholder", () => {
    const drawn = CONTENT.filter((entry) => {
      const { container } = render(<PosterImage item={entry} sizes="10px" />);
      const isPlaceholder = container.querySelector("[data-placeholder]") !== null;
      cleanup();
      return isPlaceholder;
    });
    expect(drawn.map((entry) => entry.id)).toEqual(["avengers-doomsday"]);
    expect(isReleased(FINALE, BEFORE)).toBe(false);
  });
});
