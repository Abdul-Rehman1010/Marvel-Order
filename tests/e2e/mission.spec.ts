import { expect, test } from "./fixtures";

import { readinessSet, DOOMSDAY } from "../../src/lib/missions";
import { markWatchedViaApi, openPhase, signUpViaApi, uniqueUsername, useOwnClientIp, watchCspViolations } from "./helpers";

/**
 * Package 3.1: the mission finale, Avengers: Doomsday. Its card before release (placeholder art,
 * "Finale", "TBD"), and what the dashboard shows once the browser's clock is past release day.
 * The server's clock is the real one, so marking the finale is not tried here: the unit tests
 * cover the server's release lock with a fixed `now` (tests/unit/missions.test.tsx).
 */

test("the finale's card and drawer: placeholder art, Finale badge, release date, and no request for missing art", async ({ page }, testInfo) => {
  const cspViolations = watchCspViolations(page);
  const artRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("avengers-doomsday")) artRequests.push(request.url());
  });
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  await markWatchedViaApi(page.request, [{ contentId: "iron-man", episode: -1 }]);
  await page.goto("/");
  await openPhase(page, "Phase Six");

  const card = page.locator("#timeline-item-avengers-doomsday");
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator(".type-badge.finale")).toHaveText("Finale");
  await expect(card.locator(".card-meta")).toContainText("TBD");
  await expect(card.locator(".card-state")).toContainText(/Needs |Releases Dec 18, 2026/);
  await expect(card.locator('[data-placeholder="avengers-doomsday"]')).toBeVisible();
  await expect(card.getByRole("img", { name: "Avengers: Doomsday poster" })).toBeVisible();
  await card.screenshot({ path: testInfo.outputPath("finale-card.png") });

  await card.locator(".card-visual").click();
  const drawer = page.getByRole("dialog", { name: "Avengers: Doomsday" });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator('[data-placeholder="avengers-doomsday"]')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("finale-drawer.png") });
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  expect(artRequests, "requests for art that does not exist").toEqual([]);
  expect(cspViolations).toEqual([]);
});

test("after release day: the clock reads DOOMSDAY IS HERE, the pace chip goes, and the billboard offers the finale", async ({ page }, testInfo) => {
  // The browser's clock only; every required MCU and X-Men title is watched.
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00Z"));
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  const ids = readinessSet(DOOMSDAY).map((item) => item.id);
  const response = await page.request.post("/api/progress", { data: { action: { type: "bulk", watch: ids, skip: [], backfilled: false } } });
  expect(response.ok()).toBe(true);
  await page.goto("/");

  const billboard = page.locator(".up-next");
  await expect(billboard.getByRole("heading", { name: "Avengers: Doomsday" })).toBeVisible();
  await expect(billboard).toContainText("THE FINALE");
  await expect(billboard.getByRole("button", { name: "Mark Avengers: Doomsday watched" })).toBeVisible();
  if (testInfo.project.name.startsWith("phone")) {
    await expect(page.locator(".doom-chip")).toHaveText("Doomsday is here");
  } else {
    await expect(page.locator(".doom-clock-arrived")).toHaveText("DOOMSDAY IS HERE");
  }
  await expect(page.locator(".pace-chip")).toHaveCount(0);
  await expect(page.locator(".strip-readiness")).toContainText("DOOMSDAY READY");

  // The X-Men tab, whose own list is done, shows the finale too, without an MCU chip repeating it.
  await page.getByRole("tab", { name: /X-Men/ }).first().click();
  await expect(billboard.getByRole("button", { name: "Mark Avengers: Doomsday watched" })).toBeVisible();
  await expect(billboard.getByRole("list", { name: "Across the multiverse" })).not.toContainText("Avengers: Doomsday");
  await page.screenshot({ path: testInfo.outputPath("finale-billboard.png") });
});
