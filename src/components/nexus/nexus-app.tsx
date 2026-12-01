"use client";

import { ArrowDown, ArrowRight, Database, ListChecks, Zap } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import {
  CONTENT,
  CONTENT_BY_ID,
  MCU_CONTENT,
  STREET_CONTENT,
  XMEN_CONTENT,
  type ContentItem,
  type Universe,
} from "@/lib/content";
import { recapOf } from "@/lib/catalogue/extras";
import { EMPTY_CATCH_UP, type CatchUpDraft } from "@/lib/client/catch-up";
import {
  actionToasts,
  needsConfirmation,
  rejectionNotice,
  removedNotice,
  skipImpact,
  unwatchImpact,
  type ToastSpec,
  type UndoTarget,
} from "@/lib/client/feedback";
import { createRemoteGateway, type LoadResult } from "@/lib/client/gateway";
import { isTitlePending } from "@/lib/client/outbox";
import { phaseKey, useCollapsedPhases, usePlanBudget, useViewMode } from "@/lib/client/prefs";
import { useProgress, type DispatchResult, type SyncEvent } from "@/lib/client/use-progress";
import { useUrlState } from "@/lib/client/use-url-state";
import type { Action } from "@/lib/engine/reducer";
import {
  EMPTY_STATE,
  isOutstanding,
  isSkipped,
  isWatchedComplete,
  lockReason,
  missingPrerequisite,
  outOfOrderTitles,
  progressKey,
  watchedUnitCount,
  type SkipReason,
} from "@/lib/engine/state";
import { getStats } from "@/lib/engine/stats";
import type { FirstScreen } from "@/lib/first-screen";
import { ACTIVE_MISSION, countsTowardReadiness, isMissionFinale, missionFinale, missionLocalMoment, missionMoment, missionStats } from "@/lib/missions";
import { backToFullPath, essentialSet, switchToEssentialAction, titlesToSkip, triageSkips } from "@/lib/triage";
import { budgetMinutesUntil, localDate, utcDate, watchQueue } from "@/lib/engine/schedule";
import { achievements, newlyEarned, type Achievement } from "@/lib/engine/achievements";
import { dayIn } from "@/lib/engine/stats";
import { isEssential } from "@/lib/catalogue/tiers";
import { normalizeWatchTitle } from "@/lib/watch-links";
import { useHydrated } from "@/lib/use-hydrated";
import { useGlassSpotlight } from "@/lib/use-motion";
import { DoomClock, hasArrived } from "@/components/nexus/doom-clock";
import { ToastStack, type DelightToast, type DelightToastInput } from "@/components/nexus/toast-stack";
import { CommandPalette } from "@/components/nexus/command-palette";
import { LoreExperience } from "@/components/nexus/lore-experience";
import { AccountPanel } from "@/components/nexus/account-panel";
import { SkipConfirmation } from "@/components/nexus/skip-confirmation";
import { CatchUpWizard, type CatchUpFailure } from "@/components/nexus/catch-up-wizard";
import { PlanPanel } from "@/components/nexus/plan-panel";
import { StatsPanel } from "@/components/nexus/stats-panel";
import { AchievementMoment } from "@/components/nexus/achievement-moment";
import { WrappedView } from "@/components/nexus/wrapped-view";
import { TriageDialog } from "@/components/nexus/triage-dialog";
import { ArchiveList, isPhaseCollapsed, satisfiedPhases } from "@/components/nexus/archive-list";
import { ArchiveToolbar, type FormatFilter, type ProgressFilter, type RequirementFilter } from "@/components/nexus/archive-toolbar";
import { AuthScreen } from "@/components/nexus/auth-screen";
import { watchedDates } from "@/components/nexus/card-state";
import { DetailDrawer } from "@/components/nexus/detail-drawer";
import { LoadingScreen } from "@/components/nexus/loading-screen";
import { StatusStrip } from "@/components/nexus/status-strip";
import { UpNextHero } from "@/components/nexus/up-next-hero";
import { Topbar } from "@/components/nexus/topbar";
import type { NexusApiRequest, PendingUnwatch } from "@/components/nexus/types";
import { UniverseSwitch } from "@/components/nexus/universe-switch";
import { UnwatchConfirmation } from "@/components/nexus/unwatch-confirmation";

type User = { id: string; username: string };

const browserApiRequest: NexusApiRequest = (path, init) => fetch(path, init);

/** The viewer's time zone, for the days of streaks and stats (3.4). Only call it in the browser. */
const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * The mission the dashboard counts down to (3.1, src/lib/missions.ts) and the title it ends on. The
 * countdown reaches zero at midnight on the mission date in the viewer's time zone. The server and
 * the first client render (hydration) use midnight UTC instead, so they agree whatever the two time
 * zones are; the viewer's own midnight takes over right after (2.4 step C).
 */
const MISSION = ACTIVE_MISSION;
const FINALE = missionFinale(MISSION);

function useCountdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.floor((missionLocalMoment(MISSION) - now) / 1000));
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor((seconds % 86400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
  };
}

/**
 * The billboard's countdown (2.6): a compact clock, and on phones a chip ("32d 17h to Doomsday",
 * then "Doomsday is here"). The ticking values render only after hydration: the server cannot know
 * the viewer's second or time zone.
 */
function DoomsdayCountdown() {
  const countdown = useCountdown();
  const hydrated = useHydrated();
  const live = hydrated ? countdown : null;
  return (
    <>
      <DoomClock countdown={live} compact mission={MISSION} />
      <p className="doom-chip">
        <span className="pulse-dot" aria-hidden="true" />
        {hasArrived(live)
          ? `${MISSION.shortTitle} is here`
          : `${live ? `${live.days}d ${String(live.hours).padStart(2, "0")}h` : "--d --h"} to ${MISSION.shortTitle}`}
      </p>
    </>
  );
}

/** How long each kind of toast stays. The checkpoint toast's Undo is offered for 6 s. */
function toastLifetime(toast: ToastSpec) {
  if (toast.kind === "checkpoint") return toast.undo ? 6000 : 5600;
  return toast.kind === "unlock" ? 6800 : 7200;
}

/** An un-watch; with `restoreSkip` it is the Undo of a watch that ended a skip. */
function unwatchAction(item: ContentItem, episode: number, restoreSkip?: SkipReason): Action {
  return { type: "unwatch", contentId: item.id, episode, ...(restoreSkip ? { restoreSkip } : {}) };
}


/**
 * `initial` is what the server read for the first render (src/app/page.tsx, 2.4 step C). It seeds
 * the state below and is not read again: after that, everything goes through the gateway.
 */
export default function MarvelNexus({ initial, request = browserApiRequest }: { initial: FirstScreen; request?: NexusApiRequest }) {
  // The server's answer; `null` when it could not read the database (then the client loads, as before 2.4).
  const [firstSession] = useState(initial.session);
  const signedIn = firstSession?.kind === "signed-in" ? firstSession : null;
  const [user, setUser] = useState<User | null>(signedIn?.user ?? null);
  // Progress lives in the client store (src/lib/client/use-progress.ts), not in this component:
  // what is on screen is the server's last answer with every unsent change applied on top.
  const [gateway] = useState(() => createRemoteGateway(request));
  const progress = useProgress(gateway, signedIn?.state);
  const { store } = progress;
  const viewingState = progress.state;
  const viewing = progress.index;
  // The clock the release locks are checked against. Refreshed each minute so a title opens on
  // its release date without a reload. Until hydration it is the server's render time, so the
  // first client render matches the server HTML.
  const hydrated = useHydrated();
  const [serverNow] = useState(() => Date.parse(initial.serverNow));
  const [clientNow, setNow] = useState(() => Date.now());
  const now = hydrated ? clientNow : serverNow;
  const [databaseMode, setDatabaseMode] = useState(signedIn?.databaseMode ?? "TIMELINE VAULT");
  const [loading, setLoading] = useState(!firstSession);
  const [requirementFilter, setRequirementFilter] = useState<RequirementFilter>("all");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("all");
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  // The tab, the open drawer and the full-screen views live in the URL (2.5, src/lib/client/use-url-state.ts),
  // so Back closes them and a link can open them.
  const url = useUrlState();
  const { universe, selectUniverse: showUniverse, open: openInUrl, close: closeOverlay, clear: clearOverlays } = url;
  const selected = url.title;
  const accountOpen = url.view === "account";
  const catchUpOpen = url.view === "catchup";
  const planOpen = url.view === "plan";
  const statsOpen = url.view === "stats";
  const wrappedOpen = url.view === "wrapped";
  // The lore guide stays mounted after `view=lore` leaves the URL, until its exit animation ends.
  const loreRequested = url.view === "lore";
  const [loreOpen, setLoreMounted] = useState(loreRequested);
  if (loreRequested && !loreOpen) setLoreMounted(true);
  const [hasRecoveryCode, setHasRecoveryCode] = useState(signedIn?.hasRecoveryCode ?? true);
  // Shown on the sign-in screen after the account panel signs this device out.
  const [signedOutNotice, setSignedOutNotice] = useState("");
  const [notice, setNotice] = useState("");
  const noticeTimerRef = useRef<number | null>(null);
  const [delightToasts, setDelightToasts] = useState<DelightToast[]>([]);
  const delightIdRef = useRef(0);
  const [loadError, setLoadError] = useState("");
  const [pendingUnwatch, setPendingUnwatch] = useState<PendingUnwatch | null>(null);
  /** A title waiting for the user to confirm the skip. */
  const [pendingSkip, setPendingSkip] = useState<ContentItem | null>(null);
  /** The catch-up wizard (2.3, open while the URL has `view=catchup`): where it starts, and why the last attempt was not saved. */
  const [catchUp, setCatchUp] = useState<{ draft: CatchUpDraft; failure: CatchUpFailure | null }>({ draft: EMPTY_CATCH_UP, failure: null });
  // The last catch-up sent, so the wizard can come back if the server refuses it after it closed.
  const lastCatchUpRef = useRef<{ action: Action; draft: CatchUpDraft } | null>(null);
  // "How it works" swaps the wizard for the lore guide; the wizard returns when the guide closes.
  const catchUpAfterLoreRef = useRef<CatchUpDraft | null>(null);
  // public/watch-links.csv, read and parsed on the server (2.4 step C).
  const [watchCatalogue] = useState(() => ({ links: new Map(initial.watchLinks.links), loaded: true }));
  const [paletteOpen, setPaletteOpen] = useState(false);
  // The phone filter sheet (2.7); kept here so the keyboard shortcuts know a dialog is open.
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The Essential-path dialog (3.2), opened from the Plan (3.3). Ordinary state, like the
  // confirmations (gap C26); the Plan stays in the URL under it and comes back when it closes.
  const [triageOpen, setTriageOpen] = useState(false);
  // Per-device view preferences (2.7, src/lib/client/prefs.ts): the defaults until hydration.
  const [viewMode, setViewMode] = useViewMode();
  const [collapsedPhases, setPhaseCollapsed] = useCollapsedPhases();
  // Achievements an action just earned (3.4): a short full-screen moment instead of the milestone toast.
  const [moment, setMoment] = useState<Achievement[] | null>(null);
  const closeMoment = useCallback(() => setMoment(null), []);
  // The Plan's viewing budget (3.3, per device): 2 hours a day until hydration.
  const [planBudget] = usePlanBudget();
  const [nextCardVisible, setNextCardVisible] = useState(true);
  const searchInputRef = useRef<HTMLInputElement>(null);
  useGlassSpotlight();

  /** Shows a short message in the toast slot; a newer message replaces it and restarts its timer. */
  const showNotice = useCallback((text: string, ms = 4200) => {
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    setNotice(text);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice("");
    }, ms);
  }, []);

  /** Takes in what `GET /api/progress` returned: the signed-in user and their progress, or why not. */
  function applyLoaded(result: LoadResult) {
    if (result.kind === "aborted") return;
    if (result.kind === "signed-out") {
      setUser(null);
      store.reset(EMPTY_STATE);
    } else if (result.kind === "unavailable") {
      setLoadError("The local timeline vault is unavailable.");
    } else {
      setUser(result.user);
      store.reset(result.state);
      setDatabaseMode(result.databaseMode);
      setHasRecoveryCode(result.hasRecoveryCode);
    }
    setLoading(false);
  }

  async function loadProgress() {
    setLoading(true);
    setLoadError("");
    applyLoaded(await gateway.load());
  }

  async function handleAuthenticated(isNewAccount: boolean) {
    setSignedOutNotice("");
    await loadProgress();
    // A new account starts with the catch-up wizard (2.3); it links to the lore guide ("How it works").
    if (isNewAccount) openCatchUp();
  }

  const onFirstLoad = useEffectEvent((result: LoadResult) => applyLoaded(result));
  useEffect(() => {
    const controller = new AbortController();
    if (firstSession) {
      // The server already rendered this session. `GET /api/progress` is still what pushes the
      // session cookie back to 400 days (a page cannot set cookies), so it is called once when due;
      // its answer matches what the server just rendered and is not used.
      if (firstSession.kind === "signed-in" && firstSession.renewSession) void gateway.load(controller.signal);
    } else {
      void gateway.load(controller.signal).then((result) => onFirstLoad(result));
    }
    return () => controller.abort();
  }, [gateway, firstSession]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const outOfOrder = useMemo(() => new Set(outOfOrderTitles(viewingState)), [viewingState]);
  const items = universe === "mcu" ? MCU_CONTENT : universe === "xmen" ? XMEN_CONTENT : STREET_CONTENT;
  const itemIndexById = useMemo(() => new Map(items.map((entry, index) => [entry.id, index])), [items]);
  const trackStats = useMemo(() => getStats(items, viewing, { includeOptional: true }), [items, viewing]);
  // Readiness: the mission's readiness set only, never the finale (3.1).
  const doomsdayStats = useMemo(() => missionStats(MISSION, viewing), [viewing]);
  const doomsdayComplete = doomsdayStats.complete;
  // On the Essential path (3.2): any title still skipped by triage. Readiness keeps counting the
  // skipped titles (a skip only unlocks), so the strip also shows the essential titles' time left.
  const onEssentialPath = useMemo(() => triageSkips(viewingState).length > 0, [viewingState]);
  const essentialRemainingSeconds = useMemo(
    () => (onEssentialPath ? getStats(essentialSet(MISSION), viewing).remainingRuntime : null),
    [onEssentialPath, viewing],
  );
  const visibleItems = items.filter((item) => {
    if (requirementFilter === "doomsday") return countsTowardReadiness(MISSION, item) || isMissionFinale(item);
    if (requirementFilter === "essential") return isEssential(item) && countsTowardReadiness(MISSION, item);
    if (requirementFilter === "optional") return !item.required;
    return true;
  }).filter((item) => {
    if (formatFilter !== "all") return item.kind === formatFilter;
    return true;
  }).filter((item) => {
    // Not fully watched: skipped titles too (2026-12-01); "Skipped" lists only those.
    if (progressFilter === "unwatched") return !isWatchedComplete(item, viewing);
    if (progressFilter === "skipped") return isSkipped(item, viewing);
    return true;
  }).filter((item) => item.title.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()));
  // A filter or search shows every phase open, whatever is collapsed (2.7).
  const filtering = requirementFilter !== "all" || formatFilter !== "all" || progressFilter !== "all" || searchQuery.trim() !== "";
  // Phases whose titles are all watched or skipped start collapsed. "Start": taken when the tab is
  // shown (or the account changes), not live, so a phase does not fold away under the title just
  // marked. The server and the first client render compute it from the same state.
  const startCollapsedKey = `${user?.id ?? ""}:${universe}`;
  const [startCollapsed, setStartCollapsed] = useState(() => ({ key: startCollapsedKey, phases: satisfiedPhases(universe, items, viewing) }));
  if (startCollapsed.key !== startCollapsedKey) setStartCollapsed({ key: startCollapsedKey, phases: satisfiedPhases(universe, items, viewing) });
  // When each title was watched, for "Watched · {date}" on its card.
  const watchedOn = useMemo(() => watchedDates(viewingState.rows), [viewingState]);
  const nextRequired = items.find((item) => item.required && isOutstanding(item, viewing));
  // The billboard's title. Once every readiness title is cleared (watched, or skipped: a skip
  // unlocks) the finale takes it on every mission tab, not only on the one whose list holds it (3.1).
  const readinessCleared = missingPrerequisite(FINALE, viewing) === null;
  const billboardItem = nextRequired
    ?? (readinessCleared && MISSION.universes.includes(universe) && isOutstanding(FINALE, viewing) ? FINALE : undefined);
  // The next title sits in a phase group that is folded away.
  const nextFolded = Boolean(nextRequired && !filtering && isPhaseCollapsed(phaseKey(universe, nextRequired.phase), collapsedPhases, startCollapsed.phases));
  const nextByUniverse = useMemo<Partial<Record<Universe, ContentItem>>>(() => ({
    mcu: MCU_CONTENT.find((candidate) => candidate.required && isOutstanding(candidate, viewing)),
    xmen: XMEN_CONTENT.find((candidate) => candidate.required && isOutstanding(candidate, viewing)),
    street: STREET_CONTENT.find((candidate) => candidate.required && isOutstanding(candidate, viewing)),
  }), [viewing]);
  // The Plan's next title (3.3): the billboard chips put it first. Skipped titles wait at the end
  // of the queue, so one is never "next in your plan".
  const queueHead = useMemo(() => watchQueue(MISSION, viewing).find((candidate) => !isSkipped(candidate, viewing)), [viewing]);
  // Started and still to do: a skipped series leaves the list even if it is partly watched.
  const inProgressSeries = useMemo(() => CONTENT.filter((candidate) => (
    candidate.kind === "series" && isOutstanding(candidate, viewing) && watchedUnitCount(candidate, viewing) > 0
  )).slice(0, 6), [viewing]);

  function pushDelightToast(toast: DelightToastInput, ttlMs = 5600) {
    delightIdRef.current += 1;
    const id = delightIdRef.current;
    // One toast per kind: rapid marking replaces instead of stacking.
    setDelightToasts((current) => [...current.filter((existing) => existing.kind !== toast.kind), { ...toast, id }]);
    window.setTimeout(() => dismissDelightToast(id), ttlMs);
  }

  function dismissDelightToast(id: number) {
    setDelightToasts((current) => current.filter((toast) => toast.id !== id));
  }

  /**
   * Applies a progress action on screen at once; the store saves it in the background. Toasts come
   * from the before and after indexes `dispatch` captured, so they see the change. Nothing here
   * waits for the server. With `quiet`, a refusal is only returned (the caller shows it).
   */
  function runAction(action: Action, confirmCleared?: readonly string[], options: { quiet?: boolean } = {}): DispatchResult {
    // The skips on screen before the action: an Undo can then restore a skip the action ends.
    const previousState = store.getSnapshot().state;
    const previousSkips = previousState.skips;
    const result = store.dispatch(action, { confirmCleared });
    if (!result.ok) {
      if (options.quiet) return result;
      // The un-watch would now clear more than the dialog showed: ask again with the fresh list.
      const item = action.type === "unwatch" ? CONTENT_BY_ID.get(action.contentId) : undefined;
      if (result.failure.code === "confirm-required" && action.type === "unwatch" && item) {
        requestUnwatch(item, action.episode, undefined, action.restoreSkip);
      } else {
        showNotice(result.failure.message);
      }
      return result;
    }
    if (!result.changed) return result;
    const at = Date.now();
    // An "unlocked" toast whose title is locked again (after an Undo, say) would mislead.
    setDelightToasts((current) =>
      current.filter((toast) => toast.kind !== "unlock" || (isOutstanding(toast.item, result.after) && lockReason(toast.item, result.after, at) === null)),
    );
    let toasts = actionToasts(action, result.before, result.after, at, previousSkips);
    // An achievement earned (3.4) upgrades the milestone toast to the full-screen moment. A bulk
    // action's one summary toast stays, as a plain one.
    const zone = viewerTimeZone();
    const day = dayIn(at, zone);
    const earned = newlyEarned(achievements(previousState, result.before, day, zone), achievements(store.getSnapshot().state, result.after, day, zone));
    // Marking the finale opens Doomsday Wrapped (3.5); an achievement moment shows over it.
    if (!isWatchedComplete(FINALE, result.before) && isWatchedComplete(FINALE, result.after)) openInUrl({ view: "wrapped" });
    if (earned.length) {
      setMoment(earned);
      toasts = toasts.flatMap((toast) => (toast.kind !== "milestone" ? [toast] : action.type === "bulk" ? [{ ...toast, kind: "checkpoint" as const }] : []));
    }
    // The toast with Undo goes last: phones show only the newest two, and Undo must stay reachable.
    const hasUndo = (toast: ToastSpec) => toast.kind === "checkpoint" && Boolean(toast.undo);
    for (const toast of [...toasts.filter((toast) => !hasUndo(toast)), ...toasts.filter(hasUndo)]) pushDelightToast(toast, toastLifetime(toast));
    return result;
  }

  /**
   * Un-watches one unit, asking first only when later episodes or other titles would go with it,
   * and listing exactly those. `serverCleared` is the server's list when it asked again
   * (another device added progress this one had not seen). `restoreSkip` makes it the Undo of a
   * watch that ended a skip: the skip comes back, so later titles keep their progress.
   */
  function requestUnwatch(item: ContentItem, episode: number, serverCleared?: readonly string[], restoreSkip?: SkipReason, expectedLater: readonly number[] = []) {
    const shown = store.getSnapshot();
    if (!shown.index.watched.has(progressKey(item.id, episode))) return;
    const impact = unwatchImpact(shown.state, item.id, episode, new Date(), restoreSkip);
    if (!impact) return;
    const cleared = [...impact.cleared];
    for (const id of serverCleared ?? []) {
      const title = CONTENT_BY_ID.get(id);
      if (title && !cleared.some((entry) => entry.item.id === id)) cleared.push({ item: title, units: 0 });
    }
    // The Undo of "Mark all N remaining" removes the episodes it added: no need to ask about those.
    const unexpectedLater = impact.laterEpisodes.filter((later) => !expectedLater.includes(later));
    if (serverCleared?.length || needsConfirmation({ laterEpisodes: unexpectedLater, cleared: impact.cleared })) {
      setPendingUnwatch({ item, episode, laterEpisodes: impact.laterEpisodes, cleared, serverAsked: Boolean(serverCleared?.length), restoreSkip });
      return;
    }
    runAction(unwatchAction(item, episode, restoreSkip));
  }

  function toggle(item: ContentItem, episode: number, value: boolean) {
    if (value) runAction({ type: "watch", contentId: item.id, episode });
    else requestUnwatch(item, episode);
  }

  function confirmUnwatch() {
    if (!pendingUnwatch) return;
    const { item, episode, cleared, restoreSkip } = pendingUnwatch;
    setPendingUnwatch(null);
    runAction(unwatchAction(item, episode, restoreSkip), cleared.map((entry) => entry.item.id));
  }

  /** The toast's Undo: the matching un-watch (restoring a skip the watch ended), through the same confirmation as any other. */
  function undoCheckpoint(target: UndoTarget) {
    const item = CONTENT_BY_ID.get(target.contentId);
    if (item) requestUnwatch(item, target.episode, undefined, target.restoreSkip, target.addedEpisodes);
  }

  /** Skipping always asks first: the dialog says what the skip opens and that it is not "watched". */
  function requestSkip(item: ContentItem) {
    setPendingSkip(item);
  }

  function confirmSkip() {
    const item = pendingSkip;
    setPendingSkip(null);
    if (item) runAction({ type: "skip", contentId: item.id });
  }

  /** Un-skipping clears nothing, so it needs no question; the rules refuse it while later watched titles rely on the skip. */
  function unskip(item: ContentItem) {
    runAction({ type: "unskip", contentId: item.id });
  }

  /** Every remaining episode of a series at once (the drawer's "Mark all N remaining"). */
  function watchAll(item: ContentItem) {
    runAction({ type: "watchAll", contentId: item.id });
  }

  /** Opens the catch-up wizard (2.3), fresh or from where it was left. */
  function openCatchUp(draft: CatchUpDraft = EMPTY_CATCH_UP, failure: CatchUpFailure | null = null) {
    setCatchUp({ draft, failure });
    openInUrl({ view: "catchup" });
  }

  /**
   * The wizard's one bulk action. It is closed over every prerequisite, so the rules accept it; if
   * they still refuse it here, the wizard stays open and shows why. Applied, it closes, and it comes
   * back at Review if the server refuses the action later (see `onSyncEvent`).
   */
  function confirmCatchUp(action: Action, draft: CatchUpDraft): CatchUpFailure | null {
    const result = runAction(action, undefined, { quiet: true });
    if (!result.ok) {
      const { code, message, contentId, missingId } = result.failure;
      return { code, message, contentId, missingId };
    }
    lastCatchUpRef.current = { action, draft };
    closeOverlay();
    return null;
  }

  /** "How it works": the lore guide, then back to the wizard where it was left. */
  function catchUpHowItWorks(draft: CatchUpDraft) {
    catchUpAfterLoreRef.current = draft;
    openInUrl({ view: "lore" });
  }

  /** The lore guide finished its exit animation (`view=lore` has already left the URL). */
  function closeLore() {
    setLoreMounted(false);
    const draft = catchUpAfterLoreRef.current;
    catchUpAfterLoreRef.current = null;
    // Back to the wizard, unless the guide was left for something else (a title it opened).
    const params = new URLSearchParams(window.location.search);
    if (draft && !params.has("title") && !params.has("view")) {
      openCatchUp(draft);
    }
  }

  /** What the background sync has to tell the user: a refusal, a fresh confirmation, or a lost session. */
  const onSyncEvent = useEffectEvent((event: SyncEvent) => {
    // The celebration toasts may describe a change that was not saved after all.
    setDelightToasts([]);
    if (event.type === "rejected") {
      showNotice(rejectionNotice(event.rejected, event.removed), 9000);
      // A catch-up the server refused: back to its Review step, with the reason and a way to fix it.
      const sent = lastCatchUpRef.current;
      const lost = sent ? [event.rejected, ...event.removed].find((dropped) => dropped.entry.action === sent.action) : undefined;
      if (sent && lost) {
        lastCatchUpRef.current = null;
        setPendingUnwatch(null);
        setPendingSkip(null);
        // Replaces an open drawer or account panel in the URL.
        openCatchUp({ ...sent.draft, step: "review" }, lost.failure);
      }
    } else if (event.type === "confirm-required") {
      if (event.removed.length) showNotice(removedNotice(event.removed), 9000);
      const { action } = event.entry;
      const item = action.type === "unwatch" ? CONTENT_BY_ID.get(action.contentId) : undefined;
      if (action.type === "unwatch" && item) requestUnwatch(item, action.episode, event.cleared, action.restoreSkip);
    } else {
      clearOverlays();
      setPendingUnwatch(null);
      setPendingSkip(null);
      setUser(null);
      setSignedOutNotice(
        event.lost
          ? `You were signed out, so ${event.lost} change${event.lost === 1 ? " was" : "s were"} not saved. Sign in to continue.`
          : "You were signed out. Sign in to continue.",
      );
    }
  });
  useEffect(() => store.onEvent((event) => onSyncEvent(event)), [store]);

  /** The account panel signed this device out (sign out everywhere, or the account was deleted). */
  function handleSignedOutByPanel(message: string) {
    clearOverlays();
    setUser(null);
    store.reset(EMPTY_STATE);
    setSignedOutNotice(message);
  }

  async function logout() {
    // Queued changes would be lost with the session: let them reach the server first.
    if (!(await store.whenIdle(4000))) {
      showNotice("Some changes are not saved yet. Try again once you are back online.", 6000);
      return;
    }
    try {
      const response = await request("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Logout failed");
      clearOverlays();
      setUser(null);
      store.reset(EMPTY_STATE);
    } catch {
      showNotice("Could not close the local session. Try again.");
    }
  }

  useEffect(() => {
    if (!user) return undefined;
    let observer: IntersectionObserver | null = null;
    const frame = window.requestAnimationFrame(() => {
      if (!nextRequired) {
        setNextCardVisible(true);
        return;
      }
      const target = document.getElementById(`timeline-item-${nextRequired.id}`);
      if (!target) {
        // Filtered out (nothing to jump to), or in a phase the user folded (the pill opens it).
        setNextCardVisible(!nextFolded);
        return;
      }
      observer = new IntersectionObserver(([entry]) => setNextCardVisible(entry.isIntersecting), { threshold: 0.15 });
      observer.observe(target);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [user, nextRequired, nextFolded, universe, requirementFilter, formatFilter, progressFilter, searchQuery, viewMode]);

  const resetArchiveView = useCallback(() => {
    setRequirementFilter("all");
    setFormatFilter("all");
    setProgressFilter("all");
    setSearchQuery("");
  }, []);

  const selectUniverse = useCallback((nextUniverse: Universe) => {
    showUniverse(nextUniverse);
    resetArchiveView();
  }, [showUniverse, resetArchiveView]);

  /** Opens a title's drawer from the archive (its card is on the current tab). */
  const openTitle = useCallback((item: ContentItem) => openInUrl({ title: item }), [openInUrl]);

  /** Opens a title from anywhere (shelf, palette, toasts, lore, prerequisites): its tab, with the filters cleared. */
  function openArchiveItem(item: ContentItem) {
    resetArchiveView();
    openTitle(item);
  }

  useEffect(() => {
    function isTypingTarget(target: EventTarget | null) {
      if (!(target instanceof HTMLElement)) return false;
      if (target.isContentEditable) return true;
      return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
    }

    function onKeyDown(event: globalThis.KeyboardEvent) {
      const anotherDialogOpen = Boolean(selected || loreOpen || pendingUnwatch || pendingSkip || accountOpen || catchUpOpen || planOpen || statsOpen || wrappedOpen || moment || filtersOpen || triageOpen);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (anotherDialogOpen) return;
        setPaletteOpen((current) => !current);
        return;
      }
      if (paletteOpen || anotherDialogOpen) return;
      if (isTypingTarget(event.target)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === "1") {
        selectUniverse("mcu");
      } else if (event.key === "2") {
        selectUniverse("xmen");
      } else if (event.key === "3") {
        selectUniverse("street");
      } else if (event.key.toLowerCase() === "n") {
        if (nextRequired) openTitle(nextRequired);
      } else if (event.key.toLowerCase() === "l") {
        openInUrl({ view: "lore" });
      } else if (event.key === "?") {
        setPaletteOpen(true);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, selected, loreOpen, pendingUnwatch, pendingSkip, accountOpen, catchUpOpen, planOpen, statsOpen, wrappedOpen, moment, filtersOpen, triageOpen, nextRequired, selectUniverse, openTitle, openInUrl]);

  if (loading) return <LoadingScreen />;
  if (loadError) return <main className="loading-screen error-screen"><Zap size={34} /><p className="eyebrow">ARCHIVE LINK INTERRUPTED</p><h1>{loadError}</h1><button className="primary-action" onClick={loadProgress}>Retry connection <ArrowRight size={17} /></button></main>;
  if (!user) return <AuthScreen key={signedOutNotice} onAuthenticated={handleAuthenticated} request={request} initialNotice={signedOutNotice} />;

  const daysUntilDoomsday = Math.max(0, Math.ceil(((hydrated ? missionLocalMoment(MISSION) : missionMoment(MISSION)) - now) / 86400000));
  // The viewer's calendar day for the Plan (3.3); the UTC day until hydration, like the countdown.
  const today = hydrated ? localDate(now) : utcDate(now);
  // The days of streaks and stats (3.4): the viewer's time zone, UTC until hydration.
  const timeZone = hydrated ? viewerTimeZone() : "UTC";
  // Doomsday Wrapped (3.5) is offered on the billboard from release day on, or once the finale is watched.
  const wrappedOffered = daysUntilDoomsday === 0 || isWatchedComplete(FINALE, viewing);
  // The Essential-path dialog has something to offer: titles it would skip, or skips it made.
  const canTriage = !doomsdayComplete && (onEssentialPath || titlesToSkip(MISSION, viewing).length > 0);
  const offline = progress.status === "offline";
  // "idle" once every change is saved; the browser tests wait for it before reloading.
  const syncState = offline ? "offline" : progress.outbox.length ? "saving" : "idle";
  // Nothing watched or skipped yet: the archive offers the catch-up wizard (2.3).
  const noProgress = viewing.watched.size === 0 && viewing.skipped.size === 0;

  return (
    <main className="app-shell" data-universe={universe} data-sync={syncState}>
      <div className="ambient-grid" />
      <Topbar
        username={user.username}
        hasRecoveryCode={hasRecoveryCode}
        offline={offline}
        onOpenLore={() => openInUrl({ view: "lore" })}
        onOpenPlan={() => openInUrl({ view: "plan" })}
        onOpenStats={() => openInUrl({ view: "stats" })}
        onOpenAccount={() => openInUrl({ view: "account" })}
        onOpenCatchUp={() => openCatchUp()}
        onOpenSearch={() => setPaletteOpen(true)}
        onLogout={logout}
      />

      <h1 className="sr-only">Road to Doomsday</h1>
      <UpNextHero
        universe={universe}
        items={items}
        next={billboardItem}
        viewing={viewing}
        now={now}
        doomsdayComplete={doomsdayComplete}
        finaleWatched={isWatchedComplete(FINALE, viewing)}
        nextByUniverse={nextByUniverse}
        inProgressSeries={inProgressSeries}
        queueHead={queueHead}
        watchUrl={billboardItem ? watchCatalogue.links.get(normalizeWatchTitle(billboardItem.title)) : undefined}
        saving={billboardItem ? isTitlePending(progress.pending, billboardItem) : false}
        clock={<DoomsdayCountdown />}
        onMark={(item, episode) => toggle(item, episode, true)}
        onOpen={openTitle}
        onOpenItem={openArchiveItem}
        onOpenWrapped={wrappedOffered ? () => openInUrl({ view: "wrapped" }) : undefined}
      />

      <section className="dashboard-content page-top">
        <StatusStrip
          doomsdayStats={doomsdayStats}
          doomsdayComplete={doomsdayComplete}
          daysUntilDoomsday={daysUntilDoomsday}
          trackStats={trackStats}
          universe={universe}
          essentialRemainingSeconds={essentialRemainingSeconds}
          onOpenPlan={() => openInUrl({ view: "plan" })}
        />
        <UniverseSwitch universe={universe} onSelect={selectUniverse} />
      </section>

      <section className="dashboard-content archive-content">
        {noProgress && (
          <section className="catchup-prompt" aria-label="Catch up">
            <ListChecks size={22} />
            <div>
              <strong>Already watched some of these?</strong>
              <p>Pick the latest title you have seen in each timeline and mark everything up to it in one go.</p>
            </div>
            <button type="button" className="primary-action" onClick={() => openCatchUp()}>Catch up <ArrowRight size={16} /></button>
          </section>
        )}
        <ArchiveToolbar
          universe={universe}
          shownCount={visibleItems.length}
          totalCount={items.length}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          searchInputRef={searchInputRef}
          filters={{ requirementFilter, setRequirementFilter, formatFilter, setFormatFilter, progressFilter, setProgressFilter }}
          viewMode={viewMode}
          onViewMode={setViewMode}
          filtersOpen={filtersOpen}
          onFiltersOpen={setFiltersOpen}
          onResetFilters={() => {
            setRequirementFilter("all");
            setFormatFilter("all");
            setProgressFilter("all");
          }}
        />

        <ArchiveList
          universe={universe}
          items={items}
          shown={visibleItems}
          filtering={filtering}
          mode={viewMode}
          viewing={viewing}
          collapsed={collapsedPhases}
          startCollapsed={startCollapsed.phases}
          onCollapse={setPhaseCollapsed}
          onResetFilters={resetArchiveView}
          itemProps={(item) => ({
            item,
            index: itemIndexById.get(item.id) ?? 0,
            viewing,
            now,
            outOfOrder: outOfOrder.has(item.id),
            saving: isTitlePending(progress.pending, item),
            watchedOn: watchedOn.get(item.id),
            watchUrl: watchCatalogue.links.get(normalizeWatchTitle(item.title)),
            onOpen: () => openTitle(item),
            onOpenPrerequisite: openArchiveItem,
            onToggle: toggle,
            onSkip: requestSkip,
            onUnskip: unskip,
          })}
        />
      </section>

      <footer><div className="brand-lockup compact"><div className="brand-mark"><span>D</span></div><div><strong>DOOM FLIX</strong><small>WATCH PROTOCOL</small></div></div><p>Personal viewing archive • Release-order spoiler protection active • Developed by Abdul Rehman Shahid</p><span><Database size={14} /> {CONTENT.length} transmissions indexed</span></footer>

      {selected && <DetailDrawer key={selected.id} item={selected} viewing={viewing} now={now} outOfOrder={outOfOrder.has(selected.id)} pending={progress.pending} onClose={closeOverlay} onOpenPrerequisite={openArchiveItem} onToggle={toggle} onWatchAll={watchAll} onSkip={requestSkip} onUnskip={unskip} watchUrl={watchCatalogue.links.get(normalizeWatchTitle(selected.title))} watchLinksLoaded={watchCatalogue.loaded} />}
      {loreOpen && (
        <LoreExperience
          open={loreRequested}
          onClose={closeOverlay}
          viewing={viewing}
          doomsdayPercent={doomsdayStats.percent}
          remainingSeconds={doomsdayStats.remainingRuntime}
          daysLeft={daysUntilDoomsday}
          nextUp={nextRequired}
          onOpenItem={openArchiveItem}
          onExit={closeLore}
        />
      )}
      {catchUpOpen && (
        <CatchUpWizard
          state={viewingState}
          now={now}
          initial={catchUp.draft}
          failure={catchUp.failure}
          onClose={closeOverlay}
          onHowItWorks={catchUpHowItWorks}
          onConfirm={confirmCatchUp}
        />
      )}
      {paletteOpen && (
        <CommandPalette
          onClose={() => setPaletteOpen(false)}
          viewing={viewing}
          now={now}
          onOpenItem={openArchiveItem}
          onSelectUniverse={selectUniverse}
          onOpenLore={() => openInUrl({ view: "lore" })}
        />
      )}
      {planOpen && !triageOpen && (
        <PlanPanel
          mission={MISSION}
          state={viewingState}
          index={viewing}
          now={now}
          today={today}
          onClose={closeOverlay}
          onOpenItem={openArchiveItem}
          onOpenTriage={canTriage ? () => setTriageOpen(true) : undefined}
          onEssentialPath={onEssentialPath}
        />
      )}
      {statsOpen && (
        <StatsPanel
          mission={MISSION}
          state={viewingState}
          index={viewing}
          now={now}
          today={dayIn(now, timeZone)}
          timeZone={timeZone}
          onClose={closeOverlay}
          onOpenWrapped={() => openInUrl({ view: "wrapped" })}
        />
      )}
      {wrappedOpen && <WrappedView mission={MISSION} state={viewingState} now={now} timeZone={timeZone} onClose={closeOverlay} />}
      {triageOpen && (
        <TriageDialog
          mission={MISSION}
          state={viewingState}
          daysLeft={daysUntilDoomsday}
          availableMinutes={budgetMinutesUntil(planBudget, today, MISSION.releaseDate)}
          onClose={() => setTriageOpen(false)}
          onSwitch={() => {
            const action = switchToEssentialAction(MISSION, viewing);
            if (action) runAction(action);
            setTriageOpen(false);
          }}
          onBackToFull={() => {
            // Every triage skip the un-skip rule allows; the rest are listed in the dialog.
            const { unskip, blocked } = backToFullPath(store.getSnapshot().state);
            const unskipped = unskip.filter((item) => runAction({ type: "unskip", contentId: item.id }, undefined, { quiet: true }).ok);
            return { unskipped, blocked };
          }}
        />
      )}
      {pendingUnwatch && <UnwatchConfirmation pending={pendingUnwatch} onCancel={() => setPendingUnwatch(null)} onConfirm={confirmUnwatch} />}
      {pendingSkip && (
        <SkipConfirmation
          item={pendingSkip}
          impact={skipImpact(viewingState, pendingSkip.id, new Date(now))}
          recap={recapOf(pendingSkip.id)}
          onCancel={() => setPendingSkip(null)}
          onConfirm={confirmSkip}
        />
      )}
      {accountOpen && (
        <AccountPanel
          username={user.username}
          databaseMode={databaseMode}
          hasRecoveryCode={hasRecoveryCode}
          request={request}
          onClose={closeOverlay}
          onRecoveryCodeChanged={() => setHasRecoveryCode(true)}
          onSignedOut={handleSignedOutByPanel}
          onCatchUp={() => openCatchUp()}
        />
      )}
      {moment && <AchievementMoment earned={moment} onClose={closeMoment} />}
      {notice && <div className="toast" role="status" aria-live="polite"><Zap size={16} /> {notice}</div>}
      <ToastStack toasts={delightToasts} onDismiss={dismissDelightToast} onOpenItem={openArchiveItem} onUndo={undoCheckpoint} />
      {nextRequired && !nextCardVisible && !selected && !loreOpen && !paletteOpen && !accountOpen && !planOpen && !statsOpen && !wrappedOpen && !moment && !filtersOpen && !triageOpen && (
        <button
          className="jump-pill"
          onClick={() => {
            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            const phoneLayout = window.matchMedia("(max-width: 580px)").matches;
            const scroll = () =>
              document.getElementById(`timeline-item-${nextRequired.id}`)?.scrollIntoView({
                behavior: reduceMotion ? "auto" : "smooth",
                block: phoneLayout ? "start" : "center",
              });
            if (!nextFolded) return scroll();
            // Its phase is folded: open it, then scroll once the titles are drawn.
            setPhaseCollapsed(phaseKey(universe, nextRequired.phase), false);
            window.requestAnimationFrame(() => window.requestAnimationFrame(scroll));
          }}
        >
          <ArrowDown size={14} /> Next: <span>{nextRequired.title}</span>
        </button>
      )}
    </main>
  );
}
