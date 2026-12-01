"use client";

import { Check, Route, SkipForward, Undo2, X } from "lucide-react";
import { useId, useState } from "react";

import { formatMinutes } from "@/components/nexus/pace-planner";
import type { ContentItem } from "@/lib/catalogue/types";
import { formatDuration, formatRuntimeOf } from "@/lib/engine/format";
import { formatReleaseDate } from "@/lib/engine/release";
import type { ViewingState } from "@/lib/engine/state";
import type { Mission } from "@/lib/missions";
import { compareTriage, type PathSummary } from "@/lib/triage";
import { useDialogBehavior } from "@/lib/use-motion";

export type BackToFullResult = { unskipped: ContentItem[]; blocked: { item: ContentItem; blockers: ContentItem[] }[] };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function PathColumn({ name, summary, availableHours }: { name: string; summary: PathSummary; availableHours: number }) {
  const hours = summary.remainingSeconds / 3600;
  return (
    <section className={`triage-path ${summary.fits ? "fits" : "short"}`} aria-label={name}>
      <h3>{name}</h3>
      <dl>
        <div><dt>Titles left</dt><dd>{summary.toWatch.length}</dd></div>
        <div><dt>Time left</dt><dd>{formatDuration(summary.remainingSeconds)}</dd></div>
        <div><dt>Per day</dt><dd>{summary.minutesPerDay === null ? "—" : formatMinutes(summary.minutesPerDay)}</dd></div>
      </dl>
      <p className="triage-verdict">
        {summary.fits ? <Check size={15} aria-hidden="true" /> : <X size={15} aria-hidden="true" />}
        {summary.fits ? `Fits in ${availableHours} hours` : `${Math.ceil(hours - availableHours)} hours short`}
      </p>
    </section>
  );
}

/**
 * The Essential-path dialog (package 3.2), opened from the pace panel. It compares the full
 * required path with the Essential path for the hours the viewer says they have, then offers:
 * - "Switch to the Essential path": after a confirmation listing them, one `bulk` skip (reason
 *   "triage") of every recommended title still to watch;
 * - "Back to the full path": un-skips every triage skip the un-skip rule allows, and lists the rest.
 * A skip only unlocks: readiness and the time left still count skipped titles (2026-12-01), which
 * the confirmation says.
 */
export function TriageDialog({
  mission,
  state,
  daysLeft,
  budgetMinutes,
  onClose,
  onSwitch,
  onBackToFull,
}: {
  mission: Mission;
  state: ViewingState;
  /** Whole days until the mission date (0 once the countdown is over). */
  daysLeft: number;
  /** The pace planner's nightly budget, used for the starting number of hours. */
  budgetMinutes: number;
  onClose: () => void;
  /** Dispatches the switch; the dialog closes. */
  onSwitch: () => void;
  onBackToFull: () => BackToFullResult;
}) {
  const dialogRef = useDialogBehavior(onClose);
  const sliderId = useId();
  const startHours = Math.max(0, Math.round((budgetMinutes * daysLeft) / 60));
  const [hours, setHours] = useState(startHours);
  const [view, setView] = useState<"compare" | "confirm" | "result">("compare");
  const [result, setResult] = useState<BackToFullResult | null>(null);
  const comparison = compareTriage(mission, state, daysLeft, hours);
  const { full, essential, wouldSkip, triageSkipped } = comparison;
  const maxHours = Math.max(startHours, Math.ceil(full.remainingSeconds / 3600) + 10);
  const date = formatReleaseDate(mission.releaseDate);

  return (
    <div className="confirmation-shell">
      <button className="confirmation-backdrop" onClick={onClose} aria-label="Close the Essential path" />
      <section ref={dialogRef} className="confirmation-dialog triage-dialog" role="dialog" aria-modal="true" aria-labelledby="triage-title" tabIndex={-1}>
        <div className="confirmation-icon"><Route size={22} /></div>
        <p className="eyebrow">ESSENTIAL PATH</p>

        {view === "compare" && (
          <>
            <h2 id="triage-title">Can you make it by {date}?</h2>
            <p>
              The Essential path keeps the {plural(essential.toWatch.length, "essential title")} still to watch and skips the
              recommended ones. Skipped titles stay watchable, and they still count toward {mission.shortTitle} readiness until you watch them.
            </p>
            <div className="triage-budget">
              <label htmlFor={sliderId}>I have about <strong>{hours}</strong> hours</label>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={maxHours}
                step={1}
                value={hours}
                aria-valuetext={`${hours} hours`}
                onChange={(event) => setHours(Number(event.target.value))}
              />
              <small>{daysLeft > 0 ? `${plural(daysLeft, "day")} left · your budget gives about ${startHours} hours` : "The countdown is over"}</small>
            </div>
            <div className="triage-paths">
              <PathColumn name="Full path" summary={full} availableHours={hours} />
              <PathColumn name="Essential path" summary={essential} availableHours={hours} />
            </div>
            {triageSkipped.length > 0 && (
              <p className="confirmation-note">You are on the Essential path: {plural(triageSkipped.length, "title")} skipped by it.</p>
            )}
            <div className="confirmation-actions">
              <button type="button" className="secondary-action" data-autofocus onClick={onClose}>Close</button>
              {triageSkipped.length > 0 && (
                <button
                  type="button"
                  className="secondary-action"
                  onClick={() => {
                    setResult(onBackToFull());
                    setView("result");
                  }}
                >
                  <Undo2 size={16} /> Back to the full path
                </button>
              )}
              {wouldSkip.length > 0 && (
                <button type="button" className="primary-action" onClick={() => setView("confirm")}>
                  <SkipForward size={16} /> Switch to the Essential path
                </button>
              )}
            </div>
          </>
        )}

        {view === "confirm" && (
          <>
            <h2 id="triage-title">Skip {plural(wouldSkip.length, "recommended title")}?</h2>
            <p>The essential titles after them unlock at once. You can still watch any of these later, and their time still counts toward {mission.shortTitle} readiness until you do.</p>
            <ul className="confirmation-list" aria-label="Titles to skip">
              {wouldSkip.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>
                  <span>{item.kind === "series" ? plural(item.episodes?.length ?? 0, "episode") : formatRuntimeOf(item.runtimeSec)}</span>
                </li>
              ))}
            </ul>
            <div className="confirmation-actions">
              <button type="button" className="secondary-action" data-autofocus onClick={() => setView("compare")}>Back</button>
              <button type="button" className="primary-action" onClick={onSwitch}>
                <SkipForward size={16} /> Skip {plural(wouldSkip.length, "title")}
              </button>
            </div>
          </>
        )}

        {view === "result" && result && (
          <>
            <h2 id="triage-title">Back on the full path</h2>
            <p>{result.unskipped.length ? `${plural(result.unskipped.length, "title")} un-skipped.` : "Nothing could be un-skipped."}</p>
            {result.blocked.length > 0 && (
              <>
                <p className="confirmation-note">These stay skipped, because you watched later titles that rely on them. Mark them watched instead.</p>
                <ul className="confirmation-list" aria-label="Still skipped">
                  {result.blocked.map(({ item, blockers }) => (
                    <li key={item.id}>
                      <strong>{item.title}</strong>
                      <span>needed by {blockers[0].title}{blockers.length > 1 ? ` and ${blockers.length - 1} more` : ""}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="confirmation-actions">
              <button type="button" className="primary-action" data-autofocus onClick={onClose}>Done</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
