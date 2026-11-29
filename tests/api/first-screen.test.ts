/**
 * The server-rendered first screen (NEXT_LEVEL_PLAN.md 2.4 step C): what `src/app/page.tsx` reads
 * for the first render. Every test uses its own temp FILE database under
 * `.tmp/test-dbs-first-screen/`, never `marvel-vault.db`.
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { apiRequest, cleanUpApps, newApp, prepareDatabaseFolder, removeAppDatabases, signUp, tokenHash, type App } from "../helpers/api-app";

const FOLDER = prepareDatabaseFolder("test-dbs-first-screen");
afterEach(cleanUpApps);
afterAll(removeAppDatabases);

const PASSWORD = "first-screen-pass";

/** `newApp` reloads the modules against the new database, so the loader is imported after it. */
async function setUp() {
  const app = await newApp(FOLDER);
  const { loadFirstScreen } = await import("@/lib/first-screen");
  return { app, loadFirstScreen };
}

const tokenOf = (cookie: string) => cookie.slice("nexus_session=".length);

async function markWatched(app: App, cookie: string, contentId: string) {
  const response = await app.postProgress(apiRequest("/api/progress", { action: { type: "watch", contentId, episode: -1 } }, { cookie }));
  expect(response.status).toBe(200);
}

describe("first screen", () => {
  it("no cookie: the sign-in screen, with the server's time and the watch links", async () => {
    const { loadFirstScreen } = await setUp();
    const now = new Date("2026-11-29T10:00:00.000Z");

    const screen = await loadFirstScreen(undefined, now);

    expect(screen.session).toEqual({ kind: "signed-out" });
    expect(screen.serverNow).toBe("2026-11-29T10:00:00.000Z");
    expect(Array.isArray(screen.watchLinks.links)).toBe(true);
  });

  it("an unknown or ended session: the sign-in screen", async () => {
    const { app, loadFirstScreen } = await setUp();
    expect((await loadFirstScreen("not-a-session")).session).toEqual({ kind: "signed-out" });

    const { cookie } = await signUp(app, "wanda", PASSWORD);
    await app.logout(apiRequest("/api/auth/logout", {}, { cookie }));
    expect((await loadFirstScreen(tokenOf(cookie))).session).toEqual({ kind: "signed-out" });
  });

  it("a signed-in visitor gets their user, progress and account flags, never the token", async () => {
    const { app, loadFirstScreen } = await setUp();
    const { cookie, userId } = await signUp(app, "wanda", PASSWORD);
    await markWatched(app, cookie, "iron-man");

    const screen = await loadFirstScreen(tokenOf(cookie));

    expect(screen.session).toMatchObject({
      kind: "signed-in",
      user: { id: userId, username: "wanda" },
      databaseMode: "LOCAL VAULT",
      hasRecoveryCode: true,
      // Created just now: not due to be pushed back yet.
      renewSession: false,
    });
    if (screen.session?.kind !== "signed-in") throw new Error("expected a signed-in session");
    expect(screen.session.state.rows.map((row) => row.contentId)).toEqual(["iron-man"]);
    expect(JSON.stringify(screen)).not.toContain(tokenOf(cookie));
  });

  it("asks the client to renew a session last extended more than a day ago", async () => {
    const { app, loadFirstScreen } = await setUp();
    const { cookie } = await signUp(app, "wanda", PASSWORD);
    await app.client.execute({ sql: "UPDATE sessions SET expires_at = ? WHERE token_hash = ?", args: ["2026-01-01T00:00:00.000Z", tokenHash(tokenOf(cookie))] });

    const screen = await loadFirstScreen(tokenOf(cookie));

    expect(screen.session).toMatchObject({ kind: "signed-in", renewSession: true });
  });

  it("is plain data, so it can cross to the client component as props", async () => {
    const { app, loadFirstScreen } = await setUp();
    const { cookie } = await signUp(app, "wanda", PASSWORD);
    await markWatched(app, cookie, "iron-man");

    const screen = await loadFirstScreen(tokenOf(cookie));

    expect(JSON.parse(JSON.stringify(screen))).toEqual(screen);
  });

  it("a database failure is not an error page: the client loads progress itself, as before", async () => {
    const { app, loadFirstScreen } = await setUp();
    const { cookie } = await signUp(app, "wanda", PASSWORD);
    const progressStore = await import("@/lib/progress-store");
    vi.spyOn(progressStore, "getViewingState").mockRejectedValue(new Error("vault offline"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const screen = await loadFirstScreen(tokenOf(cookie));

    expect(screen.session).toBeNull();
    expect(logged).toHaveBeenCalled();
  });
});
