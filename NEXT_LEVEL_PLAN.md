# Doom Flix — "Next Level" implementation plan

*Version of 2026-11-15, latest. If your copy has no §8 ("Which model runs each work package") it is an older one. This version adds: the model assignment (§8); the migration race fix and production backup step (0.5); handling of unrecognised saved rows (§4.4); the "never discard the queue" rule (§4.6); the M0 and stricter M1 gates (§6).*

## 0. Context

Doom Flix (`d:\Doomflix`, Next.js 16.3.5 / React 19 / libSQL) is a spoiler-safe Marvel watch-order tracker built around a countdown to *Avengers: Doomsday* (2026-12-18). A full review on 2026-11-15 (code read end to end, app run against a scratch database, screenshots at 1440 / 1366 / 390 px) found a strong product with four structural problems:

1. **The premise expires in 33 days.** The release date is hard-coded in three files and nothing is designed for the day after.
2. **Starting takes 100+ clicks.** 103 required checkpoints, one click and one server round trip each, episodes strictly one at a time, no bulk action.
3. **The list is buried.** At 1440×900 the first title card starts 1,379 px down a 12,900 px page; each card stacks three full-width bars.
4. **The progress rules have real bugs and no tests.** Un-watching wipes unrelated progress, leaves orphaned rows, and runs ~59 separate deletes with no transaction. An independent check of the redesign in §4.4 (2026-11-15) confirmed it reproduces today's prerequisites for all 92 titles and turned up one more live bug, listed in 1.3.

This plan turns every recommendation from that review into ordered work packages that an implementing agent can execute without the original conversation. It also carries the shareable roadmap (§1), which is published as a page in work package 0.1.

**Changes from the review, made deliberately:** the "skipped" state moves earlier (the catch-up wizard needs it); the Stats view moves earlier (Wrapped depends on it); posters stay bundled by default (offline support needs same-origin art, see decision D2); Tailwind stays as the CSS reset only (removing it would change base styles everywhere).

---

## 1. Roadmap at a glance (the shareable roadmap)

Dates are targets counted from 2026-11-15; M0–M3 must land before the film releases.

| Milestone | Target | What the user gets | Work packages |
| --- | --- | --- | --- |
| **M0 Foundations** | Nov 17 | Nothing visible. Tests, CI, screenshots, migrations: the safety net for everything after. | 0.1–0.6 |
| **M1 Correct and safe** | Nov 20 | Progress can no longer be lost or orphaned; accounts get throttling, recovery, password change, deletion. | 1.2–1.6 |
| **M2 Fast start, fast flow** | Nov 29 | Catch up in under a minute; skip a title without getting stuck; instant ticks with Undo; "Up next" with one-tap marking on the first screen; denser cards; shareable links; Back button works. | 2.1–2.8 |
| **M3 The deadline** | Dec 10 | Doomsday becomes a mission with a finale checkpoint; Essential-path triage; a dated nightly schedule; stats, achievements, Doomsday Wrapped and a share card. | 3.1–3.5 |
| **M4 Reach** | early Jan | Try without an account; mobile app shell; works offline; push reminders. | 4.1–4.4 |
| **M5 Depth** | Jan–Feb | Auto-refreshed catalogue and real where-to-watch; post-credit counts, trailers, notes, character threads; interactive timeline map; "Road to Secret Wars". | 5.1–5.5 |

Status is tracked in the in-repo copy of this plan (work package 0.1) by ticking each package's acceptance list.

---

## 2. Ground rules for every implementing agent

1. **Read before writing.** `AGENTS.md` is binding: this Next.js version differs from training data. Before using any Next API, read the bundled doc. Root: `node_modules/next/dist/docs/01-app/`.

   | Topic | Doc (relative to that root) |
   | --- | --- |
   | Reading the session cookie in a Server Component | `03-api-reference/04-functions/cookies.md` (`cookies()` is async; it makes the route dynamic), `02-guides/authentication.md` (§ Database Sessions, § Data Access Layer) |
   | Server/client split, hydration | `01-getting-started/05-server-and-client-components.md`, `02-guides/preventing-flash-before-hydration.md` |
   | Route handlers | `01-getting-started/15-route-handlers.md`, `03-api-reference/03-file-conventions/route.md` |
   | URL state without navigation | `02-guides/single-page-applications.md` § "Shallow routing on the client", `03-api-reference/04-functions/use-search-params.md` |
   | Security headers, CSP | `03-api-reference/05-config/01-next-config-js/headers.md`, `02-guides/content-security-policy.md` § "Without Nonces" |
   | Request interception (only if needed) | `03-api-reference/03-file-conventions/proxy.md` (`middleware` was renamed `proxy`) |
   | Manifest, service worker, web push | `02-guides/progressive-web-apps.md`, `02-guides/offline-support.md` |
   | Tests | `02-guides/testing/vitest.md`, `02-guides/testing/playwright.md` |
   | Generated images | `03-api-reference/04-functions/image-response.md` |
   | Error files | `01-getting-started/10-error-handling.md`, `03-api-reference/03-file-conventions/error.md`, `not-found.md` |
   | Optimistic UI patterns | `02-guides/interactive-apps.md` |

2. **Never touch the owner's data.** `marvel-vault.db` in the repo root is the owner's real local database. Every dev server, test and script run by an agent must set `TURSO_DATABASE_URL=file:.tmp/<name>.db` (`.tmp/` is git-ignored in 0.3). Before running any `db:*` script, confirm no `.env` / `.env.local` points at a remote database.
3. **One work package at a time, in order.** Packages list their dependencies. Finish a package's acceptance list before starting the next.
4. **Definition of done for every package:** `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` all pass; for any UI change, `npm run shots` is run and the screenshots are looked at (1440×900, 1366×768, 390×844); the in-repo plan's acceptance boxes are ticked with a one-line implementation note.
5. **Git.** Do not commit or push unless the owner asks. Never rewrite history.
6. **Stability contracts.** Content IDs never change (they are database keys). Existing `progress` rows must keep working. Keep the visual identity: the `:root` tokens, fonts and green cinematic look in `src/app/globals.css`.
7. **Styling convention.** New UI uses the existing semantic-class CSS (e.g. `.timeline-card`), not Tailwind utilities. `@import "tailwindcss"` stays because its reset is load-bearing.
8. **Dependencies.** Only add what a package names. Prefer no new runtime dependency.
9. **Copy.** Actions and errors use plain words ("Mark watched", "Skip"); the in-universe flavour ("transmission", "operator") stays in headings and eyebrows only.
10. **Minimum text size** is 11 px everywhere; touch targets are at least 44×44 px on phones.
11. **Watch-link handling is off limits.** Do not edit `src/lib/watch-links.ts` or `public/watch-links.csv`, and do not add tests for them. The owner will change this themselves once the plan is complete (see §9, Future plans).

---

## 3. Owner decisions (defaults are chosen so work is never blocked)

| # | Decision | Default used unless the owner says otherwise |
| --- | --- | --- |
| D1 | Which required titles are "Essential" (3.2) | Decided 2026-12-01: the owner's final list (40 essential, 15 recommended) in `src/lib/catalogue/tiers.ts`, which replaces the draft in 3.2. |
| D2 | TMDB as a data source (5.1) | Dev-time script only, needs `TMDB_API_KEY`; skipped if absent. Posters stay bundled in `public/`. |
| D3 | Analytics | Off. If opted in, add `@vercel/analytics` in `layout.tsx` only. |
| D4 | Push reminders (4.4) | Built behind env vars; nothing is sent until VAPID keys and a cron secret exist. |
| D5 | "Road to Secret Wars" date and required set (5.4) | Placeholder mission, hidden until the owner confirms. |
| D6 | Password length | Minimum 8 for new passwords; existing accounts keep working. |
| D8 | *Avengers: Doomsday* poster, backdrop, runtime | Generated placeholder art and "TBD" runtime until supplied. |

---

## 4. Target architecture (shared by all packages)

### 4.1 Vocabulary

- **Unit**: one tickable thing: a movie, a special, or one episode.
- **Watched row**: a row in `progress` (`episode = -1` for a movie/special).
- **Skipped**: the user chose not to watch a title; stored in a new `skips` table.
- **Satisfied**: a title is fully watched *or* skipped. Locks look at "satisfied"; watch-time statistics look at "watched".
- **Backfilled**: a watched row created by catch-up/bulk, not by watching now. Pace and streak statistics ignore backfilled rows.
- **Viewing state**: `{ rows, skips }` for one user. **Viewing index**: the lookup sets derived from it.

### 4.2 File layout

```
src/lib/catalogue/   types.ts  mcu.ts  xmen.ts  street.ts  tiers.ts  extras.ts  index.ts
src/lib/engine/      graph.ts  state.ts  reducer.ts  stats.ts  release.ts  format.ts
                     schedule.ts  achievements.ts  wrapped.ts  map-layout.ts
src/lib/missions.ts
src/lib/content.ts   # becomes a re-export barrel so existing imports keep compiling; deleted in 5.5
src/lib/db.ts  migrations.ts  session.ts  progress-store.ts  rate-limit.ts  http.ts  account.ts
src/lib/first-screen.ts  session-cookie.ts  use-hydrated.ts   (2.4 step C: what the server reads for the first render)
src/lib/client/      gateway.ts  use-progress.ts  use-url-state.ts  prefs.ts
src/components/nexus/  (marvel-nexus.tsx was split into this folder in 2.4 step A; the shell is nexus-app.tsx)
src/styles/          tokens.css base.css topbar.css carousel.css hero.css dashboard.css archive.css overlays.css drawer.css
                     toasts.css palette.css footer.css loading.css auth.css responsive.css lore.css   (split of globals.css, 2.4; imported in this order)
                     page-top.css   (2.6: billboard, status strip, account menu)
                     archive-views.css   (2.7: toolbar, filter sheet, phase headings, cards, compact rows, posters)
                     missions.css   (3.1: poster placeholder, finale badge, the clock after the countdown)
                     plan.css   (3.3: the Plan)
                     stats.css   (3.4: Stats and the achievement moment; imported last)
tests/unit  tests/api  tests/e2e
scripts/             catalogue-check.mjs  sync-tmdb.mjs  (existing: reset-users.mjs, extract-poster-tints.mjs)
```

### 4.3 Data model (migrations, added by the package named)

`src/lib/migrations.ts` holds an ordered list; `ensureDatabase()` applies the missing ones and records them in `schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`.

| Version | Package | Change |
| --- | --- | --- |
| 1 | 0.5 | Baseline: today's three `CREATE TABLE IF NOT EXISTS` plus two indexes, unchanged. |
| 2 | 1.3 | `ALTER TABLE progress ADD COLUMN backfilled INTEGER NOT NULL DEFAULT 0`; `CREATE TABLE skips (user_id TEXT NOT NULL, content_id TEXT NOT NULL, reason TEXT NOT NULL DEFAULT 'manual', skipped_at TEXT NOT NULL, PRIMARY KEY (user_id, content_id))` |
| 3 | 1.4 | `CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)` |
| 4 | 1.5 | `ALTER TABLE users ADD COLUMN recovery_hash TEXT`; `ALTER TABLE users ADD COLUMN prefs TEXT NOT NULL DEFAULT '{}'` |
| 5 | (owner, 2026-12-01) | Data only: a skip on `hawkeye` for every account already past it (see the record, "Migration 5"). |
| 5 → next free | 5.2 | `CREATE TABLE title_notes (user_id TEXT NOT NULL, content_id TEXT NOT NULL, rating INTEGER, note TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (user_id, content_id))` |
| 6 → next free | 4.4 | `CREATE TABLE push_subscriptions (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL)` |

Do not rely on `ON DELETE CASCADE` (SQLite only enforces it when foreign keys are switched on per connection). Account deletion and `scripts/reset-users.mjs` delete from every table explicitly; update the script whenever a table is added.

### 4.4 Rules engine (pure, no I/O; used by server, client and guest mode)

`src/lib/engine/graph.ts`

- Each universe has a policy. `mcu` and `xmen` are **release-chain**: a title directly requires every earlier `required` title in its own universe list. `street` is **explicit**.
- Per-title overrides live on the catalogue item: `requires: string[]` replaces the policy result; `alsoRequires: string[]` adds to it.

  | Title | Override |
  | --- | --- |
  | `deadpool` | `requires: ["xmen-2000"]` |
  | `deadpool-2` | `requires: ["deadpool"]` |
  | `moon-knight` | `requires: []` |
  | `multiverse-of-madness` | `alsoRequires: ["xmen-2000"]` |
  | `hawkeye` | `requires: ["endgame"]` |
  | every other Street title | `requires` = its list in today's `STREET_PREREQUISITE_IDS` |

- Computed once at module load: `DIRECT` (id → direct prerequisite ids), `ANCESTORS` (id → all transitive prerequisites, in watch order), `DESCENDANTS` (id → every title that transitively depends on it). Module load throws if an id is unknown or the graph has a cycle.
- Exports: `directPrerequisites(id)`, `prerequisiteChain(id)` (replaces `getPrerequisiteChain`, same output), `dependents(id)`, `reducedEdges()` (transitive reduction, for the map in 5.3).
- Verified on 2026-11-15 by running both against the live catalogue: these rules reproduce today's direct **and** transitive prerequisite sets for all 92 titles, order included. Spot values to assert (they grow by one where relevant once 3.1 adds the finale): prerequisites — `endgame` 21, `multiverse-of-madness` 30, `hawkeye` 22, `echo` 23, `deadpool` 1, `deadpool-2` 2, `logan` 8, `deadpool-wolverine` 10, `born-again-1` 7, `visionquest` 44 (43 since Secret Invasion became optional on 2026-12-01), `moon-knight` 0; dependents — `iron-man` 60, `xmen-2000` 41 (13 X-Men + 28 MCU), `endgame` 39. No optional title has dependents.

`src/lib/engine/state.ts`

```ts
type ProgressRow = { contentId: string; episode: number; watchedAt: string; backfilled: boolean };
type SkipRow     = { contentId: string; reason: "manual" | "triage"; skippedAt: string };
type ViewingState = { rows: ProgressRow[]; skips: SkipRow[] };          // serialisable
type ViewingIndex = { watched: ReadonlySet<string>; skipped: ReadonlySet<string> }; // watched keys are "id:episode"
indexOf(state): ViewingIndex
isWatchedComplete(item, index)   // today's itemComplete; always false for a dataPending series (never "complete" via an empty list)
isSatisfied(item, index)         // watched-complete OR skipped
isOutstanding(item, index)       // !isSatisfied — what "remaining", "next up" and "unwatched" mean from now on
missingPrerequisite(item, index) // earliest unsatisfied title in ANCESTORS[item.id] (same answer as today for skip-free states)
lockReason(item, index, now)     // { kind: "prerequisite", item } | { kind: "unreleased", date } | { kind: "pending" } | null
outOfOrderTitles(state)          // titles that have watched rows while an ancestor is unsatisfied (left behind by the old bugs)
```

Locks check **every transitive prerequisite**, not only the direct ones. For states without skips this is identical to today. With skips it matters in the Street graph, where direct lists are not transitive: skipping *Daredevil* S2 must not unlock *The Punisher* S1 while *Daredevil* S1 is still unwatched.

`kind: "pending"` applies to a series flagged `dataPending` (its episode list is unknown, so it cannot be ticked). The server enforces it too (it does not today). A movie with an unknown runtime is **not** pending: it is one tickable unit that shows "TBD". Catalogue invariant: no required series is `dataPending`.

**Stored rows the catalogue does not recognise.** A saved row or skip may name a title id, or an episode number, that the current catalogue does not have (a title removed or an episode list shortened later). The engine must never throw on these and never delete them: `indexOf`, `applyAction`, the statistics and the server's read path all ignore such rows, the persistence layer leaves them in the database untouched, and `GET /api/progress` reports their ids in `unrecognised: string[]` so the problem is visible. (The graph still throws at module load for an unknown id **in the catalogue's own `requires` lists**; that is a build-time mistake, not user data.)

`src/lib/engine/release.ts`: `isReleased(item, now)` compares against `Date.parse(item.releaseDate + "T00:00:00Z")`. Client and server both use it (today they use different local midnights). Every place that prints a release date formats it with `timeZone: "UTC"` so the label matches the lock; the "Scheduled transmission: releases …" message in today's `unlockReason` does not, and would show the previous day west of UTC. Nothing in the catalogue is unreleased on 2026-11-15, so tests inject `now` (for example 2026-10-01, when `visionquest` is still two weeks away).

`src/lib/engine/reducer.ts`

```ts
type Action =
  | { type: "watch";    contentId: string; episode: number }
  | { type: "unwatch";  contentId: string; episode: number }
  | { type: "watchAll"; contentId: string }                       // every remaining unit of one title
  | { type: "skip";     contentId: string; reason?: "manual" | "triage" }
  | { type: "unskip";   contentId: string }
  | { type: "bulk";     watch: string[]; skip: string[]; skipReason?: "manual" | "triage"; backfilled: boolean }
  | { type: "import";   rows: ProgressRow[]; skips: SkipRow[] };  // guest claim / JSON import

type Outcome =
  | { ok: true; state: ViewingState; addedRows: ProgressRow[]; removedKeys: string[];
      addedSkips: SkipRow[]; removedSkips: string[]; cleared: string[] /* other titles whose progress was removed */ }
  | { ok: false; code: "locked" | "unreleased" | "pending" | "episode-order" | "has-dependents" | "unknown-title" | "unknown-episode" | "invalid";
      message: string; contentId?: string; missingId?: string /* the prerequisite to go and watch */ };
// "import" additionally returns rejected: { contentId, episode, reason }[] (see below)

applyAction(state, action, now): Outcome
```

Semantics:

- **Unit validation (watch and unwatch)**: movies and specials accept only `episode: -1`; a series accepts only its own episode numbers. Anything else fails with `unknown-episode` and changes nothing. (Today `unwatch` with a bogus episode on a film keeps the film and wipes every later title.)
- **watch**: the title must have no `lockReason`; a lock failure reports both the title and `missingId`. Series: episode N needs episode N−1 watched. Movies/specials use `episode: -1`. Watching an already-watched unit is a successful no-op that leaves the existing row's timestamp and `backfilled` flag untouched (makes retries safe; today a repeat overwrites `watched_at`). When a skipped title becomes fully watched its skip row is removed.
- **unwatch(id, k)**: removes that row; for a series also removes episodes greater than k. If the title is then not satisfied, removes **all watched rows** (complete or partial) of every title in `DESCENDANTS[id]` and reports those titles in `cleared`. Skips are never removed by this. Un-watching an absent row is a successful no-op **with no cascade**. Un-watching is allowed on a locked title, so rows that are out of order can always be removed.
- **skip**: a declaration that the user will not watch the title. It has **no precondition** (a locked title can be skipped; that is what lets triage skip the whole non-essential set up front). Keeps any watched episodes. Idempotent. A skip is removed automatically only when the title becomes fully watched.
- **unskip**: removes the skip. It **never clears anything**: if the title would then be unsatisfied while any descendant has watched rows, the action fails with code `has-dependents` and the UI tells the user to mark the title watched instead (or remove the later progress first).
- **watchAll / bulk**: `bulk` applies all its skips first (order irrelevant), then sorts its watch ids in graph order (release date breaks ties) and applies watch-all-units one title at a time against the accumulating state. If any title is not allowed at its turn the whole action fails, changes nothing, and names both the title and its `missingId`. An id present in both `watch` and `skip` is `invalid`. Units already watched are left exactly as they are; new rows get `backfilled` from the action and all share the action's `now` as `watchedAt` (graph order is the tie-break wherever order matters).
- **import** (best effort, never all-or-nothing): applies the supplied skips, then the supplied rows one by one in `watchedAt` order (graph order breaks ties) through the normal `watch` rule. Rows that are not allowed are left out and returned in `rejected` with the reason, so clock skew or a later change to the catalogue's rules cannot discard a whole profile. Accepted rows keep their original timestamps and flags. Importing merges with what the account already has and is idempotent (two valid states merged are still valid).

`src/lib/engine/stats.ts`: today's `getStats` moved here and extended. Series flagged `dataPending` contribute 0 units and 0 runtime (their episodes cannot be ticked). For a skipped title, its watched units count as watched and its **unwatched** units stay in "remaining": a skip only unlocks later titles, and the time comes off only when it is watched (owner decision, 2026-12-01; until then skipped units were left out of the totals, the remaining figures and the percentage). Percent = watched runtime ÷ total runtime, capped at 99 until every counted title is fully watched, then 100; `complete` means fully watched, a skip does not count. Returns `skippedTitles`, `skippedUnits` and `skippedRuntime` as well: the part of what remains that is skipped.

`src/lib/engine/format.ts`: `formatDuration(seconds)` → `"124h 14m"`, `"2h 06m"`, `"45m"`; `"TBD"` for unknown. Replaces every `formatRuntime(...).replace(" 00s", "")` call (the data is minute-level; the seconds were always `00`).

### 4.5 Server API

All state-changing handlers call `assertSameOrigin(request)` (403 when an `Origin` header is present and its host differs from the request host) and return typed errors: rule failures are HTTP 409 `{ error, code, contentId?, missingId? }`; validation failures 400; anything unexpected is logged and returned as a generic 500 (today any thrown message leaks as a 409).

| Route | Purpose |
| --- | --- |
| `GET /api/progress` | `{ user, state: { rows, skips }, databaseMode }` |
| `POST /api/progress` | Body `{ action: Action, confirmCleared?: string[] }` → `{ state }`. Also accepts today's `{ contentId, episode, watched }` and maps it to watch/unwatch. If `confirmCleared` is present and the action would clear a title that is not in it, nothing is written and the reply is 409 `{ code: "confirm-required", cleared, state }`; the client shows the confirmation again with the fresh list. This covers a second device having added progress the first one has not seen. Requests without the field (today's client, until 2.1 ships) are applied without this check. |
| `POST /api/progress/import`, `GET /api/progress/export` | Guest claim and JSON backup (4.1). |
| `POST /api/auth/signup`, `login`, `logout`, `recover` | `signup` also returns a one-time `recoveryCode`. |
| `POST /api/account/password`, `POST /api/account/recovery-code`, `POST /api/account/sessions/revoke`, `DELETE /api/account` | Account panel (1.5). All require the current password. |
| `GET /api/share-card` | PNG for the signed-in user (3.5). |
| `PUT /api/notes/[contentId]` | Rating and private note (5.2). |
| `POST` / `DELETE /api/push/subscription`, `GET /api/cron/reminders` | Push (4.4). |

Persistence (`src/lib/progress-store.ts`): one function `applyUserAction(userId, action, confirmCleared)` that, inside a single interactive write transaction, reads the user's rows and skips, calls `applyAction`, writes only the diff, commits and returns the new state. Shape (the `@libsql/client` 0.18 API, same for `file:` and remote URLs):

```ts
await ensureDatabase();                       // before the transaction, never inside it
const tx = await db.transaction("write");     // pass the mode explicitly
try {
  const [rows, skips] = await tx.batch([selectProgress, selectSkips]);
  const outcome = applyAction(toState(rows, skips), action, new Date());
  if (!outcome.ok) return outcome;            // finally rolls back
  if (writes.length) await tx.batch(writes);  // multi-row INSERT ... ON CONFLICT DO NOTHING; DELETE ... WHERE content_id IN (...)
  await tx.commit();
  return outcome;
} finally { tx.close(); }                     // no-op after commit, otherwise rolls back
```

That is three round trips on a remote database instead of today's 59+. Do nothing slow between `transaction()` and `commit()`. A `SQLITE_BUSY` error is retried up to three times with a short delay instead of surfacing as a 500. A plain `db.batch` is not enough here: it is atomic but cannot read, decide, then write.

### 4.6 Client state

`src/lib/client/use-progress.ts` owns progress for the whole app:

- `confirmed`: the last state the server returned. `outbox`: actions not yet acknowledged. The state the UI renders is `outbox` folded over `confirmed` with `applyAction`.
- `dispatch(action)` validates locally with `applyAction`; on failure it returns the error for a toast; on success it appends to the outbox, the UI updates immediately, and a single drain loop posts actions one at a time in order.
- Drain results: 200 → replace `confirmed`, drop the action. 409 `confirm-required` → drop that action, replace `confirmed`, reopen the confirmation with the server's list. Any other 409/400 → drop **only the rejected action**, replace `confirmed` (refetch if the body has no state), then re-check each remaining queued action against the new state with `applyAction`, in order: the ones that still apply stay queued and keep syncing; the ones that no longer apply are removed. Show one message naming the rejected action and every action removed with it ("Couldn't save: Thor — needs Iron Man 2. Also not saved: Captain America: The First Avenger"), so nothing disappears silently. Never discard the queue wholesale: with offline mode it can hold a whole evening of ticks. 401 → sign-out screen. Network failure or 5xx → keep the outbox, set `status: "offline"`, retry with backoff (2 s, 5 s, 15 s, 60 s) and on the `online` and `visibilitychange` events.
- `src/lib/client/gateway.ts` defines `ProgressGateway { load(), send(action) }` with a remote implementation (fetch) and, in 4.1, a local one (localStorage). The existing `request` prop on `MarvelNexus` is the seam to replace.

`src/lib/client/use-url-state.ts`: query parameters are the source of truth for navigation-like state: `u` (`mcu` | `xmen` | `street`), `title` (content id; opens the drawer and switches universe), `view` (`lore` | `stats` | `plan` | `map` | `wrapped` | `account` | `catchup`). Opening an overlay calls `window.history.pushState`; closing from the UI calls `history.back()` when this session pushed the entry, otherwise `replaceState` to strip the parameter; switching universe uses `replaceState`. Read with `useSearchParams()` inside a `<Suspense>` boundary. This replaces `useHistoryClose` (which hard-codes `?lore`).

`src/lib/client/prefs.ts`: per-device preferences in localStorage behind `useSyncExternalStore`, following the pattern already in `src/components/nexus/pace-planner.tsx`. Keys: `doomflix.view.mode`, `doomflix.view.collapsed.v1`, `doomflix.plan.budget.v1`.

### 4.7 Required engine tests (write these with 1.2 and 1.3; extend in 2.2 and 2.3)

Titles in `code` are catalogue ids. "Full account" means every released unit watched.

| Area | Given → when → then |
| --- | --- |
| Graph | New closure equals the 0.2 characterisation fixture for all 92 ids; spot values from §4.4 hold. |
| Graph | Empty state: missing prerequisite is `iron-man` for `hawkeye`, `echo` and `multiverse-of-madness`; `xmen-2000` for `deadpool-2`; `defenders-daredevil-1` for `born-again-2`; none for `moon-knight`. |
| Graph | Acyclic; every referenced id exists; each universe list is date-sorted; no prerequisite releases after its dependent; no required series is `dataPending`. |
| Watch | Empty → watch `iron-man` → one row. Empty → watch `incredible-hulk` → `locked`, `missingId: "iron-man"`. |
| Watch | `wandavision` unlocked with episode 1 → watch episode 3 → `episode-order`. |
| Watch | watch(`iron-man`, 1), watch(`wandavision`, -1), watch(`wandavision`, 10) → `unknown-episode`, nothing changes. |
| Watch | Row already present → watch again → ok, nothing added, timestamp untouched. |
| Watch | `now` one millisecond before a title's UTC release → `unreleased`; at the instant → ok. |
| Watch | Prerequisites done → watch(`friendly-spider-man-2`, 1) → `pending`. |
| Watch | All earlier MCU done, no `xmen-2000` → watch `multiverse-of-madness` → `locked`, `missingId: "xmen-2000"`; after `xmen-2000` is watched **or skipped** → ok. `endgame` skipped → watch(`hawkeye`, 1) → ok. |
| Unwatch | Full account → unwatch `iron-man` → Moon Knight kept; every other later MCU title **and** `hawkeye` and `echo` cleared. |
| Unwatch | `defenders-daredevil-1` complete + S2 episodes 1–2 → unwatch(S1, 13) → S2 rows removed. |
| Unwatch | `wandavision` 1–9 plus later titles → unwatch(`wandavision`, 3) → episodes 4–9 and all dependents removed. Only episodes 1–3 watched → unwatch 3 → one row removed, no cascade. |
| Unwatch | Full account → unwatch(`iron-man`, 99) or unwatch(`wandavision`, -1) → error, zero rows removed. |
| Unwatch | Full account → unwatch `endgame` → `hawkeye` and `echo` cleared, Defenders-era titles kept. Unwatch `xmen-2000` → 13 X-Men and 28 MCU titles cleared (29 once 3.1 adds the finale); `endgame`, `hawkeye`, `moon-knight` kept. |
| Unwatch | Optional title (`she-hulk`) unwatched → no cascade. `wandavision` skipped with episodes 1–3 and dependents watched → unwatch episode 2 → episodes 2–3 removed, no cascade. An out-of-order (locked) title can be unwatched. |
| Skip | Empty → skip `incredible-hulk` → ok, and `iron-man-2` is still locked on `iron-man`. |
| Skip | `defenders-daredevil-1` episodes 1–5 → skip S2 → ok; watch(`defenders-punisher-1`, 1) → `locked` naming Daredevil S1. |
| Skip | `wandavision` 1–3 → skip → rows kept, satisfied, `falcon-winter-soldier` unlocks. Skipped title later fully watched → skip row gone. |
| Skip | `iron-man-2` skipped, everything else watched → unskip → `has-dependents`, nothing removed. Daredevil S1 complete, S2 skipped, Punisher S1 episode 1 → unwatch(S1, 13) → Punisher row removed, S2's skip kept. Skip and unskip are idempotent. |
| Bulk | watch [`thor`, `iron-man`, `incredible-hulk`, `iron-man-2`] → applied in graph order. [`endgame`] alone → rejected, names `endgame` and `missingId: "iron-man"`, nothing written. |
| Bulk | MCU Phases One–Four without `xmen-2000` → rejected at `multiverse-of-madness` naming `xmen-2000`. Same id in both lists → `invalid`. Rows that already exist keep timestamp and flag. Replaying the same bulk adds nothing. |
| Stats | All required titles skipped → finite, not complete, everything still remaining (all of it skipped). 23 saga films + `wandavision` 1–8, then skip `wandavision` → every number but the skipped share unchanged; watching episode 9 lowers the time left. Ratio is 1 exactly when complete. A `dataPending` series adds 0 units and is never complete. Remaining time includes skipped units (since 2026-12-01). |
| Properties (random action sequences) | Every title with watched rows has all ancestors satisfied; episodes form a 1..n prefix; input state is never mutated; the returned diff equals the state delta; for skip-free sequences the result equals a replica of today's algorithm except for the listed fixes; merging two valid states gives a valid state. |
| Unrecognised rows | State containing a row for an id not in the catalogue, and a row for `wandavision` episode 99 → every engine function and `GET /api/progress` succeed, the ids appear in `unrecognised`, and after any other action both rows are still in the database. |
| Persistence | Rule failure → 409 and nothing written. Thrown database error → 500 with a generic message. Two concurrent writes for one user both end in a valid state. Clearing more than `confirmCleared` allows → `confirm-required`. |

---

## 5. Work packages

### M0 — Foundations

#### 0.1 Put the plan in the repo and publish the roadmap page
- Copy this file to `NEXT_LEVEL_PLAN.md` in the repo root (the repo already keeps `UI_REDESIGN_PLAN.md` and `MOBILE_SCALING_PLAN.md` there, each with an implementation record). Add an "Implementation record" section at the bottom; every later package appends to it.
- Publish §1 as a private, shareable page with the Artifact tool (load the `artifact-design` skill first; one HTML file kept at `docs/roadmap.html`; use the app's palette from `:root` in `globals.css`). Content: the six milestones, what the user gets, target date, a status chip per milestone, and the four problems from §0 in one sentence each. **Describe security work only as "account security hardening"**; do not list unfixed weaknesses on a shareable page. Give the owner the link; republish the same file at each milestone.
- If the Artifact tool is unavailable in the implementing session, keep `docs/roadmap.html` as the deliverable and say so.
- [x] Acceptance: file exists in repo; owner has the link; no security specifics on the page. *(Done 2026-11-15: `NEXT_LEVEL_PLAN.md` and `docs/roadmap.html` are in the repo; the page is published as a private artifact (link in the Implementation record); security work appears only as "account security hardening".)*

#### 0.2 Unit-test harness and characterisation tests
- Add dev dependencies per `02-guides/testing/vitest.md`: `vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom vite-tsconfig-paths`. Create `vitest.config.mts` (default environment `node`; component tests opt into jsdom with a file-level comment; alias `server-only` to an empty stub so server modules import under test). Scripts: `"test": "vitest run"`, `"test:watch": "vitest"`, `"typecheck": "tsc --noEmit"`.
- `tests/unit/characterisation.test.ts`, written **before any refactor**, pinning today's behaviour from `src/lib/content.ts`: for all 92 titles, the ordered output of `getPrerequisiteChain(item)`; and for a fixed set of watched states (empty; Phase One complete; everything through `endgame`; `xmen-2000` only; Daredevil S1 complete), the `isUnlocked` result and `missingPrerequisite` id for every title. Store as an inline snapshot.
- `tests/unit/catalogue.test.ts`: ids unique; every `requires` id exists; each universe list is sorted by `releaseDate`; every series has one title per episode; every id has `public/posters/<id>.webp` and `public/backdrops/<id>.webp` unless listed in an explicit placeholder allow-list.
- `scripts/catalogue-check.mjs` + `"catalogue:check"` script: prints titles whose `releaseDate` has passed but still have `dataPending` or placeholder episode titles (`/^Episode \d+$/`). Today that reports `friendly-spider-man-2` and `born-again-2`.
- [x] Acceptance: `npm test` green; snapshot committed to the working tree. *(Done 2026-11-15: 33 tests pass in two files; six inline snapshots are in `tests/unit/characterisation.test.ts`.)*

#### 0.3 End-to-end and screenshot harness
- Add `@playwright/test`. `playwright.config.ts` starts `next dev -p 3210` with `TURSO_DATABASE_URL=file:.tmp/e2e.db`, projects for 1440×900, 1366×768 and a 390×844 touch device. Add `.tmp/` to `.gitignore`; a global-setup step creates the folder and deletes any previous `e2e.db` so every run starts empty.
- `tests/e2e/smoke.spec.ts`: sign up → mark Iron Man → reload → still watched → un-watch → sign out.
- `tests/e2e/screens.spec.ts` (`npm run shots`): seeds a profile through the API (nine MCU films, `xmen-2000`, four Daredevil S1 episodes) and saves screenshots of: sign-in, dashboard top, archive, movie drawer, locked drawer, series drawer, command palette, lore guide — each at the three sizes — into `.tmp/shots/`. Also asserts no horizontal overflow and records the first card's top offset and the count of visible text nodes under 11 px (baseline today: 1,379 px and 24 at 1440×900).
- [x] Acceptance: both specs pass; baseline screenshots produced and viewed. *(Done 2026-11-15: both specs pass at all three sizes; 24 baseline images in `.tmp/shots/` were produced and viewed, see the baseline table in the Implementation record.)*

#### 0.4 Continuous integration
- `.github/workflows/ci.yml`: on push and pull request, Node 22, `npm ci`, lint, typecheck, `npm test`, `npm run build`, then the Playwright smoke spec with browsers cached.
- [x] Acceptance: workflow file validates locally with the same commands. *(Done 2026-11-15: the YAML parses and every step is well-formed; lint, typecheck, `npm test`, `npm run build` and the smoke spec (with `CI=true`) all pass locally; `npm ci --dry-run` confirms the lockfile matches. The workflow itself has not run on GitHub yet.)*

#### 0.5 Migration framework
- Implement §4.3 with version 1 only. `ensureDatabase()` keeps its single-promise guard. Each migration runs in its own transaction and records itself.
- **Two servers starting at once.** On a serverless host two cold starts can both see a migration as missing. The "is this version applied?" check must therefore happen **inside** the same write transaction that applies it (open the write transaction, read `schema_migrations`, apply only what is still missing, record, commit). The second starter then waits for the first, finds the version recorded and does nothing. A `SQLITE_BUSY` or "duplicate column" error during migration is retried by re-reading the version table, never surfaced as a failed request. Test it: run `ensureDatabase` from two clients on the same temp file at the same time; both succeed and each migration is recorded once.
- **Before the first production deploy of any migration** (an owner step; agents do not have production access): take a backup of the production database (a Turso dump or branch), run the new build once against a copy of it, and confirm row counts for `users`, `sessions` and `progress` are unchanged. Record this in the implementation record. Checked locally on 2026-11-15: migrations 2–4 applied to a database with today's schema left every existing row byte-identical, and today's code still ran against the migrated schema, so rolling back the app is safe.
- Two hazards to design out: (a) today `ensureDatabase` caches its promise forever, so one failed setup would make every later request fail until the process restarts — clear the cached promise on rejection; (b) `ALTER TABLE … ADD COLUMN` is not repeatable — besides the version record, guard each `ALTER` with a `pragma_table_info` check so a half-applied state can never wedge start-up.
- `tests/api/migrations.test.ts`: fresh temp database reaches the latest version; a database created by today's code (tables present, no `schema_migrations`) upgrades without data loss; running twice is a no-op. Use a temp **file** database in tests, not `:memory:` (the in-memory client has a single connection and rejects other statements while a transaction is open).
- [x] Acceptance: the owner's existing database shape upgrades cleanly in the test (never run against the real file). *(Done 2026-11-15: `tests/api/migrations.test.ts` upgrades a literal copy of today's schema with data and every row is byte-identical; a throwaway copy of `marvel-vault.db` was also checked once (schema identical to the fixture, rows byte-identical after migrating) and deleted. The owner's production backup and trial run below are still to do.)*

#### 0.6 Housekeeping
- Remove unused dev dependencies `@fontsource/inter`, `@fontsource/space-grotesk` (fonts come from `next/font/google` in `src/app/layout.tsx`).
- Delete unused `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` and the empty `marvel-checklist/` folder.
- Rename the package to `doom-flix`. Fix the mis-encoded dash in `README.md` ("Seasons 1â€“2"). Document in the README: the scratch-database rule, the test commands, and that Tailwind is kept only for its reset.
- Add `src/app/error.tsx`, `global-error.tsx`, `not-found.tsx` styled like the existing `.loading-screen.error-screen`.
- [x] Acceptance: build and screenshots unchanged. *(Done 2026-11-15: build OK; layout numbers identical at all three sizes; every baseline screenshot is pixel-identical except the live clock and one timing difference in the phone drawer shot, see the 0.6 record.)*

### M1 — Correct and safe

*Package numbers are stable references used throughout this plan, so M1 starts at 1.2.*

#### 1.2 Split catalogue and engine; make prerequisites declarative (pure refactor)
- Depends on 0.2. Move the data arrays to `src/lib/catalogue/*`, add the override fields from §4.4, build `graph.ts`, and re-export everything from `src/lib/content.ts` under today's names so no other file changes.
- Remove the hard-coded special cases from `priorRequiredItems` / `directPrerequisiteItems` (`["deadpool","deadpool-2","moon-knight"]`, the `hawkeye`, `deadpool`, `deadpool-2`, `multiverse-of-madness` branches) in favour of the data.
- [x] Acceptance: the characterisation snapshot from 0.2 is **byte-identical**; `graph.ts` has tests for cycle detection and unknown ids. *(Done 2026-11-16: `tests/unit/characterisation.test.ts` is untouched and passes; `tests/unit/graph.test.ts` covers cycles, unknown ids and the other build errors, the §4.4 spot values and the §4.7 graph rows. See the 1.2 record.)*

#### 1.3 Reducer, transactional persistence and the progress bug fixes
- Depends on 0.5, 1.2. Implement `state.ts`, `release.ts`, `reducer.ts`, `stats.ts`, `format.ts` (§4.4), migration 2, and `applyUserAction` (§4.5). Rewrite `POST /api/progress` on top of it; delete `clearDependents` and `clearInvalidCompletedItems`.
- Bugs this must fix, each with a regression test in `tests/api/progress.test.ts` against a temp database:
  1. Watch `iron-man`, watch `moon-knight` episodes 1–2, un-watch `iron-man` → Moon Knight's two rows remain (today they are deleted).
  2. Watch all 13 of `defenders-daredevil-1`, watch `defenders-daredevil-2` episodes 1–2, un-watch Daredevil S1 episode 13 → S2 has no rows (today two orphaned rows remain).
  3. Un-watching `iron-man` with ten later films watched issues a bounded number of statements (assert via a counting wrapper: no per-title loop) and is atomic (inject a failure after the first write and assert nothing changed).
  4. A user with every other MCU unit watched reads 100% for the MCU tab even though `friendly-spider-man-2` is `dataPending`.
  5. Release lock agrees between `isReleased` on client and server for a fixed `now` either side of UTC midnight.
  6. Full account, un-watch `iron-man` → `hawkeye` and `echo` are cleared too. (Found by replaying today's `clearDependents` logic: the Street clean-up only runs when the title un-watched is literally `endgame`, so un-watching any of the 21 earlier films deletes Endgame but leaves Hawkeye and Echo watched.)
  7. `unwatch` with an episode number the title does not have changes nothing (today, a bogus episode on a film keeps the film and deletes every later title).
- Rows already left out of order by the old bugs: do **not** delete them automatically. `GET /api/progress` includes `outOfOrder: string[]` from `outOfOrderTitles`; those cards show "Watched out of order" and their un-watch control stays enabled (today un-ticking is disabled on locked titles at three places in `marvel-nexus.tsx`: the card action, the episode rows, and the drawer action, so such rows cannot be removed at all).
- Everything that reads progress must take the viewing index, not a bare `Set<string>`: besides `marvel-nexus.tsx`, that is `src/components/nexus/command-palette.tsx`, `multiverse-shelf.tsx`, `lore-scenes.tsx` and `lore-experience.tsx`.
- `GET /api/progress` returns the new shape; the client (`marvel-nexus.tsx`) is adapted minimally: build the viewing index from `state`, keep its current request flow (the outbox arrives in 2.1). Replace all `formatRuntime` call sites. Update `scripts/reset-users.mjs` to clear `skips`.
- [x] Acceptance: all regression tests and the §4.7 matrix rows for graph, watch, unwatch, stats, properties and persistence are green; characterisation snapshot still identical for watched-only states; e2e smoke green. *(Done 2026-11-17: 174 unit and API tests pass, including the seven regressions and the skip, bulk and unrecognised-row rows as well; `tests/unit/characterisation.test.ts` is untouched and now runs against the new engine; all 9 Playwright tests pass. See the 1.3 record for the decisions and one client-library problem found on the way.)*

#### 1.4 Account security hardening
- `src/lib/rate-limit.ts` (migration 3), fixed-window counters with one upsert per check. Limits: login 8 per 15 min per username and 40 per 15 min per IP; signup 5 per hour per IP; recover 5 per hour per username. IP = first entry of `x-forwarded-for`, else `x-real-ip`, else `"unknown"`. Over the limit → 429 with `Retry-After`; a successful login clears that username's bucket.
- Login compares against a fixed dummy bcrypt hash when the username does not exist, so timing does not reveal which usernames exist.
- New passwords need 8–72 characters (`signup`, `recover`, change-password). The sign-in form keeps accepting existing shorter passwords; the signup form's `minLength` becomes 8.
- `src/lib/http.ts`: `assertSameOrigin`, `jsonError`, a `RuleError` class. Apply to every POST/PUT/DELETE handler.
- Sessions: delete expired sessions on each login; extend a session (row and cookie) when under 15 days remain, in route handlers only (cookies cannot be set during a Server Component render).
  - **Owner change (2026-11-22): sessions never expire.** The app holds no confidential data and people return after long breaks, so nobody should be signed out for being away. Implemented as: the server never refuses a session for its age; the cookie is set for 400 days (the longest browsers keep a cookie) and pushed back to 400 days on each app load, at most once a day; `expires_at` now records when the browser will have dropped the cookie, and sign-in tidies away rows more than a day past it. Signing out still ends a session.
- `next.config.ts` `headers()`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Strict-Transport-Security` in production, and the no-nonce CSP from the bundled guide extended with `connect-src 'self'; worker-src 'self'; manifest-src 'self'`.
- Tests: the ninth wrong login within the window returns 429; cross-origin POST returns 403; signup with a 7-character password returns 400. E2E asserts no CSP violations in the console on every screen.
- [x] Acceptance: tests green; headers present on `curl -I`. *(Done 2026-11-22: 194 unit and API tests pass, including the three named tests; all 9 Playwright tests pass on the dev server and on a production build, with no CSP violation on any screen; `curl -I` against `next start` shows all six headers. See the 1.4 record.)*

#### 1.5 Account panel and recovery
- Migration 4. Signup generates a recovery code (20 Crockford-base32 characters shown as four groups of five), stores its SHA-256, and returns it once; the client shows it in a dialog with Copy and Download and an "I saved it" confirmation.
- `POST /api/auth/recover { username, recoveryCode, newPassword }` resets the password, issues a new code, deletes all of that user's sessions.
- `src/components/nexus/account-panel.tsx` (dialog using `useDialogBehavior` from `src/lib/use-motion.ts`), opened from the operator name in the top bar: change password, generate a new recovery code, sign out everywhere, delete account (type the username to confirm; deletes rows from every table in one batch), storage mode line (replaces the "LOCAL VAULT" label in the top bar).
- Sign-in screen gains "Forgot password?" → recover form.
- [x] Acceptance: API tests for each endpoint including wrong-password and rate-limit cases; e2e: sign up, save code, recover with it, old password fails. *(Done 2026-11-22: `tests/api/account.test.ts` (32 tests) covers every endpoint with success, wrong password or code, rate limit, origin and session cases; `tests/e2e/recovery.spec.ts` signs up, downloads and confirms the code, recovers with it, and checks the old password and the used code fail, plus sign-out-everywhere and delete through the panel, at all three sizes. See the 1.5 record.)*

#### 1.6 Quick visual and accessibility fixes (small, independent)
- Phone collision: in `.checkpoint-counts > div` the label overruns its number at 390 px ("REMAINING93"). Let the label truncate (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap` on `dt`) and stop the number shrinking (`flex: 0 0 auto` on `dd`).
- Watched cards say "Ready to watch": show `.card-availability` only for locked or scheduled titles.
- Locked drawer: the primary button reads "Complete prerequisite first" and is disabled but styled as the main action. Make it "Go to {prerequisite.title}" calling `onOpenPrerequisite(prerequisite)`; for a scheduled title show "Releases {date}" as plain text.
- Remove "+ 0 specials" (omit zero-count parts), the "SYNCED" caption under both progress rings, and the top bar's inert "Timeline" button and three universe buttons (the universe switch below and keys 1/2/3 remain).
- Developer credit: remove `<DeveloperCarousel placement="dashboard" />`; add "Developed by Abdul Rehman Shahid" to the footer. On the sign-in screen keep the carousel but drop `aria-live`, pause rotation on hover/focus and under reduced motion (today a screen reader hears it every 4.6 s).
- Filter groups get `role="group"`.
- [x] Acceptance: screenshots at all three sizes; first-card offset drops by at least the 54 px credit band. *(Done 2026-11-22: first card 1,379 → 1,325 px at 1440 and 1366 (exactly 54) and 2,242 → 2,184 px at 390 (58); all three sizes were looked at. See the 1.6 record.)*

### M2 — Fast start, fast flow

#### 2.1 Client progress store: instant ticks, Undo, accurate confirmations
- Depends on 1.3. Implement `gateway.ts` (remote) and `use-progress.ts` (§4.6); `MarvelNexus` stops owning `progress`, `busyKey` and `persistToggle`.
- Buttons are no longer disabled while saving; a unit with a pending action shows a subtle saving indicator. An "offline — changes will sync" chip appears in the top bar when `status` is offline.
- The "Checkpoint secured" toast gains **Undo** (dispatches the matching `unwatch`) for 6 s.
- Un-watch confirmation is shown only when `applyAction` reports `cleared.length > 0` or later episodes would be removed, and lists exactly what will be cleared (today it fires whenever the row is not the newest, even if nothing depends on it).
- The confirmed list is sent as `confirmCleared`; on a `confirm-required` reply the dialog reopens with the server's list (§4.5).
- Move `detectNewlyUnlocked` / `detectMilestones` to the engine. `dispatch` returns `{ before, after }` viewing indexes captured **before** the optimistic update is applied; toasts are computed from that pair. (Computing them from component state after an optimistic update would compare the new state with itself and never fire.)
- Toasts for every action type: watch (as today, plus Undo); skip ("Skipped — later titles unlocked" when any were); bulk and catch-up get **one** summary toast that lists all milestones reached, since the existing stack keeps only one toast per kind.
- Tests: reducer-fold unit tests (pending actions survive a slow response; retries are idempotent; with five actions queued and the second rejected, the independent ones still sync, only the rejected one and those that depended on it are removed, and the message names each of them). E2E: tick three titles rapidly, all persist after reload; throttle the network and confirm the tick shows immediately.
- [x] Acceptance: tests green; no code path awaits the server before updating the UI. *(Done 2026-11-24: 48 new unit tests, including the three reducer-fold cases, and 6 new browser tests at all three sizes pass; every progress change goes through `dispatch`, which updates the screen before anything is sent. See the 2.1 record.)*

#### 2.2 Skipped state
- Depends on 2.1. Wire `skip` / `unskip` end to end (table from migration 2).
- Card overflow menu and drawer secondary action "Skip this title" → confirmation explaining "It will count as cleared for unlocking later titles, but not as watched", with an optional "What you need to know" recap behind a "Reveal (spoilers for this title)" toggle when `extras.ts` has one.
- Skipped card state: "Skipped" chip, muted poster, actions "Watch anyway" (normal marking; the skip disappears once fully watched) and "Un-skip". Un-skip is disabled, with the reason shown, when later watched titles depend on this one ("Mark it watched instead").
- New archive filter value under Progress: "Skipped". Stats and rings show "N skipped" beside watched/remaining.
- Switch every "is there more to do?" consumer from watched-complete to `isOutstanding`, otherwise a skipped title keeps showing as next or remaining: `doomsdayComplete`; the remaining runtime fed to the pace planner; the Remaining figure in `CheckpointCounts`; `nextRequired`, `nextUnlocked`, `nextByUniverse`; the "Unwatched" filter; `inProgressSeries` (a skipped, partly watched series must leave the in-progress list); the lock and complete icons in the command palette, shelf and lore scenes.
- [x] Acceptance: reducer tests for: skipping a locked title; skip → watch → auto-removal; skip keeps watched episodes; unskip refused with `has-dependents`; unwatch never removes skips. E2E: skip *The Incredible Hulk*, *Iron Man 2* unlocks. *(Done 2026-11-24: the five reducer cases pass (written in 1.3, now joined by tests for the new Undo-of-"Watch anyway" rule); `tests/e2e/skip.spec.ts` skips The Incredible Hulk from its card and Iron Man 2 unlocks, at all three sizes. See the 2.2 record.)*

#### 2.3 Bulk marking and the catch-up wizard
- Depends on 2.2. Wire `watchAll` and `bulk`.
- Series drawer: "Mark all N remaining episodes watched" beside the per-episode button. Series cards get a direct "Mark E05 watched" button (today you must open the drawer).
- `src/components/nexus/catch-up-wizard.tsx` (dialog, `view=catchup`):
  1. **MCU**: "Pick the latest title you've seen" — phase-grouped list with posters, plus quick picks "Nothing yet", "Through Endgame", "Everything released".
  2. **X-Men** (same pattern) and **Street-Level** (checkbox list of seasons; ticking a season auto-ticks its prerequisites from `prerequisiteChain`, with a note saying so).
  3. **Review**: "Will mark N movies and M episodes (Xh) as watched". Each title has a "Haven't seen this" toggle: for a required title that becomes a **skip** (so later titles stay unlocked; it is labelled clearly); for an optional title it is simply left out. Optional titles released before the chosen point are listed un-ticked.
  4. Confirm → one `bulk` action with `backfilled: true` → toast "Caught up: N titles · readiness now P%".
- The wizard builds its list so the server never has to refuse it: the selection is always closed over `prerequisiteChain`, **across universes** (choosing an MCU title at or after *Multiverse of Madness* pulls in *X-Men* (2000); choosing *Hawkeye* pulls in everything through *Endgame*), and the Review step says which titles were added for that reason. Unreleased titles and `dataPending` series are not selectable. If the server still rejects, show the title and the missing prerequisite it names, with a button that adds it.
- Entry points: straight after signup (replacing the automatic lore guide; the wizard links to "How it works"), the account menu, and an inline prompt above the archive while the profile has no progress.
- Tests: bulk ordering, whole-action failure naming the offender, backfilled rows excluded from pace. E2E: new account → "Through Endgame" → readiness jumps, reload persists, under 60 s of interaction.
- [x] Acceptance: tests green. *(Done 2026-11-24: 312 unit and API tests and 72 browser tests pass, on the dev server and on a production build. `tests/e2e/catch-up.spec.ts` signs up, picks "Through Endgame" and sees readiness jump and survive a reload, in a few seconds of interaction at all three sizes. See the 2.3 record.)*

#### 2.4 Split the monolith and server-render the first screen
- Depends on 2.1. Pure restructuring in three steps; run `npm run shots` and compare after **each** step before starting the next.
- **Step A, components.** Split `src/components/marvel-nexus.tsx` (1,175 lines) into `src/components/nexus/`: `auth-screen`, `loading-screen`, `topbar`, `universe-switch`, `status-panels`, `archive-toolbar`, `timeline-card`, `watch-source`, `prerequisite-chain`, `detail-drawer`, `unwatch-confirmation`, `developer-carousel`, plus `nexus-app.tsx` as the remaining shell. Move code, do not rewrite it.
- **Step B, styles.** Split `src/app/globals.css` (one 100 KB file) into `src/styles/*.css` imported from `globals.css` **in the original order** (the responsive overrides must stay last). No selector or value changes.
- **Step C, server render.** `src/app/page.tsx` becomes an async Server Component: read the session cookie with `await cookies()`, load user and viewing state through a new `getSessionUserByToken(token)` in `src/lib/session.ts` (shared with route handlers), read and parse `public/watch-links.csv` on the server (cache in module scope), pass plain serialisable props (arrays and objects, not `Map`/`Set`) to the client shell. Signed-out visitors get the sign-in screen with no loading flash. After login/signup/logout the client keeps using the gateway (no full reload).
- Hydration (step C): anything that depends on the current time (countdown digits, days left, release locks, pace) must not differ between server HTML and first client render. Pass a `serverNow` ISO string for the first render and render the ticking countdown only after mount.
- [x] Acceptance: screenshots identical after steps A and B; after step C no hydration warnings in the e2e console check, and a signed-in first paint shows the dashboard without the "Calibrating the timeline" screen. *(Steps A and B done 2026-11-29: layout numbers are identical at all three sizes and the compiled CSS is byte-identical. Step C done 2026-11-29: `tests/e2e/server-render.spec.ts` checks the server HTML, a JavaScript-off first paint and a hydration-warning watcher, signed out, signed in and in two far-off time zones, at all three sizes, on the dev server and a production build. See the 2.4 records.)*

#### 2.5 URL state and the Back button
- Depends on 2.4. Implement `use-url-state.ts` (§4.6) and move `selected`, `loreOpen`, `universe` and the new overlays onto it. Remove `useHistoryClose`.
- [x] Acceptance (e2e): `/?u=xmen&title=logan` opens Logan's drawer on the X-Men tab; opening a drawer then pressing Back closes it without leaving the app; on the phone project the same holds for the lore guide; Forward reopens. *(Done 2026-11-29: `tests/e2e/url-state.spec.ts` checks all of it at all three sizes, plus the account panel and catch-up wizard, on the dev server and a production build. See the 2.5 record.)*

#### 2.6 Page top: top bar, "Up next" billboard, status strip
- Depends on 2.4. This replaces the hero, both stat rows, the "next required checkpoint" panel and the shelf.
- **Top bar**: brand · Lore · Stats · Plan · search · account button (menu: Account, Catch up, Install app, Log out).
- **Up-next billboard** (`up-next-hero.tsx`, about 250 px tall on desktop) over the next title's backdrop: eyebrow "UP NEXT · MCU · 10 of 60"; the title; release date, duration and phase; a one-line summary; primary **Mark watched** (or "Mark E05 watched" for a series) calling `dispatch` directly; secondary "Details"; a watch-provider button when a link exists. If the next required title is locked by another universe, the primary action is "Go to {prerequisite}". Under the buttons, chips for the next title in the other two universes and any series in progress (this absorbs `MultiverseShelf`). The countdown sits on the right in a compact form.
- **Status strip** (`status-strip.tsx`, one row): Doomsday readiness ring with watched / remaining / skipped; required time left with a pace chip that opens the Plan; the active tab's completion bar; a "Details" disclosure revealing today's counter grid and local time panel.
- Phone: billboard with the action visible on first paint; countdown collapses to a chip ("32d 17h to Doomsday"); strip becomes two compact tiles.
- [x] Acceptance: at 1440×900 the first card's top is ≤ 720 px (was 1,379); at 1366×768 it is inside the first viewport; at 390×844 the billboard's primary action is fully visible without scrolling; marking from the billboard advances it to the next title. *(Done 2026-11-30: first card top 708 px at 1440 and 707 px at 1366 (both 1,325 before); the action is on the phone's first screen; marking moves the billboard to the next title, and for a series to the next episode. `tests/e2e/page-top.spec.ts` checks all four at every size. See the 2.6 record.)*

#### 2.7 Cards, toolbar, phase collapse, view modes
- Depends on 2.6.
- **Card**: poster (96×144) · meta line (number, date, duration, phase) · title · two-line summary · **one** state row:

  | State | Row |
  | --- | --- |
  | Available movie/special | "Mark watched" (primary) |
  | Available series | progress bar "4/13" · "Mark E05 watched" · "Open" |
  | Watched | "Watched · {date}" in muted text; poster dimmed; overflow menu holds "Remove watched status" |
  | Locked | "Needs {prerequisite}" (opens it) |
  | Scheduled | "Releases {date}" |
  | Skipped | "Skipped" · "Watch anyway" |

  Required/Optional badge and the watch-provider icon sit top-right. Target card height ≤ 190 px on desktop.
- **Toolbar** (`archive-toolbar.tsx`, one sticky row): archive title and count · search · Mission, Format and Progress as segmented controls with their labels attached (today the labels float ~350 px from their buttons) · view-mode switch. On phones the filters open in a sheet from a "Filters" button showing the active count.
- **Phase collapse**: `.era-heading` becomes a button showing "Phase One · 6/6"; phases whose titles are all satisfied start collapsed; state persists per universe and phase; search or any filter ignores collapse.
- **View modes** (persisted): Cards (above), Compact (56 px rows: status icon, number, title, duration, action), Posters (poster grid with a status overlay; tap opens the drawer).
- [x] Acceptance: screenshots of all three modes at three sizes; MCU page height in Cards mode drops by at least 40% from 12,900 px at 1440 px width. *(Done 2026-12-01: the MCU page in Cards mode is 6,822 px at 1440 with every phase open (47% less) and 6,278 px with the finished Phase One folded (51% less); cards are 170 px tall. `screens.spec.ts` shots 20–22 show Compact, Posters and the filters at all three sizes, and `tests/e2e/archive-views.spec.ts` checks the rest. See the 2.7 record.)*

#### 2.8 Readability pass
- Raise every font size under 11 px (rules at 8–10.5 px in `globals.css`: brand small text, flap labels, clock caption, ring caption, viewing-path status, lore tags) to at least 11 px, adjusting spacing so nothing clips.
- [x] Acceptance: the screenshot spec's "visible text under 11 px" count is 0 on every screen and size; no horizontal overflow. *(Done 2026-12-01: 0 at 1440, 1366 and 390, no overflow; the spec now checks it at every screenshot, not only at the dashboard. See the 2.8 record.)*

### M3 — The deadline

#### 3.1 Mission model and the finale checkpoint
- `src/lib/missions.ts`: `type Mission = { id; title; shortTitle; finaleContentId; releaseDate; universes: Universe[] }`. `MISSIONS = [doomsday]` (`releaseDate: "2026-12-18"`, `universes: ["mcu","xmen"]`, `finaleContentId: "avengers-doomsday"`). A mission's **readiness set** is every `required` title in its universes released before the mission date, excluding the finale.
- Replace the three hard-coded dates/labels: `DOOMSDAY` in `src/components/nexus/nexus-app.tsx` (it was in `marvel-nexus.tsx` before 2.4), the caption in `src/components/nexus/doom-clock.tsx`, the finale beat in `src/components/nexus/lore-experience.tsx`. Replace `getStats([...MCU_CONTENT, ...XMEN_CONTENT], …)` with `missionStats(mission, index)`.
- Catalogue: add `avengers-doomsday` (movie, MCU, Phase Six, `2026-12-18`, required, runtime unknown). A movie with unknown runtime is still one tickable unit and shows "TBD". Add a `PosterImage` component that falls back to a generated tinted placeholder (title on the brand gradient) when an image is missing, and add the id to the placeholder allow-list in the catalogue test.
- After the countdown reaches zero the clock shows "DOOMSDAY IS HERE", the pace planner hides, and when the readiness set is satisfied the billboard's action becomes "Mark Avengers: Doomsday watched", which opens Wrapped (3.5).
- [x] Acceptance: unit tests with a fake `now` before, on and after release; readiness numbers unchanged from before the package (47 movies + 56 episodes). *(Done 2026-12-01: `tests/unit/missions.test.tsx` checks the lock, the server's answer, the clock and the billboard at 23:59:59.999 UTC on 17 December, at 00:00 UTC on 18 December and on 19 December. Readiness was 47 movies + 50 episodes, unchanged by 3.1 (the 56 predated Secret Invasion becoming optional); it is 47 + 56 again since Hawkeye moved into the MCU the same day. See the 3.1 record.)*

#### 3.2 Tiers and Essential-path triage
- `src/lib/catalogue/tiers.ts`: `ESSENTIAL_IDS`; each required title is `essential` or `recommended`; non-required titles are `optional`. **Draft list for the owner to edit (D1):** `iron-man`, `captain-america-first-avenger`, `avengers`, `winter-soldier`, `guardians-1`, `age-of-ultron`, `civil-war`, `doctor-strange`, `thor-ragnarok`, `black-panther`, `infinity-war`, `endgame`, `wandavision`, `loki-1`, `no-way-home`, `multiverse-of-madness`, `loki-2`, `agatha`, `thunderbolts`, `fantastic-four-first-steps`, `visionquest`, `xmen-2000`, `x2`, `days-future-past`, `logan`, `deadpool`, `deadpool-2`, `deadpool-wolverine`.
- Badge "Essential" on cards; Mission filter gains "Essential".
- `triage-dialog.tsx`, opened from the pace chip when behind and from the Plan: compares the full required path and the Essential path (hours left, hours per day needed, whether each fits before the date) and an "I have about N hours" slider. "Switch to the Essential path" dispatches one `bulk` skip with `skipReason: "triage"` for every unwatched required non-essential title, after a confirmation listing them (skips need no particular order and work on locked titles). Titles skipped this way stay individually watchable ("Watch anyway") and follow the normal un-skip rule. "Back to the full path" un-skips every triage skip that the un-skip rule allows and lists any it could not.
- Write `recap` text in `extras.ts` for the titles triage skips, only where the implementing agent is confident of the facts; list the rest for the owner instead of guessing.
- [x] Acceptance: tests for tier derivation and the triage action; e2e: at 14% with the default budget the dialog shows the full path not fitting and the Essential path's numbers; switching updates readiness and unlocks. *(Done 2026-12-01 with the owner's final list. Under the owner's skip rule (gap D32), switching unlocks but does not move readiness: the dialog and the strip show the Essential path's own hours instead (gap D33). `tests/unit/triage.test.tsx` and `tests/e2e/triage.spec.ts`; see the 3.2 record.)*

#### 3.3 Schedule planner
- `src/lib/engine/schedule.ts` (pure): input = remaining readiness-set units in **watch-queue order**, a budget `{ weekdayMinutes, weekendMinutes }`, start date, deadline. Greedy fill per day: add the next unit while the day's total stays within 115% of the budget; a unit longer than the budget takes a day by itself. Output: `{ days: [{ date, units, minutes }], finishDate, fitsBeforeDeadline, spareDays }`.
- Watch-queue order (`watchQueue(mission, index)`, also used by "Up next" chips): MCU titles keep their release order. An X-Men title is placed as late as it is needed, not at its 2000s release date: give every title an *anchor date* — an MCU title's anchor is its own release date; an X-Men title's anchor is the earliest anchor among titles outside its universe that directly require it, otherwise the release date of the last required X-Men title in the readiness set. Sort by anchor, then prerequisites before dependents, then own release date; finish with a pass that guarantees every prerequisite precedes its dependents. Result today: `xmen-2000` lands immediately before `multiverse-of-madness`, and the rest of the X-Men chain forms one block ending in `deadpool-wolverine` at that film's 2024 slot. Unit-test exactly that.
- Actual pace: average minutes per day over the last 14 days from non-backfilled rows; projected finish date from it.
- `plan-panel.tsx` (`view=plan`): budget controls (weeknight / weekend, presets 1h, 2h, 3h, custom); "Tonight", "Tomorrow", then dated days; finish date against the deadline; "at your recent pace you finish on …"; "What fits in N minutes" (the next available unit per universe and per in-progress series that fits); "Add to calendar" downloading an `.ics` built client-side (one event per day, default 20:00 local, title lists the units). The existing `PacePlanner` chip stays as the summary and opens this panel.
- [x] Acceptance: unit tests (budget boundaries, long films, weekend budget, finish date, empty queue); e2e downloads a valid `.ics`. *(Done 2026-12-02: `tests/unit/schedule.test.ts` covers each case and the exact watch-queue order above; `tests/e2e/plan.spec.ts` downloads the file and checks it at all three sizes. Skipped titles are scheduled last (gap D35). See the 3.3 record.)*

#### 3.4 Stats and achievements
- `stats-panel.tsx` (`view=stats`): hours watched; titles and episodes; current and longest streak (local days with at least one non-backfilled row); a burn-down chart of required hours remaining (actual stepped line, ideal line to the release date, projection from recent pace) drawn as inline SVG with no chart library (load the `dataviz` skill first if the session has it); per-phase and per-universe bars; a 12-week activity grid.
- `src/lib/engine/achievements.ts` (derived, no storage): six Infinity Stones for completing the required titles of Phases One to Six; "Mutant and Proud" (X-Men required set); "Hell's Kitchen" (Street-Level); "Completionist" (every optional title); streak badges at 3, 7 and 14 days. Shown as a gauntlet row in Stats; earning one upgrades the existing milestone toast to a short full-screen moment (static under reduced motion).
- [x] Acceptance: unit tests for streaks across midnight, backfilled exclusion, each achievement; screenshots. *(Done 2026-12-02: `tests/unit/achievements.test.tsx` covers all three; `tests/e2e/stats.spec.ts` and screenshot 24 at all three sizes. Stats is also in the account menu, for phones (gap D36). See the 3.4 record.)*

#### 3.5 Doomsday Wrapped and the share card
- `src/lib/engine/wrapped.ts`: totals, first and latest watch, days active, longest streak, biggest single day, readiness, skipped count, achievements.
- `wrapped-view.tsx` (`view=wrapped`), offered from Stats, on release day, and after the finale is marked.
- `GET /api/share-card?variant=progress|wrapped` → 1200×630 PNG via `ImageResponse` (as the icon routes in `src/app/icon-192.png/route.tsx` already do): brand mark, "P% ready for Doomsday", hours watched, days left; the username only if `name=1`. "Share" uses the Web Share API with the file where supported, otherwise downloads it.
- [x] Acceptance: route test returns a PNG for a signed-in user and 401 otherwise; screenshot of the card. *(Done 2026-12-02: `tests/api/share-card.test.ts`; the card is saved by `tests/e2e/wrapped.spec.ts` as `.tmp/shots/<project>/25-share-card.png`. Marking the finale opens Wrapped (gap C34 solved). See the 3.5 record.)*

### M4 — Reach

#### 4.1 Guest mode, import and export
- Local `ProgressGateway` storing the viewing state in localStorage key `doomflix.guest.v1` and applying `applyAction` directly. Sign-in screen gains "Try without an account"; a persistent banner says progress is on this device only.
- Creating an account (or signing in) while guest progress exists posts it to `POST /api/progress/import`; the local copy is cleared only after a 2xx reply. Import is unit-level, merges with what the account has, and is safe to repeat (§4.4).
- Account panel: "Download my data" (`GET /api/progress/export`) and "Import" (same endpoint). Any rows the server left out are listed to the user with the reason.
- [ ] Acceptance: e2e guest → mark five titles and three episodes of a series → sign up → exactly that progress is on the account and after reload; importing a file containing an impossible row keeps the valid rows and reports the invalid one; importing twice changes nothing.

#### 4.2 Mobile shell
- Bottom tab bar at ≤ 820 px: Timeline · Up next · Stats · Account (respects `env(safe-area-inset-bottom)`); the top bar keeps brand and search.
- Detail drawer on phones: drag handle and swipe-down to dismiss by extending `useSwipeToDismiss` in `src/lib/use-motion.ts` with an axis option (it is horizontal-only today).
- Swipe right on a card to mark watched (with the Undo toast); `navigator.vibrate?.(10)` on a successful mark.
- [ ] Acceptance: phone screenshots; e2e swipe-down closes the drawer and Back still works.

#### 4.3 Offline
- Hand-written `public/sw.js`, registered in production only as in the bundled PWA guide, with the `/sw.js` headers from that guide in `next.config.ts`. Strategies: navigations network-first with the cached page as fallback; `/_next/static/*` cache-first; `/posters/*`, `/backdrops/*` and `/_next/image*` stale-while-revalidate with a size cap; `GET /api/progress` network-first with cached fallback; every other `/api/*` network-only. A cache version constant is bumped on each release. (The guide names Serwist as the alternative if build-time precaching is ever wanted.)
- Persist the outbox per user (`doomflix.outbox.v1:<userId>`) and restore it on load so ticks made offline sync later. The rejection rule in §4.6 applies unchanged: one rejected action never discards the rest. Add an e2e case: queue six ticks offline, make one invalid from a second session, reconnect, and confirm the other five are saved and the user is told about the one that was not.
- Manifest (`src/app/manifest.ts`): add `id`, `shortcuts` (Up next, Stats), `screenshots`; remove the `orientation: "portrait"` lock.
- [ ] Acceptance: e2e with the network disabled after first load: reload shows the dashboard with last progress, a tick shows immediately, re-enabling the network syncs it.

#### 4.4 Push reminders
- Dependency `web-push`; env `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`; migration 6. Follow `02-guides/progressive-web-apps.md` §2–5 for subscription and the `push` / `notificationclick` handlers in `sw.js`.
- Account panel toggle "Reminders". `GET /api/cron/reminders` (requires `Authorization: Bearer <CRON_SECRET>`) sends at most one message per user per day: days left, hours to go, tonight's title from the schedule; plus "now available" on a title's release day. `vercel.json` schedules it daily. Dead subscriptions (404/410) are deleted.
- With the env vars missing the toggle is hidden and the route returns 503.
- [ ] Acceptance: unit tests for message selection and the once-a-day rule with a mocked sender; manual check with `next dev --experimental-https` recorded in the implementation record.

### M5 — Depth

#### 5.1 TMDB sync (dev-time)
- `scripts/sync-tmdb.mjs`, run by hand with `TMDB_API_KEY`; exits with instructions if the key is missing. `src/lib/catalogue/tmdb-ids.json` maps each id to `{ type, tmdbId, season? }`; `--resolve` searches by title and year and writes candidates for the owner to confirm (do not guess ids).
- For each mapped title: runtimes, episode titles and runtimes, release date (report differences; never overwrite dates silently), trailer key, the watch-provider page link; download missing poster/backdrop, convert to WebP with `sharp`, then run the existing `npm run tints`.
- Output goes to `src/lib/catalogue/overrides.generated.json`, merged at module load; the script prints a diff. Add to the footer the attribution notice that TMDB's API terms require (read the current terms; do not paraphrase from memory).
- [ ] Acceptance: with a key, `friendly-spider-man-2` and `born-again-2` lose their pending/placeholder data and `npm run catalogue:check` is clean; without a key nothing changes.

#### 5.2 Per-title extras
- `extras.ts`: `postCredits` (number of mid/post-credit scenes), `characters` (tags), `trailerYouTubeId`, `recap`. Author post-credit counts and character tags only where confident; leave the rest empty and list them for the owner.
- Drawer: "Stay for N credit scenes" line; trailer as a click-to-load `youtube-nocookie.com` embed (add `frame-src https://www.youtube-nocookie.com` to the CSP); "Your log" with a 1–5 rating and a private note (migration 5, `PUT /api/notes/[contentId]`, notes included in `GET /api/progress`).
- Archive toolbar: "Thread" selector (e.g. Spider-Man, Loki) filtering to tagged titles; locks still apply and the card shows how many prerequisites sit outside the thread.
- [ ] Acceptance: API tests for notes; screenshots of the drawer sections.

#### 5.3 Timeline map
- `src/lib/engine/map-layout.ts` (pure): lanes for the MCU spine (optional titles offset below it), X-Men, and one lane per Street-Level show; x by release order; edges from `reducedEdges()` including the cross-universe links (`xmen-2000` → `multiverse-of-madness`, `endgame` → `hawkeye`).
- `timeline-map.tsx` (`view=map` and a fourth view mode): horizontally scrollable; nodes are poster chips coloured by state and open the drawer; "Centre on next" button; keyboard focus order follows watch order; a list alternative is always one click away.
- [ ] Acceptance: layout unit tests (no overlapping nodes, every edge connects existing nodes); screenshots.

#### 5.4 "Road to Secret Wars"
- Add the second mission to `MISSIONS` once the owner confirms its date and any new required titles (D5). The active mission is the first whose finale is not watched; the account menu can switch missions. All mission-specific copy comes from the mission object.
- [ ] Acceptance: with the Doomsday finale watched and a fake `now`, the app shows the new mission's countdown and readiness.

#### 5.5 Final cleanup
- Delete the `src/lib/content.ts` barrel and update imports; remove dead exports and unused CSS selectors left by the redesign; refresh the README and republish the roadmap page as complete.

---

## 6. Verification (end to end)

Run after every package, and in full before calling a milestone done:

1. `npm run lint && npx tsc --noEmit && npm test && npm run build`.
2. `npx playwright test` (smoke plus the package's own specs) against `file:.tmp/e2e.db`.
3. `npm run shots`, then open the images in `.tmp/shots/` at all three sizes and compare with the previous run. Check the numbers the spec prints: first-card offset, page height, text under 11 px, horizontal overflow.
4. Manual pass on a scratch database (`TURSO_DATABASE_URL=file:.tmp/manual.db npx next dev -p 3210`): sign up, catch up, tick, un-watch with dependents, skip, plan, stats. On Windows, stop the server by process id; `netstat` can show the port as CLOSED while it still answers.
5. Confirm `git status` shows no change to `marvel-vault.db` handling and that the file's modified time did not move.

Milestone gates: **M0** the two-clients migration test in 0.5. **M1** the seven regression tests in 1.3, the unrecognised-rows test, the auth tests in 1.4–1.5, and the owner's production backup and trial run from 0.5 before anything is deployed. **M2** catch-up in under 60 s, first card ≤ 720 px at 1440×900, deep link and Back specs. **M3** fake-clock tests around the release date, schedule and Wrapped specs. **M4** offline spec and guest-claim spec. **M5** catalogue check clean with a TMDB key.

## 7. Out of scope

Friends, leaderboards and public profiles; importing from Trakt or Letterboxd; a light theme; translations; chronological (in-universe) ordering; rewriting git history; native app builds.

## 8. Which model runs each work package

Fable is reserved for the one package where a subtle mistake loses users' progress. Everything else is specified tightly enough, and guarded by tests or screenshots, for Opus or Sonnet.

| Model | Packages | Why |
| --- | --- | --- |
| **Fable** | 1.3 | The reducer, the transaction and seven bug fixes on live user data. Everything after it trusts this code. |
| **Fable if tokens allow, otherwise Opus** | 2.1 | The client queue (ordering, retries, rejected actions) is the other place progress can silently go missing. Opus can do it from §4.6; it just needs its tests written first. |
| **Opus** | 0.5, 1.2, 1.4, 1.5, 2.2, 2.3, 2.4 step C, 2.5, 2.6, 2.7, 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 5.2, 5.3 | Real design or judgement, but bounded by the spec: migrations, security, the wizard, the page and card redesign, missions, schedule, offline, the map. |
| **Sonnet** | 0.1, 0.2, 0.3, 0.4, 0.6, 1.6, 2.4 steps A and B, 2.8, 3.5, 5.1, 5.4, 5.5 | Token-heavy but mechanical: test and CI set-up, moving code and CSS without changing it, small fixes, font sizes, scripts, clean-up. |

If Fable tokens run out before 1.3, run it on Opus and have it finish the §4.7 test matrix before touching `progress-store.ts`.

## 9. Future plans (not part of this plan)

Work the owner has chosen to do themselves once everything above is complete. **Agents must not start any of it**, and must not edit `src/lib/watch-links.ts`, `public/watch-links.csv` or add tests for them in the meantime (ground rule 11).

### 9.1 Watch links: enforce the approved-provider list (owner)

Taken out of this plan on 2026-11-15 (it was package 1.1). What it would involve, kept here so nothing is lost:

- **The bug.** In `src/lib/watch-links.ts`, `approvedWatchUrl` has `const approved = hostname;;` (line 67), so every HTTPS host is accepted and `APPROVED_WATCH_HOSTS` is never consulted (ESLint reports it as an unused variable). The real check would be `APPROVED_WATCH_HOSTS.some((host) => hostname === host || hostname.endsWith("." + host))`.
- **The empty bar.** `WatchSource` in `src/components/nexus/watch-source.tsx` (it was in `marvel-nexus.tsx` before 2.4) shows a dashed "Watch link unavailable" bar on every card. It could render nothing while loading or when there is no link, keep the "unlocks after prerequisites" note in the drawer only, and give `.drawer-command-bar` the existing `single` class when no watch control renders. Packages 2.6 and 2.7 rework this component, so check where it lives by then.
- **TMDB.** If 5.1 (TMDB sync) is used, add `themoviedb.org` to the approved hosts when the check is enforced.
- **The CSV.** `public/watch-links.csv` is the owner's own file (header only, uncommitted); leave it as it is.
- **Tests to write.** Accepts `https://www.disneyplus.com/x`; rejects `https://vidbox.vc/x`, `http://netflix.com/x`, `https://evil-netflix.com/x` and `https://netflix.com.evil.io/x`; a rejected row is reported in `issues`.
- **Acceptance.** Tests pass; screenshots show no empty watch bar.
- **History.** Old non-approved watch links in git history need no action.

---

## Implementation record

Each package appends here when it is done: what changed, anything that differs from the text above, and the numbers the next package needs.

### M0 — Foundations (done 2026-11-15: 0.1–0.6; the M0 gate, the two-clients migration test, passes)

**Scope decision (2026-11-15).** The owner removed the watch-link package from this plan (now §9.1). `src/lib/watch-links.ts` is unchanged and no watch-link tests exist.

**0.1 Plan and roadmap page.**
- This file is the in-repo copy of the plan. The only change from the source is that each package's `Acceptance:` line is now a checkbox, plus the §9 and record sections and the removal described above.
- Roadmap page: source `docs/roadmap.html`; published as a **private** artifact at https://claude.ai/artifact/RKhUizA9J2c77DYpbVD2Yv (the owner has to share it from the page's Share menu). Republish the same file at each milestone after updating the chips and the "N of M work packages done" lines. Package counts per milestone: M0 6, M1 5 (1.2–1.6), M2 8, M3 5, M4 4, M5 5.

**0.2 Unit tests.**
- `vitest.config.mts` (environment `node`, `server-only` aliased to `tests/stubs/server-only.ts`, tests under `tests/unit` and `tests/api`). Scripts: `test`, `test:watch`, `typecheck`; also added `e2e`, `shots`, `catalogue:check`.
- `tests/unit/characterisation.test.ts`: six inline snapshots (ordered `getPrerequisiteChain` for all 92 titles; `isUnlocked` plus `missingPrerequisite` for 92 titles in each of the five states). The clock is pinned to 2026-11-15T12:00Z. Plan 1.2 requires these to stay **byte-identical**; never run `vitest -u` to make a refactor pass. The same file asserts every spot value quoted in §4.4 (prerequisite counts 21/30/22/23/1/2/8/10/7/44/0, dependents 60/41/39, no optional title has dependents); all are true today.
- `tests/unit/catalogue.test.ts`: unique kebab-case ids; sorted universe lists; real dates; episodes numbered 1..n with titles and matching runtime sums; posters and backdrops exist for all 92 titles (the placeholder allow-list is empty). There is no `requires` field yet, so the "every `requires` id exists" check runs against a literal copy of today's private `STREET_PREREQUISITE_IDS` table kept in the test. When 1.2 introduces `requires`, point that test at the real field.
- `npm run catalogue:check` prints released titles that still carry placeholder data (`--strict` exits 1 if any). **It reports 12 titles today, not the two the 0.2 text predicts** (`friendly-spider-man-2` and `born-again-2`): ten more released series use the "Episode N" fallback titles (`what-if-1`, `she-hulk`, `what-if-2`, `agatha`, `what-if-3`, `friendly-spider-man-1`, `ironheart`, `eyes-of-wakanda`, `marvel-zombies`, `wonder-man`). The rule is implemented as written. It loads the TypeScript catalogue through Vite's `runnerImport`, so it keeps working when `content.ts` becomes a barrel in 1.2.

**0.3 E2E and screenshots.**
- `playwright.config.ts` starts `next dev -p 3210` on `file:.tmp/e2e.db`, never reuses a running server, runs one worker, and has three projects: `desktop-1440`, `laptop-1366`, `phone-390` (the Pixel 7 touch profile at 390×844). `tests/e2e/global-setup.ts` creates `.tmp/` and deletes any previous `e2e.db*`. Everything the run produces lives in `.tmp/` (git-ignored, and ignored by ESLint).
- `smoke.spec.ts`: sign up, close the lore guide that new accounts land on, mark Iron Man, reload, un-watch, reload, sign out. `screens.spec.ts` (`npm run shots`): seeds the profile through the API and writes eight screenshots per size to `.tmp/shots/<project>/` plus `metrics.json`. 24 images were produced and viewed.
- Baseline (before any redesign work):

  | Size | First card top | Page height | Visible text nodes under 11 px | Horizontal overflow |
  | --- | --- | --- | --- | --- |
  | 1440×900 | 1,379 px | 12,917 px | 29 | none |
  | 1366×768 | 1,379 px | 12,939 px | 29 | none |
  | 390×844 | 2,242 px | 24,676 px | 35 | none |

  The first-card offset matches the plan's 1,379 px exactly. The plan's "24 under 11 px" is not reproducible with the counting rule used here (every rendered, visible text node whose computed font size is under 11 px, hidden text excluded; 29 of them); the sample list is in `metrics.json`. Compare later runs with this rule, not with 24. The phone view already shows the "REMAINING93" label collision from 1.6.
- Screenshots hide the Next.js dev badge through the screenshot `style` option. The specs depend on the current markup (`#timeline-item-<id>`, `.card-visual`, `.timeline-card`, `.archive-heading`, and button and dialog names); the redesign packages (2.4–2.7) must update those selectors when they change the markup.
- Before running e2e, stop any other `next dev` for this folder and anything on port 3210; the config deliberately refuses to attach to an existing server.

**0.4 CI.** `.github/workflows/ci.yml`: push and pull request, Node 22, `npm ci`, lint, typecheck, `npm test`, `mkdir -p .tmp`, `npm run build`, then the smoke spec with the Playwright browser cached per Playwright version (system libraries are installed on a cache hit too); the report is uploaded on failure. Build and tests run with `TURSO_DATABASE_URL=file:.tmp/ci.db`. Validated locally: the YAML parses, every step is well-formed, and the same commands pass (`CI=true` for the smoke spec); `npm ci --dry-run` confirms the lockfile matches. It has not run on GitHub yet.

**0.5 Migration framework** (Opus, 2026-11-15).
- `src/lib/migrations.ts`: `MIGRATIONS` (version 1 only, today's five statements unchanged) and `migrate(client, { migrations?, maxAttempts? })`, which returns `{ applied, current }`. It takes the client as an argument and never imports `db.ts`, so tests run it against temp files. `src/lib/db.ts`: `ensureDatabase()` now runs `migrate(db)` through `onceUntilFailure`, which keeps the single shared promise but clears it after a rejection (hazard a).
- How a start works: one read of `schema_migrations` and nothing more when everything is applied (no write lock on warm or cold starts after the first). Otherwise `CREATE TABLE IF NOT EXISTS schema_migrations`, then each missing version in its own `transaction("write")`: re-read the version **inside** the transaction, apply the steps, insert the version row, commit. A starter that finds the version already recorded rolls back and moves on. `SQLITE_BUSY`/`SQLITE_LOCKED`/"database is locked", "duplicate column" and "already exists" are retried (up to 10 attempts, jittered back-off from 20 ms to 1 s), and each retry re-reads the version table in a fresh transaction. Any other error rolls the whole migration back, records nothing and rejects.
- Writing later migrations (1.3, 1.4, 1.5, 4.4, 5.2): append the next version; never edit a shipped entry; write every `ALTER TABLE … ADD COLUMN` as `{ kind: "addColumn", table, column, definition }`, which checks `pragma_table_info` first (hazard b); use `IF NOT EXISTS` on every `CREATE`. Versions must run 1, 2, 3… with no gaps, or `migrate` refuses to start. Remember §4.3: also clear new tables in `scripts/reset-users.mjs` and in account deletion.
- `tests/api/migrations.test.ts` (22 tests): fresh database reaches version 1; the schema it creates equals today's; a database made by today's code with data upgrades with every row byte-identical; a second run is a no-op that issues one read and opens no transaction; the plan's own migrations 2–4 (as a test-only list) apply to today's data, leave original columns untouched, fill defaults, and today's queries still work afterwards (rollback-safe); a half-applied database (column present, version missing) finishes; a failing migration rolls back completely and a fixed one then applies; gaps, duplicates and unsafe identifiers are refused; `ensureDatabase()` from two separately imported copies of `db.ts` (two clients, like two cold starts) on one file both succeed and record version 1 once; four clients racing through versions 1–4, five rounds, all succeed and each version is applied by exactly one of them; the promise guard shares one run and retries after a failure; and the error classifier. With retries switched off, the race makes 15 of 20 starters fail with `SQLITE_BUSY`, so the test really exercises contention.
- `vitest.config.mts` now sets `TURSO_DATABASE_URL=file:.tmp/vitest-default.db` for every test, so a test that imports `db.ts` without choosing a database can never open `marvel-vault.db`.
- On Windows SQLite can keep a closed test database's file open until garbage collection, so the test deletes its files best-effort and clears leftovers from `.tmp/test-dbs/` at the start of the next run.
- The real app was checked end to end: after `npx playwright test`, `.tmp/e2e.db` has `schema_migrations` = version 1, written by the server through `ensureDatabase()`.
- **Owner step, still open.** Before the first production deploy of this build: back up the production Turso database (dump or branch), run this build once against a copy, and confirm the `users`, `sessions` and `progress` row counts are unchanged. Version 1 only creates `schema_migrations` and records itself, so the risk is low, but this is the step the plan requires before migrations 2+ ship. Record the result here.

**0.6 Housekeeping** (Sonnet, 2026-11-15).
- Removed the dev dependencies `@fontsource/inter` and `@fontsource/space-grotesk` (nothing imported them; fonts come from `next/font/google`). Deleted `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` (no references anywhere) and the empty `marvel-checklist/` folder. Renamed the package to `doom-flix` in `package.json` and `package-lock.json`.
- README: fixed the mis-encoded dash ("Seasons 1–2"); documented the test commands (`npm test`, `test:watch`, `e2e`, `shots`, `typecheck`, `catalogue:check`), the scratch-database rule (including that `npm run build` opens the database), and that Tailwind is kept only for its reset.
- Added `src/app/error.tsx`, `global-error.tsx` and `not-found.tsx`, all using the existing `.loading-screen.error-screen` look. **This Next.js version passes `retry` (not `reset`) to error components**, per `node_modules/next/dist/docs/.../error.md`, so they call `retry()`. `global-error.tsx` has to supply its own `<html>`/`<body>` and imports `globals.css`; the web fonts are set in `layout.tsx`, so that one screen falls back to system fonts. The 404 page was checked in a browser (HTTP 404, same look as the existing error screen). The two error screens were not triggered in a browser; they share the same markup as the 404 page and the in-app error screen.
- **Screenshot check.** Layout numbers are identical to the baseline table (first card 1,379 / 1,379 / 2,242 px; page heights 12,917 / 12,939 / 24,676 px; 29 / 29 / 35 small text nodes; no overflow). Of the 24 baseline images, 16 are byte-identical and 8 differ: seven only in the live countdown clock area, and `phone-390/04-drawer-movie.png`, which sits about 10 px higher. That last one is screenshot timing, not a change: four runs with the 0.6 changes agree with each other, and a run with all 0.6 changes stashed produced the identical image, so the original baseline simply caught the drawer's slide-in slightly earlier.
- Not done here: `npm audit` findings and the `next` upgrade (see "Observed, not acted on").

**Deviations from the text above.**
1. `@types/node` moved from ^20 to ^22: vitest 5 declares an optional peer dependency on 22 or newer (matches the Node 22 used in CI). No runtime dependency changed; 108 packages were added, all for testing.
2. `vite-tsconfig-paths` is **not** installed: Vite 8 resolves tsconfig `paths` natively (`resolve.tsconfigPaths: true`) and warns that the plugin is redundant.
3. `vitest.config.mts` aliases the bare `vitest` import to a path built from the shell's working directory. Without it, a lowercase drive letter (`d:\Doomflix`, as Git Bash and cmd report it) makes Vitest load itself twice and every test fail with "failed to find the runner".
4. `npm run build` imports the database module, which opens the database file, so builds also need `TURSO_DATABASE_URL=file:.tmp/<name>.db` and an existing `.tmp/` folder (ground rule 2 applies to builds too).

**Verification on 2026-11-15** (scratch databases only): lint 0 errors (one existing warning: `APPROVED_WATCH_HOSTS` unused, see §9.1); typecheck clean; `npm test` 33 passed; `npm run build` OK; `npx playwright test` 6 passed; `marvel-vault.db` has the same SHA-256, size and modified time as before the work; `public/watch-links.csv` still shows only the owner's earlier modification.

**Verification after 0.5, 2026-11-15** (scratch databases only): lint 0 errors (same one warning); typecheck clean; `npm test` 55 passed (33 + 22 migration tests); `npm run build` OK; `npx playwright test` 6 passed with unchanged layout numbers; `marvel-vault.db` still has the same SHA-256, size and modified time.

**Verification after 0.6, 2026-11-15** (scratch databases only): lint 0 errors (same one warning); typecheck clean; `npm test` 55 passed; `npm run build` OK (the `/_not-found` route is generated); `npx playwright test` 6 passed with unchanged layout numbers; `marvel-vault.db` and `public/watch-links.csv` untouched.

**Observed, not acted on.** `npm audit` reports 10 findings, all in packages that were already installed (none come from the test tooling): `next` 16.3.5 (critical: remote code execution in `next/og` `ImageResponse`; the audit lists 16.4.6 as a non-major fix), `zod` and `sharp` (high), and the typescript-eslint and minimatch chain (moderate). The app uses `ImageResponse` for its icons and 3.5 plans to use it for the share card. Updating `next` is a decision for the owner; the `AGENTS.md` warning about breaking changes applies.

### M1 — Correct and safe (in progress: 1.2 done on 2026-11-16, 1.3 on 2026-11-17, 1.4, 1.5 and 1.6 on 2026-11-22; M1 complete)

**1.2 Catalogue and graph** (Opus, 2026-11-16).
- **Catalogue split.** `src/lib/content.ts` was split by script, so the data was moved, not retyped: `src/lib/catalogue/types.ts`, `mcu.ts`, `xmen.ts`, `street.ts`, `index.ts`, plus two files the §4.2 layout does not list: `build.ts` (the `movie` / `series` / `special` / `episodes` builders the universe files share) and `summaries.ts` (`MOVIE_SUMMARIES`, still applied in `index.ts` exactly as before). `ContentItem` gained `requires?: string[]` and `alsoRequires?: string[]`. Files in `catalogue/` import each other relatively, because `scripts/catalogue-check.mjs` loads the catalogue without the `@/` alias (it still reports the same 12 titles).
- **Declarative prerequisites.** The overrides from §4.4 are now data: `moon-knight` `requires: []`, `multiverse-of-madness` `alsoRequires: ["xmen-2000"]`, `deadpool` `requires: ["xmen-2000"]`, `deadpool-2` `requires: ["deadpool"]`, `hawkeye` `requires: ["endgame"]`, and every other Street title carries its old `STREET_PREREQUISITE_IDS` list as `requires` (the fourth argument of `streetSeries`). The table and every hard-coded id in `priorRequiredItems` / `directPrerequisiteItems` are gone.
- **`src/lib/engine/graph.ts`.**
  - `buildGraph(items, policy?)` builds DIRECT, ANCESTORS and DESCENDANTS once. The direct list is the `requires` override or the universe policy, then `alsoRequires`, de-duplicated, in declared order.
  - ANCESTORS uses the same post-order walk as the old `getPrerequisiteChain`, so watch order is unchanged.
  - Building throws when a title names an unknown id, on a cycle (the message names the whole loop), on a duplicated id, and when a Street title has no `requires` list. That last check means a new Street title cannot silently end up with no prerequisites.
  - Exports: `directPrerequisites(id)`, `prerequisiteChain(id)` (prerequisites in watch order, then the title itself), `dependents(id)` (catalogue order), `reducedEdges()` (`{ from, to }[]`).
  - Queries for an id the catalogue does not know return empty arrays, never an exception, which is what §4.4 asks for unrecognised user data.
  - Every query returns a fresh array.
- **`src/lib/content.ts` is now a barrel.** It re-exports the catalogue and keeps every name the app imported, so no component, route or `progress-store.ts` changed. The lock helpers (`progressKey`, `itemUnits`, `itemComplete`, `missingPrerequisite`, `unlockReason`, `isUnlocked`, `formatRuntime`) stay in this file with today's behaviour until 1.3 replaces them with `state.ts`, `release.ts` and `format.ts`. `missingPrerequisite` walks `directPrerequisites`; this is the same algorithm minus the visited set, which the acyclic check makes unnecessary.
- **One intended behaviour change, in an export the app does not use.** `priorRequiredItems` (now `@deprecated`, only the old test used it) returns the true direct prerequisites. Before, it left out the overrides that a separate step added back. It now differs for exactly four titles: `deadpool`, `deadpool-2`, `hawkeye` and `multiverse-of-madness`.
- **Proof it is a pure refactor.**
  - The six characterisation snapshots pass, and the test file is byte-for-byte untouched.
  - A one-off script loaded the old and new `content.ts` side by side:
    - `CONTENT` and every universe list are JSON-identical apart from the new fields;
    - all 92 chains are identical;
    - `missingPrerequisite`, `unlockReason`, `isUnlocked` and `itemComplete` agree for all 92 titles in 6,000 random viewing states (random units, release-order prefixes with gaps, partial series), with 0 mismatches.
- **Tests.**
  - `tests/unit/catalogue.test.ts` now checks the real `requires` fields against its pinned table. Hawkeye's row there is now `["endgame"]`, since that rule is data now. It also checks that every `requires` / `alsoRequires` id exists, and that the graph's direct lists match.
  - New `tests/unit/graph.test.ts` (26 tests):
    - build errors: unknown id in `requires` and in `alsoRequires`, two-title and three-title cycles, a cycle made by an override against the release chain, self-reference, duplicate id, Street title without `requires`;
    - policy and override behaviour on a made-up catalogue, plus empty answers for unknown ids and fresh arrays;
    - on the real catalogue: exactly the §4.4 overrides, the §4.4 spot values through the graph API (`xmen-2000` 41 = 13 X-Men + 28 MCU), no optional title with dependents, dependents as the exact inverse of chains, and the §4.7 empty-state missing prerequisites;
    - reduced edges: a subset of the direct edges, same reachability, minimal, plus spot checks.
  - `npm test`: 82 passed.
- **Left for 1.3.** `clearDependents` in `src/lib/progress-store.ts` still has its own hard-coded `multiverse-of-madness` branch. 1.3 deletes that function, so it was not touched here (1.2 changes no behaviour).

**Verification after 1.2, 2026-11-16** (scratch databases only):
- lint: 0 errors (same one warning);
- typecheck: clean;
- `npm test`: 82 passed;
- `npm run build`: OK;
- `npm run catalogue:check`: 12 titles, unchanged.
- Playwright, 6 passed with layout numbers identical to the baseline at all three sizes. A `next dev` the agent did not start (PID 41692, port 3000, almost certainly the owner's) held this folder's dev-server lock, so the run used a production build: `next build` plus `next start -p 3210` on `file:.tmp/e2e.db`, through a temporary config in `.tmp/` that was then deleted. `playwright.config.ts` is unchanged.
- `marvel-vault.db`: it is 77,824 bytes, modified 2026-11-16 23:23 (it was 73,728 bytes on 2026-11-15), and no agent command opened it. The growth is exactly one 4 KB page, which fits the owner's own dev server running the 0.5 code and creating `schema_migrations` on its first request.
- `public/watch-links.csv` is untouched.

**1.3 Reducer, transactional persistence and the progress bug fixes** (Fable, 2026-11-17).

*What exists now.*
- **Engine** (`src/lib/engine/`, pure, shared by server and client):
  - `state.ts`: the types from §4.4, `indexOf`, `isWatchedComplete`, `isSatisfied`, `isOutstanding`, `missingPrerequisite`, `lockReason`, `outOfOrderTitles`, plus `unrecognisedIds`, `watchedUnitCount`, `unitEpisodes`, `isUnitOf`, `indexOfKeys`, `progressKey`, `EMPTY_STATE`.
  - `reducer.ts`: `applyAction(state, action, now)` for all seven action types, with the `Outcome` shape from §4.4.
  - `stats.ts`: `getStats(items, index, { includeOptional })`.
  - `release.ts`: `isReleased`, `releaseMoment`, `formatReleaseDate` (always UTC).
  - `format.ts`: `formatDuration`, `formatRuntimeOf`, `formatLockReason`.
  - `graph.ts` gained `ancestors(id)` and `graphRank(id)` (graph order: prerequisites first, then release date, then catalogue position).
- **Migration 2** in `src/lib/migrations.ts`: `progress.backfilled` (an `addColumn` step) and the `skips` table, exactly as §4.3 defines them. The 1.2 code still works against the migrated schema, so rolling the app back is safe.
- **`src/lib/progress-store.ts`**: `applyUserAction(userId, action, confirmCleared)` is one write transaction: read rows and skips, run `applyAction`, write only the difference, commit.
  - Deletes name exact `(content_id, episode)` pairs from the reducer's diff, so a row the catalogue does not recognise can never be deleted, even when its own title is cleared.
  - Statement count is fixed, not per title: two reads plus one statement per 200 changed rows. Un-watching Iron Man on a full account (59 titles cleared) is 2 reads and 1 delete; building a full account (382 rows) is 2 reads and 2 inserts.
  - `clearDependents`, `clearInvalidCompletedItems`, `updateProgress`, `getProgress`, `recordsToSet` and `serverUnlockReason` are gone.
- **`/api/progress`**:
  - `GET` returns `{ user, state: { rows, skips }, outOfOrder, unrecognised, databaseMode }`.
  - `POST` takes `{ action, confirmCleared? }` (watch, unwatch, watchAll, skip, unskip, bulk) and still accepts the old `{ contentId, episode, watched }` body. It returns `{ state, outOfOrder, unrecognised, cleared }`.
  - Rule failures are 409 with `{ error, code, contentId?, missingId? }`; `confirm-required` is 409 with `cleared` and the current state; a bad body is 400; anything unexpected is logged and returned as a generic 500.
  - `import` is not accepted here; it gets its own route in 4.1. `assertSameOrigin` arrives with `http.ts` in 1.4.
- **Client.** `marvel-nexus.tsx`, `command-palette.tsx`, `multiverse-shelf.tsx`, `lore-scenes.tsx` and `lore-experience.tsx` take a `viewing: ViewingIndex` prop (and `now` where a lock is shown) instead of `watched: Set<string>`.
  - The request flow and the existing un-watch confirmation are unchanged (2.1 replaces them); the POST body is now `{ action }`.
  - A title in `outOfOrder` shows "Watched out of order" on its card and a notice in its drawer, and its un-watch control is enabled at all three places (card action, episode rows, drawer action).
  - `formatRuntime` is deleted; every call site uses `formatDuration` or `formatRuntimeOf`.
  - `now` is component state refreshed each minute, so a title opens on its release date without a reload.
- **`src/lib/content.ts`** still exports the old helper names, but they only forward to the engine. `tests/unit/characterisation.test.ts` is untouched and passes, which is the proof that the engine gives the old answers for watched-only states.
- **`scripts/reset-users.mjs`** clears `skips` too, and skips any table an older database does not have yet.

*The seven bugs.* Each has a regression test in `tests/api/progress.test.ts` against a temp database, numbered as in the package text. A replica of the pre-1.3 server code in `tests/unit/engine-properties.test.ts` is compared with the new reducer one step at a time over about 3,000 random steps: the two agree everywhere except fixes 1, 2 and 6, and the test checks that those differences really occur.

*Decisions that go beyond the text above. Later packages should know these.*
1. **The un-watch cascade runs only when the title goes from satisfied to unsatisfied.** §4.4 says "if the title is then not satisfied". Taken literally, un-ticking one more episode of an already unfinished series would wipe the out-of-order rows of its dependents, which this package says must never be deleted automatically. For every state the rules can produce the two readings are identical.
2. **`import` retries waiting rows until nothing more is accepted.** A single pass in timestamp order is not enough: a title watched while its prerequisite was skipped is older than the prerequisite's rows if that prerequisite was watched later, so the first pass rejected it and a second import accepted it. The random-sequence test found this. Rows rejected only for ordering are now tried again, which makes the result independent of row order and a repeated import a no-op.
3. **Skipping a fully watched title does nothing** (a skip there would end at once).
4. **`formatDuration(0)` is `"0m"`**, not "TBD", so "time left" reads correctly when nothing is left. "TBD" is for an unknown value; `formatRuntimeOf` maps the catalogue's 0 (unknown runtime) to "TBD".
5. **Stats leave an unpublished series out of every count**, not only units and runtime. The MCU tab therefore shows 139 episodes and 20 seasons (it was 149 and 21), and reaches 100%. `totalUnits` excludes skipped units; `remainingUnits`, `remainingEpisodes`, `skippedUnits`, `skippedRuntime`, `skippedTitles`, `ratio` and `complete` are new.
6. **A series with an unpublished episode list is not drawn as locked.** The server refuses to tick it (`pending`), as §4.4 requires. On screen it keeps its old look (episode rows disabled, "metadata pending"): the components use a small `visibleLock` helper that ignores the `pending` kind. The legacy `isUnlocked` in `content.ts` does the same, which is why the characterisation snapshots did not change.
7. **Unknown-id queries.** `unskip` of a title the catalogue does not know is `unknown-title`; stored skips for such titles stay in the database untouched.

*A problem in the local database client, and what was done about it.*
- **What happens.** With `libsql` 0.5.29 (the local `file:` driver under `@libsql/client` 0.18; a remote Turso database is not affected), a `transaction("write")` that fails with SQLITE_BUSY leaves a statement open on its pooled connection. Until that statement is garbage-collected, every later transaction on the connection fails at COMMIT ("cannot commit transaction - SQL statements in progress"), and a plain `INSERT` on it reported success but its row was gone afterwards. Reproduced outside the app with two clients on one file.
- **Consequence.** On a local file a busy error cannot be repaired by retrying, so §4.5's "retry SQLITE_BUSY up to three times" only helps a remote database. The retry is still there for that case.
- **Fix 1, inside one process:** `src/lib/write-lock.ts`. `withWriteLock(client, run)` queues interactive write transactions on a local database so two never overlap; it does nothing for a remote database. The queue lives on `globalThis` because dev reloads and the test runner can load the module more than once. `progress-store.ts` and `migrations.ts` both use it.
- **Fix 2, between processes:** `src/lib/db.ts` creates the client with `timeout: 3000` (the client's busy timeout; remote clients ignore it), so a write waits for another process's lock instead of failing. A test starts a second process that holds the write lock for 400 ms and checks the write waits and commits.
- **Effect on 0.5.** Migration starters in one process are now queued, so the 0.5 note "with retries switched off, 15 of 20 starters fail with SQLITE_BUSY" no longer describes what happens in-process.
- **What is still open.** A plain single-statement write (creating or deleting a session, creating a user) is not queued. On a local file it can still hit SQLITE_BUSY if it runs while another request's transaction is open. In one process that needs two requests resuming from the same pending promise, in practice two writes arriving during the very first `ensureDatabase()` after start-up. **Package 1.4 reworks those writers and should route them through `withWriteLock`.**
- Not reported to the library's maintainers; that is the owner's call.

*Other notes.*
- This client enforces foreign keys on local files (a test insert for a missing user failed). The plan's rule stands: do not rely on `ON DELETE CASCADE`; `skips` has no foreign key and is cleared explicitly.
- `tests/e2e/helpers.ts` still seeds through the old POST body on purpose, so that path stays exercised.

*Tests.* `npm test`: 174 passed in 7 files.
- `tests/unit/engine.test.ts` (55): the §4.7 rows for Watch, Unwatch, Skip, Bulk, Stats and Unrecognised rows, plus import, release dates and formatting.
- `tests/unit/engine-properties.test.ts` (3): random sequences (every reachable state valid, episodes a 1..n prefix, input never mutated, diff exact), merging two reachable states, and the comparison with the pre-1.3 replica.
- `tests/api/progress.test.ts` (32): the seven regressions, persistence (diff-only writes, atomic rollback after an injected failure, `confirmCleared`, concurrent writes through several clients, a write that waits for another process, unrecognised rows surviving a cascade on their own title) and the route (shapes, old body, 400, 401, 409, generic 500).
- `tests/api/migrations.test.ts` (24, was 22): updated for version 2; it also checks the shipped version 2 creates the same columns as the plan's definition.
- `tests/unit/characterisation.test.ts` (10), `catalogue.test.ts` (24), `graph.test.ts` (26): unchanged.
- New `tests/e2e/out-of-order.spec.ts`: out-of-order rows are labelled and can be removed from the card and from the drawer, at all three sizes. CI still runs only the smoke spec.

**Verification after 1.3, 2026-11-17** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 174 passed, six runs in a row;
- `npm run build`: OK; `npm run catalogue:check`: 12 titles, unchanged;
- `npx playwright test`: 9 passed (smoke, screens, out-of-order) with layout numbers identical to the baseline; the smoke spec also passes with `CI=true`;
- screenshots looked at for the changed text: runtimes now read "124h 14m", "2h 06m", "1h 00m";
- `scripts/reset-users.mjs` run against a copy of the e2e database and against a database without a `skips` table;
- `marvel-vault.db`: same SHA-256, size and modified time as at the 1.2 check; `public/watch-links.csv` untouched.

**Owner step before deploying 1.3.** Migration 2 is the first one that changes a table that holds data. Before the first production deploy: back up the production database, run this build once against a copy, and confirm the `users`, `sessions` and `progress` row counts are unchanged (the step described under 0.5).

**1.4 Account security hardening** (Opus, 2026-11-22), with one owner change: **sessions never expire.**

*What exists now.*
- **`src/lib/http.ts`.**
  - `assertSameOrigin(request)` throws a 403 `RuleError` (`code: "cross-origin"`) when `Origin` is present and its host differs from the request host (first `x-forwarded-host`, else `host`, else the URL's host). `Origin: null` is refused; a request without `Origin` is allowed.
  - `RuleError(status, code, message, { extra, headers })`; `jsonError`; `errorResponse(error, context, fallback)`, which turns a `RuleError` into its own reply and logs anything else as a generic 500.
  - `clientIp(request)`: first `x-forwarded-for` entry, else `x-real-ip`, else `"unknown"`.
- **`src/lib/rate-limit.ts` and migration 3** (`rate_limits`, exactly as §4.3).
  - `hitLimit` is one atomic upsert with `RETURNING` per check. `enforceLimits` counts every listed bucket and throws 429 with `Retry-After` (seconds) and "Too many attempts. Try again in N minutes." `clearLimit` and `deleteEndedWindows` complete the set.
  - Limits as written: login 8 per 15 min per username and 40 per 15 min per IP; signup 5 per hour per IP; recover 5 per hour per username (defined for 1.5).
  - Every attempt counts, including successful ones and malformed sign-ups; a successful sign-in clears its username's bucket.
- **`src/lib/passwords.ts`.** `newPasswordSchema` (8–72 characters, for signup now and for recover and change-password in 1.5), `hashPassword` (cost 12), and `verifyPassword`, which always runs bcrypt. With no such user it compares against a fixed cost-12 dummy hash, so the response time does not reveal whether a username exists.
- **Routes.** `login`, `signup`, `logout` and `POST /api/progress` call `assertSameOrigin` first. Login applies both limits, then always runs bcrypt; on success it clears the username bucket, tidies forgotten sessions and ended rate-limit windows, then creates the session. Signup applies the IP limit, validates with `newPasswordSchema`, and answers a taken username with 409 `username-taken`. The sign-in form keeps accepting short existing passwords; the sign-up form's `minLength` is 8.
- **Headers** (`next.config.ts`, all paths):
  - The no-nonce CSP from the bundled guide plus `connect-src 'self'; worker-src 'self'; manifest-src 'self'`, with `'unsafe-eval'` in development only. `upgrade-insecure-requests` is left out in development, where it would rewrite `http://localhost` loads.
  - `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains` in production builds only.
- **Write lock.** Every remaining single-statement write (session create, extend, delete and tidy; user create; rate-limit upserts and deletes) now goes through `withWriteLock`, as the 1.3 record asked. Only reads are left outside it.
- **`scripts/reset-users.mjs`** also clears `rate_limits`.

*Sessions never expire (owner change).*
- **The constraint.** Chrome and Edge keep a cookie for at most 400 days (a later `Max-Age` is cut to 400), so a cookie cannot literally last forever.
- **Server side.** `getSession` never refuses a session for its age: a session is valid while its row exists.
- **Cookie and row.** Both are set for 400 days at sign-in. `extendSession(session, response)` pushes both back to 400 days when the last extension was more than a day ago, so there is at most one write per session per day. It runs on every `GET /api/progress`, which the app calls on each load, and only ever in a route handler.
- **Tidying.** `sessions.expires_at` now means "the browser will have dropped the cookie by then". Sign-in deletes rows more than a day past it (`deleteForgottenSessions`); those cookies can no longer exist.
- **Result.** A user is signed out only by signing out, by clearing browser data, or by not opening the app for more than 400 days.
- **Existing sessions.** Pre-1.4 sessions (30-day rows and cookies) keep working and are upgraded to 400 days on their next app load.
- **Rollback.** A rollback to pre-1.4 code is safe: it reads `expires_at` as an expiry, and extended rows are far in the future.

*Tests.*
- **`tests/api/auth.test.ts` (20):**
  - rate limits: the 9th wrong sign-in is 429 with `Retry-After`; the window ends; a success clears the count; 40 per IP; 5 sign-ups per IP; IP header precedence;
  - sign-in: the dummy hash is used for an unknown username at the same cost; a short legacy password still signs in; a malformed body is 400;
  - sign-up: a 7-character password is 400, 8 and 72 are accepted, 73 is refused; a taken username is 409;
  - same origin: a cross-origin POST is 403 on all four routes and writes nothing; own origin, no `Origin` and Vercel's forwarded host are allowed; `null` and another port are refused;
  - sessions: 400-day cookie at sign-up and sign-in; an old session is accepted and extended; extension happens at most once a day; a pre-1.4 session is upgraded; sign-out still ends the session; tidying removes only rows past the grace;
  - an unexpected failure is a generic 500.
- The file sets a 60 s test timeout because it runs real cost-12 bcrypt (about 0.25 s per check).
- `tests/api/migrations.test.ts` now expects versions 1–3 and checks the shipped version 3 against the plan's definition.
- **Browser tests.** The screens and smoke specs fail on any CSP violation (console messages and `securitypolicyviolation` events); a probe page confirmed the detector catches real violations. Each browser test now uses its own client IP through `x-forwarded-for` (`useOwnClientIp` in `tests/e2e/helpers.ts`), because one full run creates 9 accounts and sign-up allows 5 per IP per hour.

**Verification after 1.4, 2026-11-22** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 194 passed, three runs in a row; `npm run build`: OK.
- `curl -I` against `next start` shows the CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and `Strict-Transport-Security`. A cross-origin POST to `/api/auth/login` returns 403.
- `npx playwright test`: 9 passed on the dev server and 9 passed on a production build (`next start`, production CSP); layout numbers unchanged; no CSP violations. Smoke spec with `CI=true`: passed.
- `scripts/reset-users.mjs` against a copy of the e2e database: all five tables emptied.
- Not checked on Vercel: the headers and the CSP on the real domain. That is part of the owner's pre-deploy trial run (`KNOWN_GAPS.md` A1).

**1.5 Account panel and recovery** (Opus, 2026-11-22).

*What exists now.*
- **Migration 4**: `users.recovery_hash TEXT` and `users.prefs TEXT NOT NULL DEFAULT '{}'`, both as `addColumn` steps, exactly as §4.3. Nothing reads or writes `prefs` yet.
- **`src/lib/account.ts`.**
  - Recovery codes: `generateRecoveryCode` makes 20 Crockford base-32 symbols from `crypto.randomBytes` (100 bits; taking 5 bits of each byte keeps symbols uniform), formatted `XXXXX-XXXXX-XXXXX-XXXXX`. `normalizeRecoveryCode` forgives case, spaces, dashes, `O`→`0` and `I`/`L`→`1`. `hashRecoveryCode` is SHA-256 of the canonical form. `recoveryCodeMatches` compares in constant time.
  - `issueRecoveryCode`, `deleteUserSessions`, and `deleteAccount`. Account deletion is one atomic batch: `skips`, `progress`, `sessions`, the username's `rate_limits` buckets, then `users`.
  - `authorizeAccountChange(request, schema)` runs the checks every account change shares, in this order: same origin (403), a session (401), a valid body (400), the password-attempt limit (429), and the current password (403 `wrong-password`).
- **Sign-up** stores the code's hash in the same `INSERT` and returns `recoveryCode` once. `GET /api/progress` adds `account: { hasRecoveryCode }`, read in the same query as the session.
- **`POST /api/auth/recover { username, recoveryCode, newPassword }`.**
  - Same origin; 5 attempts per username per hour; new-password rules.
  - One reply for an unknown username, an account without a code, and a wrong code: 401 "Username or recovery code is incorrect."
  - On success, one atomic batch sets the new password and a new code hash and deletes every session of the account. It then clears the username's recover and sign-in counters, signs this device in with a fresh session, and returns the new code.
- **Account endpoints**, each needing the current password: `POST /api/account/password` (`{ currentPassword, newPassword }`), `POST /api/account/recovery-code` (returns a new code), `POST /api/account/sessions/revoke` (ends every session including this one and clears the cookie), and `DELETE /api/account` (`{ currentPassword, confirmUsername }`; the username in any letter case, otherwise 400 `confirm-mismatch`).
- **Client.**
  - `src/components/nexus/recovery-code-dialog.tsx`: an `alertdialog` with the code, Copy, Download (a `.txt` with the username and code, via a blob link), and an "I have saved this code somewhere safe" box. Continue and Escape do nothing until the box is ticked. It is used after sign-up, after recovery, and from the panel.
  - `src/components/nexus/account-panel.tsx` (`useDialogBehavior`): the storage line, one shared "Current password" field, then Change password, Recovery code (status plus make a new one), Sign out everywhere, and Delete account (the button stays disabled until the username is typed). Errors and confirmations appear in each section.
  - Top bar: the operator name is now the button that opens the panel, with a gold dot when the account has no recovery code. The "LOCAL VAULT" label moved into the panel.
  - Sign-in screen: "Forgot password?" opens a recover form (username, recovery code, new password), and a notice appears after the panel signs the device out.
- `scripts/reset-users.mjs` needed no change (no new table).

*Decisions beyond the text above.*
1. **Wrong current password is 403, not 401.** In this app 401 means "not signed in", and the client treats it that way.
2. **Account changes share the sign-in limit** (8 per 15 minutes per username). The acceptance asks for rate-limit cases on every endpoint, and without a limit a stolen session could guess the password freely. Eight wrong attempts in the panel therefore also block sign-in for 15 minutes, and a correct one clears the count.
3. **Recovery signs the recovering device in.** It ends every session as written, then starts one for the device that proved ownership, and shows the new code.
4. **Changing the password does not sign other devices out.** "Sign out everywhere" is a separate action, and the panel says so.
5. **Phones get an account button.** At phone width the operator name was hidden, so it becomes a 44 px person-icon button. To keep the brand on one line, the Lore button is icon-only below 430 px; it keeps its accessible name, "Open lore brief".

*Tests.*
- `tests/api/account.test.ts` (32):
  - code format, randomness and forgiving input;
  - sign-up stores only the hash; a pre-1.5 account reports no code;
  - recover: success (new code, every old session ended, fresh session, old password and used code fail); the same reply for a wrong code, an unknown user, a codeless account and garbage input, with nothing changed; password rules; the 6th attempt is 429 even with the right code; recovery works while sign-in is rate-limited; another site is refused;
  - for each of the four account endpoints: 401 without a session, 403 from another site, 403 for a wrong current password with nothing changed, and the 9th attempt 429 (shared with sign-in);
  - password change keeps sessions, enforces the rules, and accepts a short legacy password as the current one;
  - a new code invalidates the old one, and a pre-1.5 account can get its first code;
  - revoke ends every session of the account and only that account;
  - delete removes every row of the account and its username buckets, keeps another user's data, frees the username, refuses a mismatched confirmation, and is all or nothing (a trigger makes the last statement fail: nothing is deleted).
- `tests/helpers/api-app.ts`: shared loader for route handlers on a temp database.
- `tests/api/migrations.test.ts` now expects versions 1–4 and checks the shipped versions 2–4 against the plan's definitions.
- E2E:
  - new `tests/e2e/recovery.spec.ts` (2 tests × 3 sizes), described in the acceptance note;
  - the smoke spec now confirms the code dialog after sign-up;
  - the screens spec adds `09-account-panel` and `10-recovery-code`, and the panel and the dialog were looked at at all three sizes.

**Verification after 1.5, 2026-11-22** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 226 passed, three runs in a row; `npm run build`: OK, with the five new routes.
- `npx playwright test`: 15 passed on the dev server and 15 on a production build (production CSP), with no CSP violations and layout numbers unchanged (1,379 / 1,379 / 2,242 px). Smoke spec with `CI=true`: passed.
- `marvel-vault.db` and `public/watch-links.csv` untouched.

**1.6 Quick visual and accessibility fixes** (Sonnet, 2026-11-22).

*What changed* (all in `src/components/marvel-nexus.tsx`, `src/components/nexus/progress-reactor.tsx` and `src/app/globals.css`).
- **"REMAINING93" collision.** The labels are wrapped in a `<span>` that truncates with an ellipsis, and the number cannot shrink (`flex: 0 0 auto` on `dd`). The plan put the truncation on `dt`; on a flex container text never gets an ellipsis, hence the inner span. Below 430 px the small icons are hidden and the cell padding is trimmed, so at 390 px the full words "WATCHED" and "REMAINING" fit and the ellipsis is only a safety net (for example a three-digit count).
- **Cards.** `.card-availability` renders only for locked titles (including "Watched out of order"). Its `ready` style is gone.
- **Locked drawer.** A locked, unwatched title shows a primary button "Go to {prerequisite}" that calls `onOpenPrerequisite`, for a scheduled title the text "Releases {date}" with no button. This also applies to a locked series, which had no action before. A watched title that is locked (left by the old bugs) keeps "Remove watched status".
- **Zero parts omitted.** "{movies} movies + {specials} specials + {episodes} episodes" is built by `checkpointBreakdown`, which drops any part that is 0 (the MCU line used to read "+ 0 specials" for X-Men and Street). The SPECIALS counter cell is unchanged.
- **Removed:** the "SYNCED" caption under both rings, and the top bar's inert "Timeline" button and three universe buttons with their divider (the universe switch below and keys 1/2/3 remain; the Lore brief button stays).
- **Developer credit.** The dashboard carousel is gone and the footer reads "… • Developed by Abdul Rehman Shahid". On the sign-in screen the carousel has no `aria-live`, stops while hovered or while focus is inside it, and does not rotate under reduced motion (the dots still switch slides).
- **Filter groups** have `role="group"` (they already had names).
- Dead CSS for the removed pieces was deleted.

*Tests.* New `tests/e2e/polish.spec.ts` (6 tests × 3 sizes): no "Ready to watch" or availability strip on a watched card, locked cards keep theirs; no "SYNCED", no "0 specials", no top-bar Timeline or universe buttons, and the universe switch and key "1" still work; footer credit and no dashboard carousel; three named filter groups; labels end before their numbers and the cells do not scroll sideways; "Go to" opens the prerequisite's drawer and no "Complete prerequisite" button remains; a scheduled title (clock fixed at 1 Oct 2026, everything before VisionQuest watched through one `bulk` request) shows "Releases Oct 14, 2026" and no action button; the sign-in carousel has no live region and holds still on hover, on focus, and under reduced motion (fake clock).

*Decisions beyond the text above.*
1. The label fix needed the span and the phone icon hiding described above; truncating `dt` alone would have left "WATCH…" and "REMAI…" on a phone.
2. "Go to" is also offered for a locked series, since a locked series drawer had no action at all.

**Verification after 1.6, 2026-11-22** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 226 passed; `npm run build`: OK; `npx playwright test`: 33 passed on the dev server (not repeated on a production build; nothing here touches headers or scripts, and the dashboard test checks for CSP violations).
- Layout at 1440 / 1366 / 390: first card top 1,325 / 1,325 / 2,184 px (was 1,379 / 1,379 / 2,242); page height 12,585 / 12,607 / 24,024 px; text under 11 px 26 / 26 / 32 nodes (was 29 / 29 / 35); no horizontal overflow. Compare later runs with these numbers.
- `marvel-vault.db`, `public/watch-links.csv` and `src/lib/watch-links.ts` untouched.

### M2 — Fast start, fast flow (in progress: 2.1, 2.2 and 2.3 done on 2026-11-24; 2.4 and 2.5 on 2026-11-29; 2.6 on 2026-11-30; 2.7 and 2.8 on 2026-12-01)

**2.1 Client progress store: instant ticks, Undo, accurate confirmations** (Opus, 2026-11-24). The unit tests for the queue were written before the store, as §8 asks when this package runs on Opus.

*What exists now.*
- **`src/lib/client/gateway.ts`**: `ProgressGateway { load(signal?), send(action, confirmCleared?) }` and `createRemoteGateway(request)` (the seam the `request` prop provided; 4.1 adds the local one).
  - A gateway never throws. Every reply becomes `ok`, `confirm-required`, `rejected` (409, 400 and 403; it carries the state when the body has one), `signed-out` (401) or `unavailable` (network failure, 5xx, 408, 429, or a 200 whose body is not the API's).
  - Saves are sent with `keepalive: true`, so the request in flight finishes even if the tab is closed right after a tick.
  - `load()` also returns the user, the storage mode and the recovery-code flag the dashboard shows.
- **`src/lib/client/outbox.ts`** (pure): `OutboxEntry` (the action, its dispatch time and, for an un-watch, `confirmCleared`); `applyEntry` (the reducer plus the server's `confirmCleared` rule); `foldOutbox` (what the UI shows); `recheckOutbox` (after a refusal); `pendingKeysOf`, `isUnitPending` and `isTitlePending` (the saving indicator).
- **`src/lib/client/use-progress.ts`**: `createProgressStore(gateway)` holds `confirmed` and the outbox and runs one drain loop exactly as §4.6 lists: 200, `confirm-required`, any other refusal (only that action is dropped, the rest of the queue is re-checked in order, one event names everything removed), 401, and network failure or 5xx (queue kept, `status: "offline"`, retries after 2 s, 5 s, 15 s, then every 60 s).
  - `dispatch(action, { confirmCleared })` checks the action with the reducer, shows it at once, queues it, and returns `{ before, after }` viewing indexes captured before the optimistic update. Toasts are computed from that pair.
  - `useProgress(gateway)` wraps the store with `useSyncExternalStore` and adds the browser wiring: it retries at once on the `online` event and when the tab becomes visible, and warns before the tab is closed or reloaded while anything is unsaved (`beforeunload`, registered only then).
- **`src/lib/engine/milestones.ts`**: `newlyUnlocked(before, after, now)` and `milestonesReached(before, after)`, moved out of `marvel-nexus.tsx` and generalised to any action, bulk included.
- **`src/lib/client/feedback.ts`** (pure): `actionToasts` for every action type; `unwatchImpact` and `needsConfirmation` for the un-watch question; `describeAction`, `rejectionNotice` and `removedNotice` for the messages.
- **`marvel-nexus.tsx`** no longer owns `progress`, `busyKey` or `persistToggle`.
  - Buttons are never disabled while saving. A unit with a queued change shows a small pulsing dot (`data-saving` on the card action, episode row or drawer action).
  - While the server cannot be reached, an "Offline — changes will sync" chip hangs just below the top bar, with a polite screen-reader status. The app shell carries `data-sync="idle" | "saving" | "offline"`; the browser tests wait for "idle" before reloading.
  - The "Checkpoint secured" toast has Undo for 6 s. It is the matching un-watch, through the same confirmation as any other.
  - The un-watch confirmation appears only when later episodes or other titles would go too, and lists exactly those (series rows say how many watched episodes go). The cleared ids are sent as `confirmCleared`. A `confirm-required` reply reopens it with the server's list and the line "Progress was added on another device."
  - A refused action is undone on screen, and one message names it and everything removed with it: "Couldn't save: The Incredible Hulk — needs Iron Man. Also not saved: Iron Man 2, Thor."
  - Logging out waits up to 4 s for queued changes, and refuses with a message while they cannot be saved.
- `toast-stack.tsx` renders the Undo button; its toast type is `ToastSpec` from `feedback.ts`.

*Decisions beyond the text above. Later packages should know these.*
1. **Every un-watch is sent with `confirmCleared`**, empty when nothing else should go. A device that saw nothing to ask about therefore cannot clear another device's progress without the question.
2. **`dispatch` itself refuses an un-watch that would clear unconfirmed titles** (code `confirm-required`), so no code path can clear progress without asking. An action that changes nothing is not queued.
3. **Clocks.** The fold applies each entry with its own dispatch time; the re-check after a refusal uses the current time. An entry that no longer applies stays queued but is not drawn; the server refuses it in turn and the user is told then. In the re-check, an un-watch that now needs a fresh confirmation stays queued (the server asks).
4. **A refusal without a state is never guessed at.** If the state cannot be fetched, nothing is dropped: the store goes offline and repeats the whole step later. A refusal writes nothing, so repeating it is safe.
5. **403 is a refusal** (that action only, with its message); **408 and 429 are network failures** (retried).
6. **`newlyUnlocked` is stricter than the old helper.** It skips a series whose episode list is unpublished and any title the action itself watched or skipped. Before, watching VisionQuest's last episode called *Your Friendly Neighborhood Spider-Man S2* "ready to watch".
7. **A toast for every action type.** Watch and watch-all: "Checkpoint secured" with Undo. Un-watch: "Removed from watched", naming how many later titles were cleared. Skip: "Skipped — later titles unlocked" when any were, otherwise "Skipped {title}". Un-skip: "Skip removed". Bulk: one summary toast listing every milestone. Skip, un-skip, watch-all and bulk have no button yet (2.2, 2.3).
8. **The checkpoint toast now always appears**, even for a title with an unknown runtime ("{title} logged in your archive"), because it carries Undo.
9. **Toast placement.**
   - Phones now show the newest two toasts (they showed one), and the toast with Undo is stacked last, so an "unlocked" toast never hides it.
   - While offline the stack moves down so the chip stays readable.
   - An "unlocked" toast whose title is locked again (after an Undo) is removed. A refusal, a fresh confirmation or a sign-out clears every toast, since they may describe a change that was not saved.
10. **`useOptimistic` is not used.** `02-guides/interactive-apps.md` was read: its optimistic value lasts only while one transition is pending, while this queue has to outlive failed requests, keep its order and be retried.
11. **Extra files beyond §4.2**: `client/outbox.ts`, `client/feedback.ts` and `engine/milestones.ts`, all pure, so they are tested without React or the network.

*Tests.* `npm test`: 274 passed in 11 files (226 before).
- `tests/unit/progress-client.test.ts` (34), against a fake server running the same reducer and `confirmCleared` rule:
  - the fold, the re-check and the saving keys;
  - a tick shows before the reply; later ticks survive a slow reply and go out one at a time, in order;
  - `before`/`after` are captured before the optimistic update; refused and no-op actions are not queued;
  - un-watch confirmation and the empty `confirmCleared`;
  - **five queued, the second refused**: the independent one still syncs, the refused one and the two that needed it are removed, and the message names all three;
  - a refusal with a state is not re-fetched; `confirm-required` reopens with the server's list; 401; a late reply after a reset; `whenIdle`;
  - with fake timers: **a lost reply is retried and changes nothing twice**, the 2 s / 5 s / 15 s / 60 s schedule and `retryNow`, ticks made offline sync in order, and a refusal whose state cannot be fetched is repeated later;
  - the remote gateway's request (keepalive, body) and its sorting of every reply;
  - the toasts, the confirmation contents and the messages.
- `tests/unit/milestones.test.ts` (14): unlocks (including the unpublished series and unreleased titles), and phase, universe, Street-Level and Doomsday milestones, single and bulk.
- New `tests/e2e/instant-ticks.spec.ts` (6 tests × 3 sizes):
  - **three quick ticks with every save held back**: each shows at once with the saving dot, only one request is in flight, and all three are saved and survive a reload;
  - Undo, and the toast's 6 s lifetime (fake clock);
  - the confirmation appears only when needed and lists exactly what goes, for a movie and for later episodes;
  - another device's progress brings the confirmation back with the server's list;
  - offline chip, then sync on the `online` event;
  - a refused tick is undone and named.
- Existing specs: smoke and out-of-order now wait for the sync (`waitForSync` in `tests/e2e/helpers.ts`) before reloading or reading the API. The screens spec adds `11-unwatch-confirmation` and `12-offline-tick`.

**Verification after 2.1, 2026-11-24** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 274 passed; `npm run build`: OK.
- `npx playwright test`: 51 passed on the dev server and 51 on a production build (`next start`, production CSP), with no CSP violations.
- Layout numbers are unchanged from 1.6: first card 1,325 / 1,325 / 2,184 px, page height 12,585 / 12,607 / 24,024 px, text under 11 px 26 / 26 / 32 nodes, no horizontal overflow. The new shots 11 and 12 were looked at at all three sizes.
- "No code path awaits the server before updating the UI": every progress change goes through `dispatch`, which updates the snapshot before anything is sent. The only awaits left in `marvel-nexus.tsx` are the first load, sign-in and sign-out; the account panel's awaits are not about progress.
- `marvel-vault.db` is now 102,400 bytes, modified 2026-11-22 21:31, two minutes before the owner's "1.6" commit (it was 94,208 bytes at the 1.6 check). Nothing in this package opened it; the growth fits the owner's dev server applying migrations 3 and 4 (`KNOWN_GAPS.md` A5). `public/watch-links.csv` and `src/lib/watch-links.ts` are untouched.

**2.2 Skipped state** (Opus, 2026-11-24).

*What exists now.*
- **Skipping a title.** A title that is neither fully watched nor skipped has a "⋯" menu on its card ("More actions for {title}", `src/components/nexus/card-menu.tsx`, a keyboard-operable menu button) holding "Skip this title". The drawer offers the same as a secondary action under its main buttons.
  - Both open `src/components/nexus/skip-confirmation.tsx`: "Skip {title}?", the plan's sentence ("It will count as cleared for unlocking later titles, but not as watched."), what the skip unlocks right now ("Skipping it unlocks Iron Man 2."), that watched episodes stay, that an optional title never locks anything, and that it can be un-skipped or still watched. Focus starts on Cancel.
- **Recap.** `src/lib/catalogue/extras.ts` (listed in §4.2) holds a `recap` per title. When one exists, the dialog shows "What you need to know" with a "Reveal (spoilers for this title)" toggle. None are written yet: 3.2 writes them for the titles triage skips.
- **Skipped card.** "Skipped" chip and a muted poster (no lock overlay). Two actions:
  - "Watch anyway": a movie is marked watched; a series opens its episodes. Disabled with a lock icon while the movie is locked.
  - "Un-skip": disabled while a watched later title relies on the skip, with the reason under it: "Can't un-skip: you watched Iron Man 2, which needs it. Mark it watched instead." It uses the engine helper `unskipBlockers`, which agrees with the reducer's `has-dependents` rule.
- **Skipped drawer.**
  - A "SKIPPED" notice explains the state, and names the blocking titles if there are any.
  - "Mark as watched" / "Mark E05 watched" stay as the way to watch it anyway, and the secondary action becomes "Un-skip".
  - The viewing path counts a skipped prerequisite as cleared and labels it "Skipped".
- **Filter and counts.** The Progress filter has "Unwatched" (neither watched nor skipped) and "Skipped". Both rings' counts gain a "Skipped" row when anything is skipped, so watched + remaining + skipped equals the checkpoint total in the line above.
- **"Is there more to do?" consumers.**
  - The Remaining count comes from the stats' `remainingUnits`.
  - The in-progress series list drops a skipped, partly watched series.
  - The command palette and the lore guide's Phase One strip show a skip mark instead of a check or a lock.
  - `doomsdayComplete`, the pace planner's remaining time, `nextRequired`, `nextUnlocked`, `nextByUniverse` and the Unwatched filter already looked at "satisfied" since 1.3.
- A new colour token, `--skipped` (the slate blue of the scheduled alert, lightened for text), marks everything skipped.

*Decisions beyond the text above. Later packages should know these.*
1. **Undo after "Watch anyway" puts the skip back.** This closes gap C15.
   - The problem: watching a skipped title to the end removes its skip (§4.4). The plain Undo (an un-watch) would then make the title unsatisfied and clear every later title the skip had opened, which are exactly the titles the user went on to watch.
   - The rule: `unwatch` takes an optional `restoreSkip: "manual" | "triage"`. The unit is removed and the title is skipped again in the same step, before the cascade check, so nothing later is cleared. Without the field, un-watching is unchanged.
   - The client sets it on the checkpoint toast's Undo when the watch ended a skip, with the skip's original reason. `POST /api/progress` accepts the field, and the property test uses it in a quarter of its un-watches.
   - "Skip again, then un-watch" was rejected: the reducer ignores a skip on a fully watched title, and the property test treats skipped-and-fully-watched as invalid.
2. **Skipped counts are units** (movies plus episodes), like Watched and Remaining beside them, so the three add up to the checkpoint total. "Skipped 10" can mean one movie and a nine-episode series.
3. **Skipping always asks; un-skipping never does.** An un-skip clears nothing and can be skipped again at once; it is refused only while watched titles would be left without a prerequisite.
4. **Any title that is not fully watched or already skipped can be skipped**, including locked, unreleased and optional ones (the rule has no precondition). For an optional title the dialog says it only takes the title off the list.
5. **No Undo on the skip toast.** The skip was confirmed in a dialog, and the card offers Un-skip.
6. **Milestones still count watched titles only** ("Phase One complete" means every required title in it is watched). The ring's "Doomsday protocol complete" heading counts skipped titles as cleared, as the plan's `doomsdayComplete` rule requires.
7. **The menu has one item for now**; 2.7 adds "Remove watched status". It appears only on titles still to do, because a skipped card shows its actions directly.
8. **`useDialogBehavior` honours `data-autofocus`**, so the skip dialog starts on Cancel rather than on its first control (the spoiler toggle, once a recap exists).
9. **On phones, Moon Knight's "⋯" moves onto its own line**, because its badges ("Optional · Safe to skip", "Dev pick") fill the top line. It is the only card affected; page height at 390 px goes from 24,024 to 24,050 px. 2.7 redesigns the card.
10. **Extra files beyond §4.2**: `components/nexus/card-menu.tsx` and `components/nexus/skip-confirmation.tsx`, one component each, so they can be tested on their own.

*Tests.* `npm test`: 291 passed in 12 files (274 before).
- The five reducer cases in this package's acceptance already existed from 1.3 and still pass:
  - "a skip has no precondition…" (a locked title);
  - "the skip ends by itself when the title becomes fully watched";
  - "a partly watched title can be skipped: rows kept…";
  - "unskip never clears anything: it is refused while later titles depend on the skip";
  - "an un-watch cascade removes watched rows but never a skip".
- `tests/unit/engine.test.ts`, 5 new:
  - `isSkipped`;
  - `unskipBlockers` agreeing with the reducer;
  - Undo of a skipped movie: the triage reason comes back, later progress is kept, and a plain un-watch would have cleared it;
  - Undo of a skipped series' last episode;
  - `restoreSkip` on an absent unit, or on a title that is still skipped, adds nothing.
- `tests/unit/engine-properties.test.ts`: walks with skips also draw `restoreSkip` un-watches. Walks without skips draw exactly the same numbers as before.
- `tests/unit/progress-client.test.ts`, 3 new:
  - the Undo toast carries the skip's reason and says "no longer skipped";
  - `skipImpact`;
  - a store round trip: skip, watch a later title, watch anyway, Undo; the server keeps the later title and the skip.
- `tests/api/progress.test.ts`: `restoreSkip` is stored through the route, and an invalid value is a 400.
- New `tests/unit/skip-ui.test.tsx` (8, jsdom; the first component tests in the repo):
  - the card menu: keyboard, Escape, a press outside, focus moving away;
  - the skip dialog: its text, the optional-title line, the recap toggle.
- New `tests/e2e/skip.spec.ts` (3 tests × 3 sizes):
  - skip The Incredible Hulk from its card: Iron Man 2 unlocks, the counts and both filters update, and the skip is saved and survives a reload;
  - Un-skip is blocked while Iron Man 2 is watched; Watch anyway, then Undo, puts the skip back without asking and keeps Iron Man 2;
  - a partly watched series is skipped from its drawer, keeps its episodes, leaves the in-progress shelf, and is un-skipped.
- The screens spec adds `13-skip-confirmation`, `14-skipped-card` and `15-drawer-skipped`.
- **Fixed a timing weakness in 2.1's Undo test.** An installed Playwright clock keeps running in real time, and the dev build's re-render after a tick (about a second on this machine) used up the test's 0.5 s margin. The test failed on the committed 2.1 code as well. It now pauses the page clock once the dashboard has loaded, so only `runFor` moves time.

**Verification after 2.2, 2026-11-24** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 291 passed; `npm run build`: OK.
- `npx playwright test`: 60 passed on the dev server and 60 on a production build (`next start`, production CSP), with no CSP violations.
- Layout:

  | Size | First card top | Page height | Text under 11 px | Horizontal overflow |
  | --- | --- | --- | --- | --- |
  | 1440 | 1,325 px (unchanged) | 12,585 px (unchanged) | 26 nodes | none |
  | 1366 | 1,325 px (unchanged) | 12,607 px (unchanged) | 26 nodes | none |
  | 390 | 2,184 px (unchanged) | 24,050 px (+26: Moon Knight, decision 9) | 32 nodes | none |
- Looked at:
  - the new shots 13–15 at all three sizes;
  - a one-off check of the counts row with something skipped, a skipped title that is also locked, and Moon Knight's menu on a phone.
- A tick in the production build takes 40–170 ms from the click to the next frame (150–400 ms in dev).
- One `git stash` / `git stash pop` round trip was used to time the committed 2.1 code. With `core.autocrlf` set, it rewrote the 15 modified files with CRLF line endings; they were converted back to LF, as they were before. No commit was made.
- `marvel-vault.db` is unchanged since 2.1 (102,400 bytes, 2026-11-22 21:31). `public/watch-links.csv` and `src/lib/watch-links.ts` are untouched.

**2.3 Bulk marking and the catch-up wizard** (Opus, 2026-11-24).

*What exists now.*
- **Series card.** An unlocked series that is not skipped has "Mark E05 watched" (its first unwatched episode) and, beside it, the episode count ("4/13"), which opens the drawer. The count's accessible name is "Open {title}: 4 of 13 episodes watched".
- **Series drawer.** "Mark all 9 remaining" (accessible name "Mark all 9 remaining episodes watched") sits beside the next-episode button, in the secondary row with Skip, whenever two or more episodes are left. It sends `watchAll`. The Undo on its toast removes exactly the episodes it added, without asking about them.
- **`src/lib/client/catch-up.ts`** (pure): the wizard's rules.
  - What a pick covers (`titlesThrough`), and the optional titles before it (`optionalBefore`).
  - What can be offered (`isSelectable`, `selectableTitles`), and "Everything released" (`lastReleasedRequired`).
  - Closing a selection over every prerequisite, across universes, noting which pick needed each added title (`closeOverPrerequisites`, `streetChoices`).
  - The Review rows and the one `bulk` action (`planCatchUp`), and the summary sentence (`catchUpSummary`).
- **`src/components/nexus/catch-up-wizard.tsx`**: a dialog, "Catch up on what you've watched", in four steps.
  1. **MCU.** "What is the latest MCU title you've seen?": a phase-grouped radio list with posters (titles already watched carry a check), quick picks "Nothing yet", "Through Endgame" and "Everything released", and a line such as "22 titles, through Avengers: Endgame".
  2. **X-Men.** The same, with "Nothing yet" and "Everything released". It says when the MCU pick already includes *X-Men* (2000).
  3. **Street-Level.** A checkbox list. A ticked season ticks the seasons it needs (shown ticked and fixed: "Ticked because Daredevil — Season 2 needs it"). A season that needs MCU titles says so: "Also adds 22 earlier titles it needs, through Avengers: Endgame".
  4. **Review.**
     - A summary: "Will mark 21 movies (45h 42m) as watched, and skip 1 title." (Through Endgame, with Iron Man not seen.)
     - Rows by universe, each with "Haven't seen this". On a required title it becomes a skip ("Will be skipped, so later titles stay unlocked"); on an optional title it is simply "Not included".
     - Titles pulled in by a prerequisite say "Added: Hawkeye needs it". Optional titles before a pick are listed un-ticked. Titles already watched are left out, with a note; titles already skipped stay skipped unless the user says they saw them.
  - Confirming sends one `bulk` with `backfilled: true`. The toast reads "Caught up: 22 titles · readiness now 33%" for a new account through Endgame, and lists every milestone reached.
  - Focus starts on each step's question, and each step starts at its top. "How it works" and Close sit at the top right.
- **Entry points.**
  - Straight after sign-up, instead of the lore guide. "How it works" opens the guide, and the wizard comes back where it was left.
  - The account panel: a "Catch up" section at the top.
  - A prompt above the archive while nothing is watched or skipped: "Already watched some of these?"
- **Refusals.** If the rules refuse the action on this device, the wizard stays open and says why. If the server refuses it later (for example, another device removed a prerequisite), the wizard reopens at Review with the reason, and with "Add {title}" when the missing title is not in the list.
- **`recentPace(state, now, days = 14)`** in `src/lib/engine/stats.ts`: runtime per day of real watching. Backfilled rows are left out. Nothing shows it yet; 3.3 uses it.

*Decisions beyond the text above. Later packages should know these.*
1. **A pick covers every required title up to it, plus the picked title itself**, so picking an optional title as the latest seen marks it too. "Everything released" is the last released *required* title (VisionQuest today), and the optional titles before it are listed un-ticked, as for any pick.
2. **The selection is closed over every transitive prerequisite** (`ancestors`), not only the direct ones. Titles added that way are labelled in Review, and in the Street-Level step.
3. **Already watched or skipped.** Titles already fully watched are left out of Review and the action, with a count. Titles already skipped start as "Haven't seen this", so their skip stays.
4. **The "Caught up" toast is for every backfilled `bulk`.** Other bulks keep "Marked N titles watched" (3.2's triage is a skip-only bulk).
5. **The catch-up toast has no Undo.** No single action reverses a bulk; un-watching its first title, through the usual confirmation listing everything after it, is the way back. Recorded as gap C20.
6. **A server refusal brings the wizard back.** It is matched by the action object the store keeps for the queued entry. The usual rejection message is shown as well.
7. **Undo after "Mark all N remaining" does not ask about the episodes it added.** The toast's `UndoTarget` carries `addedEpisodes`. It still asks if titles outside the series would be cleared.
8. **The pick list does not jump to a quick pick's title.** The line under the picks names it, and jumping would hide that line and the picks.
9. **`view=catchup` is not wired.** URL state for overlays arrives with `use-url-state.ts` in 2.5.
10. **"The account menu" is the account panel for now**; 2.6 brings the menu.
11. **The wizard's footer is a `div`.** The page's `footer` element styles (a 100 px minimum height, and a column layout on phones) would apply to a `<footer>`.
12. **"How it works" sits beside Close.** In the footer it was hidden on phones by Next.js's "N" badge, which dev mode draws in the bottom-left corner.
13. **Extra file beyond §4.2**: `lib/client/catch-up.ts`, so the rules are tested without React.

*Tests.* `npm test`: 312 passed in 14 files (291 before).
- The plan's "bulk ordering" and "whole-action failure naming the offender" cases already existed from 1.3 and still pass ("applies the watch list in graph order…", "fails as a whole and names the title and what it is missing").
- New `tests/unit/catch-up.test.ts` (13):
  - what a pick covers, and the optional titles before it;
  - unreleased titles and unpublished series are never offered, and "Everything released" follows the clock;
  - Multiverse of Madness adds X-Men (2000); Hawkeye adds the MCU through Endgame; the Street-Level step's ticks and notes;
  - the "Through Endgame" plan; "Haven't seen this" on required and optional titles; a partly watched series; titles already skipped; "Add";
  - **every action the wizard can build is accepted by the reducer and leaves nothing out of order.** This covers every MCU pick with a cycling X-Men pick and Street-Level selection, with and without "Haven't seen this" on a third of the titles, from an empty and a partly watched account: more than 150 combinations.
- New `tests/unit/catch-up-wizard.test.tsx` (5, jsdom):
  - the "Through Endgame" path to the exact bulk action, including a skip;
  - Street-Level auto-ticks and the cross-universe note;
  - a refusal with "Add";
  - "How it works" hands back the draft;
  - nothing picked means nothing to confirm.
- `tests/unit/progress-client.test.ts`: the catch-up toast, while other bulks keep their wording; the Undo of `watchAll` carries the added episodes.
- `tests/unit/engine.test.ts`, `recentPace` (2): a catch-up adds nothing to pace; the 14-day window; an episode's own runtime; unrecognised rows ignored.
- New `tests/e2e/catch-up.spec.ts` (4 tests × 3 sizes):
  - sign up, "Through Endgame": readiness goes from 0% to the toast's figure, the 22 rows are backfilled, and it survives a reload, all well under 60 s;
  - the archive prompt and the account panel both open the wizard; Hawkeye with "Haven't seen Iron Man" gives 22 titles watched and Iron Man skipped;
  - a series card's "Mark E04 watched", the drawer's "Mark all 9 remaining", then Undo back to four episodes;
  - another device removes Iron Man, the server refuses the catch-up, and the wizard reopens at Review and succeeds on the second try.
- `smoke.spec.ts` and `recovery.spec.ts`: sign-up now lands on the wizard. The smoke test also follows "How it works" to the lore guide and back.
- `screens.spec.ts` adds `16-catch-up-pick` and `17-catch-up-review`. `06-drawer-series` now shows the "Mark all 9 remaining" row.

**Verification after 2.3, 2026-11-24** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 312 passed; `npm run build`: OK.
- `npx playwright test`: 72 passed on the dev server and 72 on a production build (`next start`, production CSP), with no CSP violations.
- Layout:

  | Size | First card top | Page height | Text under 11 px | Horizontal overflow |
  | --- | --- | --- | --- | --- |
  | 1440 | 1,325 px (unchanged) | 12,585 px (unchanged) | 26 nodes | none |
  | 1366 | 1,325 px (unchanged) | 12,607 px (unchanged) | 26 nodes | none |
  | 390 | 2,184 px (unchanged) | 24,058 px (+8 since 2.2: Moon Knight's card now has the two-button row) | 32 nodes | none |
- Looked at:
  - shots 06, 16 and 17 at all three sizes;
  - one-off checks of the archive prompt, the Street-Level step, Review with added titles, and a series card on a phone.
- Fixed after looking:
  - the pick list jumped down and hid the quick picks;
  - on phones each "Haven't seen this" took a line of its own;
  - the page footer's styles leaked into the wizard;
  - Next's dev badge covered "How it works" on phones.
- `marvel-vault.db` is unchanged since 2.1 (102,400 bytes, 2026-11-22 21:31). `public/watch-links.csv` and `src/lib/watch-links.ts` are untouched.

**2.4 steps A and B: split the monolith and the stylesheet** (Sonnet, 2026-11-29). Steps A and B; step C has its own record below.

*Step A: components.* `src/components/marvel-nexus.tsx` (1,609 lines, not the 1,175 the plan quoted) no longer exists. The code was moved by line range, not retyped, so only imports, `export` keywords and prop plumbing are new. `src/app/page.tsx` imports the shell from its new place.
- New in `src/components/nexus/`:
  - `nexus-app.tsx`: the shell (state, effects, handlers, the page layout), 718 lines;
  - `auth-screen.tsx`, `developer-carousel.tsx`, `loading-screen.tsx`, `topbar.tsx`, `universe-switch.tsx`, `archive-toolbar.tsx`, `timeline-card.tsx`, `watch-source.tsx`, `prerequisite-chain.tsx`, `detail-drawer.tsx`, `unwatch-confirmation.tsx`;
  - `status-panels.tsx`: the two status rows, the "next required checkpoint" panel and the checkpoint counts;
  - `helpers.ts` (`visibleLock`, `dateLabel`, `unskipBlockedText`, used by more than one component) and `types.ts` (`NexusApiRequest`, `PendingUnwatch`).
- The parts of the page the shell used to write inline are components with props instead of setters: `Topbar`, `UniverseSwitch` (it owns its tab refs and arrow-key handling), `GlobalStatusRow`, `LocalStatusRow`, `NextOperationPanel`, `ArchiveToolbar`. The rendered markup is the same, so the browser specs' selectors did not change.
- `DOOMSDAY`, the countdown hook and the toast lifetimes stayed in `nexus-app.tsx`: 2.6 and 3.1 replace the hero and the date.
- Checked that nothing was lost: every non-blank line of the old file (ignoring indentation) is in the new files, except the lines changed on purpose (the `export` keywords, the handlers that became props, the tab handlers).

*Step B: styles.* `src/app/globals.css` is now `@import "tailwindcss"` plus 16 imports from `src/styles/`, in the original order: `tokens`, `base`, `topbar`, `carousel`, `hero`, `dashboard`, `archive`, `overlays`, `drawer`, `toasts`, `palette`, `footer`, `loading`, `auth`, `responsive`, `lore`.
- Each file is one contiguous slice of the old file with a one-line comment on top. The order is the cascade, so the files could not be regrouped into the plan's eleven names (the old file interleaves them); five extra names were needed and `lore.css` sits after `responsive.css`, as the lore rules did (gap D9).
- Proof of "no selector or value changes": the 16 files, joined, equal the old rules exactly (same checksum with blank lines removed), and `npm run build` produces the same CSS files with the same names and hashes as before the split (`35rhzcew2gfai.css`, 112,785 bytes, and `1q0fli1xuqnah.css`). A marker rule added to `footer.css` appeared in the build output, so the build does read the new files; it was removed again.

**Verification after 2.4 steps A and B, 2026-11-29** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 312 passed; `npm run build`: OK, after each step.
- `npx playwright test`: 72 passed after step B (dev server), run with `--timeout=240000` (gap G12).
- Layout, unchanged from 2.3 at every size:

  | Size | First card top | Page height | Text under 11 px | Horizontal overflow |
  | --- | --- | --- | --- | --- |
  | 1440 | 1,325 px | 12,585 px | 26 nodes | none |
  | 1366 | 1,325 px | 12,607 px | 26 nodes | none |
  | 390 | 2,184 px | 24,058 px | 32 nodes | none |
- Screenshots: all 51 images were compared pixel by pixel with a run taken first from the unchanged tree, after step A and again after step B. 22 and 24 images were identical. The rest differ only in places that change by themselves between runs: the operator's name (each run signs up a new test user), the countdown digits, the recovery code, a toast that had or had not yet timed out (`15-drawer-skipped`), and the slow drift of the poster behind the lore guide and dialogs. Looked at: `02-dashboard-top` at 1440 and 390, `03-archive` at 1366, `08-lore-guide`, `11-unwatch-confirmation` and `15-drawer-skipped` before and after.
- `marvel-vault.db` is unchanged (102,400 bytes, 2026-11-24 11:50). `src/lib/watch-links.ts` is untouched; `public/watch-links.csv` was already modified in the working copy before this package and was not touched by it.
- Not done on purpose: no commit or push (the split is in the working copy), and the roadmap page is not republished (that is for the end of M2).

**2.4 step C: server-render the first screen** (Opus, 2026-11-29).

*What changed.*
- **`src/app/page.tsx`** is an async Server Component. It reads the `nexus_session` cookie with `await cookies()` and passes `loadFirstScreen(token)` to the client shell as one `initial` prop. Reading the cookie makes `/` dynamic (`ƒ` in the build output, was `○`; gap A10).
- **`src/lib/first-screen.ts`** (server-only), `loadFirstScreen(token, now)` returns plain data:
  - `serverNow`: an ISO string;
  - `session`: `signed-out`, `signed-in` (user, `ViewingState`, storage mode, recovery-code flag, `renewSession`), or `null` when the database could not be read (the client then loads through `/api/progress`, exactly as before);
  - `watchLinks`: `public/watch-links.csv` parsed on the server into `[title, url]` pairs. It is cached in module scope and parsed again only when the file's modification time or size changes, so an edit shows without a restart.
  - With no cookie the database modules are not even imported (they open the database on import): a signed-out visit never touches it.
- **`src/lib/session.ts`**: `getSessionByToken(token)` (the plan's `getSessionUserByToken`; it returns the whole session, gap D18) is now what `getSession(request)` calls. `sessionRenewalDue(session, now)` is the "last extended more than a day ago" rule, taken out of `extendSession`, which uses it unchanged. The cookie's name moved to `src/lib/session-cookie.ts` and is re-exported.
- **Session renewal.** A page cannot set cookies, and `GET /api/progress` is what pushes a session back to 400 days. So when `renewSession` is true the client calls it once after load and ignores the answer (gap C24). The 400-day promise of 1.4 holds.
- **`next.config.ts`**: `outputFileTracingIncludes` names `public/watch-links.csv` for `/`, so the file is deployed next to the function (the local build's trace has it). The CSP comment no longer says the browser fetches the CSV.

*The client shell* (`nexus-app.tsx`) starts from `initial`: user, progress, storage mode, recovery-code flag and watch links are its first state, so there is no loading screen and no CSV fetch. Login, sign-up and logout still go through the gateway with no reload, and after sign-in the loading screen still shows briefly while progress loads.
- `useProgress(gateway, initialState)` and `createProgressStore(gateway, { initialState })` start from the rendered state instead of empty.

*Hydration.* Everything on the first screen that depends on the clock or the time zone renders the same on the server and in the first client render, then switches to the browser's own values:
- **`useHydrated()`** (`src/lib/use-hydrated.ts`) is false on the server and during hydration, true afterwards.
- **The release-lock clock** is `serverNow` until hydration, then the browser's clock (refreshed each minute as before). Release dates were already compared in UTC.
- **"Days left"** counts to midnight UTC on 18 December until hydration, then to the viewer's local midnight (the old behaviour), so for viewers far from UTC it can move by one as the page loads (gap C23).
- **The ticking countdown** renders only after hydration. `DoomClock` takes `null` and shows "--" digits until then.
- The pace planner, reduced-motion hook and catalogue dates were already hydration-safe.

*Tests.*
- `tests/api/first-screen.test.ts` (6):
  - no cookie;
  - an unknown or signed-out token;
  - a signed-in visitor gets their user, rows and flags, never the token;
  - renewal is asked for when due;
  - the result survives a JSON round trip unchanged (plain data);
  - a database failure gives `session: null` instead of an error page.
- `tests/unit/progress-client.test.ts` (+2): the store starts from a given state and builds on it without loading; it starts empty otherwise.
- `tests/e2e/server-render.spec.ts` (3 tests × 3 sizes):
  - Signed out: the HTML is the sign-in screen and the page hydrates cleanly.
  - Signed in, server HTML and JavaScript-off page: the dashboard with Iron Man watched and no loading text.
  - Signed in, JavaScript on: the loading screen never appears (a `MutationObserver` watches for its text), hydration is clean, the countdown starts, and a tick saves.
  - Time zones: viewers in UTC+14 and UTC−11 also hydrate cleanly.
- `watchHydrationErrors(page)` in `tests/e2e/helpers.ts` catches development and production (minified #418–#425) hydration reports. It was proved by adding a deliberate server/client text difference: the signed-in test failed with "Hydration failed because the server rendered text didn't match the client", and passed again once it was removed.
- The new spec waits for React's fiber key on `<main>` rather than for network idle: one production-build run left a script request unanswered, and the phone test waited four minutes for an idle that never came.
- **`tests/e2e/fixtures.ts`** (every spec now imports `test` and `expect` from it): the page's `goto` and `reload` also wait for hydration. Since the server sends the finished screen, buttons are visible before React has taken over, and a click in that moment does nothing. The first full run after step C passed partly by timing, and its `02-dashboard-top` shot caught the countdown's "--" placeholder (gap G13).

**Verification after 2.4 step C, 2026-11-29** (scratch databases only: `.tmp/build.db` for the build, `.tmp/e2e.db` for the browser tests):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 320 passed (312 + 8 new); `npm run build`: OK, with `/` now `ƒ`.
- `npx playwright test --timeout=240000` (gap G12): 81 passed on the dev server (72 + 9 new), with the fixture.
- The same 81 passed on a production build (`next build`, then `next start -p 3210` through a temporary config in `.tmp/`, deleted afterwards), where hydration errors are minified; the layout numbers there are the same.
- Layout, unchanged at every size: first card top 1,325 / 1,325 / 2,184 px; page height 12,585 / 12,607 / 24,058 px; text under 11 px 26 / 26 / 32 nodes; no horizontal overflow.
- Screenshots: all 51 compared pixel by pixel with the run after step B. 21 are identical. The rest differ only by:
  - the usual noise: operator name, countdown digits, recovery code, and the phone lore guide and command palette, which differ between any two runs;
  - toast timing: the celebration toasts from shot 12's tick are still behind the dimmed backdrop in shots 13, 16 and 17 (and 15 on the phone). The run is faster now (6 minutes, was about 10), so they have not timed out yet.
  - `04-drawer-movie` on the phone: the poster is scaled slightly differently and the shot looks the same.
  - Looked at: `02-dashboard-top` at 1440, `13-skip-confirmation` at 1440 and 390, `16-catch-up-pick` at 1440 and `04-drawer-movie` at 390, against the step-B shots.
- `marvel-vault.db` is unchanged (102,400 bytes, 2026-11-24 11:50). `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched; the server only reads the CSV.
- Not done on purpose: no commit or push, and the roadmap page is not republished (end of M2).

**2.5 URL state and the Back button** (Opus, 2026-11-29).

*What exists now.*
- **`src/lib/client/use-url-state.ts`**:
  - `readUrlState(params)` reads `u`, `title` and `view`. A title shows its own universe's tab whatever `u` says and wins over a view; unknown values are ignored.
  - `searchWith(search, change)` builds the query string. `mcu` is left out, and parameters the app does not own are kept.
  - `createUrlNavigator(window)` does the history moves: `selectUniverse`, `open`, `close` and `clear`.
  - `useUrlState()` wraps them around `useSearchParams()`.
  - Every view the plan names is accepted (`lore`, `stats`, `plan`, `map`, `wrapped`, `account`, `catchup`). Today the shell shows `lore`, `account` and `catchup` (gap C27).
- **History rules** (as §4.6, made exact):
  - Opening a drawer or view from the plain dashboard pushes one entry, marked `doomflixOverlay` in `history.state`. If the title is on another tab, the tab is switched on the entry below first, so closing returns to that tab as before.
  - Opening while something is open replaces it, so one Back always closes.
  - Closing from the UI goes Back when the entry is marked, and otherwise strips the parameter in place. A link opened straight onto a title never leaves the app that way.
  - Switching tab replaces the entry.
  - Signing out clears the parameters in place.
  - Next.js's own keys (`__NA`, `__PRIVATE_NEXTJS_INTERNALS_TREE`) are stripped from the state handed back: with them, Next.js treats the call as its own and does not update `useSearchParams`. It adds them back itself (`node_modules/next/dist/client/components/app-router.js`).
- **No `<Suspense>` boundary** (gap D19). Since 2.4 step C the page is rendered per request, so `useSearchParams()` has the parameters during the server render. `/?u=xmen&title=logan` arrives as HTML with Logan's drawer open on the X-Men tab, and it hydrates without warnings.
- **The shell** (`nexus-app.tsx`): `universe`, `selected`, `loreOpen`, `accountOpen` and the wizard's open state come from the URL.
  - The wizard keeps its draft and last failure in component state.
  - `selectUniverse` still clears the filters.
  - Opening a title from the shelf, palette, toasts, lore guide or a prerequisite still clears them too (`openArchiveItem`). Opening one from its card or with "N" does not (`openTitle`).
  - A refused catch-up replaces whatever drawer or panel is open with `view=catchup` at Review, as before.
- **The lore guide** (`lore-experience.tsx`) takes `open` and `onClose`.
  - It plays its exit animation when `open` turns false, whether from Back or from its own controls, which only call `onClose`. It then calls `onExit`, and the shell unmounts it.
  - Opening a title from the guide replaces `view=lore` with the title, so the guide closes and one Back closes the drawer.
  - After "How it works" the wizard comes back only if nothing else was opened from the guide.
- **`useHistoryClose` is removed** from `src/lib/use-motion.ts`, and with it the hard-coded `?lore` entry.
- **Not in the URL, as the plan lists:** the un-watch and skip confirmations and the command palette (gap C26). A title opened from inside a drawer on another tab closes back to the first tab (gap C25).

*Tests.*
- `tests/unit/url-state.test.ts` (13), on a fake window whose history behaves like a browser's:
  - reading the URL (defaults, a title picks its tab, unknown values ignored);
  - building the query string;
  - every history move: push and mark, tab switched below, replace while open, Back on a marked entry, strip on a link, tab replace, sign-out clear, nothing to close;
  - Next.js's keys stripped.
- `tests/e2e/url-state.spec.ts` (4 tests × 3 sizes):
  - **Deep link:** `/?u=xmen&title=logan` opens on X-Men, server-rendered with no hydration warnings. Closing strips the title and keeps X-Men. `/?title=logan` alone picks X-Men; unknown values show the plain dashboard.
  - **Drawer:** opened from a card, it adds one history entry. Back closes it and stays in the app; Forward reopens; its Close goes Back too. Tab clicks add no entries. Logan opened from the palette while on MCU closes back to X-Men.
  - **Lore guide:** the same Back / Forward / own-button checks, at every size including the phone.
  - **Views:** the account panel is `view=account`. Its "Catch up" replaces it with `view=catchup`, and one Back closes both.

**Verification after 2.5, 2026-11-29** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 333 passed (320 + 13); `npm run build`: OK.
- `npx playwright test --timeout=240000`: 93 passed on the dev server (81 + 12) and 93 on a production build (`next start` through a temporary config in `.tmp/`, deleted afterwards).
- Layout, unchanged: first card top 1,325 / 1,325 / 2,184 px; page height 12,585 / 12,607 / 24,058 px; text under 11 px 26 / 26 / 32 nodes; no horizontal overflow.
- Screenshots: all 51 compared with the run after 2.4 step C. 25 are identical; the rest differ only in the operator's name, the countdown, the recovery code and the blurred backdrop behind dialogs. Looked at: `11-unwatch-confirmation` at 390 against the 2.4 shot.
- `marvel-vault.db` was not used by any run of this package (every run used `.tmp/`). Its modification time is now 2026-11-29 23:30:01, same size: that was before this package ran any app code, two minutes before the owner's commit `5eb3628` "2.4", most likely a local run of the app without `TURSO_DATABASE_URL` (gap G11). The file was not opened to check. `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched.
- Not done on purpose: no commit or push, and the roadmap page is not republished (end of M2).

**2.6 Page top: top bar, "Up next" billboard, status strip** (Opus, 2026-11-30).

*What replaced what.* The hero ("Road to Doomsday" and its rule sentence), both status rows, the "next required checkpoint" panel and the multiverse shelf are gone. `status-panels.tsx` and `multiverse-shelf.tsx` are deleted, and so are their 103 one-line CSS rules (`hero.css`, `dashboard.css`, `responsive.css`, `topbar.css`). The page now reads: top bar, billboard, status strip, universe tabs, archive. A screen-reader-only `<h1>Road to Doomsday</h1>` keeps the page heading.

- **Top bar** (`topbar.tsx`): brand · Lore brief · search · account menu.
  - The menu is `CardMenu` (2.2), now able to take its own trigger: the operator name, or an icon on phones, with the recovery-code dot.
  - Items: Account (it reads "Account · save a recovery code" while there is none), Catch up, Install app (only when the browser can install; `install-app.tsx` is now the hook `useInstallApp()`), and Log out.
  - Stats and Plan are left out until their views exist (gaps D20, C13).
- **Billboard** (`up-next-hero.tsx`, about 240 px tall on desktop), over the next title's backdrop:
  - The eyebrow "UP NEXT · MCU · 10 of 44" counts the tab's required titles (gap D21). Then the title, date · runtime (or "E05 of 10 · episode title") · phase, and the one-line summary.
  - The primary action is chosen by the title's state:
    - open film or special: **Mark watched**;
    - open series: **Mark E05 watched** (`nextEpisodeOf`, moved to `helpers.ts`);
    - locked by a prerequisite: **Go to {prerequisite}**, which opens it on its own tab;
    - not released yet: "Releases {date}", with nothing to press.
  - Marking goes through the same `toggle` → `runAction` → `dispatch` path as a card, so it shows at once, gets the same toasts and Undo, and marks the button while saving.
  - Secondary buttons: "Details", which opens the drawer, and "Watch" when a watch link exists and the title is open.
  - Chips under the buttons: the other two universes' next titles, then series in progress, without repeating a title.
  - The countdown sits on the right as a compact `DoomClock`. On phones it is a chip ("17d 23h to Doomsday") above the eyebrow, "--d --h" until hydration.
  - When the tab is done it says so ("MCU archive complete", or "Ready for Avengers: Doomsday").
- **Status strip** (`status-strip.tsx`, one row on desktop; `CheckpointCounts` moved here):
  - Doomsday readiness: a small ring with watched / remaining / skipped; the tile keeps the `doomsday-progress` class the tests read.
  - Required time left, with a pace chip ("≈ 6h 40m/day"). The chip opens the existing `PacePlanner` in a small panel that closes on Escape or a press outside (gap D20).
  - The active tab's completion bar.
  - "Details", which reveals the tab's counter grid and its time left.
  - At 1120 px and below it wraps to two columns. On phones it is two tiles, then the tab's bar and Details under them.
- **Styles**: `src/styles/page-top.css`, imported last, with its own phone rules. Spacing was tightened step by step against the 720 px target: the first measurement was 775 px, then 722, then 708.

*Tests.*
- `tests/unit/up-next.test.tsx` (6): one test for each primary action (film, series episode, "Go to" a prerequisite with the watch link hidden, "Releases"), the two complete states, and the chips (no repeats; each opens its title).
- `tests/e2e/page-top.spec.ts` (4 tests × 3 sizes):
  - the layout acceptance at each size;
  - marking from the billboard moves it on (Iron Man → The Incredible Hulk; Daredevil E01 → E02, still there after a reload);
  - the account menu's items;
  - the pace panel and Details.
- The specs now open the account panel and log out through the menu (`openAccountPanel`, `logOut` and `accountMenuButton` in `tests/e2e/helpers.ts`). The skip spec reads the billboard instead of the shelf.
- `screens.spec.ts` adds `18-account-menu` and `19-status-details`.

**Verification after 2.6, 2026-11-30** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 339 passed (333 + 6); `npm run build`: OK.
- `npx playwright test --timeout=240000`: 105 passed on the dev server (93 + 12). The same 105 passed on a production build (`next start` through a temporary config in `.tmp/`, deleted afterwards), with the same layout numbers.
- New layout numbers, the baseline from now on:

  | Size | First card top | Page height | Text under 11 px | Horizontal overflow |
  | --- | --- | --- | --- | --- |
  | 1440 | 708 px (was 1,325) | 11,968 px | 15 nodes (was 26) | none |
  | 1366 | 707 px (was 1,325) | 11,989 px | 15 nodes (was 26) | none |
  | 390 | 1,183 px (was 2,184) | 23,056 px | 12 nodes (was 32) | none |
- Screenshots looked at: `02-dashboard-top` at all three sizes, `18-account-menu` at 390 and `19-status-details` at 1440. Everything below the universe tabs is unchanged; shots that show the page top differ by design.
- `marvel-vault.db` unchanged since the owner's run of 2026-11-29 23:30 (102,400 bytes). `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched.
- Not done on purpose: no commit or push, and the roadmap page is not republished (end of M2).

**Phone fixes after 2.6** (Opus, 2026-11-30). The owner reported the app "cut from the top" on an iPhone, and misshapen on an iPhone 18 Pro Max. An inspection at 11 phone sizes (Chromium at iPhone and Android sizes, with the safe areas of an installed app simulated) found three causes; all three are CSS fixes.
1. **The phone layout stopped at 430 px.** Most phone rules sat in a `max-width: 430px` block: the compact universe tabs, the stacked archive heading and filters, the 44 px touch targets, the drawer as a sheet and the one-column sign-in screen. The Pro Max iPhones (16, 17, presumably 18) are 440 px wide, so they got the tablet layout squeezed into a phone: tab labels wrapped onto five lines (a 148 px tab row), "Street-Level saga" and the "Optional" filter were cut off at the edge, and the drawer was not a sheet. That block now applies up to 580 px. Only the icon-only Lore button and the tighter checkpoint counts stay at 430, in a block placed straight after it, so the cascade at 430 px and below is unchanged.
2. **Cards scrolled under the installed app's top bar.** In a home-screen app the top bar grows by the status bar (126 px on a 17 Pro, not 64). A card the app scrolls to (the "Next:" pill) kept only 76 px above it, so its top 50 px sat under the bar. `scroll-margin-top` now adds `env(safe-area-inset-top)` (96 px on desktop, 76 px on phones, plus the inset).
3. **Landscape ignored the side safe areas.** A phone on its side (956 px for a Pro Max) is wider than 820 px, where the safe-area rules started. The brand, the billboard's text, the account name and the content edges sat under the Dynamic Island. The top bar, footer, `.dashboard-content`, `.up-next-inner` and the toasts now keep clear of `env(safe-area-inset-left/right/bottom)` at every width.
- Files: `responsive.css`, `archive.css`, `topbar.css`, `dashboard.css`, `page-top.css`, `footer.css`, `toasts.css`. No component changed.
- `tests/e2e/phone-fit.spec.ts` (3 tests, run once in the desktop project because each opens its own phone-sized window): 440, 480 and 540 px get the phone layout; in an installed app at 402×874 with a 62 px inset, "Next:" scrolls the card below the top bar; at 956×440 with 62 px side insets, nothing sits under them. With the old CSS put back for a moment, all three failed on exactly the reported problems: a 148 px tab row, the card 50 px under the bar, and the brand at 38 px inside a 62 px inset. With the fix they pass.
- Before and after, from the same inspection script: 375 to 430 px measure the same as before; 440 px now measures like them (tab row 76 px; first card 1,174 px, was 1,118 with the squeezed layout); in landscape only a 1 px screen-reader-only label touches the inset.

**Verification after the phone fixes, 2026-11-30** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 339 passed; `npm run build`: OK.
- `npx playwright test --timeout=240000` on the dev server: 108 passed, 6 skipped (the three phone-fit tests run in the desktop project only), 8.9 minutes.
- Layout at the three test sizes, unchanged: first card top 708 / 707 / 1,183 px; page height 11,968 / 11,989 / 23,056 px; text under 11 px 15 / 15 / 12; no horizontal overflow.
- Looked at: the 440×956 full page and the 956×440 landscape top, before and after.
- Not tested in real iOS Safari (gap G14).
- `marvel-vault.db` unchanged (102,400 bytes, 2026-11-29 23:30). The owner's own `next dev` (port 3000) was running during the inspection, so the inspection used a production build on port 3211 instead, and the owner's server was left alone. `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched. No commit or push.

**Secret Invasion made optional** (Opus, 2026-12-01; the owner's request, outside the package list). In `src/lib/catalogue/mcu.ts` the series' `required` flag is now `false`; nothing else in `src/` changed.
- Effect: it no longer counts toward Doomsday readiness, and later MCU titles no longer require it. Under the release-chain rule it still requires every required title released before it, as every optional MCU title does, so it stays locked until Guardians of the Galaxy Vol. 3. Its card reads "Optional · Safe to skip".
- Numbers that moved: required MCU and X-Men titles 55 → 54, required checkpoints 103 → 97 (the plan's §1 still quotes 103), required runtime 8,680 → 8,410 minutes, and `visionquest`'s prerequisites 44 → 43. The 17 MCU titles released after it lose it from their prerequisite chains. `iron-man` still has 60 dependents and `endgame` 39, since an optional title still depends on them.
- Existing progress is unaffected: a watched Secret Invasion stays watched (it now counts only in the optional totals), and a skip on it stays valid, because skips are not limited to required titles.
- Tests updated for the rule change (this is the deliberate rules change the characterisation file's header asks for): `tests/unit/characterisation.test.ts` (the 17 chains, and `visionquest` 43), `tests/unit/graph.test.ts` (`visionquest` 43) and `tests/unit/engine.test.ts` (97 checkpoints; and "percent stays at 99" now leaves out The Marvels instead of Deadpool & Wolverine, because without Secret Invasion all but Deadpool & Wolverine is 98.48%, which rounds to 98).

**Verification, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 339 passed; `npm run build`: OK.
- Browser suite (`npx playwright test -c .tmp/playwright.prod.config.ts --timeout=240000`, against a production build): 106 passed, 6 skipped, 2 failed, in 1.6 hours on a heavily loaded machine (`screens.spec.ts` alone took 56 minutes). Both failures were timeouts on phone-390 (the screenshots test waiting for the offline banner, and `skip.spec.ts:37` waiting for hydration), and neither checks Secret Invasion or the counts. Rerun on their own, both passed (screenshots 31 s, skip 2.3 s).
- Looked at: the Secret Invasion card and its drawer at 1440 px ("Optional · Safe to skip", "Optional entry · excluded from Doomsday readiness", the "Optional transmission" note).
- `marvel-vault.db` was not used by any command in this change (every run named a `.tmp/` database), but its timestamp moved to 2026-12-01 00:40:52 (102,400 → 110,592 bytes), about 40 seconds after `mcu.ts` was edited, when nothing of this work was running. The likely writer is the owner's own `next dev` (port 3000), which reloads on a source change, so an open tab reloads and can renew its session. The file was not opened to check. The browser tests ran against a production build (`next start`) because that `next dev` holds the dev lock, and it was left alone. `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched. No commit or push.

**2.7 Cards, toolbar, phase collapse, view modes** (Opus, 2026-12-01).

*What exists now.*
- **One card state for every view** (`src/components/nexus/card-state.ts`). `cardStateOf` decides what a title shows, in this order: watched (out of order too), skipped, locked by a prerequisite, scheduled, an open series, an open film. Cards, compact rows and poster tiles all draw from it, so they cannot disagree.
- **Cards** (`timeline-card.tsx`, `TimelineCard`): a 96×144 poster, a meta line (number · date · duration · phase), the title (at most two lines), a two-line summary and **one** state row:

  | State | Row |
  | --- | --- |
  | Open film or special | **Mark watched** |
  | Open series | progress bar "4/13" · **Mark E05 watched** · **Open** |
  | Watched | "Watched · Nov 24, 2026" in muted text, the poster dimmed; "Remove watched status" in the ⋯ menu |
  | Locked | "Needs {prerequisite}", which opens it |
  | Scheduled | "Releases {date}" |
  | Skipped | "Skipped" · **Watch anyway**; Un-skip in the ⋯ menu |

  - The top-right corner holds the Required or Optional badge, "Dev pick", a watch-provider icon when a link exists and the title is open, and the ⋯ menu. The old dashed "Watch link unavailable" bar is gone from cards; the drawer keeps `WatchSource` unchanged (§9.1 stays the owner's).
  - The menu: "Skip this title" on anything still to do; "Un-skip" on a skipped title (disabled while a watched later title relies on it, with the 2.2 reason under it; `CardMenu` items can now be disabled and carry a note); "Remove watched status" on anything with watched units, which un-watches a film, or a series' first watched episode so the season goes after the usual confirmation.
  - The date is the latest row not added by a catch-up; a title only caught up reads "Watched earlier". It is formatted in UTC until hydration, then in the viewer's time zone.
  - Two columns from 901 px, one below. Every card is 170 px tall at 1440 and 1366 (target 190 or less).
- **Compact** (`TimelineRow`): 56 px rows with a status icon (its name for screen readers), number, title (opens the drawer), duration, the same action in short form ("Mark E05", still named "Mark E05 watched") and the ⋯ menu. On phones the duration and date drop out.
- **Posters** (`TimelinePoster`): a poster grid (three columns on phones) with the state on top: a check for watched, a lock pattern for locked, "Skipped" or the release date as a pill, a progress bar for a started series, an "Optional" tag, and the title under it. A tap opens the drawer; the button's name carries the state ("Open Iron Man details (Watched)").
- **Phase groups** (`archive-list.tsx`): each phase is a group whose heading is a button, "Phase One · 6/6" (titles watched or skipped, out of all titles in the phase, whatever the filters show; green when complete).
  - Phases whose titles are all watched or skipped start collapsed. "Start" is taken literally: the rule is applied when a tab is shown or the account changes, not live, so a phase never folds away under the title just marked (gap C31).
  - A choice is stored per universe and phase (`doomflix.view.collapsed.v1`) and wins over the default both ways.
  - Any filter or search shows every phase open, and the headings stop being buttons.
  - The "Next:" pill opens a folded phase and then scrolls to the title. It also hides while the phone filter sheet is open (it covered the sheet's button).
- **Toolbar** (`archive-toolbar.tsx`), one sticky row under the top bar:
  - the archive's name and count ("MCU archive", "60 titles" or "37 of 60 titles");
  - search;
  - Mission, Format and Progress as segmented controls, each label inside its own border;
  - the view switch (Cards, Compact, Posters).

  From 821 to 1,240 px the filters take a second line. At 820 px and below they move into a sheet (a dialog) behind a "Filters" button that shows how many are active. The sheet applies each press at once and has Reset and "Show N titles". On phones the button is an icon with the count, and the archive's name is for screen readers (gap D25).
- **Preferences** (`src/lib/client/prefs.ts`, as §4.6): `doomflix.view.mode` and `doomflix.view.collapsed.v1` in localStorage behind `useSyncExternalStore`. The server and the first client render use the defaults, and the stored values take over after hydration (gap C30). A write that storage refuses still applies for the visit. Every user of a hook sees a change at once, and another tab's change arrives through the `storage` event.
- **Styles**: `src/styles/archive-views.css`, imported last, with its own phone rules. The old card, filter and heading rules are deleted from `archive.css` (which keeps only what other screens share) and `responsive.css`. Three one-line rules elsewhere now point at `.archive-toolbar`. A title scrolled to clears the top bar and the sticky toolbar, including the installed app's status bar.

*Decisions beyond the text above* (also in the gaps file as D22–D26 and C30–C31).
1. On phones only "Optional" keeps its badge, the phase leaves the meta line, and the meta line stays on one line (D22).
2. Un-skip moved into the card's menu (D23).
3. "Watched earlier" for titles only caught up (D24).
4. Short toolbar titles, "Doomsday" for "Necessary for Doomsday", and the sheet up to 820 px (D25).
5. "Remove watched status" wherever something is watched (D26).
6. Not done, because the plan's 2.7 text does not ask for them: the per-universe rule line (C28) and hiding the "Next:" pill under the billboard (C29).

*Tests.*
- `tests/unit/archive-views.test.tsx` (34, jsdom):
  - every state row and its menu: open film, started series, watched, caught up, out of order (film and series), locked, scheduled, skipped, skipped and blocked, skipped and locked;
  - the saving dot and the badges;
  - compact rows and poster tiles: names, short labels, the shared id;
  - the state precedence, `removableUnit` and `watchedDates`;
  - phase counts with and without a filter, which phases start folded (a skip counts), stored choices both ways, a folded group, filtering ignoring folds;
  - preferences: parsing, storage, sharing between hook users, the in-memory fallback;
  - the toolbar: counts, labels inside their groups, the view switch, the Filters button and the sheet.
- `tests/e2e/archive-views.spec.ts` (4 tests × 3 sizes):
  - cards: one state row each; no card taller than 190 px on desktop; the MCU page 7,740 px or less at 1440;
  - phases: start folded, a search ignores it, the choice survives a reload, and the pill opens a folded phase;
  - view modes: Compact marks from its row and survives a reload, and a poster opens the drawer;
  - toolbar: filters on the search row with labels next to their buttons; the phone sheet with its count and Reset; the toolbar stays under the top bar far down the page.
- Existing specs updated for the new markup through new helpers in `tests/e2e/helpers.ts` (`watchedState`, `cardState`, `removeWatched`, `openPhase`, `chooseFilter`): smoke, server-render, instant-ticks, catch-up, page-top, skip, out-of-order, polish, phone-fit and screens. The screens spec opens the folded Phase One before un-watching Iron Man, and adds `20-compact`, `21-posters` and `22-filters`.

**Verification after 2.7, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 373 passed (339 + 34); `npm run build`: OK.
- Browser tests against a production build (`npx playwright test -c .tmp/playwright.prod.config.ts --timeout=240000`; the owner's `next dev` on port 3000 holds the dev lock, gap A11):
  - First full run: 114 passed and 6 failed. Five were tests still written for the old markup. The sixth was a real bug: on phones the "Next:" pill covered the filter sheet's button.
  - All six fixed. The full suite then passed: 120 passed and 6 skipped (the phone-fit tests run in the desktop project only), in 5.1 minutes.
  - After two last cosmetic changes (search placeholder "Search titles"; no second icon in compact rows), the archive and screenshot specs passed again: 15 of 15.
- New layout numbers, the baseline from now on (Phase One folded, as the screenshot profile has it all watched):

  | Size | First card top | Page height | Text under 11 px | Horizontal overflow |
  | --- | --- | --- | --- | --- |
  | 1440 | 664 px (was 708) | 6,278 px (was 11,968) | 12 nodes (was 15) | none |
  | 1366 | 663 px (was 707) | 6,277 px (was 11,989) | 12 nodes (was 15) | none |
  | 390 | 922 px (was 1,183) | 11,885 px (was 23,056) | 9 nodes (was 12) | none |

  With every phase open, the MCU page in Cards mode is 6,822 px at 1440 (47% under the plan's 12,900). In an inspection run at 1440 with Phase One open, Compact was 4,754 px and Posters 3,049 px.
- Looked at:
  - cards at 1440, 1366 and 390 (MCU and Street-Level), the sticky toolbar scrolled, compact and posters at 1440 and 390;
  - the filter sheet at 390 and the watched card's menu at 1366;
  - shots `14-skipped-card` at 1440, `20-compact` at 1440 and 390, `21-posters` at 390 and `22-filters` at 390.

  What the shots showed, and was fixed:
  - an 8 px gap above the sticky toolbar;
  - the phone toolbar wrapping onto two lines;
  - the phone meta line wrapping with a stray "·";
  - the sheet's footer taking the page footer's styles;
  - the cut-off search placeholder;
  - a doubled icon in compact rows.

  The unit tests also caught a blocked menu item whose name included its reason.
- `marvel-vault.db` was not used by any run of this package and has not changed since 2026-12-01 00:40:52 (110,592 bytes). `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched. No commit or push.

**2.8 Readability pass** (Sonnet, 2026-12-01).

*What changed.*
- Every font size under 11 px is now 11 px. That was 29 declarations in 8 style sheets (the plan's "rules in `globals.css`" now live in `src/styles/`): the brand's small line (9 px) and the compact one (8), the clock's unit labels and caption (9 and 8), the sign-in carousel's message (9), the market-word chips and the checkpoint counts' labels (10), the viewing path's heading, notes and status pill (10, 9 and 8), the lore guide's keyboard hint, strip numbers, tags, equation and finale labels (8 to 10), the palette's key hints (10), the phone tab labels (10), the phone counter labels (10), an episode's runtime on phones (10.5) and the operator's role line (9). Only the sizes changed, apart from one fix below; letter-spacing, weights and the layouts around them were left alone because nothing clipped.
- The "MARVEL" chip on the universe tabs grew past its box at 11 px, so it gets 5 to 6 px of side padding (`.marvel-word`, `.x-word`, `.street-word`).
- The clock's unit labels still read "DAY HOU MIN SEC": the component cuts each unit to three letters (`doom-clock.tsx`). That was already so and is not part of this package.

*Tests.*
- `tests/e2e/screens.spec.ts`: the small-text walk is now `findSmallText`, and every screenshot the spec takes (sign-in, dashboard, both drawers, palette, lore guide, account panel, recovery code, confirmations, skipped card, catch-up, account menu, status details, compact, posters and the filter sheet) soft-asserts that the list is empty, naming the offending element. The layout numbers still come from the dashboard at rest.
- `tests/unit/readability.test.ts` (2 tests): scans every style sheet for a `font-size` or a `font` shorthand under 11 px, in px, rem or em, so a screen nobody photographs is covered too.

**Verification after 2.8, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 375 passed (373 + 2); `npm run build`: OK.
- Browser tests against a production build: 120 passed, 6 skipped (the phone-fit tests run in the desktop project only), 7.8 minutes. Screens spec: **0 text nodes under 11 px** and no horizontal overflow at 1440, 1366 and 390 (was 12, 12 and 9); first card top 664, 663 and 922 px and page height 6,278, 6,277 and 11,885 px, unchanged from 2.7.
- A throw-away spec scrolled the whole lore guide in 13 steps at all three sizes: no text under 11 px (deleted afterwards). Looked at: the dashboard at 1440 and 390, the phone drawer, the first lore screen at 390, and contact sheets of the lore guide at 390 and 1440. The only clipping was the "MARVEL" chip, fixed.
- `marvel-vault.db` was not used by any run of this package. `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched. No commit or push.

### M3 — The deadline (done: 3.1 and 3.2 on 2026-12-01; 3.3, 3.4 and 3.5 on 2026-12-02; M3 complete)

**3.1 Mission model and the finale checkpoint** (Opus, 2026-12-01).

*What exists now.*
- **`src/lib/missions.ts`**: `type Mission = { id; title; shortTitle; finaleContentId; releaseDate; universes }`, `MISSIONS = [DOOMSDAY]` and `ACTIVE_MISSION` (the one the dashboard shows). Pure functions:
  - `readinessSet(mission)`: every `required` title in the mission's universes released before its date, without the finale (54 titles: 47 movies, 7 series with 50 episodes);
  - `missionStats(mission, index)` (`getStats` over that set), `countsTowardReadiness`, `missionFinale`, `isMissionFinale`;
  - `missionMoment` (00:00 UTC, the release lock's clock) and `missionLocalMoment` (the viewer's midnight, for the countdown after hydration);
  - `missionCaption` ("AVENGERS: DOOMSDAY · DEC 18 2026").
- **The three hard-coded dates are gone.**
  - `DOOMSDAY` and `DOOMSDAY_UTC` in `nexus-app.tsx` now come from the mission, with the same two midnights as 2.4 (gap C23).
  - The clock's caption, heading and spoken text in `doom-clock.tsx` come from the mission.
  - The lore guide's finale beat prints the mission's title and date.
- **Readiness uses the readiness set** everywhere it was `getStats([...MCU_CONTENT, ...XMEN_CONTENT])`:
  - the dashboard's ring, counts and required time left;
  - the "Doomsday protocol complete" milestone (`milestones.ts`);
  - the catch-up toast's "readiness now N%" and the "closer to Doomsday" line (`feedback.ts`).
  The Mission filter's "Doomsday" shows the readiness set and the finale.
- **The catalogue gains `avengers-doomsday`** (movie, MCU, Phase Six, 2026-12-18, required, runtime 0 shown as "TBD", still one tickable unit). It also requires Deadpool & Wolverine, so its prerequisites are exactly the readiness set (gap D27). The characterisation snapshots gained its line in each report and nothing else changed (3 dependent counts rose by one).
- **`PosterImage`** (`components/nexus/poster-image.tsx`) replaces every `next/image` poster and backdrop:
  - the card, the poster tile, the billboard and its chips, the drawer, the palette, the catch-up wizard, the lore guide and the sign-in wall;
  - for an id in `ART_PENDING` (`src/lib/media.ts`), or an image that fails to load, it draws a tinted brand gradient. Posters add the brand mark and the title, the title hidden under 64 px wide; backdrops show the gradient only (gap D30);
  - the catalogue test's allow-list holds `avengers-doomsday` and must equal `ART_PENDING`;
  - the sign-in wall only uses titles with art, so its posters are the same as before.
- **When the countdown reaches zero.**
  - The clock reads "NOW SHOWING" over "DOOMSDAY IS HERE", and the phone chip "Doomsday is here".
  - The pace chip and its panel go (they already needed days left above 0; the panel now also closes).
  - The lore guide's finale panel reads "Now · Doomsday is here".
- **The billboard and the finale.**
  - Once the readiness set is satisfied, the billboard on both mission tabs shows the finale under "THE FINALE": "Releases Dec 18, 2026" before release, then **Mark Avengers: Doomsday watched** (package 3.5 makes it open Wrapped, gap C34).
  - Before that, on the MCU tab, the finale is simply the next title and sends the viewer to its first missing prerequisite.
  - After it is watched the billboard reads "Avengers: Doomsday watched".
  - The other tab's chip no longer repeats a title the billboard shows.
- **Where it does not appear.** The catch-up wizard leaves the finale out. Its card carries a gold "Finale" badge instead of "Required" (gap D29).

*Tests.*
- `tests/unit/missions.test.tsx` (20):
  - the mission data;
  - the readiness set, and its numbers unchanged (47 + 50, equal to the pre-3.1 `getStats` without the finale);
  - the finale's prerequisites equal the readiness set;
  - before, on and after release: the lock (prerequisite, then unreleased, then open), the server's answer and readiness after the watch;
  - the catch-up wizard;
  - the milestones (readiness completes "Doomsday", the finale completes Phase Six and the MCU);
  - the catch-up toast;
  - the clock before and at zero, and the pace chip;
  - the billboard before, on and after release, incomplete and watched;
  - the placeholder.
- `tests/e2e/mission.spec.ts` (2 × 3 sizes):
  - the finale's card and drawer: Finale badge, "TBD", placeholder art, no request for missing art;
  - with the browser's clock set to 18 December 12:00 UTC: the clock or chip, no pace chip, "DOOMSDAY READY", and the finale on the billboard on both mission tabs without a repeating chip.
- Updated for the 93rd title:
  - the characterisation snapshots (finale lines only), the graph, engine, property and API tests (one more dependent; "unreleased" is now among the refusals the random walk meets);
  - the catalogue test (allow-lists for art and the unknown runtime);
  - the 2.7 phase counts ("Phase Six · 0/8");
  - `tests/helpers/viewing.ts`: `WATCHABLE_IDS` and `fullAccount` leave out titles unreleased on the fixed `NOW`.

*Decisions beyond the text above* (in the gaps file as C32–C34, D27–D30 and E4).
1. The finale also needs Deadpool & Wolverine (D27).
2. The plan's "56 episodes" was 50 at the time, since Secret Invasion became optional; it is 56 again since Hawkeye moved into the MCU (below).
3. Left out of the catch-up wizard; a Finale badge; on both mission tabs' billboards (D29).
4. Backdrops show the gradient only; missing art is listed ahead in `ART_PENDING` (D30).
5. Kept from 2.4: the clock counts to the viewer's midnight, the lock opens at 00:00 UTC (C32).
6. The MCU tab's completion and the MCU and Phase Six milestones now include the finale (C33).

**Verification after 3.1, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 397 passed in 20 files (375 + 20 new + 2 more catalogue tests); `npm run build`: OK.
- Browser tests against a production build: 124 passed, 6 skipped and 2 failed on the first full run. The 2 failures were phone tests (the screenshot spec and the far-time-zone hydration test) that "timed out" after 56 minutes and 3.1 hours against a 4-minute limit, so the machine was asleep, not the app slow; the run took 4.2 hours. After rebuilding with the last fixes, the mission, screenshot and server-render specs passed at all three sizes (18 of 18), and the mission spec once more after the placeholder tweak (6 of 6).
- Layout numbers: 1440 and 1366 unchanged (first card 664 and 663 px, page 6,278 and 6,277 px); 390 first card 922 px, page **12,081 px** (was 11,885: the finale adds a card to Phase Six, one column on phones). Text under 11 px: 0 everywhere; no horizontal overflow.
- Looked at: the billboard after release day at 1440 and 390 (MCU and X-Men tabs), the finale's card at 1440 and 390, its drawer at 390. What the shots showed, and was fixed:
  - the backdrop placeholder's title sat under the clock;
  - the X-Men tab's MCU chip repeated the finale;
  - the card's lock badge covered the placeholder's title.
- `marvel-vault.db` was not used by any run of this package (110,592 bytes, timestamp unchanged since before 2.8). `src/lib/watch-links.ts` and `public/watch-links.csv` are untouched. No commit or push.

**Hawkeye moved into the MCU and made required** (Opus, 2026-12-01; the owner's request, outside the package list: "behave like the rest of the MCU titles, not unlocking just after Endgame").
- `src/lib/catalogue/street.ts` no longer lists it; `src/lib/catalogue/mcu.ts` has it in release order (2021-11-24, Phase Four, between Eternals and Spider-Man: No Way Home), `required: true`, with no override, so the release chain applies. The id `hawkeye`, its six episodes, titles, summary and art are unchanged, so saved progress keeps working. Echo stays in the Street-Level saga with `requires: ["hawkeye"]`. The lore guide's Street-Level screen shows Jessica Jones Season 2 in Hawkeye's place.
- Effect:
  - it needs the 28 required MCU titles before it (it needed Endgame's chain of 22), so it unlocks after Shang-Chi, not after Endgame;
  - the 31 MCU titles after it need it, and Echo now needs 29 titles (it needed 23);
  - it counts toward Doomsday readiness.
- Numbers that moved:
  - required MCU and X-Men titles: 54 → 55;
  - readiness: 97 → 103 units (47 movies + 56 episodes, the plan's original number again);
  - required runtime: 8,410 → 8,703 minutes;
  - prerequisites of `multiverse-of-madness` 30 → 31, `visionquest` 43 → 44, `avengers-doomsday` 54 → 55;
  - the MCU tab: 62 titles, 145 episodes in 21 seasons. The Street-Level tab: 17 titles.
- Existing progress: nothing is deleted. Accounts that watched later MCU titles without Hawkeye, or Hawkeye before the titles it now needs, see those rows as "Watched out of order" (gap C35).
- Tests updated for the rule change:
  - the characterisation snapshots: 32 chains gained Hawkeye, and Hawkeye's lines moved to its MCU place; a script confirmed nothing else changed;
  - the graph, catalogue and engine tests, and the 2.7 phase counts ("Phase Four · 0/18");
  - the catch-up unit, wizard and browser tests now pick Echo, which brings in 29 titles through Hawkeye;
  - `tests/unit/missions.test.tsx`: 47 + 56;
  - the property tests: the walks try the unreleased finale on purpose. The old-server comparison's two Street fixes (2 and 6) got fixed cases of their own, because the random walks no longer reach a Street orphan now that Echo sits behind 29 titles.

**Verification, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 399 passed in 20 files; `npm run build`: OK.
- Browser suite against a production build: 126 passed, 6 skipped, in 7.6 minutes. 1440 and 1366 layout numbers unchanged (Phase Four still fills the same rows); 390 page 12,274 px (one more card). Text under 11 px: 0; no horizontal overflow.
- `marvel-vault.db` not used. `src/lib/watch-links.ts` and `public/watch-links.csv` untouched. No commit or push.

**Migration 5: Hawkeye skipped for accounts already past it** (Opus, 2026-12-01; the owner's request: "people who have gone ahead of Hawkeye end up viewing it as skipped, not that they have to watch it right now").
- `src/lib/migrations.ts` version 5, data only. It runs one `INSERT OR IGNORE INTO skips … SELECT`, which gives a skip on `hawkeye` (reason `manual`, `skipped_at` the migration's time) to every user who has a progress row on any title that depended on Hawkeye on 2026-12-01 and has fewer than all 6 Hawkeye episodes. Those titles are frozen in the SQL: the 31 MCU titles after it and Echo.
  - A finished Hawkeye, or an existing skip on it, is left alone.
  - No progress row is read for anything else or changed.
  - It runs once per database, on the first request after deploy, like every migration.
- Effect for those accounts: Hawkeye shows "Skipped" with "Watch anyway", their later titles stay unlocked and in order, and any Hawkeye episodes they watched stay. (Readiness first left a skipped Hawkeye out; since the skip rule below, its time stays in until it is watched.)
- Still out of order (gap C35): an account that watched Hawkeye back when it needed only Endgame, without a title it needs now.
- Gap A12 is new: it writes data, so take a backup before pushing. §4.3's table now lists it as version 5; 5.2's `title_notes` and 4.4's `push_subscriptions`, planned as 5 and 6, take the next free numbers when they ship.
- Tests (`tests/api/migrations.test.ts`, +2 and the version list):
  - six accounts at version 4 (past Hawkeye; finished it; two episodes then later films; nothing after it; Echo only; already skipped): exactly the right four get or keep a skip, nothing else changes, and a second run is a no-op;
  - an account that watched every MCU title in order up to No Way Home without Hawkeye is out of order before and in order after, with Hawkeye skipped.

**Verification, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 401 passed in 20 files; `npm run build`: OK.
- Browser specs against a production build (smoke, skip, catch-up, out-of-order, mission, server-render): 42 passed at the three sizes.
- Your `next dev` was not running, so editing the migration could not apply it to `marvel-vault.db`; it is unchanged (110,592 bytes). `src/lib/watch-links.ts` and `public/watch-links.csv` untouched. No commit or push.

**A skip only unlocks; "Unwatched" includes skipped titles** (Opus, 2026-12-01; the owner's decision: skipping should not lower the Doomsday time needed, only watching should, and the readiness ring follows the same rule).
- `src/lib/engine/stats.ts`:
  - a skipped title's unwatched units stay in `remainingUnits`, `remainingRuntime`, `remainingEpisodes`, the total and the percentage;
  - `skippedUnits` / `skippedRuntime` are now the skipped part of what remains;
  - `complete` means every counted title is fully watched.

  So "Required time left", the pace chip, the readiness %, Remaining, each tab's completion bar and "DOOMSDAY READY" only move when something is watched. The readiness counts' "Skipped" row is now the part of Remaining that is skipped (its spoken name says "N of them skipped").
- Locks are unchanged. A skip still clears a title for unlocking and for the billboard's "next" title. The finale now takes the billboard once its lock is clear (`missingPrerequisite`), not when readiness is complete, so a skipped Hawkeye does not hide it.
- The "Unwatched" filter lists every title not fully watched, skipped ones included; "Skipped" still lists only those.
- The skip dialog adds, for a readiness title: "Its time still counts toward Doomsday readiness until you watch it."
- §4.4's stats paragraph and the §4.7 stats row now state the new rule. Gaps D32 (what changed against 2.2) and D33 (3.2's Essential path has to show its own hours) are new.
- Tests:
  - `tests/unit/engine.test.ts`: all required skipped is not complete, with everything remaining and skipped; a skipped series changes only the skipped share, and watching its episode lowers the time left;
  - `tests/unit/missions.test.tsx`: a skipped Hawkeye clears the finale's lock but leaves readiness at 97% with Hawkeye's 6 episodes remaining;
  - `tests/unit/skip-ui.test.tsx`: the new dialog line;
  - `tests/e2e/skip.spec.ts`: Remaining unchanged by the skip, and "Unwatched" shows the skipped title.

**Verification, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 402 passed in 20 files; `npm run build`: OK.
- Browser specs against a production build (skip, mission, catch-up, smoke, archive-views, page-top, screens, instant-ticks): 75 passed at the three sizes. Layout numbers unchanged: 1440 664 / 6,278 px, 1366 663 / 6,277 px, 390 922 / 12,274 px; text under 11 px 0; no overflow.
- `marvel-vault.db` unchanged (110,592 bytes). `src/lib/watch-links.ts` and `public/watch-links.csv` untouched. No commit or push.

**3.2 Tiers and Essential-path triage** (Opus, 2026-12-01, with the owner's final list).

*What exists now.*
- **`src/lib/catalogue/tiers.ts`**: `ESSENTIAL_IDS` (the owner's 40: 31 MCU, 9 X-Men), `tierOf` and `isEssential`. Every required title is `essential` or `recommended`, the rest `optional`.
  - The 15 recommended readiness titles: The Incredible Hulk, Iron Man 2, Thor, Iron Man 3, Thor: The Dark World, Ant-Man, Guardians Vol. 2, Homecoming, Captain Marvel, Hawkeye, Ms. Marvel, Love and Thunder, Guardians Vol. 3, X-Men Origins: Wolverine and The Wolverine.
  - The list covers the readiness set exactly; the owner was told no required title was missing.
  - A recommended title is still `required`: it counts toward readiness and locks like any required title. Street-Level required titles are "recommended" but triage never touches them.
- **Badges and the filter.**
  - Cards: essential titles read **Essential**; recommended ones keep **Required**, with a tooltip saying the Essential path may skip them. On phones both stay hidden, as "Required" was (gap D22).
  - The Mission filter gains **Essential**.
  - Between 1,241 and 1,440 px the toolbar's buttons are 2 px narrower each side, so it still fits one row.
- **`src/lib/triage.ts`** (pure):
  - `essentialSet` and `compareTriage` (titles left, time left, hours a day and whether each path fits the hours given);
  - `titlesToSkip` (recommended readiness titles not watched and not already skipped);
  - `switchToEssentialAction`: one `bulk` with `skipReason: "triage"`;
  - `triageSkips`;
  - `backToFullPath`: the triage skips the un-skip rule allows, and the blocked ones with what needs them.
- **`components/nexus/triage-dialog.tsx`**:
  - Opened from the pace panel's new button, which shows when the budget falls short ("Compare the Essential path") or when already on the path ("Essential path settings").
  - It has an "I have about N hours" slider (starting at the nightly budget × days left), the Full and Essential paths side by side ("N hours short" or "Fits in N hours"), and a confirmation listing every title to skip.
  - "Back to the full path" un-skips what it can and lists what stays skipped, with the title that needs it.
- **Under the owner's skip rule (D32), switching unlocks but does not move readiness or "Required time left"** (gap D33). Once on the path, the time tile adds "Essential path · Xh".
- **Recaps**: `extras.ts` has a spoiler recap for each of the 15 recommended titles. The skip dialog shows it behind its toggle. The owner should read them once (gap C37).
- **Fixed on the way.**
  - The page sections share one stacking level, so the archive below painted over the pace panel: over its new button on desktop, and over all of it on phones, where the panel is pinned to the bottom. The strip's section is now lifted while the panel is open, and only then, so it never covers the sticky toolbar.
  - The "Next:" pill hides meanwhile, as it does for the filter sheet.

*Tests.*
- `tests/unit/triage.test.tsx` (9):
  - the list is exactly the readiness set (40 + 15), and every tier is derived;
  - a recommended title still locks;
  - recaps exist for exactly the recommended titles;
  - at 14% with 2 h a night for 17 days the full path does not fit and the Essential path is shorter;
  - switching is one triage `bulk` that unlocks The First Avenger and leaves readiness and time left alone;
  - back to the full path un-skips 12 and keeps the 3 that a watched title needs;
  - manual skips are left alone;
  - the dialog's slider, both columns, the confirmation list and the way back.
- `tests/e2e/triage.spec.ts` (3 sizes, browser clock pinned to 1 December): at 14%, the pace panel opens the dialog at 34 hours; the full path is short and the Essential path shows its titles; switching skips 10 titles with reason "triage", readiness stays at 14%, the strip shows the Essential path and the billboard moves to the next essential title; the way back un-skips all 10.
- Updated: the card badge and the Mission filter's text in `tests/unit/archive-views.test.tsx`.

**Verification after 3.2, 2026-12-01** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 411 passed in 21 files; `npm run build`: OK.
- Browser suite against a production build: 129 passed, 6 skipped, in 8.4 minutes. It showed the toolbar wrapping at 1366 px (first card 711 px); after the narrower buttons, the screenshot, archive and phone-fit specs passed again (18 of 18) with the numbers back: 1440 664 / 6,278 px, 1366 663 / 6,277 px, 390 922 / 12,274 px; text under 11 px 0; no overflow.
- Looked at: the dialog at 1440 and 390, and the archive toolbar at 1366 before and after the fix.
- `marvel-vault.db` was not used by any run of this package. `src/lib/watch-links.ts` and `public/watch-links.csv` untouched. No commit or push.

**3.3 Schedule planner** (Opus, 2026-12-02).

*What exists now.*
- **`src/lib/engine/schedule.ts`** (pure):
  - `watchQueueOrder(mission)`: the readiness set in watch-queue order, by the plan's anchor rule. MCU titles keep release order. X-Men (2000) sits just before Multiverse of Madness, and the other ten X-Men titles form one block ending in Deadpool & Wolverine, between The Marvels and Agatha All Along. A last pass puts every prerequisite first.
  - `watchQueue` / `queueUnits`: what is still to watch, episode by episode. Skipped titles still count (gap D32), so they are scheduled too, but last (gap D35).
  - `buildSchedule(units, budget, start, deadline)`:
    - fills each day while it stays within 115% of that day's budget;
    - gives a unit longer than the budget a day to itself;
    - plans nothing on a day with a budget of 0, and stops after 730 days.
    - It returns `days`, `finishDate`, `fitsBeforeDeadline`, `spareDays` and `unplanned`. The weekend is Saturday and Sunday.
  - Other helpers:
    - `finishWithoutSkipped`;
    - `projectedFinish`, which uses the existing `recentPace` (14 days, backfilled rows left out);
    - `budgetMinutesUntil`;
    - `whatFits`;
    - `scheduleCalendar`: an RFC 5545 file with one event per day at 20:00 floating time (or the time chosen), CRLF lines folded at 75 octets, and the day's units as the title.
- **Budget**: `usePlanBudget` in `lib/client/prefs.ts` stores `{ weekdayMinutes, weekendMinutes }` under `doomflix.plan.budget.v1`. It starts from the old pace panel's nightly figure if there is one, else 2 hours a day.
- **`components/nexus/plan-panel.tsx`** (`view=plan`, in the URL like the other views). It opens from the top bar ("Plan", on phones an icon beside Lore) and from the strip's pace chip. It shows:
  - the finish date against 18 December ("with N days to spare" or "N days too late");
  - the minutes a day needed;
  - the finish at the recent pace, or why there is none;
  - the finish without the skipped titles, when any are planned;
  - "Compare the Essential path" or "Essential path settings" whenever that dialog has something to do (gap C36 is solved). The Plan is hidden while that dialog is open and comes back when it closes;
  - weeknight and weekend budgets (1h, 2h, 3h, Custom minutes);
  - the days: "Tonight", "Tomorrow", then dated days, with each day's titles grouped ("WandaVision E04–E06"); days on or after release are marked;
  - "What fits in N minutes" (30 to 120), per universe and per series in progress, required titles first;
  - "Add to calendar", which downloads `doomsday-watch-plan.ics`, with a start time.
- **Pace chip**: "≈ Xh/day" is kept in the strip as the summary and now opens the Plan. The small pace panel (`pace-planner.tsx`) and its stacking fixes from 3.2 are removed (gap D35). The Essential-path dialog's starting hours come from the Plan's budget, weekends included.
- **Billboard chips** (gap D34): when the queue's next title is another universe's next title, its chip comes first and reads "next in your plan".
- **Hydration**: until hydration the Plan uses the UTC date and the default budget, like the countdown (2.4 step C); the viewer's own day and stored budget take over right after.

*Tests.*
- `tests/unit/schedule.test.ts` (16):
  - the exact queue order, with every prerequisite first, and what is left (episodes, skipped titles last, units adding up to readiness's time left);
  - budget boundaries: 138 minutes fits a 2-hour day and 139 does not;
  - long films, before and after a short unit;
  - the weekend budget, and weekends only;
  - the finish date and spare days, including the deadline day itself;
  - the empty queue, and a budget of 0;
  - the finish without skipped titles, and the budget until the deadline;
  - the pace projection;
  - "what fits" (only open units that fit, required and not skipped first);
  - the calendar file: structure, CRLF, line length, times, id, escaping, grouped episodes, start time;
  - the stored budget's parsing.
- `tests/unit/plan-panel.test.tsx` (6): "Tonight" first and the finish line; the budget stored and moving the finish; Custom minutes; "what fits" and the Essential-path button; nothing to plan; the download. The billboard's "next in your plan" chip.
- `tests/e2e/plan.spec.ts` (3 sizes, browser clock pinned to 1 December): opens the Plan from the top bar (`?view=plan`); checks "Tonight" and the day count against `buildSchedule`; checks 3h on weeknights shortens the plan and survives a reload; downloads the file and checks it (one event a day, `DTSTART:20261201T200000`, lines of at most 75 octets); checks Back closes the Plan.
- Updated:
  - `page-top.spec.ts`: the pace chip opens the Plan;
  - `triage.spec.ts`: the dialog opens from the Plan and returns to it;
  - `screens.spec.ts`: shot 19 shows only Details; new shot 23 shows the Plan;
  - `triage.test.tsx` and `missions.test.tsx`: the new props.

**Verification after 3.3, 2026-12-02** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 433 passed in 23 files; `npm run build`: OK.
- Browser suite against a production build: 132 passed, 6 skipped, in 7.4 minutes. Layout numbers unchanged: 1440 664 / 6,278 px, 1366 663 / 6,277 px, 390 922 / 12,274 px; text under 11 px 0 (shot 23, the Plan, included); no overflow.
- Looked at: the Plan at 1440, 1366 and 390, and the phone top bar with the Plan icon beside Lore.
- `marvel-vault.db` was not used by any run of this package. `src/lib/watch-links.ts` and `public/watch-links.csv` untouched. No commit or push.

**3.4 Stats and achievements** (Opus, 2026-12-02).

*What exists now.*
- **Engine**:
  - `engine/stats.ts`:
    - `dayIn(time, timeZone)`: the viewer's calendar day;
    - `dailyActivity`: seconds per day, from rows that are not backfilled;
    - `streaks`: current and longest. The current streak ends today, or yesterday while nothing is watched yet today;
    - `watchTotals`: hours, titles fully watched and episodes, catch-up included.
  - `engine/schedule.ts` `burnDown(mission, state, now, timeZone)` (gap D37). It returns:
    - the time left at the end of each day, from the day before the first watch to today;
    - the even-pace line to 18 December;
    - the projection at the 14-day pace.
  - `engine/achievements.ts` (derived, never stored):
    - six Infinity Stones, Space to Soul, one per MCU phase's required titles, fully watched;
    - Mutant and Proud (X-Men required), Hell's Kitchen (Street-Level required) and Completionist (every optional title that can be finished);
    - streaks of 3, 7 and 14 days;
    - `newlyEarned(before, after)`.
- **`components/nexus/stats-panel.tsx`** (`view=stats`): from "Stats" in the top bar, and on every size from the account menu (gap D36). It shows:
  - five tiles: hours watched, titles watched, episodes watched, current streak, longest streak;
  - the achievements row, earned or with progress ("5 of 6");
  - the burn-down chart in inline SVG with no chart library:
    - lines: time left (stepped), even pace, recent pace, with a legend and an end label;
    - a crosshair readout on hover and from the arrow keys;
    - "Show the numbers" as a table;
  - bars for MCU Phases One to Six and for the three archives;
  - a 12-week activity grid (Monday first), with a readout on hover and "Show the days".
- **Chart colours**:
  - I loaded the `dataviz` skill first and ran its validator against the panel surface. The app's bright green is too light for a dark chart, and gold beside green fails for red-green colour blindness. So time left is `#2fb862`, the projection `#5b9cf0`, and the even pace a neutral reference grey.
  - The activity ramp (`#245a36` → `#6bdb8f`) passes the ordinal checks.
  - All of these are in `src/styles/stats.css`.
- **`components/nexus/achievement-moment.tsx`**: when an action earns an achievement, a full-screen moment names it in place of the milestone toast. A bulk catch-up keeps its one summary toast. The moment closes after 6 seconds, or with Continue, Escape or a press anywhere. Under reduced motion it does not animate.
- **Hydration**: until hydration, Stats uses UTC days; the viewer's own time zone takes over right after, as the Plan does with its day.

*Tests.*
- `tests/unit/achievements.test.tsx` (21):
  - the same instant falling on different days in Karachi and UTC;
  - a streak across midnight in Karachi time that is one day in UTC;
  - the current streak surviving until the end of today, and breaking after a day off;
  - catch-up rows kept out of activity and streaks, but not out of the totals;
  - unreadable or unknown rows ignored;
  - the full list of achievements;
  - each stone (one title short, or skipped, is not enough);
  - Mutant and Proud, Hell's Kitchen and Completionist, each alone;
  - streak badges, and catch-up days not counting;
  - `newlyEarned`;
  - the burn-down's start, daily steps, ideal line, projection and table rows; catch-up without a pace; an empty history;
  - the panel's tiles, badges, bars, chart readout and grid;
  - week columns and activity levels;
  - the moment's text, Continue, and closing by itself.
- `tests/e2e/stats.spec.ts` (3 sizes). It seeds Phase One one title short, then:
  - opens Stats (`?view=stats`) and checks the tiles and "5 of 6";
  - reads the chart on hover and opens the table;
  - marks The Avengers from the billboard and sees the Space Stone moment with no "Phase One complete" toast;
  - finds the stone earned in Stats;
  - checks Back closes Stats.
- Updated:
  - `page-top.spec.ts`: the account menu now holds Stats;
  - `screens.spec.ts`: new shot 24 shows Stats.

**Verification after 3.4, 2026-12-02** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 454 passed in 24 files; `npm run build`: OK.
- Browser suite against a production build: 135 passed, 6 skipped, in 7.5 minutes. Layout numbers unchanged: 1440 664 / 6,278 px, 1366 663 / 6,277 px, 390 922 / 12,274 px; text under 11 px 0 (shot 24, Stats, included); no overflow.
- Looked at: Stats at 1440 and 390 (the phone badges were one per row; now two), the chart's table, and the Space Stone moment.
- `marvel-vault.db` was not used by any run of this package. `src/lib/watch-links.ts` and `public/watch-links.csv` untouched. No commit or push.

**Scrolling fix: no backdrop blur** (Opus, 2026-12-02; the owner's report that every scroll inside a panel felt slow or hanging).
- Cause, measured on a production build: every overlay's full-screen `backdrop-filter: blur()` made the browser re-blur the whole screen on each scrolled frame, on top of the page's own blurred surfaces and its endless animations. The drawer, catch-up list and Stats took 83–104 ms a frame (about 10 fps), and the main page 33 ms.
- Changed (CSS only):
  - removed the blur from the drawer, dialog and palette backdrops, the top bar, the sticky archive toolbar, the billboard's buttons and chips, the clock and its phone chip, the sync chip, the toasts, the poster number, and the drawer's close button and command bar;
  - made each of those backgrounds slightly more opaque so it looks the same;
  - paused the billboard's slow zoom and the pulsing dots while a drawer, dialog, palette or achievement moment is open (`overlays.css`).
  - The sign-in screen's two glass panels and the locked-poster colour filter are unchanged.
- After: 16.7 ms a frame (60 fps) in the drawer, the catch-up list, Stats and the main page. With the processor slowed 4×, long lists still drop some frames (gap C41).
- Checks: `npm test` 454 passed (one run straight after the build had 2 failures that did not repeat in four runs, gap G15); browser suite 135 passed, 6 skipped; layout numbers unchanged (1440 664 / 6,278 px, 1366 663 / 6,277 px, 390 922 / 12,274 px), text under 11 px 0, no overflow; the drawer and catch-up screenshots looked at.

**Plan fix: the Custom budget** (Opus, 2026-12-02; the owner's report).
- Choosing Custom for weeknights made the weekend buttons very tall. The two budget rows share a grid row, and the weekend row stretched to the weeknight row's new height. Both rows now keep their own height (`plan.css`).
- Clearing the minutes box saved 0 and showed "0", and typing then gave "045". The box now keeps what is typed while it has focus. An empty box changes nothing, and the saved number comes back when the box loses focus.
- Tested in `tests/unit/plan-panel.test.tsx` and checked in the browser at 1440 and 390.

**3.5 Doomsday Wrapped and the share card** (Opus, 2026-12-02).

*What exists now.*
- **`src/lib/engine/wrapped.ts`** (pure):
  - totals (catch-up included);
  - first and latest watch, days active, longest streak and biggest single day (rows marked as watched, not catch-up);
  - readiness, titles still skipped, achievements earned, and whether the finale is watched;
  - `safeTimeZone` for the card's `tz`.
- **`components/nexus/wrapped-view.tsx`** (`view=wrapped`). It opens:
  - from Stats ("Doomsday Wrapped and the share card");
  - from the billboard once the countdown reaches zero or the finale is watched;
  - by itself when the finale is marked (gap C34 is solved). A Soul Stone moment, if earned, shows over it.
- **What the view shows**:
  - hours watched as the hero figure, then the facts and the achievements earned;
  - the share card with a Wrapped/Progress choice and "Show my username" (off by default);
  - Share, which uses the Web Share API with the PNG where the browser can share files, and otherwise downloads it and says so;
  - Download.
  - The preview is drawn after hydration, when the viewer's time zone is known.
- **`GET /api/share-card?variant=progress|wrapped[&name=1][&tz=…]`**: a 1200×630 PNG via `ImageResponse` (read from `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/image-response.md`).
  - It shows the brand mark, "P% ready for Doomsday" with a bar, and a row of figures (gap D38).
  - The username appears only with `name=1`.
  - It returns 401 without a session and 400 for an unknown variant, with `Cache-Control: private, no-store`.

*Tests.*
- `tests/api/share-card.test.ts` (2): a PNG for a signed-in user, checked by signature and size, for both variants, with the name, and with a good or bad time zone; 401 signed out; 400 for an unknown variant.
- `tests/unit/wrapped.test.tsx` (7):
  - the numbers, with catch-up kept out of first, latest, days, streak and biggest day;
  - an empty history, and the finale watched;
  - time-zone checking;
  - the view's facts and achievements, and the card's address as the controls change;
  - the billboard's Wrapped button.
- `tests/e2e/wrapped.spec.ts` (3 sizes):
  - from Stats: the card loads at 1200 px wide; Download gives a 1200×630 PNG, saved as `.tmp/shots/<project>/25-share-card.png`; Share falls back to a download where files cannot be shared; Back closes it.
  - with the browser's clock on 18 December: the billboard offers Wrapped, and marking the finale opens it under the Soul Stone moment.

**Verification after 3.5, 2026-12-02** (scratch databases only):
- lint: 0 errors (same one warning); typecheck: clean; `npm test`: 464 passed in 26 files; `npm run build`: OK.
- Browser suite against a production build: 141 passed, 6 skipped, in 6.8 minutes. 1440 664 / 6,278 px and 1366 663 / 6,277 px unchanged; on the phone 978 / 12,368 px (was 922 / 12,274) because of the owner's new watch links, not this package (gap C44). Text under 11 px 0; no overflow.
- Looked at: the share card (1440 run), Wrapped at 1440 and 390, and the Plan's budget rows at 1440 and 390.
- `marvel-vault.db` was not used by any run of this package. `src/lib/watch-links.ts` and `public/watch-links.csv` untouched.
- Committed and pushed with the Plan fix, once, at the owner's request.
