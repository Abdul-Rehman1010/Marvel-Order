import { readFileSync } from "node:fs";

import { expect, test } from "./fixtures";

import { indexOf } from "../../src/lib/engine/state";
import { buildSchedule, DEFAULT_BUDGET, queueUnits } from "../../src/lib/engine/schedule";
import { DOOMSDAY } from "../../src/lib/missions";
import { signUpViaApi, uniqueUsername, useOwnClientIp, waitForSync, watchCspViolations } from "./helpers";

/**
 * Package 3.3's acceptance: the Plan (`view=plan`) lists the days from tonight, keeps the budget on
 * the device, and "Add to calendar" downloads a valid .ics with one event a day. The browser's clock
 * is pinned to 1 December 2026 so the days are known.
 */
test("the Plan schedules the days ahead, keeps its budget, and downloads a valid calendar file", async ({ page }, testInfo) => {
  const cspViolations = watchCspViolations(page);
  await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  const seeded = await page.request.post("/api/progress", { data: { action: { type: "bulk", watch: ["iron-man"], skip: [], backfilled: true } } });
  expect(seeded.ok()).toBe(true);
  await page.goto("/");

  // From the top bar (on phones its icon button).
  await page.getByRole("button", { name: /^(Plan|Open the plan)$/ }).click();
  const plan = page.getByRole("dialog", { name: "Your plan for Doomsday" });
  await expect(plan).toBeVisible();
  await expect(page).toHaveURL(/\?view=plan$/);

  const days = plan.getByRole("list", { name: "Schedule" }).locator(":scope > li");
  await expect(days.first()).toContainText("Tonight");
  await expect(days.first()).toContainText("The Incredible Hulk");
  // The catch-up row is backfilled: there is no recent pace yet.
  await expect(plan).toContainText("no recent pace");
  const expected = buildSchedule(
    queueUnits(DOOMSDAY, indexOf({ rows: [{ contentId: "iron-man", episode: -1, watchedAt: "", backfilled: true }], skips: [] })),
    DEFAULT_BUDGET,
    "2026-12-01",
    DOOMSDAY.releaseDate,
  );
  await expect(days).toHaveCount(expected.days.length);
  await page.screenshot({ path: testInfo.outputPath("plan.png") });

  // More hours on weeknights: fewer days; the choice survives a reload.
  const weeknights = plan.getByRole("group", { name: "Weeknights (Mon–Fri)" });
  await weeknights.getByRole("button", { name: "3h" }).click();
  await expect(days).not.toHaveCount(expected.days.length);
  const shorter = await days.count();
  await page.reload();
  await expect(plan).toBeVisible();
  await expect(plan.getByRole("group", { name: "Weeknights (Mon–Fri)" }).getByRole("button", { name: "3h" })).toHaveAttribute("aria-pressed", "true");
  await expect(days).toHaveCount(shorter);

  const [download] = await Promise.all([page.waitForEvent("download"), plan.getByRole("button", { name: "Add to calendar" }).click()]);
  expect(download.suggestedFilename()).toBe("doomsday-watch-plan.ics");
  const text = readFileSync((await download.path())!, "utf8");
  const lines = text.replace(/\r\n /g, "").split("\r\n").filter(Boolean);
  expect(lines[0]).toBe("BEGIN:VCALENDAR");
  expect(lines).toContain("VERSION:2.0");
  expect(lines.at(-1)).toBe("END:VCALENDAR");
  expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(shorter);
  expect(lines.filter((line) => line === "END:VEVENT")).toHaveLength(shorter);
  expect(lines).toContain("DTSTART:20261201T200000");
  expect(lines.find((line) => line.startsWith("SUMMARY:"))).toContain("The Incredible Hulk");
  for (const line of text.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);

  // Back closes the Plan and leaves the app where it was.
  await page.goBack();
  await expect(plan).toBeHidden();
  await expect(page).not.toHaveURL(/view=plan/);
  await waitForSync(page);
  expect(cspViolations).toEqual([]);
});
