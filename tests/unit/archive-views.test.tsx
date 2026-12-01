// @vitest-environment jsdom
/**
 * Package 2.7: the archive's cards, compact rows and poster tiles, the phase groups and their
 * collapse rule, the per-device preferences, and the toolbar. Rendered on their own; the whole
 * archive runs in the browser in tests/e2e/archive-views.spec.ts.
 */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ArchiveList, isPhaseCollapsed, phaseGroups, satisfiedPhases } from "@/components/nexus/archive-list";
import { activeFilterCount, ArchiveToolbar, type ArchiveFilters } from "@/components/nexus/archive-toolbar";
import { cardStateOf, removableUnit, watchedDates } from "@/components/nexus/card-state";
import { TimelineCard, TimelinePoster, TimelineRow, type ArchiveItemProps } from "@/components/nexus/timeline-card";
import { COLLAPSED_KEY, parseCollapsed, parseViewMode, useCollapsedPhases, useViewMode, VIEW_MODE_KEY } from "@/lib/client/prefs";
import { CONTENT, MCU_CONTENT, type ContentItem } from "@/lib/content";
import { EMPTY_STATE, indexOf, type ViewingState } from "@/lib/engine/state";

import { apply, item, NOW, rowsFor, watchedState } from "../helpers/viewing";

afterEach(cleanup);

// jsdom has no matchMedia; the card's poster tilt asks it whether the pointer is fine (it is not here).
beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

/** A midday timestamp, so the date reads the same in every time zone the tests may run in. */
const MARCH_10 = "2026-03-10T12:00:00.000Z";

function props(id: string, state: ViewingState = EMPTY_STATE, extra: Partial<ArchiveItemProps> = {}): ArchiveItemProps {
  const target = item(id);
  const viewing = indexOf(state);
  return {
    item: target,
    index: MCU_CONTENT.indexOf(target),
    viewing,
    now: NOW.getTime(),
    outOfOrder: false,
    saving: false,
    watchedOn: watchedDates(state.rows).get(id),
    onOpen: vi.fn(),
    onOpenPrerequisite: vi.fn(),
    onToggle: vi.fn(),
    onSkip: vi.fn(),
    onUnskip: vi.fn(),
    ...extra,
  };
}

/** Opens the card's "⋯" menu and returns its item names. */
function openMenu(title: string) {
  fireEvent.click(screen.getByRole("button", { name: `More actions for ${title}` }));
  return screen.getAllByRole("menuitem").map((entry) => entry.querySelector("span")?.textContent);
}

const daredevil = "defenders-daredevil-1";
const skipped = (state: ViewingState, id: string) => apply(state, { type: "skip", contentId: id }).state;

describe("the state row of a card (2.7)", () => {
  it("an open film: Mark watched, and the menu offers a skip", () => {
    const p = props("iron-man");
    render(<TimelineCard {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Mark watched" }));
    expect(p.onToggle).toHaveBeenCalledWith(p.item, -1, true);
    expect(openMenu("Iron Man")).toEqual(["Skip this title"]);
  });

  it("a started series: progress, Mark E05 watched and Open; its watched status can be removed from the menu", () => {
    const p = props(daredevil, watchedState([[daredevil, [1, 2, 3, 4]]]));
    render(<TimelineCard {...p} />);
    expect(screen.getByText("4 of 13 episodes watched")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark E05 watched" }));
    expect(p.onToggle).toHaveBeenCalledWith(p.item, 5, true);
    fireEvent.click(screen.getByRole("button", { name: "Open Daredevil — Season 1: 4 of 13 episodes watched" }));
    expect(p.onOpen).toHaveBeenCalled();
    expect(openMenu("Daredevil — Season 1")).toEqual(["Skip this title", "Remove watched status"]);
    // Removing un-watches the first episode, which takes the later ones with it (after the usual question).
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove watched status" }));
    expect(p.onToggle).toHaveBeenLastCalledWith(p.item, 1, false);
  });

  it("watched: 'Watched · {date}', a dimmed card, and only 'Remove watched status' in the menu", () => {
    const state = { rows: rowsFor("iron-man", undefined, MARCH_10), skips: [] };
    const p = props("iron-man", state);
    const { container } = render(<TimelineCard {...p} />);
    expect(container.querySelector(".card-state.watched")?.textContent).toBe("Watched · Mar 10, 2026");
    expect(container.querySelector("article")?.className).toContain("is-watched");
    expect(screen.queryByRole("button", { name: "Mark watched" })).toBeNull();
    expect(openMenu("Iron Man")).toEqual(["Remove watched status"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove watched status" }));
    expect(p.onToggle).toHaveBeenCalledWith(p.item, -1, false);
  });

  it("a title added by a catch-up has no real date: 'Watched earlier'", () => {
    const state = { rows: rowsFor("iron-man", undefined, MARCH_10, true), skips: [] };
    const { container } = render(<TimelineCard {...props("iron-man", state)} />);
    expect(container.querySelector(".card-state.watched")?.textContent).toBe("Watched earlier");
  });

  it("watched out of order (a film): labelled, and removable", () => {
    const state = watchedState(["incredible-hulk"]);
    const { container } = render(<TimelineCard {...props("incredible-hulk", state, { outOfOrder: true })} />);
    expect(container.querySelector(".card-state")?.textContent).toMatch(/^Watched out of order/);
    expect(openMenu("The Incredible Hulk")).toEqual(["Remove watched status"]);
  });

  it("locked: 'Needs {prerequisite}' opens that title", () => {
    const p = props("iron-man-2", watchedState(["iron-man"]));
    render(<TimelineCard {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Needs The Incredible Hulk" }));
    expect(p.onOpenPrerequisite).toHaveBeenCalledWith(item("incredible-hulk"));
    expect(screen.queryByRole("button", { name: "Mark watched" })).toBeNull();
  });

  it("a locked series watched out of order: flagged, still pointing at its prerequisite, and removable", () => {
    const p = props("defenders-daredevil-2", watchedState([["defenders-daredevil-2", [1]]]), { outOfOrder: true });
    const { container } = render(<TimelineCard {...p} />);
    expect(container.querySelector(".card-state.locked")?.textContent).toContain("Watched out of order");
    expect(screen.getByRole("button", { name: "Needs Daredevil — Season 1" })).toBeTruthy();
    expect(openMenu("Daredevil — Season 2")).toEqual(["Skip this title", "Remove watched status"]);
  });

  it("scheduled: 'Releases {date}'", () => {
    const before = CONTENT.filter((entry) => entry.universe !== "street" && entry.releaseDate < "2026-10-14" && !entry.dataPending).map((entry) => entry.id);
    const p = props("visionquest", watchedState(before), { now: Date.parse("2026-10-01T12:00:00Z") });
    const { container } = render(<TimelineCard {...p} />);
    expect(container.querySelector(".card-state.scheduled")?.textContent).toBe("Releases Oct 14, 2026");
  });

  it("skipped: 'Skipped' and Watch anyway; Un-skip is in the menu", () => {
    const p = props("incredible-hulk", skipped(watchedState(["iron-man"]), "incredible-hulk"));
    render(<TimelineCard {...p} />);
    expect(screen.getByText("Skipped")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Watch anyway" }));
    expect(p.onToggle).toHaveBeenCalledWith(p.item, -1, true);
    expect(openMenu("The Incredible Hulk")).toEqual(["Un-skip"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Un-skip" }));
    expect(p.onUnskip).toHaveBeenCalledWith(p.item);
  });

  it("skipped with a watched title relying on it: Un-skip is disabled and says why", () => {
    const state = { ...skipped(watchedState(["iron-man"]), "incredible-hulk") };
    const p = props("incredible-hulk", { rows: [...state.rows, ...rowsFor("iron-man-2")], skips: state.skips });
    render(<TimelineCard {...p} />);
    openMenu("The Incredible Hulk");
    const unskip = screen.getByRole("menuitem", { name: "Un-skip" });
    expect(unskip.getAttribute("aria-disabled")).toBe("true");
    expect(unskip.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("Can't un-skip: you watched Iron Man 2, which needs it. Mark it watched instead.")).toBeTruthy();
    fireEvent.click(unskip);
    expect(p.onUnskip).not.toHaveBeenCalled();
  });

  it("a skipped film that is still locked cannot be watched anyway yet", () => {
    render(<TimelineCard {...props("incredible-hulk", skipped(EMPTY_STATE, "incredible-hulk"))} />);
    expect((screen.getByRole("button", { name: "Watch anyway" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("the saving dot sits on the state row while a change is on its way", () => {
    const { container } = render(<TimelineCard {...props("iron-man", EMPTY_STATE, { saving: true })} />);
    expect(container.querySelector(".card-state")?.getAttribute("data-saving")).toBe("true");
  });

  it("an optional title says so in its badge; a required one in its own, Essential or Required (3.2)", () => {
    render(<TimelineCard {...props("moon-knight")} />);
    expect(screen.getByText("Optional")).toBeTruthy();
    expect(screen.getByText("Dev pick")).toBeTruthy();
    cleanup();
    render(<TimelineCard {...props("iron-man")} />);
    expect(screen.getByText("Essential")).toBeTruthy();
    cleanup();
    // A recommended title is still required; only the Essential path may skip it.
    render(<TimelineCard {...props("incredible-hulk")} />);
    expect(screen.getByText("Required").getAttribute("title")).toContain("recommended");
  });
});

describe("compact rows and poster tiles use the same state", () => {
  it("a compact row: status for screen readers, a short label with the full name, no Open button", () => {
    const p = props(daredevil, watchedState([[daredevil, [1, 2, 3, 4]]]));
    render(<TimelineRow {...p} />);
    expect(screen.getAllByText("4 of 13 episodes watched").length).toBeGreaterThan(0);
    const mark = screen.getByRole("button", { name: "Mark E05 watched" });
    expect(mark.textContent).toBe("Mark E05");
    expect(screen.queryByRole("button", { name: /^Open Daredevil — Season 1:/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open Daredevil — Season 1 details" }));
    expect(p.onOpen).toHaveBeenCalled();
  });

  it("a poster tile opens the drawer, and its name carries the state", () => {
    const p = props("iron-man", watchedState(["iron-man"]));
    render(<TimelinePoster {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Open Iron Man details (Watched)" }));
    expect(p.onOpen).toHaveBeenCalled();
  });

  it("all three keep the id the page scrolls to", () => {
    for (const Item of [TimelineCard, TimelineRow, TimelinePoster]) {
      const { container } = render(<Item {...props("thor")} />);
      expect(container.querySelector("#timeline-item-thor")).toBeTruthy();
      cleanup();
    }
  });
});

describe("card state helpers", () => {
  it("precedence: watched, then skipped, then locked, then scheduled, then open", () => {
    const now = NOW.getTime();
    expect(cardStateOf(item("iron-man"), indexOf(watchedState(["iron-man"])), now, false).kind).toBe("watched");
    expect(cardStateOf(item("iron-man-2"), indexOf(skipped(EMPTY_STATE, "iron-man-2")), now, false).kind).toBe("skipped");
    expect(cardStateOf(item("iron-man-2"), indexOf(EMPTY_STATE), now, false).kind).toBe("locked");
    expect(cardStateOf(item("iron-man"), indexOf(EMPTY_STATE), now, false).kind).toBe("available");
    expect(cardStateOf(item(daredevil), indexOf(EMPTY_STATE), now, false)).toEqual({ kind: "series", next: 1, pending: false });
  });

  it("removableUnit: the film, or the first watched episode; nothing when nothing is watched", () => {
    expect(removableUnit(item("iron-man"), indexOf(watchedState(["iron-man"])))).toBe(-1);
    expect(removableUnit(item(daredevil), indexOf(watchedState([[daredevil, [3, 4]]])))).toBe(3);
    expect(removableUnit(item("iron-man"), indexOf(EMPTY_STATE))).toBeUndefined();
  });

  it("watchedDates: the latest row not added by a catch-up; catch-up-only titles are marked", () => {
    const dates = watchedDates([
      ...rowsFor(daredevil, [1], "2026-03-01T12:00:00.000Z"),
      ...rowsFor(daredevil, [2], "2026-03-05T12:00:00.000Z"),
      ...rowsFor(daredevil, [3], "2026-04-01T12:00:00.000Z", true),
      ...rowsFor("iron-man", undefined, MARCH_10, true),
    ]);
    expect(dates.get(daredevil)).toEqual({ at: "2026-03-05T12:00:00.000Z", caughtUp: false });
    expect(dates.get("iron-man")).toEqual({ at: MARCH_10, caughtUp: true });
  });
});

const PHASE_ONE = MCU_CONTENT.filter((entry) => entry.phase === "Phase One").map((entry) => entry.id);

describe("phase groups and collapsing (2.7)", () => {
  const viewing = indexOf(watchedState(PHASE_ONE));

  it("groups titles under their phase, counting watched or skipped titles over the whole phase", () => {
    const groups = phaseGroups("mcu", MCU_CONTENT, MCU_CONTENT, viewing);
    expect(groups.map((group) => [group.phase, `${group.satisfied}/${group.total}`])).toEqual([
      ["Phase One", "6/6"],
      ["Phase Two", "0/6"],
      ["Phase Three", "0/11"],
      ["Phase Four", "0/18"], // 17 until Hawkeye moved into the MCU (2026-12-01)
      ["Phase Five", "0/13"],
      ["Phase Six", "0/8"], // 7 until the finale, Avengers: Doomsday, joined in 3.1
    ]);
    // A filter shows fewer titles, but the phase's count stays the same.
    const films = MCU_CONTENT.filter((entry) => entry.kind === "movie");
    const filtered = phaseGroups("mcu", MCU_CONTENT, films, viewing);
    expect(filtered[0].items.length).toBe(6);
    expect(filtered.find((group) => group.phase === "Phase Four")).toMatchObject({ satisfied: 0, total: 18 });
  });

  it("a phase starts collapsed when every title in it is watched or skipped", () => {
    expect([...satisfiedPhases("mcu", MCU_CONTENT, viewing)]).toEqual(["mcu:Phase One"]);
    // A skip counts as cleared too.
    const withSkip = skipped(watchedState(PHASE_ONE.filter((id) => id !== "thor")), "thor");
    expect([...satisfiedPhases("mcu", MCU_CONTENT, indexOf(withSkip))]).toEqual(["mcu:Phase One"]);
    expect([...satisfiedPhases("mcu", MCU_CONTENT, indexOf(EMPTY_STATE))]).toEqual([]);
  });

  it("a stored choice wins over the default, both ways", () => {
    const start = new Set(["mcu:Phase One"]);
    expect(isPhaseCollapsed("mcu:Phase One", {}, start)).toBe(true);
    expect(isPhaseCollapsed("mcu:Phase One", { "mcu:Phase One": false }, start)).toBe(false);
    expect(isPhaseCollapsed("mcu:Phase Two", { "mcu:Phase Two": true }, start)).toBe(true);
    expect(isPhaseCollapsed("mcu:Phase Two", {}, start)).toBe(false);
  });

  function renderList(options: { filtering?: boolean; shown?: ContentItem[]; collapsed?: Record<string, boolean> } = {}) {
    const onCollapse = vi.fn();
    render(
      <ArchiveList
        universe="mcu"
        items={MCU_CONTENT}
        shown={options.shown ?? MCU_CONTENT}
        filtering={options.filtering ?? false}
        mode="compact"
        viewing={viewing}
        collapsed={options.collapsed ?? {}}
        startCollapsed={satisfiedPhases("mcu", MCU_CONTENT, viewing)}
        onCollapse={onCollapse}
        onResetFilters={vi.fn()}
        itemProps={(entry) => props(entry.id, watchedState(PHASE_ONE))}
      />,
    );
    return onCollapse;
  }

  it("a collapsed phase shows only its heading, a button that opens it", () => {
    const onCollapse = renderList();
    const heading = screen.getByRole("button", { name: /Phase One/ });
    expect(heading.textContent).toBe("Phase One · 6/6");
    expect(heading.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("timeline-item-iron-man")).toBeNull();
    expect(document.getElementById("timeline-item-guardians-1")).toBeTruthy();
    fireEvent.click(heading);
    expect(onCollapse).toHaveBeenCalledWith("mcu:Phase One", false);
    fireEvent.click(screen.getByRole("button", { name: /Phase Two/ }));
    expect(onCollapse).toHaveBeenLastCalledWith("mcu:Phase Two", true);
  });

  it("a filter or search ignores collapsing: every phase shows, and the headings are not buttons", () => {
    renderList({ filtering: true, shown: MCU_CONTENT.filter((entry) => entry.title.startsWith("Iron Man")) });
    expect(screen.queryByRole("button", { name: /Phase One/ })).toBeNull();
    expect(document.getElementById("timeline-item-iron-man")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Phase One/ })).toBeTruthy();
  });

  it("a stored 'open' choice keeps a finished phase open", () => {
    renderList({ collapsed: { "mcu:Phase One": false } });
    expect(screen.getByRole("button", { name: /Phase One/ }).getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById("timeline-item-iron-man")).toBeTruthy();
  });
});

describe("per-device preferences (plan §4.6)", () => {
  beforeEach(() => window.localStorage.clear());

  it("reads stored values defensively", () => {
    expect(parseViewMode(null)).toBe("cards");
    expect(parseViewMode("posters")).toBe("posters");
    expect(parseViewMode("grid")).toBe("cards");
    expect(parseCollapsed('{"mcu:Phase One":true,"bad":"yes"}')).toEqual({ "mcu:Phase One": true });
    expect(parseCollapsed("not json")).toEqual({});
    expect(parseCollapsed("[1,2]")).toEqual({});
  });

  it("the view mode is stored under its key and every user of the hook sees the change", () => {
    const first = renderHook(() => useViewMode());
    const second = renderHook(() => useViewMode());
    expect(first.result.current[0]).toBe("cards");
    act(() => first.result.current[1]("compact"));
    expect(window.localStorage.getItem(VIEW_MODE_KEY)).toBe("compact");
    expect(second.result.current[0]).toBe("compact");
  });

  it("phase choices are stored per universe and phase, and merged", () => {
    const { result } = renderHook(() => useCollapsedPhases());
    act(() => result.current[1]("mcu:Phase One", false));
    act(() => result.current[1]("xmen:Fox Mutant Timeline", true));
    expect(JSON.parse(window.localStorage.getItem(COLLAPSED_KEY)!)).toEqual({ "mcu:Phase One": false, "xmen:Fox Mutant Timeline": true });
    expect(result.current[0]).toEqual({ "mcu:Phase One": false, "xmen:Fox Mutant Timeline": true });
  });

  it("when storage refuses a write, the choice still applies for this visit", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    try {
      const { result } = renderHook(() => useViewMode());
      act(() => result.current[1]("posters"));
      expect(result.current[0]).toBe("posters");
    } finally {
      setItem.mockRestore();
    }
    // A later successful write takes over again.
    const { result } = renderHook(() => useViewMode());
    act(() => result.current[1]("cards"));
    expect(result.current[0]).toBe("cards");
    expect(window.localStorage.getItem(VIEW_MODE_KEY)).toBe("cards");
  });
});

describe("the archive toolbar (2.7)", () => {
  function filters(overrides: Partial<ArchiveFilters> = {}): ArchiveFilters {
    return {
      requirementFilter: "all",
      setRequirementFilter: vi.fn(),
      formatFilter: "all",
      setFormatFilter: vi.fn(),
      progressFilter: "all",
      setProgressFilter: vi.fn(),
      ...overrides,
    };
  }

  function renderToolbar(options: { filters?: ArchiveFilters; filtersOpen?: boolean } = {}) {
    const handlers = { onViewMode: vi.fn(), onFiltersOpen: vi.fn(), onResetFilters: vi.fn(), setSearchQuery: vi.fn() };
    render(
      <ArchiveToolbar
        universe="mcu"
        shownCount={12}
        totalCount={60}
        searchQuery=""
        searchInputRef={{ current: null }}
        filters={options.filters ?? filters()}
        viewMode="cards"
        filtersOpen={options.filtersOpen ?? false}
        {...handlers}
      />,
    );
    return handlers;
  }

  it("counts the active filters", () => {
    expect(activeFilterCount(filters())).toBe(0);
    expect(activeFilterCount(filters({ formatFilter: "movie", progressFilter: "skipped" }))).toBe(2);
  });

  it("shows the archive's name and how many titles are shown, and keeps each filter's label inside its group", () => {
    renderToolbar();
    expect(screen.getByRole("heading", { name: "MCU archive" })).toBeTruthy();
    expect(screen.getByText("12 of 60 titles")).toBeTruthy();
    const mission = screen.getByRole("group", { name: "Filter by Doomsday necessity" });
    expect(mission.textContent).toBe("MissionAllDoomsdayEssentialOptional"); // "Essential" since 3.2
    expect(within(mission).getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("the view switch says which mode is on and asks for another", () => {
    const handlers = renderToolbar();
    const switcher = screen.getByRole("group", { name: "View mode" });
    expect(within(switcher).getByRole("button", { name: "Cards" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(switcher).getByRole("button", { name: "Posters" }));
    expect(handlers.onViewMode).toHaveBeenCalledWith("posters");
  });

  it("the Filters button shows the active count and opens the sheet", () => {
    const handlers = renderToolbar({ filters: filters({ formatFilter: "movie", requirementFilter: "optional" }) });
    fireEvent.click(screen.getByRole("button", { name: "Filters, 2 active" }));
    expect(handlers.onFiltersOpen).toHaveBeenCalledWith(true);
  });

  it("the sheet: the same filters, Reset, and a button that shows the result", () => {
    const handlers = renderToolbar({ filters: filters({ formatFilter: "movie" }), filtersOpen: true });
    const sheet = screen.getByRole("dialog", { name: "Filters" });
    expect(within(sheet).getByRole("group", { name: "Filter by format" })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole("button", { name: "Reset" }));
    expect(handlers.onResetFilters).toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole("button", { name: "Show 12 titles" }));
    expect(handlers.onFiltersOpen).toHaveBeenCalledWith(false);
  });
});
