import { expect, test } from "./fixtures";
import type { Page, TestInfo } from "@playwright/test";

import { MCU_CONTENT } from "../../src/lib/catalogue";
import { chooseFilter, markWatchedViaApi, signUpViaApi, uniqueUsername, useOwnClientIp, waitForSync, watchCspViolations, watchedState, type SeedStep } from "./helpers";

/**
 * Package 2.7: the redesigned archive. Cards with one state row, phase groups that fold, three
 * view modes, and the toolbar (filters in a sheet on phones). The sizes (1440, 1366 and 390 px)
 * come from the three Playwright projects.
 */

const movie = (contentId: string): SeedStep => ({ contentId, episode: -1 });
const PHASE_ONE = MCU_CONTENT.filter((item) => item.phase === "Phase One").map((item) => item.id);
const phaseButton = (page: Page, phase: string) => page.getByRole("button", { name: new RegExp(`^${phase} ·`) });
const isPhone = (testInfo: TestInfo) => testInfo.project.name.startsWith("phone");

/** Call `useOwnClientIp` first (each test does, as in the other specs). */
async function openDashboard(page: Page, testInfo: TestInfo, seed: SeedStep[]) {
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  await markWatchedViaApi(page.request, seed);
  await page.goto("/");
  await expect(page.locator(".archive-item").first()).toBeVisible();
}

test("cards: one state row, at most 190 px tall on desktop, and the MCU page at least 40% shorter", async ({ page }, testInfo) => {
  const cspViolations = watchCspViolations(page);
  // The screenshot spec's profile: Phase One and three Phase Two films watched.
  await useOwnClientIp(page, testInfo);
  await openDashboard(page, testInfo, [...PHASE_ONE, "iron-man-3", "thor-dark-world", "winter-soldier"].map(movie));
  // Phase One starts open so the whole MCU list is measured.
  await phaseButton(page, "Phase One").click();
  await expect(page.locator(".timeline-card")).toHaveCount(MCU_CONTENT.length);

  // Each state has one row: watched, open, locked.
  await expect(watchedState(page, "winter-soldier")).toHaveText(/^Watched · /);
  await expect(page.locator("#timeline-item-guardians-1 .card-state").getByRole("button", { name: "Mark watched" })).toBeVisible();
  await expect(page.locator("#timeline-item-age-of-ultron .card-state").getByRole("button", { name: "Needs Guardians of the Galaxy" })).toBeVisible();

  if (!isPhone(testInfo)) {
    const heights = await page.locator(".timeline-card").evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().height));
    expect(Math.max(...heights), "tallest card").toBeLessThanOrEqual(190);
  }
  if (testInfo.project.name === "desktop-1440") {
    // The plan's acceptance: the MCU page was 12,900 px at 1440 px; at least 40% less is 7,740 px.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    console.log(`[desktop-1440] MCU page height in Cards mode, every phase open: ${height}px`);
    expect(height).toBeLessThanOrEqual(7740);
  }
  expect(cspViolations, "Content Security Policy violations").toEqual([]);
});

test("phases: finished ones start folded, the choice is remembered, a search ignores it, and the Next pill opens one", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await openDashboard(page, testInfo, PHASE_ONE.map(movie));

  // Phase One is all watched, so it starts folded; Phase Two is open.
  await expect(phaseButton(page, "Phase One")).toHaveText("Phase One · 6/6");
  await expect(phaseButton(page, "Phase One")).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#timeline-item-iron-man")).toHaveCount(0);
  await expect(phaseButton(page, "Phase Two")).toHaveAttribute("aria-expanded", "true");

  // A search shows every match, folded or not, and the headings stop folding.
  const search = page.getByRole("textbox", { name: "Search this archive" });
  await search.fill("Iron Man");
  await expect(page.locator("#timeline-item-iron-man")).toBeVisible();
  await expect(phaseButton(page, "Phase One")).toHaveCount(0);
  await search.fill("");

  // Opening it is remembered on this device.
  await phaseButton(page, "Phase One").click();
  await expect(page.locator("#timeline-item-iron-man")).toBeVisible();
  await page.reload();
  await expect(phaseButton(page, "Phase One")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#timeline-item-iron-man")).toBeVisible();

  // Folding the phase that holds the next title: the "Next:" pill opens it again and scrolls there.
  await phaseButton(page, "Phase Two").click();
  await expect(page.locator("#timeline-item-iron-man-3")).toHaveCount(0);
  const pill = page.locator(".jump-pill");
  await expect(pill).toContainText("Iron Man 3");
  await pill.click();
  await expect(phaseButton(page, "Phase Two")).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#timeline-item-iron-man-3")).toBeInViewport();
});

test("view modes: each lists every title, marks from its own row, survives a reload, and posters open the drawer", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await openDashboard(page, testInfo, [movie("iron-man")]);
  const views = page.getByRole("group", { name: "View mode" });
  await expect(views.getByRole("button", { name: "Cards" })).toHaveAttribute("aria-pressed", "true");

  // Compact: one row per title, and the row marks a title like the card does.
  await views.getByRole("button", { name: "Compact" }).click();
  await expect(page.locator(".timeline-row")).toHaveCount(MCU_CONTENT.length);
  await expect(page.locator(".timeline-card")).toHaveCount(0);
  const hulk = page.locator("#timeline-item-incredible-hulk");
  await hulk.getByRole("button", { name: "Mark watched" }).click();
  await expect(hulk.locator(".card-state.watched")).toBeVisible();
  if (!isPhone(testInfo)) {
    const heights = await page.locator(".timeline-row").evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
    expect(Math.max(...heights), "compact row height").toBeLessThanOrEqual(58);
  }

  // The choice is kept for this device.
  await waitForSync(page);
  await page.reload();
  await expect(page.locator(".timeline-row")).toHaveCount(MCU_CONTENT.length);
  await expect(views.getByRole("button", { name: "Compact" })).toHaveAttribute("aria-pressed", "true");

  // Posters: a grid of every title; a tap opens the drawer.
  await views.getByRole("button", { name: "Posters" }).click();
  await expect(page.locator(".timeline-poster")).toHaveCount(MCU_CONTENT.length);
  await page.getByRole("button", { name: "Open Iron Man details (Watched)" }).click();
  await expect(page.getByRole("dialog", { name: "Iron Man" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Iron Man" })).toBeHidden();

  await views.getByRole("button", { name: "Cards" }).click();
  await expect(page.locator(".timeline-card")).toHaveCount(MCU_CONTENT.length);
});

test("toolbar: filters sit in one row with their labels on wide screens, in a sheet with a count on phones, and it stays on screen", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await openDashboard(page, testInfo, [movie("iron-man")]);
  const toolbar = page.locator(".archive-toolbar");
  await expect(toolbar).toContainText(`${MCU_CONTENT.length} titles`);

  if (isPhone(testInfo)) {
    const filters = page.locator(".filters-button");
    await expect(filters).toHaveAccessibleName("Filters");
    await chooseFilter(page, "Filter by format", "Movies");
    await expect(filters).toHaveAccessibleName("Filters, 1 active");
    await filters.click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("button", { name: "Reset" }).click();
    await expect(sheet.getByRole("button", { name: `Show ${MCU_CONTENT.length} titles` })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(filters).toHaveAccessibleName("Filters");
  } else {
    // Everything in one row: the filter groups share the search field's line, and each label sits inside its group.
    const searchBox = (await page.locator(".search-field").boundingBox())!;
    for (const name of ["Filter by Doomsday necessity", "Filter by format", "Filter by viewing progress"]) {
      const group = page.getByRole("group", { name });
      const box = (await group.boundingBox())!;
      expect(Math.abs(box.y + box.height / 2 - (searchBox.y + searchBox.height / 2)), `${name} on the search row`).toBeLessThanOrEqual(2);
      const label = (await group.locator(".segmented-label").boundingBox())!;
      const firstButton = (await group.getByRole("button").first().boundingBox())!;
      expect(firstButton.x - (label.x + label.width), `${name}: label next to its buttons`).toBeLessThanOrEqual(8);
    }
    await chooseFilter(page, "Filter by format", "Movies");
    const films = MCU_CONTENT.filter((item) => item.kind === "movie").length;
    await expect(toolbar).toContainText(`${films} of ${MCU_CONTENT.length} titles`);
  }

  // Sticky: far down the list the toolbar sits right under the top bar.
  await page.evaluate(() => window.scrollTo(0, 3000));
  await expect.poll(async () => {
    const bar = (await page.locator(".topbar").boundingBox())!;
    const box = (await toolbar.boundingBox())!;
    return Math.round(box.y - (bar.y + bar.height));
  }).toBeLessThanOrEqual(1);
});
