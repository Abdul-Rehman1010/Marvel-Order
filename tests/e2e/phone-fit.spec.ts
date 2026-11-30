/**
 * Phone sizes the three test projects do not cover (fixed 2026-11-30):
 * - 431–580 px wide (the 440 px "Pro Max" iPhones) gets the phone layout;
 * - in the installed app the top bar is taller by the status bar, and a card the app scrolls to
 *   still clears it;
 * - in landscape (wider than 820 px) nothing sits under the side safe areas (the Dynamic Island).
 *
 * Each test opens its own phone-sized window, so they run once, in the desktop project. Safe-area
 * insets are simulated through Chromium's DevTools protocol (`Emulation.setSafeAreaInsetsOverride`).
 */
import type { Browser, Page, TestInfo } from "@playwright/test";

import { expect, test } from "./fixtures";
import { markWatchedViaApi, signUpViaApi, uniqueUsername, waitForHydration } from "./helpers";

type Insets = { top: number; right: number; bottom: number; left: number };
const IOS_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
let ipCounter = 0;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-1440", "opens its own phone-sized windows; once is enough");
});

/** A signed-in phone window with a few films watched, so the catch-up prompt is not shown. */
async function phone(browser: Browser, testInfo: TestInfo, width: number, height: number, insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 }) {
  ipCounter += 1;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: IOS_UA,
    reducedMotion: "reduce",
    extraHTTPHeaders: { "x-forwarded-for": `10.211.${ipCounter % 250}.${(testInfo.testId.length + width) % 250}` },
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: insets.top, topMax: insets.top, right: insets.right, rightMax: insets.right, bottom: insets.bottom, bottomMax: insets.bottom, left: insets.left, leftMax: insets.left },
  });
  await signUpViaApi(context.request, uniqueUsername(testInfo));
  await markWatchedViaApi(context.request, ["iron-man", "incredible-hulk", "iron-man-2"].map((contentId) => ({ contentId, episode: -1 })));
  await page.goto("/");
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test("phones from 431 to 580 px wide (the 440 px Pro Max) get the phone layout", async ({ browser }, testInfo) => {
  for (const [width, height] of [[440, 956], [480, 1000], [540, 1000]]) {
    const { context, page } = await phone(browser, testInfo, width, height);
    try {
      // Compact tabs: one row of icon-and-label buttons, not the squeezed desktop labels.
      expect((await box(page, ".universe-switch")).height, `tab row height at ${width}`).toBeLessThan(100);
      await expect(page.locator(".universe-switch > button div").first()).toBeHidden();
      // The archive toolbar (2.7): the filters sit in a sheet behind "Filters", and the search field
      // takes the rest of the row beside that button and the view switch.
      await expect(page.locator(".filters-button")).toBeVisible();
      await expect(page.locator(".archive-filters")).toBeHidden();
      const search = await box(page, ".search-field");
      const filters = await box(page, ".filters-button");
      expect(Math.abs(search.y - filters.y), `search and Filters on one row at ${width}`).toBeLessThanOrEqual(1);
      expect(search.width, `search width at ${width}`).toBeGreaterThan(width / 3);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `no sideways scrolling at ${width}`).toBe(width);
      // The drawer is a sheet that starts below the top of the screen.
      await page.locator("#timeline-item-thor .card-visual").click();
      await expect(page.getByRole("dialog", { name: "Thor" })).toBeVisible();
      expect((await box(page, ".detail-drawer")).y, `drawer top at ${width}`).toBeGreaterThanOrEqual(20);
    } finally {
      await context.close();
    }
  }
});

test("in the installed app, a card the app scrolls to clears the taller top bar", async ({ browser }, testInfo) => {
  // iPhone 17 Pro size with the status bar / Dynamic Island inset of an installed (home-screen) app.
  const { context, page } = await phone(browser, testInfo, 402, 874, { top: 62, right: 0, bottom: 34, left: 0 });
  try {
    expect((await box(page, ".topbar")).height).toBe(64 + 62);
    await page.evaluate(() => window.scrollTo(0, 2600));
    await page.locator(".jump-pill").click();
    await expect.poll(async () => {
      const bar = await box(page, ".topbar");
      const card = await box(page, "#timeline-item-thor");
      return Math.round(card.y - (bar.y + bar.height));
    }, { message: "the card's top is below the top bar" }).toBeGreaterThanOrEqual(0);
  } finally {
    await context.close();
  }
});

test("in landscape, nothing sits under the side safe areas", async ({ browser }, testInfo) => {
  // A Pro Max on its side: 956×440, with the Dynamic Island's inset on both sides.
  const insets = { top: 0, right: 62, bottom: 21, left: 62 };
  const { context, page } = await phone(browser, testInfo, 956, 440, insets);
  try {
    const right = 956 - insets.right;
    for (const selector of [".topbar .brand-lockup", ".up-next-copy", ".status-strip", ".universe-switch", ".timeline-card"]) {
      const element = await box(page, selector);
      expect(element.x, `${selector} left edge`).toBeGreaterThanOrEqual(insets.left);
      expect(element.x + element.width, `${selector} right edge`).toBeLessThanOrEqual(right);
    }
    const account = await box(page, ".account-menu .operator-name");
    expect(account.x + account.width, "account button right edge").toBeLessThanOrEqual(right);
  } finally {
    await context.close();
  }
});
