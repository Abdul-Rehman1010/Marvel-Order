// @vitest-environment jsdom
/**
 * Package 3.3: the Plan panel (src/components/nexus/plan-panel.tsx) on its own, and the
 * billboard chip that follows the watch queue. Downloading the calendar file in the real app is
 * covered by tests/e2e/plan.spec.ts.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { PlanPanel } from "@/components/nexus/plan-panel";
import { UpNextHero } from "@/components/nexus/up-next-hero";
import { PLAN_BUDGET_KEY } from "@/lib/client/prefs";
import { MCU_CONTENT, XMEN_CONTENT } from "@/lib/content";
import { indexOf, type ViewingState } from "@/lib/engine/state";
import { watchQueue } from "@/lib/engine/schedule";
import { DOOMSDAY } from "@/lib/missions";

import { item, watchedState } from "../helpers/viewing";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

const NOW = Date.parse("2026-12-01T12:00:00Z");
const TODAY = "2026-12-01";

function renderPlan(state: ViewingState, options: { today?: string; onOpenTriage?: () => void; onEssentialPath?: boolean } = {}) {
  const handlers = { onClose: vi.fn(), onOpenItem: vi.fn() };
  render(
    <PlanPanel
      mission={DOOMSDAY}
      state={state}
      index={indexOf(state)}
      now={NOW}
      today={options.today ?? TODAY}
      onOpenTriage={options.onOpenTriage}
      onEssentialPath={options.onEssentialPath ?? false}
      {...handlers}
    />,
  );
  return handlers;
}

describe("the Plan", () => {
  it("lists tonight first, says when you finish against the date, and opens a title", () => {
    const { onOpenItem } = renderPlan(watchedState(["iron-man"]));
    const dialog = screen.getByRole("dialog", { name: "Your plan for Doomsday" });
    const days = within(dialog).getByRole("list", { name: "Schedule" });
    const first = within(days).getAllByRole("listitem")[0];
    expect(first.textContent).toMatch(/^Tonight/);
    expect(first.textContent).toContain("The Incredible Hulk");
    // 2 hours a day from 1 December does not cover the readiness set.
    expect(within(dialog).getByRole("status").textContent).toMatch(/too late for Doomsday/);
    fireEvent.click(within(first).getByRole("button", { name: "The Incredible Hulk" }));
    expect(onOpenItem).toHaveBeenCalledWith(item("incredible-hulk"));
  });

  it("stores the budget on this device; more hours move the finish earlier", () => {
    renderPlan(watchedState(MCU_CONTENT.filter((entry) => entry.required).slice(0, 40).map((entry) => entry.id)));
    const finish = () => screen.getByRole("status").textContent ?? "";
    const before = finish();
    const weeknights = screen.getByRole("group", { name: "Weeknights (Mon–Fri)" });
    act(() => fireEvent.click(within(weeknights).getByRole("button", { name: "3h" })));
    expect(JSON.parse(window.localStorage.getItem(PLAN_BUDGET_KEY)!)).toEqual({ weekdayMinutes: 180, weekendMinutes: 120 });
    expect(finish()).not.toBe(before);

    // Custom minutes.
    const weekends = screen.getByRole("group", { name: "Weekends (Sat and Sun)" });
    fireEvent.click(within(weekends).getByRole("button", { name: "Custom" }));
    act(() => fireEvent.change(within(weekends).getByRole("spinbutton"), { target: { value: "300" } }));
    expect(JSON.parse(window.localStorage.getItem(PLAN_BUDGET_KEY)!)).toEqual({ weekdayMinutes: 180, weekendMinutes: 300 });
  });

  it("the Custom minutes box can be cleared and retyped without a stuck 0", () => {
    renderPlan(watchedState(["iron-man"]));
    const weeknights = screen.getByRole("group", { name: "Weeknights (Mon–Fri)" });
    fireEvent.click(within(weeknights).getByRole("button", { name: "Custom" }));
    const box = within(weeknights).getByRole("spinbutton") as HTMLInputElement;
    expect(box.value).toBe("120");
    // Cleared: the box is empty and the saved budget is unchanged.
    act(() => fireEvent.change(box, { target: { value: "" } }));
    expect(box.value).toBe("");
    expect(window.localStorage.getItem(PLAN_BUDGET_KEY)).toBeNull();
    act(() => fireEvent.change(box, { target: { value: "45" } }));
    expect(box.value).toBe("45");
    expect(JSON.parse(window.localStorage.getItem(PLAN_BUDGET_KEY)!)).toMatchObject({ weekdayMinutes: 45 });
    // Left empty, the box shows the saved number again.
    act(() => fireEvent.change(box, { target: { value: "" } }));
    fireEvent.blur(box);
    expect(box.value).toBe("45");
  });

  it("offers what fits in the minutes chosen, and the Essential path", () => {
    const onOpenTriage = vi.fn();
    renderPlan(watchedState(["iron-man"]), { onOpenTriage });
    const fits = () => screen.queryByRole("list", { name: "Fits now" });
    // 60 minutes: nothing next is that short on the MCU tab (The Incredible Hulk is 112 minutes).
    expect(fits()?.textContent ?? "").not.toContain("The Incredible Hulk");
    fireEvent.click(within(screen.getByRole("group", { name: "Minutes free" })).getByRole("button", { name: "120m" }));
    expect(screen.getByRole("heading", { name: "What fits in 120 minutes" })).toBeTruthy();
    expect(fits()!.textContent).toContain("The Incredible Hulk");

    fireEvent.click(screen.getByRole("button", { name: "Compare the Essential path" }));
    expect(onOpenTriage).toHaveBeenCalledTimes(1);
  });

  it("with everything watched there is nothing to plan or download", () => {
    const all = watchQueue(DOOMSDAY, indexOf({ rows: [], skips: [] })).map((entry) => entry.id);
    renderPlan(watchedState(all));
    expect(screen.getByRole("status").textContent).toBe("Every Doomsday title is watched. Nothing left to plan.");
    expect(screen.queryByRole("list", { name: "Schedule" })).toBeNull();
    expect(screen.getByRole("button", { name: "Add to calendar" })).toHaveProperty("disabled", true);
  });

  it("downloads the plan as a calendar file", () => {
    const createObjectURL = vi.fn((blob: Blob) => (void blob, "blob:plan"));
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderPlan(watchedState(["iron-man"]));
    fireEvent.click(screen.getByRole("button", { name: "Add to calendar" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(createObjectURL.mock.calls[0][0].type).toBe("text/calendar;charset=utf-8");
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });
});

describe("the billboard chips follow the watch queue", () => {
  it("on the X-Men tab with nothing watched, the MCU chip comes first as next in your plan", () => {
    const empty = indexOf({ rows: [], skips: [] });
    render(
      <UpNextHero
        universe="xmen"
        items={XMEN_CONTENT}
        next={item("xmen-2000")}
        viewing={empty}
        now={NOW}
        doomsdayComplete={false}
        finaleWatched={false}
        nextByUniverse={{ mcu: item("iron-man"), xmen: item("xmen-2000"), street: item("defenders-daredevil-1") }}
        inProgressSeries={[]}
        queueHead={watchQueue(DOOMSDAY, empty)[0]}
        watchUrl={undefined}
        saving={false}
        clock={null}
        onMark={vi.fn()}
        onOpen={vi.fn()}
        onOpenItem={vi.fn()}
      />,
    );
    const chips = within(screen.getByRole("list", { name: "Across the multiverse" })).getAllByRole("listitem");
    expect(chips[0].textContent).toContain("MCU · next in your plan");
    expect(chips[0].textContent).toContain("Iron Man");
    expect(chips[1].textContent).toContain("Street-Level · next");
    expect(chips[1].textContent).not.toContain("in your plan");
  });
});
