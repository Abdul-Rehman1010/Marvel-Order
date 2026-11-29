import Image from "next/image";
import { Check, ChevronRight, LockKeyhole, Play, RotateCcw, SkipForward, Star } from "lucide-react";

import { CardMenu } from "@/components/nexus/card-menu";
import { dateLabel, unskipBlockedText, visibleLock } from "@/components/nexus/helpers";
import { WatchSource } from "@/components/nexus/watch-source";
import type { ContentItem } from "@/lib/content";
import { formatLockReason, formatRuntimeOf } from "@/lib/engine/format";
import { isSkipped, isWatchedComplete, progressKey, unskipBlockers, watchedUnitCount, type ViewingIndex } from "@/lib/engine/state";
import { posterUrl } from "@/lib/media";
import { DEFAULT_TINT, POSTER_TINTS } from "@/lib/poster-tints";
import { usePointerTilt } from "@/lib/use-motion";

/** The first unwatched episode of a series, when the one before it is watched (episodes go in order). */
function nextEpisodeOf(item: ContentItem, viewing: ViewingIndex) {
  return (item.episodes ?? []).find(
    (episode, position) =>
      !viewing.watched.has(progressKey(item.id, episode.id)) && (position === 0 || viewing.watched.has(progressKey(item.id, episode.id - 1))),
  );
}

export function TimelineCard({
  item,
  index,
  viewing,
  now,
  outOfOrder,
  saving,
  onOpen,
  onOpenPrerequisite,
  onToggle,
  onSkip,
  onUnskip,
  watchUrl,
  watchLinksLoaded,
}: {
  item: ContentItem;
  /** Position in the universe list (the sequence number on the poster). */
  index: number;
  viewing: ViewingIndex;
  now: number;
  /** Watched while a prerequisite is unfinished (left behind by an old bug). Stays removable. */
  outOfOrder: boolean;
  /** A change to this title is still on its way to the server. */
  saving: boolean;
  onOpen: () => void;
  onOpenPrerequisite: (item: ContentItem) => void;
  onToggle: (item: ContentItem, episode: number, value: boolean) => void;
  /** Asks to skip this title (opens the confirmation). */
  onSkip: (item: ContentItem) => void;
  onUnskip: (item: ContentItem) => void;
  watchUrl?: string;
  watchLinksLoaded: boolean;
}) {
  const complete = isWatchedComplete(item, viewing);
  const skipped = isSkipped(item, viewing);
  const lock = visibleLock(item, viewing, now);
  const unlocked = lock === null;
  const reason = lock ? formatLockReason(item, lock) : null;
  const prerequisite = lock?.kind === "prerequisite" ? lock.item : null;
  const episodeWatched = item.kind === "series" ? watchedUnitCount(item, viewing) : 0;
  const episodeTotal = item.episodes?.length ?? 0;
  // The episode a series card can mark straight away (package 2.3): the first unwatched one.
  const nextEpisode = item.kind === "series" && !item.dataPending && unlocked && !complete && !skipped
    ? nextEpisodeOf(item, viewing)
    : undefined;
  // Un-skipping never clears anything, so it waits until no watched later title relies on the skip.
  const blockers = skipped ? unskipBlockers(item, viewing) : [];
  const blockedNoteId = `unskip-blocked-${item.id}`;
  const tiltRef = usePointerTilt<HTMLButtonElement>(5);

  return (
    <article
      id={`timeline-item-${item.id}`}
      className={`timeline-card ${item.universe} ${complete ? "is-complete" : ""} ${skipped ? "is-skipped" : ""} ${!unlocked ? "is-locked" : ""} ${!item.required ? "is-optional" : ""}`}
      style={{ "--tint": POSTER_TINTS[item.id] ?? DEFAULT_TINT } as React.CSSProperties}
    >
      <button ref={tiltRef} className="card-visual" onClick={onOpen} aria-label={`Open ${item.title} details`}>
        <Image src={posterUrl(item)} alt={`${item.title} poster`} fill sizes="(max-width: 640px) 84px, 112px" />
        <div className="card-scrim" />
        <div className="card-sheen" aria-hidden="true" />
        <span className="sequence-number">{String(index + 1).padStart(2, "0")}</span>
        {!unlocked && !skipped && <span className="poster-lock" aria-hidden="true"><LockKeyhole size={18} /></span>}
        {complete && <div className="complete-stamp" aria-hidden="true"><Check size={17} strokeWidth={3} /></div>}
      </button>
      <div className="card-copy">
        <div className="card-topline">
          <span className={`type-badge ${item.required ? "required" : "optional"}`}>{item.required ? "Required" : "Optional · Safe to skip"}</span>
          {skipped && <span className="skip-chip"><SkipForward size={12} /> Skipped</span>}
          {item.recommendation && <span className="goated-badge"><Star size={12} fill="currentColor" /> DEV PICK</span>}
          {!complete && !skipped && (
            <CardMenu
              label={`More actions for ${item.title}`}
              items={[{ key: "skip", label: "Skip this title", icon: <SkipForward size={15} />, onSelect: () => onSkip(item) }]}
            />
          )}
        </div>
        <div className="card-meta"><span>{dateLabel(item.releaseDate)}</span><i /><span>{item.kind === "series" ? `${item.episodes?.length ?? 0} episodes` : formatRuntimeOf(item.runtimeSec)}</span></div>
        <h3>{item.title}</h3>
        <p className="card-phase">{item.phase}</p>
        <p className="card-summary">{item.summary}</p>
        {!unlocked && (
          <div className="card-availability locked" aria-label={outOfOrder ? `Watched out of order: ${reason}` : `Locked: ${reason}`}>
            <span><LockKeyhole size={14} />{outOfOrder ? "Watched out of order" : "Locked"}</span>
            {prerequisite && <button title={`Open ${prerequisite.title}`} onClick={() => onOpenPrerequisite(prerequisite)}><span>Open {prerequisite.title}</span><ChevronRight size={14} /></button>}
          </div>
        )}
        {!item.required && <p className="optional-note">Optional entry · excluded from Doomsday readiness</p>}
        <WatchSource item={item} url={watchUrl} loaded={watchLinksLoaded} unlocked={unlocked} placement="card" />
        {/* Never disabled while saving: the change is already on screen and syncs in the background. */}
        {skipped ? (
          <>
            <div className="card-skip-actions">
              {/* Normal marking: the skip ends by itself once the title is fully watched. A series opens its episodes. */}
              <button
                className="card-action"
                data-saving={saving || undefined}
                disabled={item.kind !== "series" && !unlocked}
                onClick={item.kind === "series" ? onOpen : () => onToggle(item, -1, true)}
              >
                <span>{item.kind === "series" ? `Watch anyway · ${episodeWatched}/${item.episodes?.length ?? 0}` : "Watch anyway"}</span>
                {item.kind !== "series" && !unlocked ? <LockKeyhole size={15} /> : <Play size={15} />}
              </button>
              <button
                className="card-action card-unskip"
                data-saving={saving || undefined}
                disabled={blockers.length > 0}
                aria-describedby={blockers.length ? blockedNoteId : undefined}
                onClick={() => onUnskip(item)}
              >
                <span>Un-skip</span><RotateCcw size={14} />
              </button>
            </div>
            {blockers.length > 0 && <p id={blockedNoteId} className="card-skip-note">{unskipBlockedText(blockers)}</p>}
          </>
        ) : nextEpisode ? (
          <div className="card-series-actions">
            <button className="card-action" data-saving={saving || undefined} onClick={() => onToggle(item, nextEpisode.id, true)}>
              <span>Mark E{String(nextEpisode.id).padStart(2, "0")} watched</span><Play size={15} />
            </button>
            <button className="card-action card-open" onClick={onOpen} aria-label={`Open ${item.title}: ${episodeWatched} of ${episodeTotal} episodes watched`}>
              <span>{episodeWatched}/{episodeTotal}</span><ChevronRight size={16} />
            </button>
          </div>
        ) : item.kind === "series" ? (
          <button className="card-action" data-saving={saving || undefined} onClick={onOpen}>
            <span>{complete ? "Season complete" : `${episodeWatched}/${episodeTotal} episodes`}</span><ChevronRight size={16} />
          </button>
        ) : (
          <button className="card-action" data-saving={saving || undefined} disabled={!complete && !unlocked} onClick={() => onToggle(item, -1, !complete)}>
            <span>{complete ? "Watched" : unlocked ? "Mark watched" : "Complete prerequisite"}</span>{complete ? <Check size={16} /> : unlocked ? <Play size={15} /> : <LockKeyhole size={15} />}
          </button>
        )}
      </div>
    </article>
  );
}
