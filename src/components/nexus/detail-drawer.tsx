import Image from "next/image";
import { ArrowRight, Check, CheckCheck, Clock3, LockKeyhole, Orbit, Play, RotateCcw, SkipForward, Star, X, Zap } from "lucide-react";

import { dateLabel, unskipBlockedText, visibleLock } from "@/components/nexus/helpers";
import { PrerequisiteChain } from "@/components/nexus/prerequisite-chain";
import { WatchSource } from "@/components/nexus/watch-source";
import { isUnitPending, type PendingKeys } from "@/lib/client/outbox";
import type { ContentItem } from "@/lib/content";
import { formatLockReason, formatRuntimeOf } from "@/lib/engine/format";
import { isSkipped, isWatchedComplete, progressKey, unskipBlockers, watchedUnitCount, type ViewingIndex } from "@/lib/engine/state";
import { backdropUrl } from "@/lib/media";
import { useDialogBehavior } from "@/lib/use-motion";

export function DetailDrawer({
  item,
  viewing,
  now,
  outOfOrder,
  pending,
  onClose,
  onOpenPrerequisite,
  onToggle,
  onWatchAll,
  onSkip,
  onUnskip,
  watchUrl,
  watchLinksLoaded,
}: {
  item: ContentItem;
  viewing: ViewingIndex;
  now: number;
  /** Watched while a prerequisite is unfinished (left behind by an old bug). Stays removable. */
  outOfOrder: boolean;
  /** Units with a change still on its way to the server (shown as saving; never disabled for it). */
  pending: PendingKeys;
  onClose: () => void;
  onOpenPrerequisite: (item: ContentItem) => void;
  onToggle: (item: ContentItem, episode: number, value: boolean) => void;
  /** Marks every remaining episode of a series watched. */
  onWatchAll: (item: ContentItem) => void;
  /** Asks to skip this title (opens the confirmation). */
  onSkip: (item: ContentItem) => void;
  onUnskip: (item: ContentItem) => void;
  watchUrl?: string;
  watchLinksLoaded: boolean;
}) {
  const watched = viewing.watched;
  const complete = isWatchedComplete(item, viewing);
  const skipped = isSkipped(item, viewing);
  const blockers = skipped ? unskipBlockers(item, viewing) : [];
  const titlePending = pending.titles.has(item.id);
  const lock = visibleLock(item, viewing, now);
  const unlocked = lock === null;
  const reason = lock ? formatLockReason(item, lock) : null;
  const prerequisite = lock?.kind === "prerequisite" ? lock.item : null;
  const dialogRef = useDialogBehavior(onClose);
  const titleId = `details-${item.id}-title`;
  const episodeUnlocked = (index: number, episode: NonNullable<typeof item.episodes>[number]) => {
    const priorDone = index === 0 || watched.has(progressKey(item.id, episode.id - 1));
    return unlocked && priorDone;
  };
  // A locked title that is not watched offers a way forward instead of a disabled "mark watched":
  // a button to its earliest unfinished prerequisite, or the release date as plain text.
  const lockAction: { kind: "go"; item: ContentItem } | { kind: "scheduled"; date: string } | null =
    complete || !lock ? null : lock.kind === "prerequisite" ? { kind: "go", item: lock.item } : lock.kind === "unreleased" ? { kind: "scheduled", date: lock.date } : null;
  const nextEpisode = item.kind === "series" && !item.dataPending
    ? (item.episodes ?? []).find((episode, index) => !watched.has(progressKey(item.id, episode.id)) && episodeUnlocked(index, episode))
    : undefined;
  // "Mark all N remaining" (2.3) is offered beside the next-episode button when more than one is left.
  const remainingEpisodes = item.kind === "series" ? (item.episodes ?? []).filter((episode) => !watched.has(progressKey(item.id, episode.id))).length : 0;
  const markAll = Boolean(nextEpisode) && remainingEpisodes >= 2;
  return (
    <div className="drawer-shell">
      <button className="drawer-backdrop" onClick={onClose} aria-label="Close details" />
      <aside ref={dialogRef} className="detail-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="drawer-hero">
          <Image src={backdropUrl(item)} alt="" fill sizes="min(560px, 100vw)" />
          <div className="drawer-hero-scrim" />
          <button className="close-button" onClick={onClose} aria-label="Close details"><X size={19} /></button>
          <div className="drawer-title">
            <div className="card-topline"><span className={`type-badge ${item.required ? "required" : "optional"}`}>{item.required ? "Required protocol" : "Optional • Safe to skip"}</span></div>
            <p className="eyebrow">{item.phase}{" // "}{dateLabel(item.releaseDate)}</p>
            <h2 id={titleId}>{item.title}</h2>
          </div>
        </div>
        <div className="drawer-content">
          {!item.required && <div className="optional-explainer"><Star size={18} /><div><strong>OPTIONAL TRANSMISSION</strong><p>This entry is available for completionists, but skipping it will not lock any required movie or series.</p></div></div>}
          {item.recommendation && <div className="developer-pick"><Star size={19} fill="currentColor" /><div><strong>DEVELOPER&apos;S RECOMMENDATION</strong><p>{item.recommendation}</p></div></div>}
          <PrerequisiteChain item={item} viewing={viewing} now={now} onOpenPrerequisite={onOpenPrerequisite} />
          {!prerequisite && !unlocked && <div className="scheduled-alert"><Clock3 size={18} /><div><strong>SCHEDULED RELEASE</strong><p>{reason}</p></div></div>}
          {outOfOrder && prerequisite && <div className="scheduled-alert"><Zap size={18} /><div><strong>WATCHED OUT OF ORDER</strong><p>You have progress here, but {prerequisite.title} is not finished. You can keep this progress or remove it.</p></div></div>}
          {skipped && (
            <div className="skip-alert">
              <SkipForward size={18} />
              <div>
                <strong>SKIPPED</strong>
                <p>It counts as cleared for unlocking later titles, but not as watched. Watching it to the end removes the skip.</p>
                {blockers.length > 0 && <p id={`drawer-unskip-blocked-${item.id}`} className="skip-alert-note">{unskipBlockedText(blockers)}</p>}
              </div>
            </div>
          )}
          <p className="drawer-summary">{item.summary}</p>
          <div className="lore-brief"><span><Orbit size={16} /> CONTINUITY BRIEF</span><p>{item.lore}</p></div>

          {item.kind === "series" && (
            <section className="episode-section">
              <div className="section-heading"><div><p className="eyebrow">EPISODE MATRIX</p><h3>Season progress</h3></div><span>{watchedUnitCount(item, viewing)}/{item.episodes?.length ?? 0}</span></div>
              <div className="episode-list">
                {(item.episodes ?? []).map((episode, index) => {
                  const checked = watched.has(progressKey(item.id, episode.id));
                  const rowUnlocked = episodeUnlocked(index, episode);
                  return (
                    <button key={episode.id} className={`episode-row ${checked ? "checked" : ""}`} data-saving={isUnitPending(pending, item.id, episode.id) || undefined} disabled={!checked && (!rowUnlocked || Boolean(item.dataPending))} onClick={() => onToggle(item, episode.id, !checked)}>
                      <span className="episode-check">{checked ? <Check size={15} /> : rowUnlocked && !item.dataPending ? <Play size={13} /> : <LockKeyhole size={13} />}</span>
                      <span className="episode-number">E{String(episode.id).padStart(2, "0")}</span>
                      <span className="episode-name">{item.dataPending ? `Episode ${episode.id} — metadata pending` : episode.title}</span>
                      <span className="episode-runtime">{formatRuntimeOf(episode.runtimeSec)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
        <div className={`drawer-command-bar ${!lockAction && item.kind === "series" && !nextEpisode ? "single" : ""}`}>
          <WatchSource item={item} url={watchUrl} loaded={watchLinksLoaded} unlocked={unlocked} placement="drawer" />
          {lockAction?.kind === "go" && (
            <button className="primary-action drawer-action drawer-go" title={`Go to ${lockAction.item.title}`} onClick={() => onOpenPrerequisite(lockAction.item)}>
              <span>Go to {lockAction.item.title}</span><ArrowRight size={17} />
            </button>
          )}
          {lockAction?.kind === "scheduled" && <p className="drawer-release-note"><Clock3 size={15} /> Releases {dateLabel(lockAction.date)}</p>}
          {!lockAction && item.kind !== "series" && (
            <button className="primary-action drawer-action" data-saving={isUnitPending(pending, item.id, -1) || undefined} onClick={() => onToggle(item, -1, !complete)}>
              {complete ? "Remove watched status" : "Mark as watched"}{complete ? <X size={17} /> : <Check size={17} />}
            </button>
          )}
          {item.kind === "series" && nextEpisode && (
            <button className="primary-action drawer-action" data-saving={isUnitPending(pending, item.id, nextEpisode.id) || undefined} onClick={() => onToggle(item, nextEpisode.id, true)}>
              Mark E{String(nextEpisode.id).padStart(2, "0")} watched <Check size={17} />
            </button>
          )}
          {/* Secondary: every remaining episode at once (2.3), and skip / un-skip (2.2). None applies once the title is fully watched. */}
          {!complete && (
            <div className={`drawer-secondary-row ${markAll ? "" : "single"}`}>
              {markAll && (
                <button
                  className="drawer-secondary-action mark-all"
                  data-saving={titlePending || undefined}
                  aria-label={`Mark all ${remainingEpisodes} remaining episodes watched`}
                  onClick={() => onWatchAll(item)}
                >
                  <CheckCheck size={15} /> Mark all {remainingEpisodes} remaining
                </button>
              )}
              {skipped ? (
                <button
                  className="drawer-secondary-action"
                  data-saving={titlePending || undefined}
                  disabled={blockers.length > 0}
                  aria-describedby={blockers.length ? `drawer-unskip-blocked-${item.id}` : undefined}
                  onClick={() => onUnskip(item)}
                >
                  <RotateCcw size={15} /> Un-skip
                </button>
              ) : (
                <button className="drawer-secondary-action" data-saving={titlePending || undefined} onClick={() => onSkip(item)}>
                  <SkipForward size={15} /> Skip this title
                </button>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
