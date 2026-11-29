/**
 * The specs' `test`, with one change: the page's `goto` and `reload` also wait until React has
 * hydrated the page (2.4 step C).
 *
 * Since step C the server sends the finished dashboard or sign-in screen, so its buttons are
 * visible before the JavaScript has run. A click on them then does nothing, and a screenshot
 * catches the countdown's "--" placeholder. Waiting for hydration after every navigation keeps the
 * specs testing the live app, as they did when the first paint was a loading screen.
 */
import { test as base } from "@playwright/test";

import { waitForHydration } from "./helpers";

export { expect } from "@playwright/test";

export const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (...args: Parameters<typeof goto>) => {
      const response = await goto(...args);
      await waitForHydration(page);
      return response;
    };
    page.reload = async (...args: Parameters<typeof reload>) => {
      const response = await reload(...args);
      await waitForHydration(page);
      return response;
    };
    await provide(page);
  },
});
