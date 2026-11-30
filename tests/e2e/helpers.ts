import { createHash } from "node:crypto";

import { expect, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";

export const TEST_PASSWORD = "e2e-password-1";

/** A username no earlier test used (3-24 chars; letters, digits, `_` and `-` only). */
export function uniqueUsername(testInfo: TestInfo) {
  const project = testInfo.project.name.replace(/[^a-z0-9]/gi, "").slice(0, 4);
  return `e2e-${project}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 24);
}

/**
 * Makes every request of this test (page loads, fetches and `page.request` calls) come from its
 * own client IP. Sign-up is limited to 5 per hour per IP (package 1.4), and one full run creates
 * more accounts than that from the same machine. The server reads the IP from `x-forwarded-for`,
 * which Vercel sets in production; locally the test can set it. Call it first in each test.
 */
export async function useOwnClientIp(page: Page, testInfo: TestInfo) {
  const digest = createHash("sha256").update(`${testInfo.testId}:${testInfo.retry}:${Date.now()}`).digest();
  const ip = `10.${digest[0]}.${digest[1]}.${digest[2]}`;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": ip });
}

/**
 * Records every Content Security Policy violation the page reports, from the browser console and
 * from `securitypolicyviolation` events. Call before the first navigation; assert the list is
 * empty at the end of the test.
 */
export function watchCspViolations(page: Page) {
  const violations: string[] = [];
  page.on("console", (message) => {
    const text = message.text();
    if (/Content Security Policy|Refused to (load|execute|apply|connect|frame|create)/i.test(text)) violations.push(text);
  });
  page.on("pageerror", (error) => {
    if (/Content Security Policy/i.test(error.message)) violations.push(error.message);
  });
  void page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error(`Content Security Policy violation: ${event.violatedDirective} blocked ${event.blockedURI}`);
    });
  });
  return violations;
}

/**
 * Records every hydration problem React reports (2.4 step C): the server HTML and the first client
 * render must match. Development builds log "Hydration failed …" or "A tree hydrated but …";
 * production builds report minified React errors #418, #419, #421, #422, #423 and #425. Call
 * before the first navigation; assert the list is empty at the end of the test.
 */
export function watchHydrationErrors(page: Page) {
  const problems: string[] = [];
  const isHydrationProblem = (text: string) =>
    /hydrat|server rendered (HTML|text)|didn't match the client|Minified React error #4(18|19|21|22|23|25)/i.test(text);
  page.on("console", (message) => {
    if ((message.type() === "error" || message.type() === "warning") && isHydrationProblem(message.text())) problems.push(message.text());
  });
  page.on("pageerror", (error) => {
    if (isHydrationProblem(error.message)) problems.push(error.message);
  });
  return problems;
}

/**
 * Resolves once React has hydrated the page: it tags each DOM node it takes over with a
 * `__reactFiber$…` key, and every screen of the app has a `<main>` root (2.4 step C).
 */
export async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return Boolean(main && Object.keys(main).some((key) => key.startsWith("__reactFiber$")));
  });
}

/** Creates an account through the API; the session cookie lands in the request's cookie jar. */
export async function signUpViaApi(request: APIRequestContext, username: string) {
  const response = await request.post("/api/auth/signup", { data: { username, password: TEST_PASSWORD } });
  if (!response.ok()) throw new Error(`Sign-up failed (${response.status()}): ${await response.text()}`);
}

export type SeedStep = { contentId: string; episode: number };

/** Marks units watched through the API, one at a time and in order, like the UI does. */
export async function markWatchedViaApi(request: APIRequestContext, steps: SeedStep[]) {
  for (const step of steps) {
    const response = await request.post("/api/progress", { data: { ...step, watched: true } });
    if (!response.ok()) {
      throw new Error(`Seeding ${step.contentId}:${step.episode} failed (${response.status()}): ${await response.text()}`);
    }
  }
}

/**
 * Waits until every progress change made in the page has reached the server. Since package 2.1
 * a tick shows at once and is saved in the background, so a test must wait for this before it
 * reloads or reads progress through the API. (`data-sync` on the app shell is "saving" or
 * "offline" until then.)
 */
export async function waitForSync(page: Page) {
  await expect(page.locator("main.app-shell")).toHaveAttribute("data-sync", "idle");
}

/** Waits for web fonts and for the images currently on screen, then lets layout settle. */
export async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const onScreen = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
    };
    const pending = [...document.images]
      .filter((image) => !image.complete && onScreen(image))
      .map(
        (image) =>
          new Promise<void>((resolve) => {
            const done = () => resolve();
            image.addEventListener("load", done, { once: true });
            image.addEventListener("error", done, { once: true });
            window.setTimeout(done, 10_000);
          }),
      );
    await Promise.all(pending);
  });
  await page.waitForTimeout(300);
}

/** The top bar's account menu button (package 2.6); its name is "Account menu: <username>". */
export const accountMenuButton = (page: Page) => page.getByRole("button", { name: /^Account menu: / });

/** Opens the account panel through the account menu. */
export async function openAccountPanel(page: Page) {
  await accountMenuButton(page).click();
  await page.getByRole("menuitem", { name: /^Account/ }).click();
}

/** Logs out through the account menu. */
export async function logOut(page: Page) {
  await accountMenuButton(page).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
}

/** A card's one state row (package 2.7): "Watched · {date}", "Needs …", "Skipped", "Releases …". */
export const cardState = (page: Page, id: string) => page.locator(`#timeline-item-${id} .card-state`);

/** The state row of a fully watched title (it reads "Watched · {date}"). */
export const watchedState = (page: Page, id: string) => page.locator(`#timeline-item-${id} .card-state.watched`);

/** Removes a title's watched status through its card's "⋯" menu (2.7; it used to be the "Watched" button). */
export async function removeWatched(page: Page, id: string) {
  await page.locator(`#timeline-item-${id}`).getByRole("button", { name: /^More actions for / }).click();
  await page.getByRole("menuitem", { name: "Remove watched status" }).click();
}

/** Opens a phase group if it is folded (2.7: finished phases start collapsed). */
export async function openPhase(page: Page, phase: string) {
  const heading = page.getByRole("button", { name: new RegExp(`^${phase} ·`) });
  if ((await heading.getAttribute("aria-expanded")) === "false") await heading.click();
  await expect(heading).toHaveAttribute("aria-expanded", "true");
}

/**
 * Presses one filter button (2.7). On phones the filters are in a sheet behind "Filters": it is
 * opened first and closed afterwards with its "Show N titles" button.
 */
export async function chooseFilter(page: Page, group: string, option: string) {
  const sheetButton = page.locator(".filters-button");
  const inSheet = await sheetButton.isVisible();
  if (inSheet) await sheetButton.click();
  const scope = inSheet ? page.getByRole("dialog", { name: "Filters" }) : page.locator(".archive-filters");
  await scope.getByRole("group", { name: group }).getByRole("button", { name: option, exact: true }).click();
  if (inSheet) {
    await scope.getByRole("button", { name: /^Show \d+ titles?$/ }).click();
    await expect(scope).toBeHidden();
  }
}
