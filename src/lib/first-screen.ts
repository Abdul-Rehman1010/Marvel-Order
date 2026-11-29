import "server-only";

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { CONTENT } from "@/lib/content";
import type { ViewingState } from "@/lib/engine/state";
import { parseWatchLinksCsv } from "@/lib/watch-links";

/**
 * What the server reads before the first render of `/` (NEXT_LEVEL_PLAN.md 2.4 step C), so the
 * first paint is the dashboard or the sign-in screen, not the "Calibrating the timeline" screen.
 *
 * It crosses to the client component as props, so it is plain data only: strings, numbers,
 * booleans, arrays and objects (no `Map`, `Set` or `Date`). The session token never leaves the
 * server.
 */
export type FirstScreen = {
  /** When the page was rendered (ISO). The first client render uses it too, so the HTML matches. */
  serverNow: string;
  /** `null` when the database could not be read: the client then loads through `/api/progress` as before. */
  session: FirstScreenSession | null;
  watchLinks: FirstScreenWatchLinks;
};

export type FirstScreenSession =
  | { kind: "signed-out" }
  | {
      kind: "signed-in";
      user: { id: string; username: string };
      state: ViewingState;
      databaseMode: string;
      hasRecoveryCode: boolean;
      /** The session cookie is due to be pushed back to 400 days: the client asks `/api/progress` once. */
      renewSession: boolean;
    };

/** `public/watch-links.csv`, parsed: `[normalized title, url]` pairs and the problems found. */
export type FirstScreenWatchLinks = { links: [string, string][]; issues: string[] };

export async function loadFirstScreen(token: string | undefined, now = new Date()): Promise<FirstScreen> {
  const [session, watchLinks] = await Promise.all([readSession(token, now), readWatchLinks()]);
  return { serverNow: now.toISOString(), session, watchLinks };
}

async function readSession(token: string | undefined, now: Date): Promise<FirstScreenSession | null> {
  // No cookie: the sign-in screen. The database modules are imported only past this point, because
  // importing them opens the database (and, locally, its file).
  if (!token) return { kind: "signed-out" };
  try {
    const [{ getSessionByToken, sessionRenewalDue }, { getViewingState }, { databaseMode }] = await Promise.all([
      import("@/lib/session"),
      import("@/lib/progress-store"),
      import("@/lib/db"),
    ]);
    const session = await getSessionByToken(token);
    if (!session) return { kind: "signed-out" };
    const state = await getViewingState(session.user.id);
    return {
      kind: "signed-in",
      user: { id: session.user.id, username: session.user.username },
      state,
      databaseMode: databaseMode(),
      hasRecoveryCode: session.hasRecoveryCode,
      renewSession: sessionRenewalDue(session, now),
    };
  } catch (error) {
    console.error("First screen: the session or progress could not be read", error);
    return null;
  }
}

const WATCH_LINKS_FILE = path.join(process.cwd(), "public", "watch-links.csv");

/**
 * Parsed once and kept in module scope; parsed again only when the file changes (its modification
 * time or size), so an edit shows on the next load during development without a restart.
 */
let watchLinksCache: { mtimeMs: number; size: number; value: FirstScreenWatchLinks } | null = null;

async function readWatchLinks(): Promise<FirstScreenWatchLinks> {
  try {
    const file = await stat(WATCH_LINKS_FILE);
    if (watchLinksCache && watchLinksCache.mtimeMs === file.mtimeMs && watchLinksCache.size === file.size) {
      return watchLinksCache.value;
    }
    const catalogue = parseWatchLinksCsv(await readFile(WATCH_LINKS_FILE, "utf8"), CONTENT.map((item) => item.title));
    const value: FirstScreenWatchLinks = { links: [...catalogue.links.entries()], issues: catalogue.issues };
    watchLinksCache = { mtimeMs: file.mtimeMs, size: file.size, value };
    return value;
  } catch (error) {
    // Not cached: the next request tries again. The cards then say the link is unavailable, as before.
    console.error("First screen: public/watch-links.csv could not be read", error);
    return { links: [], issues: [error instanceof Error ? error.message : "Watch-link CSV could not be loaded."] };
  }
}
