"use client";

import { Download, PartyPopper, Share2, X } from "lucide-react";
import { useId, useMemo, useState, type CSSProperties } from "react";

import { AchievementIcon, achievementColor } from "@/components/nexus/stats-panel";
import { formatDuration } from "@/lib/engine/format";
import type { ViewingState } from "@/lib/engine/state";
import { wrapped, type WrappedWatch } from "@/lib/engine/wrapped";
import type { Mission } from "@/lib/missions";
import { useHydrated } from "@/lib/use-hydrated";
import { useDialogBehavior } from "@/lib/use-motion";

const DAY = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDay = (date: string) => DAY.format(new Date(`${date}T12:00:00Z`));
const plural = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
const watchLabel = (watch: WrappedWatch) => (watch.episode === -1 ? watch.item.title : `${watch.item.title} E${String(watch.episode).padStart(2, "0")}`);

type CardVariant = "wrapped" | "progress";

/** The share card's address: the variant, the viewer's time zone, and the username only when asked. */
export function shareCardUrl(variant: CardVariant, timeZone: string, withName: boolean) {
  const params = new URLSearchParams({ variant, tz: timeZone });
  if (withName) params.set("name", "1");
  return `/api/share-card?${params.toString()}`;
}

/**
 * Doomsday Wrapped (package 3.5, `view=wrapped`): the viewer's road to the mission in numbers,
 * the achievements earned, and the share card. Offered from Stats, from the billboard once the
 * countdown reaches zero, and opened when the finale is marked.
 *
 * "Share" sends the card through the Web Share API with the image file where the browser can
 * share files; elsewhere it downloads the PNG. The username is on the card only when asked.
 */
export function WrappedView({
  mission,
  state,
  now,
  timeZone,
  onClose,
}: {
  mission: Mission;
  state: ViewingState;
  now: number;
  /** The viewer's time zone ("UTC" until hydration). */
  timeZone: string;
  onClose: () => void;
}) {
  const dialogRef = useDialogBehavior(onClose);
  const hydrated = useHydrated();
  const nameId = useId();
  const [variant, setVariant] = useState<CardVariant>("wrapped");
  const [withName, setWithName] = useState(false);
  const [status, setStatus] = useState("");
  const data = useMemo(() => wrapped(mission, state, now, timeZone), [mission, state, now, timeZone]);
  const cardUrl = shareCardUrl(variant, timeZone, withName);
  const fileName = `${mission.id}-${variant}.png`;

  async function cardFile() {
    const response = await fetch(cardUrl);
    if (!response.ok) throw new Error(`card ${response.status}`);
    return new File([await response.blob()], fileName, { type: "image/png" });
  }

  function download(file: Blob) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function share() {
    setStatus("");
    try {
      const file = await cardFile();
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `${mission.title}: my road`, text: `${data.readinessPercent}% ready for ${mission.shortTitle}` });
        } catch (error) {
          // Closing the share sheet is not a failure.
          if ((error as DOMException)?.name !== "AbortError") throw error;
        }
        return;
      }
      download(file);
      setStatus("Sharing files is not available here, so the card was downloaded.");
    } catch {
      setStatus("The card could not be made. Try again.");
    }
  }

  async function downloadCard() {
    setStatus("");
    try {
      download(await cardFile());
    } catch {
      setStatus("The card could not be made. Try again.");
    }
  }

  const facts = [
    { label: "First watch", value: data.firstWatch ? watchLabel(data.firstWatch) : "—", note: data.firstWatch ? formatDay(data.firstWatch.date) : "Nothing marked as watched yet" },
    { label: "Latest watch", value: data.latestWatch ? watchLabel(data.latestWatch) : "—", note: data.latestWatch ? formatDay(data.latestWatch.date) : "" },
    { label: "Days active", value: plural(data.daysActive, "day"), note: "" },
    { label: "Longest streak", value: plural(data.longestStreak, "day"), note: "in a row" },
    { label: "Biggest day", value: data.biggestDay ? formatDuration(data.biggestDay.seconds) : "—", note: data.biggestDay ? formatDay(data.biggestDay.date) : "" },
    { label: `${mission.shortTitle} readiness`, value: data.readinessComplete ? "Ready" : `${data.readinessPercent}%`, note: data.finaleWatched ? `${mission.title} watched` : "" },
    { label: "Skipped", value: plural(data.skipped, "title"), note: data.skipped ? "still to watch" : "" },
  ];

  return (
    <div className="confirmation-shell catchup-shell">
      <button className="confirmation-backdrop" onClick={onClose} aria-label="Close Wrapped" />
      <section ref={dialogRef} className="catchup-dialog stats-dialog wrapped-dialog" role="dialog" aria-modal="true" aria-labelledby="wrapped-title" tabIndex={-1}>
        <header className="catchup-header">
          <div className="catchup-header-actions">
            <button type="button" className="account-close" onClick={onClose} aria-label="Close Wrapped"><X size={18} /></button>
          </div>
          <p className="eyebrow"><PartyPopper size={14} /> {mission.shortTitle.toUpperCase()} WRAPPED</p>
          <h2 id="wrapped-title">Your road to {mission.title}</h2>
        </header>
        <div className="catchup-body stats-body wrapped-body">
          <section className="wrapped-hero" aria-label="Hours watched">
            <strong>{formatDuration(data.totals.seconds)}</strong>
            <span>watched across {plural(data.totals.titles, "title")} and {plural(data.totals.episodes, "episode")}</span>
          </section>

          <dl className="wrapped-facts">
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
                {fact.note && <dd className="wrapped-note">{fact.note}</dd>}
              </div>
            ))}
          </dl>

          <section className="stats-section" aria-labelledby="wrapped-achievements-title">
            <h3 id="wrapped-achievements-title">Achievements <span>{data.earned.length} earned</span></h3>
            {data.earned.length ? (
              <ul className="wrapped-badges" aria-label="Achievements earned">
                {data.earned.map((entry) => (
                  <li key={entry.id} style={{ "--badge": achievementColor(entry) } as CSSProperties}>
                    <span className="badge-icon"><AchievementIcon achievement={entry} /></span>
                    <span>{entry.title}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="stats-sub">None yet. Finish a phase for its Infinity Stone.</p>
            )}
          </section>

          <section className="stats-section" aria-labelledby="wrapped-card-title">
            <h3 id="wrapped-card-title">Share card</h3>
            <div className="wrapped-card-controls">
              <div className="plan-segments" role="group" aria-label="Card">
                <button type="button" aria-pressed={variant === "wrapped"} onClick={() => setVariant("wrapped")}>Wrapped</button>
                <button type="button" aria-pressed={variant === "progress"} onClick={() => setVariant("progress")}>Progress</button>
              </div>
              <label className="wrapped-name" htmlFor={nameId}>
                <input id={nameId} type="checkbox" checked={withName} onChange={(event) => setWithName(event.target.checked)} />
                Show my username
              </label>
            </div>
            <div className="wrapped-card">
              {/* The card is made per request for this viewer; it is drawn after hydration, when the time zone is known. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {hydrated && <img src={cardUrl} width={1200} height={630} alt={`Share card: ${data.readinessPercent}% ready for ${mission.shortTitle}`} />}
            </div>
            <div className="wrapped-actions">
              <button type="button" className="primary-action" onClick={share}><Share2 size={16} /> Share</button>
              <button type="button" className="secondary-action" onClick={downloadCard}><Download size={16} /> Download</button>
            </div>
            <p className="wrapped-status" role="status">{status}</p>
          </section>
        </div>
      </section>
    </div>
  );
}
