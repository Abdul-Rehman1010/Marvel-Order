/**
 * URL state (NEXT_LEVEL_PLAN.md §4.6, package 2.5): reading the query string and the history
 * moves, on a fake window whose history behaves like the browser's.
 */
import { describe, expect, it } from "vitest";

import { OVERLAY_ENTRY, createUrlNavigator, readUrlState, searchWith } from "@/lib/client/use-url-state";
import { CONTENT_BY_ID } from "@/lib/content";

const params = (search: string) => new URLSearchParams(search);
const logan = CONTENT_BY_ID.get("logan")!;
const ironMan = CONTENT_BY_ID.get("iron-man")!;

/** A browser-like history: push drops the forward entries, back moves one entry down. */
function fakeWindow(start = "") {
  type Entry = { url: string; state: unknown };
  const entries: Entry[] = [{ url: `/${start}`, state: { __NA: true } }];
  let index = 0;
  const calls: string[] = [];
  const location = {
    pathname: "/",
    hash: "",
    get search() {
      const url = entries[index].url;
      const at = url.indexOf("?");
      return at < 0 ? "" : url.slice(at);
    },
  };
  const history = {
    get state() {
      return entries[index].state;
    },
    pushState(state: unknown, _unused: string, url?: string | URL | null) {
      calls.push(`push ${String(url)}`);
      entries.splice(index + 1);
      entries.push({ url: String(url), state });
      index += 1;
    },
    replaceState(state: unknown, _unused: string, url?: string | URL | null) {
      calls.push(`replace ${String(url)}`);
      entries[index] = { url: String(url), state };
    },
    back() {
      calls.push("back");
      if (index > 0) index -= 1;
    },
  };
  return {
    win: { history: history as unknown as History, location: location as unknown as Location },
    calls,
    entries,
    get index() {
      return index;
    },
    get url() {
      return entries[index].url;
    },
  };
}

describe("reading the URL", () => {
  it("defaults to the MCU tab with nothing open", () => {
    expect(readUrlState(params(""))).toEqual({ universe: "mcu", title: null, view: null });
  });

  it("reads the tab, the title and the view", () => {
    expect(readUrlState(params("?u=xmen")).universe).toBe("xmen");
    expect(readUrlState(params("?u=street&view=lore"))).toEqual({ universe: "street", title: null, view: "lore" });
    expect(readUrlState(params("?u=xmen&title=logan"))).toEqual({ universe: "xmen", title: logan, view: null });
  });

  it("a title shows its own tab, whatever u says, and wins over a view", () => {
    expect(readUrlState(params("?title=logan")).universe).toBe("xmen");
    expect(readUrlState(params("?u=mcu&title=logan")).universe).toBe("xmen");
    expect(readUrlState(params("?title=logan&view=lore")).view).toBeNull();
  });

  it("ignores values it does not know", () => {
    expect(readUrlState(params("?u=dc&title=batman&view=settings"))).toEqual({ universe: "mcu", title: null, view: null });
  });
});

describe("building the query string", () => {
  it("leaves out the default tab and keeps parameters it does not own", () => {
    expect(searchWith("?u=xmen", { universe: "mcu" })).toBe("");
    expect(searchWith("?ref=mail", { universe: "street", title: "daredevil-1" })).toBe("?ref=mail&u=street&title=daredevil-1");
    expect(searchWith("?u=xmen&title=logan", { title: null })).toBe("?u=xmen");
  });
});

describe("history moves", () => {
  it("opening from the plain dashboard pushes one entry marked as the app's own", () => {
    const fake = fakeWindow();
    createUrlNavigator(fake.win).open({ title: ironMan });
    expect(fake.calls).toEqual(["push /?title=iron-man"]);
    expect(fake.entries).toHaveLength(2);
    expect(fake.win.history.state).toEqual({ [OVERLAY_ENTRY]: true });
  });

  it("a title on another tab switches the tab on the entry below, so Back lands on that tab", () => {
    const fake = fakeWindow();
    const nav = createUrlNavigator(fake.win);
    nav.open({ title: logan });
    expect(fake.entries.map((entry) => entry.url)).toEqual(["/?u=xmen", "/?u=xmen&title=logan"]);
    nav.close();
    expect(fake.calls.at(-1)).toBe("back");
    expect(fake.url).toBe("/?u=xmen");
  });

  it("opening while something is open replaces it, so one Back closes", () => {
    const fake = fakeWindow();
    const nav = createUrlNavigator(fake.win);
    nav.open({ view: "account" });
    nav.open({ view: "catchup" });
    nav.open({ title: ironMan });
    expect(fake.entries.map((entry) => entry.url)).toEqual(["/", "/?title=iron-man"]);
    expect(fake.win.history.state).toEqual({ [OVERLAY_ENTRY]: true });
    nav.close();
    expect(fake.url).toBe("/");
  });

  it("closing what a link opened strips it in place and keeps its tab, never leaving the app", () => {
    const fake = fakeWindow("?title=logan");
    createUrlNavigator(fake.win).close();
    expect(fake.calls).toEqual(["replace /?u=xmen"]);
    expect(fake.entries).toHaveLength(1);
  });

  it("switching tab replaces the entry", () => {
    const fake = fakeWindow();
    const nav = createUrlNavigator(fake.win);
    nav.selectUniverse("xmen");
    nav.selectUniverse("street");
    expect(fake.entries.map((entry) => entry.url)).toEqual(["/?u=street"]);
  });

  it("sign-out clears an open view in place, without going Back", () => {
    const fake = fakeWindow();
    const nav = createUrlNavigator(fake.win);
    nav.open({ view: "lore" });
    nav.clear();
    expect(fake.calls.at(-1)).toBe("replace /");
    expect(fake.index).toBe(1);
    expect(fake.win.history.state).toEqual({});
  });

  it("closing with nothing open does nothing", () => {
    const fake = fakeWindow("?u=xmen");
    createUrlNavigator(fake.win).close();
    createUrlNavigator(fake.win).clear();
    expect(fake.calls).toEqual([]);
  });

  it("never hands Next.js's own keys back (Next.js would then skip updating useSearchParams)", () => {
    const fake = fakeWindow();
    createUrlNavigator(fake.win).selectUniverse("xmen");
    expect(fake.win.history.state).toEqual({});
  });
});
