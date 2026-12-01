"use client";

import { CONTENT, type ContentItem } from "@/lib/content";
import { hasArt } from "@/lib/media";
import { PosterImage } from "@/components/nexus/poster-image";

const COLUMN_COUNT = 4;
// Only titles with bundled art: a generated placeholder would look out of place on the wall.
const WALL_ITEMS = CONTENT.filter(hasArt).filter((_, index) => index % 4 === 1).slice(0, 24);

/** A purely decorative, slowly drifting poster wall behind the sign-in screen's intro column. No per-user data; same set for every visitor. */
export function AuthPosterWall() {
  const columns: ContentItem[][] = Array.from({ length: COLUMN_COUNT }, () => []);
  WALL_ITEMS.forEach((item, index) => columns[index % COLUMN_COUNT].push(item));

  return (
    <div className="auth-wall" aria-hidden="true">
      {columns.map((column, columnIndex) => (
        <div key={columnIndex} className={`auth-wall-col ${columnIndex % 2 === 0 ? "drift-up" : "drift-down"}`}>
          {[...column, ...column].map((item, itemIndex) => (
            <div key={`${item.id}-${itemIndex}`} className="auth-wall-poster">
              <PosterImage item={item} sizes="200px" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
