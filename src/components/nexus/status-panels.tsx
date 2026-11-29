import Image from "next/image";
import { Check, ChevronRight, Clock3, Film, Layers3, Radio, SkipForward, Star, Tv } from "lucide-react";

import { PacePlanner } from "@/components/nexus/pace-planner";
import { ProgressReactor } from "@/components/nexus/progress-reactor";
import type { ContentItem, Universe } from "@/lib/content";
import { formatDuration, formatLockReason } from "@/lib/engine/format";
import type { Stats } from "@/lib/engine/stats";
import type { visibleLock } from "@/components/nexus/helpers";
import { posterUrl } from "@/lib/media";

/** "29 movies + 4 specials + 120 episodes", leaving out any part whose count is zero. */
export function checkpointBreakdown(stats: { movies: number; specials: number; totalEpisodes: number }) {
  return [
    [stats.movies, "movies"],
    [stats.specials, "specials"],
    [stats.totalEpisodes, "episodes"],
  ]
    .filter(([count]) => count !== 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(" + ");
}

/**
 * Watched and remaining units, plus a "Skipped" row when any units are skipped. The three add up to
 * the checkpoint total in the line above: skipped units are neither watched nor still to do.
 */
export function CheckpointCounts({ watched, remaining, skipped }: { watched: number; remaining: number; skipped: number }) {
  return (
    <dl className="checkpoint-counts" aria-label={`${watched} items watched, ${remaining} items remaining${skipped ? `, ${skipped} skipped` : ""}`}>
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

/** The global "Doomsday readiness" row: the progress ring, and the watch time still left. */
export function GlobalStatusRow({ doomsdayStats, doomsdayComplete, daysUntilDoomsday }: { doomsdayStats: Stats; doomsdayComplete: boolean; daysUntilDoomsday: number }) {
  return (
    <section className="progress-overview global-status-row">
      <div className="status-primary doomsday-progress glass-panel">
        <ProgressReactor value={doomsdayStats.percent} tone="global" />
        <div className="status-copy"><div className="status-label"><p className="eyebrow">UNIVERSAL DOOMSDAY READINESS</p><span>GLOBAL</span></div><h2>{doomsdayComplete ? "Doomsday protocol complete" : "Mission in progress"}</h2><p>{checkpointBreakdown(doomsdayStats)} · required checkpoints</p><CheckpointCounts watched={doomsdayStats.watchedUnits} remaining={doomsdayStats.remainingUnits} skipped={doomsdayStats.skippedUnits} /></div>
      </div>
      <div className="metric-card runtime-card doomsday-runtime glass-panel"><Clock3 size={22} /><div><span className="scope-pill">GLOBAL</span><small>DOOMSDAY WATCH TIME LEFT</small><strong>{formatDuration(doomsdayStats.remainingRuntime)}</strong><em>MCU + X-MEN REQUIRED ONLY{doomsdayStats.pendingRuntime ? " · PLUS UNRELEASED RUNTIME" : ""}</em>
        <PacePlanner remainingSeconds={doomsdayStats.remainingRuntime} daysLeft={daysUntilDoomsday} complete={doomsdayComplete} />
      </div></div>
    </section>
  );
}

/** The active tab's row: its completion ring, the counter grid and the time left in it. */
export function LocalStatusRow({ trackStats, universe }: { trackStats: Stats; universe: Universe }) {
  return (
    <section className="status-deck metric-deck local-status-row">
      <div className="status-primary track-status glass-panel">
        <ProgressReactor value={trackStats.percent} tone="local" />
        <div className="status-copy"><p className="eyebrow">CURRENT TAB ARCHIVE</p><h2>{universe === "mcu" ? "MCU completion" : universe === "xmen" ? "X-Men completion" : "Street Saga completion"}</h2><p>{checkpointBreakdown(trackStats)} • optional included</p><CheckpointCounts watched={trackStats.watchedUnits} remaining={trackStats.remainingUnits} skipped={trackStats.skippedUnits} /></div>
      </div>
      <div className="counter-grid glass-panel">
        <div className="counter-cell"><Film size={18} /><div><small>MOVIES</small><strong>{trackStats.watchedMovies}<span> / {trackStats.movies}</span></strong></div></div>
        <div className="counter-cell"><Tv size={18} /><div><small>SEASONS</small><strong>{trackStats.watchedSeries}<span> / {trackStats.series}</span></strong></div></div>
        <div className="counter-cell"><Star size={18} /><div><small>SPECIALS</small><strong>{trackStats.watchedSpecials}<span> / {trackStats.specials}</span></strong></div></div>
        <div className="counter-cell"><Layers3 size={18} /><div><small>EPISODES LEFT</small><strong>{trackStats.remainingEpisodes}</strong></div></div>
      </div>
      <div className={`metric-card runtime-card local-runtime ${universe} glass-panel`}><Clock3 size={19} /><div><small>{universe === "mcu" ? "MCU TIME LEFT" : universe === "xmen" ? "X-MEN TIME LEFT" : "STREET SAGA TIME LEFT"}</small><strong>{formatDuration(trackStats.remainingRuntime)}</strong><em>LOCAL ARCHIVE • OPTIONAL INCLUDED{trackStats.pendingRuntime ? " • PLUS UNRELEASED RUNTIME" : ""}</em></div></div>
    </section>
  );
}

/** The "next required checkpoint" panel. */
export function NextOperationPanel({
  nextRequired,
  nextRequiredLock,
  universe,
  doomsdayComplete,
  onOpen,
}: {
  nextRequired: ContentItem | undefined;
  nextRequiredLock: ReturnType<typeof visibleLock>;
  universe: Universe;
  doomsdayComplete: boolean;
  onOpen: (item: ContentItem) => void;
}) {
  return (
    <section className="next-operation glass-panel">
      {nextRequired ? (
        <button className="operation-art" onClick={() => onOpen(nextRequired)} aria-label={`Open ${nextRequired.title}`}>
          <Image src={posterUrl(nextRequired)} alt={`${nextRequired.title} poster`} fill sizes="64px" />
        </button>
      ) : <div className="operation-signal"><span /><Radio size={17} /></div>}
      <div className="operation-copy"><p className="eyebrow">NEXT REQUIRED CHECKPOINT</p><h3>{nextRequired?.title ?? "Current archive complete"}</h3><p>{nextRequired ? (nextRequiredLock ? formatLockReason(nextRequired, nextRequiredLock) : "Cleared for viewing. Continue when ready.") : doomsdayComplete ? "You are ready for Avengers: Doomsday." : `${universe === "mcu" ? "MCU" : universe === "xmen" ? "X-Men" : "Street-Level"} archive complete. Continue the other required archive to finish Doomsday readiness.`}</p></div>
      {nextRequired && <button onClick={() => onOpen(nextRequired)}>OPEN FILE <ChevronRight size={15} /></button>}
    </section>
  );
}
