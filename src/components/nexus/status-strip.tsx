"use client";

import { Check, ChevronDown, Clock3, Film, Gauge, Layers3, SkipForward, Star, Tv } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { formatMinutes, PacePlanner } from "@/components/nexus/pace-planner";
import { ProgressReactor } from "@/components/nexus/progress-reactor";
import { UNIVERSE_LABEL } from "@/components/nexus/up-next-hero";
import type { Universe } from "@/lib/content";
import { formatDuration } from "@/lib/engine/format";
import type { Stats } from "@/lib/engine/stats";

/**
 * Watched and remaining units, plus a "Skipped" row when any units are skipped. Skipped units are
 * part of "Remaining" (a skip only unlocks later titles, 2026-12-01): the row says how many of them.
 */
export function CheckpointCounts({ watched, remaining, skipped }: { watched: number; remaining: number; skipped: number }) {
  return (
    <dl className="checkpoint-counts" aria-label={`${watched} items watched, ${remaining} items remaining${skipped ? `, ${skipped} of them skipped` : ""}`}>
      <div className="watched-count">
        <dt><Check size={13} /> <span>Watched</span></dt>
        <dd>{watched}</dd>
      </div>
      <div className="remaining-count">
        <dt><Clock3 size={13} /> <span>Remaining</span></dt>
        <dd>{remaining}</dd>
      </div>
      {skipped > 0 && (
        <div className="skipped-count">
          <dt><SkipForward size={13} /> <span>Skipped</span></dt>
          <dd>{skipped}</dd>
        </div>
      )}
    </dl>
  );
}

/**
 * The status strip (package 2.6), one row under the billboard: Doomsday readiness, the required
 * time left with a pace chip, the active tab's completion, and a "Details" disclosure with the
 * tab's counters and time left. It replaces the two status rows. On phones it becomes two tiles
 * with the tab bar and the disclosure under them.
 *
 * The pace chip opens the existing pace planner in a small panel; package 3.3 replaces it with
 * the Plan view.
 */
export function StatusStrip({
  doomsdayStats,
  doomsdayComplete,
  daysUntilDoomsday,
  trackStats,
  universe,
  essentialRemainingSeconds = null,
  onOpenTriage,
}: {
  doomsdayStats: Stats;
  doomsdayComplete: boolean;
  daysUntilDoomsday: number;
  trackStats: Stats;
  universe: Universe;
  /** On the Essential path (3.2): the essential titles' time still to watch; `null` when not on it. */
  essentialRemainingSeconds?: number | null;
  /** Opens the Essential-path dialog (from the pace panel). */
  onOpenTriage?: () => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [paceOpen, setPaceOpen] = useState(false);
  const detailsId = useId();
  const paceId = useId();
  const paceRef = useRef<HTMLDivElement>(null);
  const label = UNIVERSE_LABEL[universe];

  // The pace panel closes on Escape and on a press outside it.
  useEffect(() => {
    if (!paceOpen) return undefined;
    function onPointerDown(event: PointerEvent) {
      if (!paceRef.current?.contains(event.target as Node)) setPaceOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setPaceOpen(false);
      paceRef.current?.querySelector<HTMLButtonElement>(".pace-chip")?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [paceOpen]);

  // No pace once readiness is complete or the countdown has reached zero (3.1): the chip and its panel go.
  const perDay = !doomsdayComplete && daysUntilDoomsday > 0 ? doomsdayStats.remainingRuntime / 60 / daysUntilDoomsday : null;

  return (
    <section className="status-strip" aria-label="Progress">
      <div className="strip-tile strip-readiness doomsday-progress">
        <ProgressReactor value={doomsdayStats.percent} tone="global" />
        <div className="strip-copy">
          <small>{doomsdayComplete ? "DOOMSDAY READY" : "DOOMSDAY READINESS"}</small>
          <CheckpointCounts watched={doomsdayStats.watchedUnits} remaining={doomsdayStats.remainingUnits} skipped={doomsdayStats.skippedUnits} />
        </div>
      </div>

      <div className="strip-tile strip-time" ref={paceRef}>
        <Clock3 size={18} aria-hidden="true" />
        <div className="strip-copy">
          <small>REQUIRED TIME LEFT</small>
          <strong>{formatDuration(doomsdayStats.remainingRuntime)}</strong>
          {essentialRemainingSeconds !== null && <em className="strip-essential">Essential path · {formatDuration(essentialRemainingSeconds)}</em>}
        </div>
        {perDay !== null && (
          <button type="button" className="pace-chip" aria-expanded={paceOpen} aria-controls={paceId} onClick={() => setPaceOpen((open) => !open)}>
            <Gauge size={14} aria-hidden="true" /> ≈ {formatMinutes(perDay)}/day
          </button>
        )}
        {paceOpen && perDay !== null && (
          <div id={paceId} className="pace-popover" role="group" aria-label="Viewing pace">
            <PacePlanner
              remainingSeconds={doomsdayStats.remainingRuntime}
              daysLeft={daysUntilDoomsday}
              complete={doomsdayComplete}
              onEssentialPath={essentialRemainingSeconds !== null}
              onOpenTriage={onOpenTriage ? () => {
                setPaceOpen(false);
                onOpenTriage();
              } : undefined}
            />
          </div>
        )}
      </div>

      <div className="strip-tile strip-tab">
        <div className="strip-tab-head">
          <small>{label} COMPLETION</small>
          <strong>{trackStats.percent}%</strong>
        </div>
        <div className="strip-bar" role="progressbar" aria-label={`${label} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={trackStats.percent}>
          <span style={{ width: `${trackStats.percent}%` }} />
        </div>
        <p className="strip-tab-note">{trackStats.watchedUnits} of {trackStats.watchedUnits + trackStats.remainingUnits} watched · optional included</p>
      </div>

      <button type="button" className="strip-details-toggle" aria-expanded={detailsOpen} aria-controls={detailsId} onClick={() => setDetailsOpen((open) => !open)}>
        Details <ChevronDown size={15} aria-hidden="true" />
      </button>

      {detailsOpen && (
        <div id={detailsId} className="strip-details">
          <div className="counter-grid">
            <div className="counter-cell"><Film size={18} /><div><small>MOVIES</small><strong>{trackStats.watchedMovies}<span> / {trackStats.movies}</span></strong></div></div>
            <div className="counter-cell"><Tv size={18} /><div><small>SEASONS</small><strong>{trackStats.watchedSeries}<span> / {trackStats.series}</span></strong></div></div>
            <div className="counter-cell"><Star size={18} /><div><small>SPECIALS</small><strong>{trackStats.watchedSpecials}<span> / {trackStats.specials}</span></strong></div></div>
            <div className="counter-cell"><Layers3 size={18} /><div><small>EPISODES LEFT</small><strong>{trackStats.remainingEpisodes}</strong></div></div>
          </div>
          <div className="strip-local-time">
            <Clock3 size={18} aria-hidden="true" />
            <div>
              <small>{label.toUpperCase()} TIME LEFT</small>
              <strong>{formatDuration(trackStats.remainingRuntime)}</strong>
              <em>Optional titles included{trackStats.pendingRuntime ? " · plus unreleased runtime" : ""}</em>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
