/**
 * The server-rendered first screen (NEXT_LEVEL_PLAN.md 2.4 step C): the first paint is the
 * dashboard or the sign-in screen, never the "Calibrating the timeline" loading screen, and the
 * page hydrates without warnings.
 */
import { expect, test } from "./fixtures";

import { markWatchedViaApi, signUpViaApi, uniqueUsername, useOwnClientIp, waitForHydration, watchCspViolations, watchHydrationErrors } from "./helpers";

const LOADING_TEXT = "Calibrating the timeline";

test("signed out: the server sends the sign-in screen, and it hydrates without warnings", async ({ page }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  const hydration = watchHydrationErrors(page);
  const cspViolations = watchCspViolations(page);

  const html = await (await page.request.get("/")).text();
  expect(html).toContain("Resume your mission");
  expect(html).not.toContain(LOADING_TEXT);

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Resume your mission" })).toBeVisible();
  // React reports a mismatch while hydrating, so any warning is in the list once it is done. The
  // switch to "Create account" then proves the page is live.
  await waitForHydration(page);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("button", { name: "Initialize profile" })).toBeVisible();
  expect(hydration, "hydration warnings").toEqual([]);
  expect(cspViolations, "Content Security Policy violations").toEqual([]);
});

test("signed in: the first paint is the dashboard with saved progress, and it hydrates without warnings", async ({ page, browser }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  const hydration = watchHydrationErrors(page);
  const cspViolations = watchCspViolations(page);
  const username = uniqueUsername(testInfo);
  // page.request shares the page's cookies, so the session cookie is set for the page too.
  await signUpViaApi(page.request, username);
  await markWatchedViaApi(page.request, [{ contentId: "iron-man", episode: -1 }]);

  const html = await (await page.request.get("/")).text();
  expect(html).not.toContain(LOADING_TEXT);
  expect(html).toContain(username);

  // With JavaScript off, what shows is exactly the server HTML: the dashboard, with Iron Man watched.
  const noScript = await browser.newContext({
    javaScriptEnabled: false,
    viewport: page.viewportSize() ?? undefined,
    storageState: await page.context().storageState(),
  });
  try {
    const staticPage = await noScript.newPage();
    await staticPage.goto("/");
    await expect(staticPage.getByRole("heading", { name: /Road to/ })).toBeVisible();
    await expect(staticPage.locator("#timeline-item-iron-man").getByRole("button", { name: "Watched", exact: true })).toBeVisible();
    await expect(staticPage.locator("#timeline-item-incredible-hulk").getByRole("button", { name: "Mark watched", exact: true })).toBeVisible();
    await expect(staticPage.getByText(LOADING_TEXT)).toHaveCount(0);
  } finally {
    await noScript.close();
  }

  // With JavaScript on: the loading screen never appears, the countdown starts, and the page hydrates cleanly.
  await page.addInitScript((text) => {
    (window as unknown as { sawLoading: boolean }).sawLoading = false;
    new MutationObserver(() => {
      if (document.body?.textContent?.includes(text)) (window as unknown as { sawLoading: boolean }).sawLoading = true;
    }).observe(document, { childList: true, subtree: true, characterData: true });
  }, LOADING_TEXT);
  await page.goto("/");
  await expect(page.locator("#timeline-item-iron-man").getByRole("button", { name: "Watched", exact: true })).toBeVisible();
  // The countdown's digits replace "--" only after hydration, so any mismatch has been reported by now.
  await waitForHydration(page);
  await expect(page.locator(".doom-clock .flap-unit").first()).not.toContainText("-");
  expect(await page.evaluate(() => (window as unknown as { sawLoading: boolean }).sawLoading), "the loading screen appeared").toBe(false);
  expect(hydration, "hydration warnings").toEqual([]);
  expect(cspViolations, "Content Security Policy violations").toEqual([]);

  // It is a live app, not just HTML: a tick shows and is saved.
  await page.locator("#timeline-item-incredible-hulk").getByRole("button", { name: "Mark watched", exact: true }).click();
  await expect(page.locator("#timeline-item-incredible-hulk").getByRole("button", { name: "Watched", exact: true })).toBeVisible();
  await expect(page.locator("main.app-shell")).toHaveAttribute("data-sync", "idle");
});

test("a viewer in a time zone far from the server's also hydrates without warnings", async ({ page, browser }, testInfo) => {
  await useOwnClientIp(page, testInfo);
  await signUpViaApi(page.request, uniqueUsername(testInfo));

  // UTC+14 and UTC-11: Doomsday's local midnight and the server's clock disagree by most of a day.
  for (const timezoneId of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
    const context = await browser.newContext({
      timezoneId,
      viewport: page.viewportSize() ?? undefined,
      storageState: await page.context().storageState(),
      extraHTTPHeaders: { "x-forwarded-for": `10.250.${timezoneId.length}.1` },
    });
    try {
      const viewer = await context.newPage();
      const hydration = watchHydrationErrors(viewer);
      await viewer.goto("/");
      await expect(viewer.getByRole("heading", { name: /Road to/ })).toBeVisible();
      await waitForHydration(viewer);
      await expect(viewer.locator(".doom-clock .flap-unit").first()).not.toContainText("-");
      expect(hydration, `hydration warnings in ${timezoneId}`).toEqual([]);
    } finally {
      await context.close();
    }
  }
});
