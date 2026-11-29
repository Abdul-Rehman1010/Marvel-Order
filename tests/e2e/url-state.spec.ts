/**
 * URL state and the Back button (NEXT_LEVEL_PLAN.md 2.5): the tab, the drawer and the full-screen
 * views live in the query string, Back closes what this app opened, and Forward reopens it.
 */
import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

import { signUpViaApi, uniqueUsername, useOwnClientIp, watchHydrationErrors } from "./helpers";

const search = (page: Page) => new URL(page.url()).search;
const historyLength = (page: Page) => page.evaluate(() => window.history.length);
/** The top bar has a "Lore brief" button on wide screens and an "Open lore brief" icon button on phones. */
const loreButton = (page: Page) => page.getByRole("button", { name: /^(Open )?lore brief$/i }).filter({ visible: true });

test("a link to ?u=xmen&title=logan opens Logan's drawer on the X-Men tab, server-rendered", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  const hydration = watchHydrationErrors(page);
  await signUpViaApi(page.request, uniqueUsername(testInfo));

  await page.goto("/?u=xmen&title=logan");
  const drawer = page.getByRole("dialog", { name: "Logan" });
  await expect(drawer).toBeVisible();
  await expect(page.locator("#xmen-tab")).toHaveAttribute("aria-selected", "true");
  expect(hydration, "hydration warnings").toEqual([]);

  // Opened by a link, not by this app: closing strips the title in place and stays on X-Men.
  await drawer.getByRole("button", { name: "Close details" }).click();
  await expect(drawer).toBeHidden();
  expect(search(page)).toBe("?u=xmen");
  await expect(page.locator("#xmen-tab")).toHaveAttribute("aria-selected", "true");

  // A title alone picks its own tab; an unknown title or view is ignored.
  await page.goto("/?title=logan");
  await expect(page.getByRole("dialog", { name: "Logan" })).toBeVisible();
  await expect(page.locator("#xmen-tab")).toHaveAttribute("aria-selected", "true");
  await page.goto("/?title=not-a-title&view=nonsense");
  await expect(page.getByRole("heading", { name: /Road to/ })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#mcu-tab")).toHaveAttribute("aria-selected", "true");
});

test("a drawer opened in the app closes with Back, stays in the app, and Forward reopens it", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  await page.goto("/");
  const before = await historyLength(page);

  await page.locator("#timeline-item-iron-man .card-visual").click();
  const drawer = page.getByRole("dialog", { name: "Iron Man" });
  await expect(drawer).toBeVisible();
  expect(search(page)).toBe("?title=iron-man");
  expect(await historyLength(page)).toBe(before + 1);

  await page.goBack();
  await expect(drawer).toBeHidden();
  expect(search(page)).toBe("");
  await expect(page.getByRole("heading", { name: /Road to/ })).toBeVisible();

  await page.goForward();
  await expect(drawer).toBeVisible();
  expect(search(page)).toBe("?title=iron-man");

  // Closing from the UI goes Back too, so the next Back does not reopen it.
  await drawer.getByRole("button", { name: "Close details" }).click();
  await expect(drawer).toBeHidden();
  expect(search(page)).toBe("");

  // Switching tabs replaces the entry: tabs are not history.
  const settled = await historyLength(page);
  await page.locator("#xmen-tab").click();
  await expect(page.locator("#xmen-tab")).toHaveAttribute("aria-selected", "true");
  expect(search(page)).toBe("?u=xmen");
  await page.locator("#street-tab").click();
  expect(search(page)).toBe("?u=street");
  expect(await historyLength(page)).toBe(settled);

  // A title on another tab, opened from the command palette while on MCU: the tab switches on the
  // entry below, so Back closes the drawer and stays on the title's tab (as before 2.5).
  await page.locator("#mcu-tab").click();
  expect(search(page)).toBe("");
  await page.getByRole("button", { name: "Search the archive (Ctrl K)" }).click();
  const palette = page.getByRole("dialog", { name: "Search the Doom Flix archive" });
  await palette.getByRole("textbox", { name: "Search the archive" }).fill("Logan");
  await palette.getByRole("textbox", { name: "Search the archive" }).press("Enter");
  const logan = page.getByRole("dialog", { name: "Logan" });
  await expect(logan).toBeVisible();
  expect(search(page)).toBe("?u=xmen&title=logan");
  await page.goBack();
  await expect(logan).toBeHidden();
  expect(search(page)).toBe("?u=xmen");
  await expect(page.locator("#xmen-tab")).toHaveAttribute("aria-selected", "true");
});

test("the lore guide closes with Back and reopens with Forward", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));
  await page.goto("/");

  const guide = page.getByRole("dialog", { name: "Doom Flix guide" });
  await loreButton(page).click();
  await expect(guide).toBeVisible();
  expect(search(page)).toBe("?view=lore");

  await page.goBack();
  await expect(guide).toBeHidden();
  expect(search(page)).toBe("");
  await expect(page.getByRole("heading", { name: /Road to/ })).toBeVisible();

  await page.goForward();
  await expect(guide).toBeVisible();
  expect(search(page)).toBe("?view=lore");

  // Its own Back button closes it the same way.
  await page.getByRole("button", { name: "Back to dashboard" }).click();
  await expect(guide).toBeHidden();
  expect(search(page)).toBe("");
});

test("the account panel and the catch-up wizard are views too", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  const username = uniqueUsername(testInfo);
  await signUpViaApi(page.request, username);
  await page.goto("/");

  await page.getByRole("button", { name: `Open account: ${username}` }).click();
  const panel = page.getByRole("dialog", { name: username });
  await expect(panel).toBeVisible();
  expect(search(page)).toBe("?view=account");

  // The panel's "Catch up" replaces it: one Back closes the wizard and returns to the dashboard.
  await panel.getByRole("button", { name: "Catch up on what you've watched" }).click();
  const wizard = page.getByRole("dialog", { name: "Catch up on what you've watched" });
  await expect(wizard).toBeVisible();
  expect(search(page)).toBe("?view=catchup");
  await page.goBack();
  await expect(wizard).toBeHidden();
  await expect(panel).toBeHidden();
  expect(search(page)).toBe("");
});
