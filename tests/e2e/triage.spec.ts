import { expect, test } from "./fixtures";

import { MCU_CONTENT } from "../../src/lib/catalogue";
import { indexOf } from "../../src/lib/engine/state";
import { DOOMSDAY, missionStats } from "../../src/lib/missions";
import { compareTriage } from "../../src/lib/triage";
import { signUpViaApi, uniqueUsername, useOwnClientIp, waitForSync, watchCspViolations } from "./helpers";

/**
 * Package 3.2's acceptance: at 14% readiness with the default budget (2 hours a night) the dialog
 * shows the full path not fitting and the Essential path's numbers; switching unlocks the essential
 * titles after the skipped ones. A skip only unlocks (2026-12-01), so readiness stays where it was
 * and the strip adds the Essential path's time left. The browser's clock is pinned to 1 December.
 * Since 3.3 the dialog opens from the Plan, which comes back when it closes.
 */
function stateAt(percent: number) {
  const ids: string[] = [];
  const rows = () => ids.map((contentId) => ({ contentId, episode: -1, watchedAt: "", backfilled: false }));
  for (const entry of MCU_CONTENT.filter((candidate) => candidate.required)) {
    if (missionStats(DOOMSDAY, indexOf({ rows: rows(), skips: [] })).percent >= percent) break;
    if (entry.kind !== "movie") throw new Error("the 14% prefix is films only");
    ids.push(entry.id);
  }
  return { ids, state: { rows: rows(), skips: [] } };
}

test("at 14% the Essential path dialog compares both paths; switching unlocks, readiness stays, and the way back works", async ({ page }, testInfo) => {
  const cspViolations = watchCspViolations(page);
  await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  const { ids, state } = stateAt(14);
  const seeded = await page.request.post("/api/progress", { data: { action: { type: "bulk", watch: ids, skip: [], backfilled: false } } });
  expect(seeded.ok()).toBe(true);
  const expected = compareTriage(DOOMSDAY, state, 17, 34);
  await page.goto("/");

  const readiness = page.locator(".strip-readiness");
  await expect(readiness).toContainText("14%");
  await page.locator(".pace-chip").click();
  const plan = page.getByRole("dialog", { name: "Your plan for Doomsday" });
  await plan.getByRole("button", { name: "Compare the Essential path" }).click();
  await expect(page.getByRole("dialog", { name: "Can you make it by December 18, 2026?" })).toBeVisible();
  // The heading (its name) changes on the confirmation step, so the rest finds it by role alone
  // (the Plan is not drawn while the dialog is open).
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel(/I have about/)).toHaveValue("34");
  await expect(dialog.getByRole("region", { name: "Full path" })).toContainText("hours short");
  const essential = dialog.getByRole("region", { name: "Essential path" });
  await expect(essential).toContainText(String(expected.essential.toWatch.length));
  await page.screenshot({ path: testInfo.outputPath("triage-dialog.png") });

  await dialog.getByRole("button", { name: "Switch to the Essential path" }).click();
  await expect(dialog.getByRole("list", { name: "Titles to skip" }).getByRole("listitem")).toHaveCount(expected.wouldSkip.length);
  await dialog.getByRole("button", { name: `Skip ${expected.wouldSkip.length} titles` }).click();
  await expect(page.getByRole("heading", { name: /^Skip \d+ recommended titles\?$/ })).toBeHidden();
  // Back on the Plan; close it.
  await expect(plan).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(plan).toBeHidden();

  // The skipped titles' time still counts; the strip adds the Essential path's own figure.
  await expect(readiness).toContainText("14%");
  await expect(page.locator(".strip-essential")).toContainText("Essential path ·");
  // The next essential title is open now (the billboard offers it).
  const next = expected.essential.toWatch[0];
  await expect(page.locator(".up-next").getByRole("heading", { name: next.title })).toBeVisible();
  await waitForSync(page);
  const saved = await (await page.request.get("/api/progress")).json();
  expect(saved.state.skips.map((skip: { reason: string }) => skip.reason)).toEqual(expected.wouldSkip.map(() => "triage"));

  // Back to the full path from the Plan.
  await page.locator(".pace-chip").click();
  await plan.getByRole("button", { name: "Essential path settings" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Back to the full path" }).click();
  await expect(page.getByRole("heading", { name: "Back on the full path" })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText(`${expected.wouldSkip.length} titles un-skipped.`);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(plan).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".strip-essential")).toHaveCount(0);
  expect(cspViolations).toEqual([]);
});
