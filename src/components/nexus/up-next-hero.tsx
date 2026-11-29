"use client";

import Image from "next/image";
import { ArrowRight, CalendarClock, ChevronRight, ExternalLink, Info, LockKeyhole, Play } from "lucide-react";
import type { ReactNode } from "react";

import { dateLabel, nextEpisodeOf, visibleLock } from "@/components/nexus/helpers";
import type { ContentItem, Universe } from "@/lib/content";
import { formatRuntimeOf } from "@/lib/engine/format";
import { watchedUnitCount, type ViewingIndex } from "@/lib/engine/state";
import { backdropUrl, posterUrl } from "@/lib/media";

export const UNIVERSE_LABEL: Record<Universe, string> = { mcu: "MCU", xmen: "X-Men", street: "Street-Level" };

type Chip =
  | { kind: "next"; universe: Universe; item: ContentItem; locked: boolean }
  | { kind: "progress"; item: ContentItem; watched: number; total: number };

/**
 * The "Up next" billboard (package 2.6): the active tab's next required title over its backdrop,
 * with the action that moves it on. It replaces the old hero, the "next required checkpoint" panel
 * and the multiverse shelf (whose chips sit under the buttons).
 *
 * The primary action marks the title, or the next episode of a series, straight from here. If
 * the title is locked by a prerequisite (usually one in another universe), it goes to that title
 * instead; if it is not released yet, it says when it will be.
 */
export function UpNextHero({
  universe,
  items,
  next,
  viewing,
  now,
  doomsdayComplete,
  nextByUniverse,
  inProgressSeries,
  watchUrl,
  saving,
  clock,
  onMark,
  onOpen,
  onOpenItem,
}: {
  universe: Universe;
  /** The active tab's titles, in watch order. */
  items: ContentItem[];
  /** The active tab's next required title; undefined when the tab's required titles are all done. */
  next: ContentItem | undefined;
  viewing: ViewingIndex;
  now: number;
  doomsdayComplete: boolean;
  nextByUniverse: Partial<Record<Universe, ContentItem>>;
  inProgressSeries: ContentItem[];
  watchUrl: string | undefined;
  /** The next title has a change waiting to be saved. */
  saving: boolean;
  /** The countdown (it ticks every second, so it renders itself). */
  clock: ReactNode;
  onMark: (item: ContentItem, episode: number) => void;
  /** Opens the title's drawer. */
  onOpen: (item: ContentItem) => void;
  /** Opens a title on its own tab (chips and "Go to"). */
  onOpenItem: (item: ContentItem) => void;
}) {
  const label = UNIVERSE_LABEL[universe];
  const required = items.filter((item) => item.required);
  const position = next ? required.indexOf(next) + 1 : required.length;
  const lock = next ? visibleLock(next, viewing, now) : null;
  const episode = next && !lock && next.kind === "series" ? nextEpisodeOf(next, viewing) : undefined;
  const backdropItem = next ?? items.at(-1)!;

  const chips: Chip[] = [
    ...(["mcu", "xmen", "street"] as const)
      .filter((other) => other !== universe && nextByUniverse[other])
      .map((other) => {
        const item = nextByUniverse[other]!;
        return { kind: "next" as const, universe: other, item, locked: visibleLock(item, viewing, now) !== null };
      }),
    ...inProgressSeries
      // Not the billboard title itself, nor a title already chipped as another universe's next.
      .filter((item) => item.id !== next?.id && !Object.values(nextByUniverse).some((other) => other?.id === item.id))
      .map((item) => ({ kind: "progress" as const, item, watched: watchedUnitCount(item, viewing), total: item.episodes?.length ?? 0 })),
  ];

  return (
    <section className="up-next" aria-labelledby="up-next-title">
      <div className="up-next-backdrop" aria-hidden="true">
        <Image src={backdropUrl(backdropItem)} alt="" fill priority sizes="100vw" />
        <div />
      </div>
      <div className="up-next-inner">
        <div className="up-next-copy">
          {next ? (
            <>
              <p className="eyebrow"><span className="pulse-dot" /> UP NEXT · {label} · {position} of {required.length}</p>
              <h2 id="up-next-title">{next.title}</h2>
              <p className="up-next-meta">
                <span>{dateLabel(next.releaseDate)}</span><i />
                <span>{episode ? `E${String(episode.id).padStart(2, "0")} of ${next.episodes?.length ?? 0} · ${episode.title}` : next.kind === "series" ? `${next.episodes?.length ?? 0} episodes` : formatRuntimeOf(next.runtimeSec)}</span><i />
                <span>{next.phase}</span>
              </p>
              <p className="up-next-summary">{next.summary}</p>
              <div className="up-next-actions">
                {lock?.kind === "prerequisite" ? (
                  <button type="button" className="primary-action up-next-primary" onClick={() => onOpenItem(lock.item)}>
                    <LockKeyhole size={16} /> Go to {lock.item.title} <ArrowRight size={16} />
                  </button>
                ) : lock?.kind === "unreleased" ? (
                  <span className="up-next-primary up-next-waiting"><CalendarClock size={16} /> Releases {dateLabel(lock.date)}</span>
                ) : episode ? (
                  <button type="button" className="primary-action up-next-primary" data-saving={saving || undefined} onClick={() => onMark(next, episode.id)}>
                    <Play size={16} /> Mark E{String(episode.id).padStart(2, "0")} watched
                  </button>
                ) : (
                  <button type="button" className="primary-action up-next-primary" data-saving={saving || undefined} onClick={() => onMark(next, -1)} aria-label={`Mark ${next.title} watched`}>
                    <Play size={16} /> Mark watched
                  </button>
                )}
                <button type="button" className="secondary-action up-next-details" onClick={() => onOpen(next)} aria-label={`Details: ${next.title}`}>
                  <Info size={16} /> Details
                </button>
                {watchUrl && !lock && (
                  <a className="secondary-action up-next-watch" href={watchUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${next.title} on an approved provider`}>
                    Watch <ExternalLink size={15} />
                  </a>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="eyebrow"><span className="pulse-dot" /> {label} · ALL {required.length} REQUIRED WATCHED</p>
              <h2 id="up-next-title">{doomsdayComplete ? "Ready for Avengers: Doomsday" : `${label} archive complete`}</h2>
              <p className="up-next-summary">
                {doomsdayComplete
                  ? "Every required title is watched. The timeline is yours."
                  : "Every required title here is watched. Continue in another archive to finish Doomsday readiness."}
              </p>
            </>
          )}
          {chips.length > 0 && (
            <ul className="up-next-chips" aria-label="Across the multiverse">
              {chips.map((chip) => (
                <li key={`${chip.kind}-${chip.item.id}`}>
                  <button type="button" onClick={() => onOpenItem(chip.item)}>
                    <span className="up-next-chip-poster">
                      <Image src={posterUrl(chip.item)} alt="" fill sizes="28px" />
                      {chip.kind === "next" && chip.locked && <span className="up-next-chip-lock" aria-hidden="true"><LockKeyhole size={11} /></span>}
                    </span>
                    <span className="up-next-chip-copy">
                      <small>{chip.kind === "next" ? `${UNIVERSE_LABEL[chip.universe]} · next` : `${chip.watched}/${chip.total} episodes`}</small>
                      <strong>{chip.item.title}</strong>
                    </span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="up-next-clock">{clock}</div>
      </div>
    </section>
  );
}
