/**
 * Navigation-like state lives in the URL (NEXT_LEVEL_PLAN.md §4.6, package 2.5), so Back and
 * Forward work and a link can open a title:
 *
 * - `u`: the universe tab (`mcu`, the default, is left out of the URL);
 * - `title`: a content id; opens its drawer and shows its universe's tab;
 * - `view`: a full-screen view (`lore`, `account` and `catchup` today; `stats`, `plan`, `map`
 *   and `wrapped` arrive with their packages).
 *
 * History rules:
 * - Opening a drawer or a view from the plain dashboard pushes one entry, marked as this app's own.
 *   If the title is on another tab, the tab is switched on the entry below first, so closing
 *   returns to that tab (as before 2.5).
 * - Opening one while another is open replaces the open one, so one Back always closes.
 * - Closing from the UI goes Back when this app pushed the entry, otherwise it strips the
 *   parameter in place (a link opened straight onto a title never leaves the app that way).
 * - Switching tab replaces the entry: tabs are not history.
 *
 * The values are read with `useSearchParams()`, which Next.js keeps in step with
 * `history.pushState` / `replaceState` and Back/Forward. The page is rendered per request (2.4
 * step C), so the server already renders the right tab and drawer, and no `<Suspense>` boundary is
 * needed (node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-search-params.md,
 * "Dynamic Rendering").
 */
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

import { CONTENT_BY_ID, type ContentItem, type Universe } from "@/lib/content";

export const VIEWS = ["lore", "stats", "plan", "map", "wrapped", "account", "catchup"] as const;
export type View = (typeof VIEWS)[number];

const UNIVERSES: readonly Universe[] = ["mcu", "xmen", "street"];

/** Marks a history entry this app pushed for an overlay, so closing it can go Back. */
export const OVERLAY_ENTRY = "doomflixOverlay";

export type UrlState = {
  /** The tab on screen: the open title's universe, else `u`, else `mcu`. */
  universe: Universe;
  /** The title whose drawer is open. */
  title: ContentItem | null;
  /** The open full-screen view. Ignored while a title is open. */
  view: View | null;
};

type ParamsLike = { get(name: string): string | null };

const isUniverse = (value: string | null): value is Universe => UNIVERSES.includes(value as Universe);
const isView = (value: string | null): value is View => VIEWS.includes(value as View);

/** Unknown values are ignored: a bad link shows the dashboard. */
export function readUrlState(params: ParamsLike): UrlState {
  const title = CONTENT_BY_ID.get(params.get("title") ?? "") ?? null;
  const u = params.get("u");
  const view = params.get("view");
  return {
    universe: title?.universe ?? (isUniverse(u) ? u : "mcu"),
    title,
    view: !title && isView(view) ? view : null,
  };
}

export type UrlChange = { universe?: Universe; title?: string | null; view?: View | null };

/** The query string after `change` (fields left out keep their value; other parameters are kept). */
export function searchWith(search: string, change: UrlChange): string {
  const params = new URLSearchParams(search);
  if (change.universe !== undefined) {
    if (change.universe === "mcu") params.delete("u");
    else params.set("u", change.universe);
  }
  if (change.title !== undefined) {
    if (change.title === null) params.delete("title");
    else params.set("title", change.title);
  }
  if (change.view !== undefined) {
    if (change.view === null) params.delete("view");
    else params.set("view", change.view);
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

type HistoryLike = Pick<History, "state" | "pushState" | "replaceState" | "back">;
type LocationLike = Pick<Location, "pathname" | "search" | "hash">;

/**
 * The entry's own state without Next.js's keys. Next.js treats a state that carries `__NA` as its
 * own internal call and then does not update `useSearchParams`; it adds its keys back itself.
 */
function ownState(state: unknown): Record<string, unknown> {
  if (!state || typeof state !== "object") return {};
  const own: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(state)) {
    if (key !== "__NA" && key !== "__PRIVATE_NEXTJS_INTERNALS_TREE") own[key] = value;
  }
  return own;
}

const hasOverlay = (search: string) => {
  const params = new URLSearchParams(search);
  return params.has("title") || params.has("view");
};

/** The history moves behind `useUrlState`, on any window-like object (unit-tested with a fake one). */
export function createUrlNavigator(win: { history: HistoryLike; location: LocationLike }) {
  const { history, location } = win;
  const urlFor = (search: string) => `${location.pathname}${search}${location.hash}`;
  const replace = (change: UrlChange, state = ownState(history.state)) =>
    history.replaceState(state, "", urlFor(searchWith(location.search, change)));

  return {
    /** Switches the tab in place. */
    selectUniverse(universe: Universe) {
      replace({ universe });
    },

    /** Opens a title's drawer (on its universe's tab) or a full-screen view. */
    open(target: { title: ContentItem } | { view: View }) {
      const change: UrlChange =
        "title" in target ? { title: target.title.id, view: null, universe: target.title.universe } : { view: target.view, title: null };
      if (hasOverlay(location.search)) {
        replace(change);
        return;
      }
      if (change.universe && change.universe !== readUrlState(new URLSearchParams(location.search)).universe) {
        replace({ universe: change.universe });
      }
      history.pushState({ [OVERLAY_ENTRY]: true }, "", urlFor(searchWith(location.search, change)));
    },

    /** Closes whatever drawer or view is open. */
    close() {
      if (!hasOverlay(location.search)) return;
      if (ownState(history.state)[OVERLAY_ENTRY]) {
        history.back();
        return;
      }
      const { universe } = readUrlState(new URLSearchParams(location.search));
      replace({ title: null, view: null, universe });
    },

    /** Removes any drawer or view in place, without going Back (sign-out). */
    clear() {
      if (!hasOverlay(location.search)) return;
      const { universe } = readUrlState(new URLSearchParams(location.search));
      replace({ title: null, view: null, universe }, {});
    },
  };
}

export type UrlNavigator = ReturnType<typeof createUrlNavigator>;

/** The URL state and the moves that change it. Moves only run in the browser (event handlers). */
export function useUrlState(): UrlState & UrlNavigator {
  const params = useSearchParams();
  const state = useMemo(() => readUrlState(params), [params]);
  const navigator = useMemo<UrlNavigator>(
    () => ({
      selectUniverse: (universe) => createUrlNavigator(window).selectUniverse(universe),
      open: (target) => createUrlNavigator(window).open(target),
      close: () => createUrlNavigator(window).close(),
      clear: () => createUrlNavigator(window).clear(),
    }),
    [],
  );
  return { ...state, ...navigator };
}
