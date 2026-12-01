/**
 * `GET /api/share-card` (package 3.5): a 1200×630 PNG for a signed-in user, 401 otherwise.
 * Every test uses its own temp FILE database under `.tmp/test-dbs-share-card/`.
 */
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { apiRequest, cleanUpApps, newApp, prepareDatabaseFolder, removeAppDatabases, signUp } from "../helpers/api-app";

const FOLDER = prepareDatabaseFolder("test-dbs-share-card");
afterEach(cleanUpApps);
afterAll(removeAppDatabases);

/** Width and height from a PNG's IHDR chunk. */
function pngSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("GET /api/share-card", () => {
  it("returns a 1200×630 PNG for a signed-in user, for both variants and with the name", async () => {
    const app = await newApp(FOLDER);
    const { cookie } = await signUp(app, "card_owner", "card-password-1");
    await app.postProgress(apiRequest("/api/progress", { action: { type: "bulk", watch: ["iron-man", "incredible-hulk"], skip: [], backfilled: false } }, { cookie }));

    for (const query of ["", "?variant=progress", "?variant=wrapped&name=1&tz=Asia/Karachi", "?variant=wrapped&tz=Not/AZone"]) {
      const response = await app.shareCard(apiRequest(`/api/share-card${query}`, undefined, { cookie, method: "GET" }));
      expect(response.status, query).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(response.headers.get("cache-control")).toContain("no-store");
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect([...bytes.slice(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
    }
  }, 60_000);

  it("is 401 without a session and 400 for an unknown variant", async () => {
    const app = await newApp(FOLDER);
    const signedOut = await app.shareCard(apiRequest("/api/share-card", undefined, { method: "GET" }));
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get("content-type")).toContain("application/json");

    const { cookie } = await signUp(app, "card_viewer", "card-password-1");
    const unknown = await app.shareCard(apiRequest("/api/share-card?variant=poster", undefined, { cookie, method: "GET" }));
    expect(unknown.status).toBe(400);
  });
});
