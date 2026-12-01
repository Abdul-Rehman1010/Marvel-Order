import {
  CalendarClock,
  Check,
  ChevronRight,
  Circle,
  CircleDashed,
  EyeOff,
  LockKeyhole,
  Play,
  RotateCcw,
  SkipForward,
  Star,
} from "lucide-react";

import { CardMenu, type CardMenuItem } from "@/components/nexus/card-menu";
import {
  cardStateOf,
  episodeProgress,
  removableUnit,
  stateLabel,
  type CardState,
  type WatchedOn,
} from "@/components/nexus/card-state";
import { dateLabel, unskipBlockedText } from "@/components/nexus/helpers";
import type { ContentItem } from "@/lib/content";
import { formatRuntimeOf } from "@/lib/engine/format";
import type { ViewingIndex } from "@/lib/engine/state";
import { PosterImage } from "@/components/nexus/poster-image";
import { isEssential } from "@/lib/catalogue/tiers";
import { isMissionFinale } from "@/lib/missions";
import { DEFAULT_TINT, POSTER_TINTS } from "@/lib/poster-tints";
import { useHydrated } from "@/lib/use-hydrated";
import { usePointerTilt } from "@/lib/use-motion";

/** What every view mode needs to draw one title (package 2.7). */
export type ArchiveItemProps = {
  item: ContentItem;
  /** Position in the universe list (the number in the meta line). */
  index: number;
  viewing: ViewingIndex;
  now: number;
  /** Watched while a prerequisite is unfinished (left behind by an old bug). Stays removable. */
  outOfOrder: boolean;
  /** A change to this title is still on its way to the server. */
  saving: boolean;
  /** When it was watched, for "Watched · {date}". */
  watchedOn?: WatchedOn;
  watchUrl?: string;
  onOpen: () => void;
  onOpenPrerequisite: (item: ContentItem) => void;
  onToggle: (item: ContentItem, episode: number, value: boolean) => void;
  /** Asks to skip this title (opens the confirmation). */
  onSkip: (item: ContentItem) => void;
  onUnskip: (item: ContentItem) => void;
};

type Model = {
  state: CardState;
  progress: { watched: number; total: number };
  menu: CardMenuItem[];
  number: string;
  duration: string;
  label: string;
};

function modelOf({ item, index, viewing, now, outOfOrder, onSkip, onUnskip, onToggle }: ArchiveItemProps): Model {
  const state = cardStateOf(item, viewing, now, outOfOrder);
  const progress = episodeProgress(item, viewing);
  const menu: CardMenuItem[] = [];
  if (state.kind === "skipped") {
    // Un-skipping never clears anything, so it waits until no watched later title relies on the skip.
    const blocked = state.blockers.length > 0;
    menu.push({
      key: "unskip",
      label: "Un-skip",
      icon: <RotateCcw size={15} />,
      onSelect: () => onUnskip(item),
      disabled: blocked,
      note: blocked ? unskipBlockedText(state.blockers) : undefined,
    });
  } else if (state.kind !== "watched") {
    menu.push({ key: "skip", label: "Skip this title", icon: <SkipForward size={15} />, onSelect: () => onSkip(item) });
  }
  // Anything with watched units can lose them here, out-of-order rows included (1.3).
  const removable = removableUnit(item, viewing);
  if (removable !== undefined) {
    menu.push({ key: "unwatch", label: "Remove watched status", icon: <EyeOff size={15} />, onSelect: () => onToggle(item, removable, false) });
  }
  return {
    state,
    progress,
    menu,
    number: String(index + 1).padStart(2, "0"),
    duration: item.kind === "series" ? (item.dataPending ? "Episodes TBA" : `${progress.total} episodes`) : formatRuntimeOf(item.runtimeSec),
    label: stateLabel(state, progress),
  };
}

const episodeLabel = (episode: number) => `E${String(episode).padStart(2, "0")}`;

/** " · Nov 24, 2026" after "Watched", in the viewer's time zone once the page is live (UTC before, as the server rendered it). */
function WatchedDate({ on }: { on: WatchedOn }) {
  const hydrated = useHydrated();
  if (on.caughtUp) return <span className="card-state-date"> earlier</span>;
  const formatted = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", ...(hydrated ? {} : { timeZone: "UTC" }) }).format(new Date(on.at));
  return <span className="card-state-date"> · {formatted}</span>;
}

/**
 * The one state row (2.7): the action or status that fits the title's state. Cards show it in
 * full; compact rows use shorter labels (the accessible names stay the same).
 */
function StateRow({ props, model, compact }: { props: ArchiveItemProps; model: Model; compact: boolean }) {
  const { item, saving, watchedOn, onOpen, onOpenPrerequisite, onToggle } = props;
  const { state, progress } = model;
  // Never disabled while saving: the change is already on screen and syncs in the background.
  const row = { className: `card-state ${state.kind}`, "data-saving": saving || undefined };

  switch (state.kind) {
    case "available":
      return (
        <div {...row}>
          <button type="button" className="card-action primary" onClick={() => onToggle(item, -1, true)}>
            <Play size={15} /><span>Mark watched</span>
          </button>
        </div>
      );
    case "series": {
      const share = progress.total ? Math.round((progress.watched / progress.total) * 100) : 0;
      return (
        <div {...row}>
          <span className="episode-meter">
            <span className="episode-meter-bar" aria-hidden="true"><span style={{ width: `${share}%` }} /></span>
            <span aria-hidden="true">{progress.watched}/{progress.total}</span>
            <span className="sr-only">{progress.watched} of {progress.total} episodes watched</span>
          </span>
          {state.next !== undefined ? (
            <button type="button" className="card-action primary" onClick={() => onToggle(item, state.next!, true)} aria-label={`Mark ${episodeLabel(state.next)} watched`}>
              <Play size={15} /><span>{compact ? `Mark ${episodeLabel(state.next)}` : `Mark ${episodeLabel(state.next)} watched`}</span>
            </button>
          ) : (
            <span className="card-state-note">{state.pending ? "Episodes not listed yet" : "Open to continue"}</span>
          )}
          {!compact && (
            <button type="button" className="card-action card-open" onClick={onOpen} aria-label={`Open ${item.title}: ${progress.watched} of ${progress.total} episodes watched`}>
              <span>Open</span><ChevronRight size={15} />
            </button>
          )}
        </div>
      );
    }
    case "watched":
      return (
        <p {...row}>
          <Check size={15} strokeWidth={2.6} />
          <span>{state.outOfOrder ? "Watched out of order" : "Watched"}{watchedOn && <WatchedDate on={watchedOn} />}</span>
        </p>
      );
    case "locked":
      return (
        <div {...row}>
          <LockKeyhole size={14} />
          {state.outOfOrder && <span className="card-state-flag">Watched out of order</span>}
          <button type="button" className="card-needs" onClick={() => onOpenPrerequisite(state.prerequisite)} title={`Open ${state.prerequisite.title}`}>
            <span>Needs {state.prerequisite.title}</span><ChevronRight size={14} />
          </button>
        </div>
      );
    case "scheduled":
      return (
        <p {...row}>
          <CalendarClock size={15} />
          <span>Releases {dateLabel(state.date)}</span>
        </p>
      );
    case "skipped":
      return (
        <div {...row}>
          <span className="skip-chip"><SkipForward size={12} /> Skipped</span>
          {/* Normal marking: the skip ends by itself once the title is fully watched. A series opens its episodes. */}
          <button type="button" className="card-action" disabled={!state.canWatch} onClick={item.kind === "series" ? onOpen : () => onToggle(item, -1, true)}>
            <span>{item.kind === "series" && !compact ? `Watch anyway · ${progress.watched}/${progress.total}` : "Watch anyway"}</span>
            {state.canWatch ? <Play size={14} /> : <LockKeyhole size={14} />}
          </button>
        </div>
      );
  }
}

/** Required/Optional badge, Dev pick, the watch-provider link and the menu: the card's top-right corner. */
function CardCorner({ props, model }: { props: ArchiveItemProps; model: Model }) {
  const { item, watchUrl } = props;
  const open = model.state.kind !== "locked" && model.state.kind !== "scheduled";
  return (
    <div className="card-corner">
      {isMissionFinale(item) ? (
        <span className="type-badge finale" title="The mission finale: it opens once Doomsday readiness is complete">Finale</span>
      ) : (
        <span
          className={`type-badge ${item.required ? "required" : "optional"}${isEssential(item) ? " essential" : ""}`}
          title={
            !item.required
              ? "Optional: safe to skip, and not counted toward Doomsday readiness"
              : isEssential(item)
                ? "Essential: required for Doomsday readiness, and on the Essential path"
                : "Required for Doomsday readiness (recommended: the Essential path may skip it)"
          }
        >
          {!item.required ? "Optional" : isEssential(item) ? "Essential" : "Required"}
        </span>
      )}
      {item.recommendation && (
        <span className="goated-badge" title="Dev pick">
          <Star size={12} fill="currentColor" aria-hidden="true" /><span className="goated-text">Dev pick</span>
        </span>
      )}
      {watchUrl && open && (
        <a className="card-watch" href={watchUrl} target="_blank" rel="noopener noreferrer" aria-label={`Watch ${item.title} on an approved provider`} title="Watch">
          <Play size={14} />
        </a>
      )}
      <CardMenu label={`More actions for ${item.title}`} items={model.menu} />
    </div>
  );
}

function itemClass(base: string, item: ContentItem, state: CardState) {
  return `${base} archive-item ${item.universe} is-${state.kind}${item.required ? "" : " is-optional"}`;
}

const tintOf = (item: ContentItem) => ({ "--tint": POSTER_TINTS[item.id] ?? DEFAULT_TINT }) as React.CSSProperties;

/** Cards mode: poster, meta line, title, two-line summary, one state row (target height 190 px or less on desktop). */
export function TimelineCard(props: ArchiveItemProps) {
  const { item, onOpen } = props;
  const model = modelOf(props);
  const { state } = model;
  const tiltRef = usePointerTilt<HTMLButtonElement>(5);
  return (
    <article id={`timeline-item-${item.id}`} className={itemClass("timeline-card", item, state)} style={tintOf(item)}>
      <button ref={tiltRef} type="button" className="card-visual" onClick={onOpen} aria-label={`Open ${item.title} details`}>
        <PosterImage item={item} alt={`${item.title} poster`} sizes="96px" />
        <div className="card-scrim" />
        <div className="card-sheen" aria-hidden="true" />
        {(state.kind === "locked" || state.kind === "scheduled") && (
          <span className="poster-lock" aria-hidden="true">{state.kind === "locked" ? <LockKeyhole size={17} /> : <CalendarClock size={17} />}</span>
        )}
        {state.kind === "watched" && <div className="complete-stamp" aria-hidden="true"><Check size={16} strokeWidth={3} /></div>}
      </button>
      <div className="card-copy">
        <div className="card-top">
          <p className="card-meta">
            <span className="card-number">{model.number}</span>
            <span>{dateLabel(item.releaseDate)}</span>
            <span>{model.duration}</span>
            <span className="card-meta-phase">{item.phase}</span>
          </p>
          <CardCorner props={props} model={model} />
        </div>
        <h3>{item.title}</h3>
        <p className="card-summary">{item.summary}</p>
        <StateRow props={props} model={model} compact={false} />
      </div>
    </article>
  );
}

function StatusIcon({ state, progress }: { state: CardState; progress: { watched: number } }) {
  switch (state.kind) {
    case "watched":
      return <Check size={16} strokeWidth={2.6} />;
    case "skipped":
      return <SkipForward size={15} />;
    case "locked":
      return <LockKeyhole size={15} />;
    case "scheduled":
      return <CalendarClock size={15} />;
    case "series":
      return progress.watched > 0 || state.pending ? <CircleDashed size={16} /> : <Circle size={16} />;
    case "available":
      return <Circle size={16} />;
  }
}

/** Compact mode: one 56 px row with a status icon, number, title, duration and the action. */
export function TimelineRow(props: ArchiveItemProps) {
  const { item, onOpen } = props;
  const model = modelOf(props);
  const { state } = model;
  return (
    <article id={`timeline-item-${item.id}`} className={itemClass("timeline-row", item, state)} style={tintOf(item)}>
      <span className="row-status" title={model.label}>
        <StatusIcon state={state} progress={model.progress} />
        <span className="sr-only">{model.label}</span>
      </span>
      <span className="row-number" aria-hidden="true">{model.number}</span>
      <button type="button" className="row-title" onClick={onOpen} aria-label={`Open ${item.title} details`}>
        <strong>{item.title}</strong>
        {!item.required && <small>Optional</small>}
      </button>
      <span className="row-duration">{model.duration}</span>
      <StateRow props={props} model={model} compact />
      <CardMenu label={`More actions for ${item.title}`} items={model.menu} />
    </article>
  );
}

/** Posters mode: the poster with its state on top; a tap opens the drawer. */
export function TimelinePoster(props: ArchiveItemProps) {
  const { item, onOpen } = props;
  const model = modelOf(props);
  const { state, progress } = model;
  const share = progress.total ? Math.round((progress.watched / progress.total) * 100) : 0;
  return (
    <article id={`timeline-item-${item.id}`} className={itemClass("timeline-poster", item, state)} style={tintOf(item)} data-saving={props.saving || undefined}>
      <button type="button" className="poster-tile" onClick={onOpen} aria-label={`Open ${item.title} details (${model.label})`}>
        <PosterImage item={item} sizes="(max-width: 580px) 31vw, 150px" />
        <span className="poster-number" aria-hidden="true">{model.number}</span>
        {!item.required && <span className="poster-optional" aria-hidden="true">Optional</span>}
        <span className={`poster-status ${state.kind}`} aria-hidden="true">
          {state.kind === "watched" && <span className="poster-badge"><Check size={16} strokeWidth={3} /></span>}
          {state.kind === "skipped" && <span className="poster-pill"><SkipForward size={12} /> Skipped</span>}
          {state.kind === "locked" && <span className="poster-badge"><LockKeyhole size={16} /></span>}
          {state.kind === "scheduled" && <span className="poster-pill"><CalendarClock size={12} /> {dateLabel(state.date)}</span>}
          {state.kind === "series" && progress.watched > 0 && (
            <span className="poster-progress"><span style={{ width: `${share}%` }} /><em>{progress.watched}/{progress.total}</em></span>
          )}
        </span>
      </button>
      <p className="poster-caption" aria-hidden="true">{item.title}</p>
    </article>
  );
}
