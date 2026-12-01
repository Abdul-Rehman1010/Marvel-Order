import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

import { MCU_CONTENT } from "../../src/lib/catalogue";
import { accountMenuButton, signUpViaApi, uniqueUsername, useOwnClientIp, waitForSync, watchCspViolations } from "./helpers";

/**
 * Package 3.4: Stats (`view=stats`) and the achievement moment, on the real clock: the seeded rows
 * carry the server's time, so the streak is today's. Phase One is seeded one title short; marking The Avengers from the billboard
 * earns the Space Stone, which shows the full-screen moment instead of the milestone toast.
 */
async function openStats(page: Page) {
  const nav = page.getByRole("navigation", { name: "Views" }).getByRole("button", { name: "Stats" });
  if (await nav.isVisible()) {
    await nav.click();
  } else {
    // Phones: from the account menu.
    await accountMenuButton(page).click();
    await page.getByRole("menuitem", { name: "Stats" }).click();
  }
}

test("Stats shows the road so far, and earning a stone shows the moment instead of the toast", async ({ page }, testInfo) => {
  const cspViolations = watchCspViolations(page);
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  const phaseOne = MCU_CONTENT.filter((entry) => entry.required && entry.phase === "Phase One").map((entry) => entry.id);
  expect(phaseOne.at(-1)).toBe("avengers");
  const seeded = await page.request.post("/api/progress", { data: { action: { type: "bulk", watch: phaseOne.slice(0, -1), skip: [], backfilled: false } } });
  expect(seeded.ok()).toBe(true);
  await page.goto("/");

  await openStats(page);
  const stats = page.getByRole("dialog", { name: "Your road to Doomsday" });
  await expect(stats).toBeVisible();
  await expect(page).toHaveURL(/\?view=stats$/);
  await expect(stats.locator(".stat-tiles")).toContainText("Titles watched5");
  await expect(stats.locator(".stat-tiles")).toContainText("Current streak1 day");
  const space = stats.getByRole("list", { name: "Achievements" }).getByRole("listitem").filter({ hasText: "Space Stone" });
  await expect(space).toContainText("5 of 6");

  // The chart: a crosshair readout on hover, and the numbers as a table.
  const plot = stats.getByRole("group", { name: /^Burn-down chart\./ });
  await plot.scrollIntoViewIfNeeded();
  const box = (await plot.locator("svg").boundingBox())!;
  // Just inside the plot's left edge: the chart's first day, which has every line.
  await page.mouse.move(box.x + 50, box.y + box.height / 2);
  await expect(plot.locator(".chart-tooltip")).toContainText("time left");
  await stats.getByText("Show the numbers").click();
  await expect(stats.locator(".burn-chart table tbody tr").first()).toBeVisible();
  await expect(stats.getByRole("progressbar", { name: "Phase One" })).toHaveAttribute("aria-valuenow", /^\d+$/);
  await page.screenshot({ path: testInfo.outputPath("stats.png") });
  await page.keyboard.press("Escape");
  await expect(stats).toBeHidden();

  // Marking The Avengers finishes Phase One: the Space Stone moment, not the "Phase One complete" toast.
  await page.locator(".up-next").getByRole("button", { name: "Mark The Avengers watched" }).click();
  const moment = page.getByRole("dialog", { name: "Space Stone" });
  await expect(moment).toBeVisible();
  await expect(moment).toContainText("INFINITY STONE EARNED");
  await expect(page.getByText("Phase One complete")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("moment.png") });
  await moment.getByRole("button", { name: "Continue" }).click();
  await expect(moment).toBeHidden();
  await waitForSync(page);

  await openStats(page);
  await expect(space).toContainText("Earned");
  await expect(stats.locator(".stat-tiles")).toContainText("Titles watched6");
  await page.goBack();
  await expect(stats).toBeHidden();
  expect(cspViolations).toEqual([]);
});
