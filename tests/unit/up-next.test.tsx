// @vitest-environment jsdom
/**
 * The "Up next" billboard (package 2.6), rendered on its own: which primary action it offers for
 * each state of the next title, and the chips under it. Marking from it in the real app is
 * covered by tests/e2e/page-top.spec.ts.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UpNextHero } from "@/components/nexus/up-next-hero";
import { MCU_CONTENT, STREET_CONTENT, type ContentItem, type Universe } from "@/lib/content";
import { EMPTY_STATE, indexOf, type ViewingIndex } from "@/lib/engine/state";

import { NOW, item } from "../helpers/viewing";

afterEach(cleanup);

function renderHero(options: {
  universe?: Universe;
  items?: ContentItem[];
  next: ContentItem | undefined;
  now?: number;
  nextByUniverse?: Partial<Record<Universe, ContentItem>>;
  inProgressSeries?: ContentItem[];
  doomsdayComplete?: boolean;
  finaleWatched?: boolean;
  viewing?: ViewingIndex;
  watchUrl?: string;
}) {
  const handlers = { onMark: vi.fn(), onOpen: vi.fn(), onOpenItem: vi.fn() };
  render(
    <UpNextHero
      universe={options.universe ?? "mcu"}
      items={options.items ?? MCU_CONTENT}
      next={options.next}
      viewing={options.viewing ?? indexOf(EMPTY_STATE)}
      now={options.now ?? NOW.getTime()}
      doomsdayComplete={options.doomsdayComplete ?? false}
      finaleWatched={options.finaleWatched ?? false}
      nextByUniverse={options.nextByUniverse ?? {}}
      inProgressSeries={options.inProgressSeries ?? []}
      watchUrl={options.watchUrl}
      saving={false}
      clock={<span>clock</span>}
      {...handlers}
    />,
  );
  return handlers;
}

describe("up next billboard", () => {
  it("offers Mark watched for an open film, with its place in the tab's required list", () => {
    const ironMan = item("iron-man");
    const required = MCU_CONTENT.filter((entry) => entry.required).length;
    const { onMark, onOpen } = renderHero({ next: ironMan, watchUrl: "https://www.disneyplus.com/x" });

    expect(screen.getByRole("heading", { name: "Iron Man" })).toBeTruthy();
    expect(screen.getByText(`UP NEXT · MCU · 1 of ${required}`, { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark Iron Man watched" }));
    expect(onMark).toHaveBeenCalledWith(ironMan, -1);
    fireEvent.click(screen.getByRole("button", { name: "Details: Iron Man" }));
    expect(onOpen).toHaveBeenCalledWith(ironMan);
    expect(screen.getByRole("link", { name: "Watch Iron Man on an approved provider" })).toBeTruthy();
  });

  it("offers the next episode of an open series", () => {
    const daredevil = item("defenders-daredevil-1");
    const { onMark } = renderHero({ universe: "street", items: STREET_CONTENT, next: daredevil });

    fireEvent.click(screen.getByRole("button", { name: "Mark E01 watched" }));
    expect(onMark).toHaveBeenCalledWith(daredevil, 1);
  });

  it("goes to the missing prerequisite when the title is locked, and hides the watch link", () => {
    const { onOpenItem, onMark } = renderHero({ next: item("hawkeye"), watchUrl: "https://www.disneyplus.com/x" });

    fireEvent.click(screen.getByRole("button", { name: /Go to Iron Man/ }));
    expect(onOpenItem).toHaveBeenCalledWith(item("iron-man"));
    expect(onMark).not.toHaveBeenCalled();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says when an unreleased title releases, with nothing to mark", () => {
    renderHero({ next: item("iron-man"), now: Date.parse("2008-01-01T00:00:00Z") });

    expect(screen.getByText(/Releases May 02, 2008/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /watched/ })).toBeNull();
  });

  it("shows the tab or the whole mission as complete when nothing required is left", () => {
    renderHero({ next: undefined });
    expect(screen.getByRole("heading", { name: "MCU archive complete" })).toBeTruthy();
    cleanup();
    renderHero({ next: undefined, doomsdayComplete: true });
    expect(screen.getByRole("heading", { name: "Ready for Avengers: Doomsday" })).toBeTruthy();
  });

  it("chips the other universes' next titles and series in progress, without repeating a title", () => {
    const xmen = item("xmen-2000");
    const daredevil = item("defenders-daredevil-1");
    const { onOpenItem } = renderHero({
      next: item("iron-man"),
      nextByUniverse: { mcu: item("iron-man"), xmen, street: daredevil },
      inProgressSeries: [daredevil],
    });

    const chips = screen.getByRole("list", { name: "Across the multiverse" });
    expect(chips.querySelectorAll("li")).toHaveLength(2);
    expect(chips.textContent).toContain("X-Men · next");
    expect(chips.textContent).not.toContain("Iron Man");
    fireEvent.click(screen.getByRole("button", { name: /X-Men \(2000\)|X-Men/ }));
    expect(onOpenItem).toHaveBeenCalledWith(xmen);
  });
});
