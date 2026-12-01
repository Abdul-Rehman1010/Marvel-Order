"use client";

import Image from "next/image";
import { useState, type CSSProperties } from "react";

import type { ContentItem } from "@/lib/content";
import { backdropUrl, hasArt, posterUrl } from "@/lib/media";
import { DEFAULT_TINT, POSTER_TINTS } from "@/lib/poster-tints";

/**
 * A title's poster or backdrop (package 3.1). It fills its positioned parent, like `next/image`
 * with `fill`. When the art is not bundled (`ART_PENDING` in src/lib/media.ts) or fails to load,
 * it draws a generated placeholder instead: the title on the brand gradient, tinted with the
 * title's colour. In a box too small to read the title (under 64 px wide), and behind a backdrop's
 * heading, only the gradient shows.
 */
export function PosterImage({
  item,
  variant = "poster",
  alt = "",
  sizes,
  priority = false,
}: {
  item: ContentItem;
  variant?: "poster" | "backdrop";
  alt?: string;
  sizes: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (!hasArt(item) || failed) {
    const style = { "--tint": POSTER_TINTS[item.id] ?? DEFAULT_TINT } as CSSProperties;
    return (
      <span
        className={`poster-placeholder ${variant}`}
        style={style}
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        data-placeholder={item.id}
      >
        <span className="poster-placeholder-mark">D</span>
        <span className="poster-placeholder-title">{item.title}</span>
      </span>
    );
  }
  return (
    <Image
      src={variant === "poster" ? posterUrl(item) : backdropUrl(item)}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      onError={() => setFailed(true)}
    />
  );
}
