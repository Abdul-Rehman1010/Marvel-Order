/**
 * The page top (NEXT_LEVEL_PLAN.md 2.6): the first card is high enough on desktop, the
 * billboard's action is on the phone's first screen, and marking from the billboard moves it on.
 */
import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

import { accountMenuButton, markWatchedViaApi, signUpViaApi, uniqueUsername, useOwnClientIp, waitForSync } from "./helpers";

const billboard = (page: Page) => page.locator(".up-next");
const card = (page: Page, id: string) => page.locator(`#timeline-item-${id}`);

test("the first card and the billboard's action fit the first screen", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  // Some progress, so the catch-up prompt (shown only to empty accounts) is not above the archive.
  await markWatchedViaApi(page.request, [{ contentId: "iron-man", episode: -1 }]);
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);

  const viewport = page.viewportSize()!;
  const firstCardTop = await page.locator(".timeline-card").first().evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  if (viewport.width === 1440) expect(firstCardTop, "first card top at 1440×900").toBeLessThanOrEqual(720);
  if (viewport.width === 1366) expect(firstCardTop, "first card top at 1366×768").toBeLessThan(viewport.height);

  const primary = billboard(page).locator(".up-next-primary");
  const box = (await primary.boundingBox())!;
  expect(box.y, "the billboard's action starts on screen").toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, "the billboard's action ends on screen").toBeLessThanOrEqual(viewport.height);
});

test("marking from the billboard moves it to the next title, and to the next episode of a series", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  await page.goto("/");

  await expect(billboard(page).getByRole("heading", { level: 2 })).toHaveText("Iron Man");
  await billboard(page).getByRole("button", { name: "Mark Iron Man watched" }).click();
  await expect(billboard(page).getByRole("heading", { level: 2 })).toHaveText("The Incredible Hulk");
  await expect(card(page, "iron-man").getByRole("button", { name: "Watched", exact: true })).toBeVisible();
  // The same Undo toast as a card tick.
  await expect(page.locator(".delight-toast.checkpoint")).toBeVisible();

  // A series: one episode at a time.
  await page.getByRole("tab", { name: "Street-Level saga" }).click();
  await expect(billboard(page).getByRole("heading", { level: 2 })).toHaveText("Daredevil — Season 1");
  await billboard(page).getByRole("button", { name: "Mark E01 watched" }).click();
  await expect(billboard(page).getByRole("button", { name: "Mark E02 watched" })).toBeVisible();

  await waitForSync(page);
  await page.reload();
  await expect(billboard(page).getByRole("heading", { level: 2 })).toHaveText("Daredevil — Season 1");
  await expect(billboard(page).getByRole("button", { name: "Mark E02 watched" })).toBeVisible();
});

test("the account menu holds Account, Catch up and Log out", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  const username = uniqueUsername(testInfo);
  await signUpViaApi(page.request, username);
  await page.goto("/");

  const menuButton = accountMenuButton(page);
  await expect(menuButton).toHaveAccessibleName(`Account menu: ${username}`);
  await menuButton.click();
  const menu = page.getByRole("menu", { name: `Account menu: ${username}` });
  await expect(menu.getByRole("menuitem")).toHaveText([/^Account/, "Catch up", "Log out"]);

  await menu.getByRole("menuitem", { name: "Catch up" }).click();
  await expect(page.getByRole("dialog", { name: "Catch up on what you've watched" })).toBeVisible();
});

test("the pace chip opens the pace planner, and Details shows the tab's counters", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  await page.goto("/");

  const strip = page.getByRole("region", { name: "Progress" });
  await strip.locator(".pace-chip").click();
  const pace = page.getByRole("group", { name: "Viewing pace" });
  await expect(pace.getByRole("group", { name: "Nightly viewing budget" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pace).toBeHidden();

  await strip.getByRole("button", { name: "Details" }).click();
  await expect(strip.locator(".strip-details")).toContainText("MOVIES");
  await expect(strip.locator(".strip-details")).toContainText("MCU TIME LEFT");
});
