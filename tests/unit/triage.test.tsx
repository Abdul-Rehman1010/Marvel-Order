// @vitest-environment jsdom
/**
 * Package 3.2: tiers (src/lib/catalogue/tiers.ts) and Essential-path triage (src/lib/triage.ts and
 * the dialog). A skip only unlocks (owner decision, 2026-12-01), so switching leaves readiness and
 * the time left where they were and the Essential path's hours are their own figure.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { TriageDialog } from "@/components/nexus/triage-dialog";
import { CONTENT, MCU_CONTENT } from "@/lib/catalogue";
import { recapOf } from "@/lib/catalogue/extras";
import { ESSENTIAL_IDS, tierOf } from "@/lib/catalogue/tiers";
import { applyAction } from "@/lib/engine/reducer";
import { indexOf, lockReason, type ViewingState } from "@/lib/engine/state";
import { getStats } from "@/lib/engine/stats";
import { DOOMSDAY, missionStats, readinessSet } from "@/lib/missions";
import { backToFullPath, compareTriage, essentialSet, switchToEssentialAction, titlesToSkip, triageSkips } from "@/lib/triage";

import { NOW, apply, item, watchedState } from "../helpers/viewing";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const RECOMMENDED = [
  "incredible-hulk", "iron-man-2", "thor", "iron-man-3", "thor-dark-world", "ant-man", "guardians-2", "spider-man-homecoming",
  "captain-marvel", "hawkeye", "ms-marvel", "love-and-thunder", "guardians-3", "origins-wolverine", "the-wolverine",
];

/** Required MCU titles watched in order until readiness reaches `percent`. */
function stateAt(percent: number): ViewingState {
  const ids: string[] = [];
  for (const entry of MCU_CONTENT.filter((candidate) => candidate.required)) {
    if (missionStats(DOOMSDAY, indexOf(watchedState(ids))).percent >= percent) break;
    ids.push(entry.id);
  }
  return watchedState(ids);
}

describe("tiers", () => {
  it("the owner's list: 40 essential and 15 recommended titles, exactly the readiness set", () => {
    const set = readinessSet(DOOMSDAY);
    expect(ESSENTIAL_IDS.size).toBe(40);
    expect(set.filter((entry) => tierOf(entry) === "essential")).toHaveLength(40);
    expect(set.filter((entry) => tierOf(entry) === "recommended").map((entry) => entry.id).sort()).toEqual([...RECOMMENDED].sort());
    // Every essential id is a readiness title.
    for (const id of ESSENTIAL_IDS) expect(set.some((entry) => entry.id === id), id).toBe(true);
  });

  it("every required title is essential or recommended, everything else optional; recommended still counts and locks", () => {
    for (const entry of CONTENT) {
      expect(tierOf(entry), entry.id).toBe(!entry.required ? "optional" : ESSENTIAL_IDS.has(entry.id) ? "essential" : "recommended");
    }
    // A recommended title is in readiness and locks the titles after it like any required title.
    expect(readinessSet(DOOMSDAY).some((entry) => entry.id === "incredible-hulk")).toBe(true);
    expect(lockReason(item("iron-man-2"), indexOf(watchedState(["iron-man"])), NOW)).toEqual({ kind: "prerequisite", item: item("incredible-hulk") });
  });

  it("each recommended title has a recap for the skip dialog; no essential title needs one", () => {
    for (const id of RECOMMENDED) expect(recapOf(id), id).toBeTruthy();
    for (const id of ESSENTIAL_IDS) expect(recapOf(id), id).toBeUndefined();
  });
});

describe("the triage action", () => {
  it("at 14% readiness: the full path does not fit the default budget; the Essential path is shorter", () => {
    const state = stateAt(14);
    expect(missionStats(DOOMSDAY, indexOf(state)).percent).toBe(14);
    const budgetHours = Math.round((120 * 17) / 60); // 2 hours a night for 17 days
    const { full, essential, wouldSkip } = compareTriage(DOOMSDAY, state, 17, budgetHours);

    expect(full.remainingSeconds).toBe(missionStats(DOOMSDAY, indexOf(state)).remainingRuntime);
    expect(full.fits).toBe(false);
    expect(essential.remainingSeconds).toBe(getStats(essentialSet(DOOMSDAY), indexOf(state)).remainingRuntime);
    expect(essential.remainingSeconds).toBeLessThan(full.remainingSeconds);
    expect(essential.minutesPerDay).toBeCloseTo(essential.remainingSeconds / 60 / 17);
    // Recommended titles already watched are not skipped again.
    expect(wouldSkip.map((entry) => entry.id)).toEqual(RECOMMENDED.filter((id) => !state.rows.some((row) => row.contentId === id)).sort(byReadinessOrder));
  });

  it("switching is one bulk triage skip: the essential titles after them unlock, readiness and time left stay", () => {
    const state = watchedState(["iron-man"]);
    const action = switchToEssentialAction(DOOMSDAY, indexOf(state))!;
    expect(action).toEqual({ type: "bulk", watch: [], skip: RECOMMENDED.slice().sort(byReadinessOrder), skipReason: "triage", backfilled: false });

    const after = apply(state, action).state;
    expect(after.skips.every((skip) => skip.reason === "triage")).toBe(true);
    // Captain America: The First Avenger needed Hulk, Iron Man 2 and Thor: now open.
    expect(lockReason(item("captain-america-first-avenger"), indexOf(after), NOW)).toBeNull();
    const before = missionStats(DOOMSDAY, indexOf(state));
    const stats = missionStats(DOOMSDAY, indexOf(after));
    expect({ percent: stats.percent, remaining: stats.remainingRuntime }).toEqual({ percent: before.percent, remaining: before.remainingRuntime });
    expect(stats.skippedTitles).toBe(15);
    expect(triageSkips(after)).toHaveLength(15);
    // Nothing left to skip: switching again is no action.
    expect(switchToEssentialAction(DOOMSDAY, indexOf(after))).toBeNull();
    expect(titlesToSkip(DOOMSDAY, indexOf(after))).toEqual([]);
  });

  it("back to the full path un-skips what the rule allows and lists the rest", () => {
    const switched = apply(watchedState(["iron-man"]), switchToEssentialAction(DOOMSDAY, indexOf(watchedState(["iron-man"])))!).state;
    // Watch the next essential title: it relies on the Hulk, Iron Man 2 and Thor skips.
    const watched = apply(switched, { type: "watch", contentId: "captain-america-first-avenger", episode: -1 }).state;
    const { unskip, blocked } = backToFullPath(watched);
    expect(blocked.map(({ item: entry }) => entry.id)).toEqual(["incredible-hulk", "iron-man-2", "thor"]);
    expect(blocked[0].blockers[0].id).toBe("captain-america-first-avenger");
    expect(unskip).toHaveLength(12);

    let state = watched;
    for (const entry of unskip) {
      const outcome = applyAction(state, { type: "unskip", contentId: entry.id }, NOW);
      expect(outcome.ok, entry.id).toBe(true);
      if (outcome.ok) state = outcome.state;
    }
    expect(triageSkips(state).map((entry) => entry.id)).toEqual(["incredible-hulk", "iron-man-2", "thor"]);
  });

  it("manual skips are not triage skips and are left alone", () => {
    const state: ViewingState = { rows: [], skips: [{ contentId: "thor", reason: "manual", skippedAt: NOW.toISOString() }] };
    expect(triageSkips(state)).toEqual([]);
    expect(titlesToSkip(DOOMSDAY, indexOf(state)).map((entry) => entry.id)).not.toContain("thor");
  });
});

describe("the dialog", () => {
  function renderDialog(state: ViewingState) {
    const handlers = { onClose: vi.fn(), onSwitch: vi.fn(), onBackToFull: vi.fn(() => ({ unskipped: [item("ant-man")], blocked: [{ item: item("thor"), blockers: [item("avengers")] }] })) };
    render(<TriageDialog mission={DOOMSDAY} state={state} daysLeft={17} availableMinutes={17 * 120} {...handlers} />);
    return handlers;
  }

  it("compares the two paths for the hours the viewer has, and switching asks first with the list", () => {
    const { onSwitch } = renderDialog(stateAt(14));
    const dialog = screen.getByRole("dialog", { name: "Can you make it by December 18, 2026?" });
    expect(within(dialog).getByLabelText(/I have about/)).toHaveProperty("value", "34");
    const full = within(dialog).getByRole("region", { name: "Full path" });
    const essential = within(dialog).getByRole("region", { name: "Essential path" });
    expect(full.textContent).toMatch(/hours short/);
    expect(essential.textContent).toMatch(/Titles left/);

    // More hours: the Essential path fits.
    fireEvent.change(within(dialog).getByLabelText(/I have about/), { target: { value: "120" } });
    expect(within(dialog).getByRole("region", { name: "Essential path" }).textContent).toContain("Fits in 120 hours");

    fireEvent.click(within(dialog).getByRole("button", { name: "Switch to the Essential path" }));
    const list = screen.getByRole("list", { name: "Titles to skip" });
    expect(within(list).getAllByRole("listitem").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /^Skip \d+ titles$/ }));
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });

  it("on the Essential path it offers the way back, and lists what stays skipped", () => {
    const switched = apply(watchedState(["iron-man"]), switchToEssentialAction(DOOMSDAY, indexOf(watchedState(["iron-man"])))!).state;
    const { onBackToFull } = renderDialog(switched);
    expect(screen.getByText(/You are on the Essential path: 15 titles skipped by it/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Switch to the Essential path" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to the full path" }));
    expect(onBackToFull).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Back on the full path" })).toBeTruthy();
    expect(screen.getByText("1 title un-skipped.")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Still skipped" })).getByText("needed by The Avengers")).toBeTruthy();
  });
});

function byReadinessOrder(a: string, b: string) {
  const order = readinessSet(DOOMSDAY).map((entry) => entry.id);
  return order.indexOf(a) - order.indexOf(b);
}
