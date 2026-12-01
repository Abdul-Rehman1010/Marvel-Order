import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

import { readinessSet, DOOMSDAY } from "../../src/lib/missions";
import { accountMenuButton, signUpViaApi, uniqueUsername, useOwnClientIp, watchCspViolations } from "./helpers";

/**
 * Package 3.5: Doomsday Wrapped (`view=wrapped`) and the share card. Wrapped opens from Stats, and
 * on release day from the billboard and from marking the finale. The card is a 1200×630 PNG; a
 * copy of each run's card is saved to `.tmp/shots/<project>/25-share-card.png`.
 */
async function openStats(page: Page) {
  const nav = page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: "Stats" });
  if (await nav.isVisible()) {
    await nav.click();
  } else {
    await accountMenuButton(page).click();
    await page.getByRole("menuitem", { name: "Stats" }).click();
  }
}

const pngSize = (bytes: Buffer) => ({ width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) });

test("Wrapped opens from Stats, shows the card, and downloads it; Share falls back to a download", async ({ page }, testInfo) => {
  const cspViolations = watchCspViolations(page);
  // A browser that cannot share files: Share downloads the card instead.
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true }));
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  const seeded = await page.request.post("/api/progress", { data: { action: { type: "bulk", watch: ["iron-man", "incredible-hulk", "iron-man-2"], skip: [], backfilled: false } } });
  expect(seeded.ok()).toBe(true);
  await page.goto("/");

  await openStats(page);
  await page.getByRole("button", { name: "Doomsday Wrapped and the share card" }).click();
  const wrappedView = page.getByRole("dialog", { name: "Your road to Avengers: Doomsday" });
  await expect(wrappedView).toBeVisible();
  await expect(page).toHaveURL(/\?view=wrapped$/);
  await expect(wrappedView.locator(".wrapped-facts")).toContainText("First watch");

  // The card image loads at its full size.
  const card = wrappedView.getByRole("img", { name: /^Share card:/ });
  await expect.poll(() => card.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBe(1200);
  await page.screenshot({ path: testInfo.outputPath("wrapped.png") });

  const [download] = await Promise.all([page.waitForEvent("download"), wrappedView.getByRole("button", { name: "Download" }).click()]);
  expect(download.suggestedFilename()).toBe("doomsday-wrapped.png");
  const bytes = readFileSync((await download.path())!);
  expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
  const shots = path.join(process.cwd(), ".tmp", "shots", testInfo.project.name);
  mkdirSync(shots, { recursive: true });
  writeFileSync(path.join(shots, "25-share-card.png"), bytes);

  await wrappedView.getByRole("button", { name: "Progress" }).click();
  const [shared] = await Promise.all([page.waitForEvent("download"), wrappedView.getByRole("button", { name: "Share" }).click()]);
  expect(shared.suggestedFilename()).toBe("doomsday-progress.png");
  await expect(wrappedView.getByRole("status")).toContainText("downloaded");

  await page.goBack();
  await expect(wrappedView).toBeHidden();
  expect(cspViolations).toEqual([]);
});

test("on release day the billboard offers Wrapped, and marking the finale opens it", async ({ page }, testInfo) => {
  // The browser's clock only: the server (on today's date) later refuses the finale, which is
  // not released for it yet; Wrapped has opened by then.
  await page.clock.setFixedTime(new Date("2026-12-18T12:00:00Z"));
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  const ids = readinessSet(DOOMSDAY).map((entry) => entry.id);
  const seeded = await page.request.post("/api/progress", { data: { action: { type: "bulk", watch: ids, skip: [], backfilled: false } } });
  expect(seeded.ok()).toBe(true);
  await page.goto("/");

  const billboard = page.locator(".up-next");
  await expect(billboard.getByRole("button", { name: /Doomsday Wrapped/ })).toBeVisible();
  await billboard.getByRole("button", { name: "Mark Avengers: Doomsday watched" }).click();
  // Watching the finale completes Phase Six: the Soul Stone moment shows over Wrapped.
  const moment = page.getByRole("dialog", { name: /Soul Stone/ });
  await expect(moment).toBeVisible();
  await moment.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("dialog", { name: "Your road to Avengers: Doomsday" })).toBeVisible();
  await expect(page).toHaveURL(/\?view=wrapped$/);
});
