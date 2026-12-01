import type { ContentItem } from "./content";

/**
 * Titles whose poster and backdrop are not bundled yet (package 3.1). They are drawn as a
 * generated placeholder (`PosterImage`) instead of requesting a file that does not exist. The
 * catalogue test allows exactly these ids to ship without art; remove an id once its art is added.
 */
export const ART_PENDING: ReadonlySet<string> = new Set(["avengers-doomsday"]);

export function hasArt(item: Pick<ContentItem, "id">) {
  return !ART_PENDING.has(item.id);
}

export function posterUrl(item: ContentItem) {
  return `/posters/${item.id}.webp`;
}

export function backdropUrl(item: ContentItem) {
  return `/backdrops/${item.id}.webp`;
}
