import type { ContentItem } from "@/lib/content";
import { lockReason, progressKey, type ViewingIndex } from "@/lib/engine/state";

/**
 * The lock the cards and drawer show: an unfinished prerequisite or a release date still ahead.
 * A series whose episode list is not published yet ("pending") is not drawn as locked; its
 * episode rows are disabled instead, as before.
 */
export function visibleLock(item: ContentItem, index: ViewingIndex, now: number) {
  const lock = lockReason(item, index, now);
  return lock && lock.kind !== "pending" ? lock : null;
}

export function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

/** Why Un-skip is disabled: watched later titles rely on the skip, and un-skipping never clears anything. */
export function unskipBlockedText(blockers: readonly ContentItem[]) {
  const first = blockers[0]?.title ?? "a later title";
  const watched = blockers.length > 1 ? `${first} and ${blockers.length - 1} more titles that need it` : `${first}, which needs it`;
  return `Can't un-skip: you watched ${watched}. Mark it watched instead.`;
}

/** The episode a series can mark straight away: the first unwatched one whose previous episode is watched. */
export function nextEpisodeOf(item: ContentItem, viewing: ViewingIndex) {
  return (item.episodes ?? []).find(
    (episode, position) =>
      !viewing.watched.has(progressKey(item.id, episode.id)) && (position === 0 || viewing.watched.has(progressKey(item.id, episode.id - 1))),
  );
}
