"use client";

import { CalendarClock, CalendarDays, CalendarPlus, Gauge, Route, SkipForward, Timer, X } from "lucide-react";
import { useId, useMemo, useState } from "react";

import type { ContentItem } from "@/lib/content";
import { MAX_BUDGET_MINUTES, usePlanBudget } from "@/lib/client/prefs";
import { formatDuration, formatMinutes } from "@/lib/engine/format";
import {
  addDays,
  buildSchedule,
  DEFAULT_START_TIME,
  finishWithoutSkipped,
  groupUnits,
  projectedFinish,
  queueUnits,
  scheduleCalendar,
  unitLabel,
  whatFits,
  type Budget,
  type FitSuggestion,
  type Schedule,
} from "@/lib/engine/schedule";
import type { ViewingIndex, ViewingState } from "@/lib/engine/state";
import { recentPace } from "@/lib/engine/stats";
import { missionStats, type Mission } from "@/lib/missions";
import { UNIVERSE_LABEL } from "@/components/nexus/up-next-hero";
import { useDialogBehavior } from "@/lib/use-motion";

const PRESETS = [60, 120, 180] as const;
const FIT_OPTIONS = [30, 45, 60, 90, 120] as const;

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const LONG_DAY_FORMAT = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "Tue, Dec 1" for a `YYYY-MM-DD` calendar day. */
export function formatDay(date: string): string {
  return DAY_FORMAT.format(new Date(`${date}T12:00:00Z`));
}

function formatLongDay(date: string): string {
  return LONG_DAY_FORMAT.format(new Date(`${date}T12:00:00Z`));
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "Tonight", "Tomorrow", then "Thu, Dec 3". */
export function dayHeading(date: string, today: string): string {
  if (date === today) return "Tonight";
  if (date === addDays(today, 1)) return "Tomorrow";
  return formatDay(date);
}

/** The finish line under the heading: when the plan ends, against the mission date. */
export function finishSentence(schedule: Schedule, mission: Mission, today: string): string {
  if (schedule.unplanned.length) return "Set a budget above 0 for some days to plan them.";
  if (!schedule.finishDate) return `Every ${mission.shortTitle} title is watched. Nothing left to plan.`;
  const finish = `You finish on ${formatLongDay(schedule.finishDate)}`;
  if (today >= mission.releaseDate) return `${finish}.`;
  if (schedule.fitsBeforeDeadline) {
    return schedule.spareDays > 0 ? `${finish}, with ${plural(schedule.spareDays, "day")} to spare.` : `${finish}, the day before ${mission.shortTitle}.`;
  }
  const late = -schedule.spareDays;
  return `${finish}: ${plural(late, "day")} too late for ${mission.shortTitle} (${formatLongDay(mission.releaseDate)}).`;
}

/** One budget row: 1h, 2h, 3h or Custom (minutes). */
function BudgetRow({ label, minutes, onChange }: { label: string; minutes: number; onChange: (minutes: number) => void }) {
  const inputId = useId();
  const preset = (PRESETS as readonly number[]).includes(minutes);
  const [customOpen, setCustomOpen] = useState(!preset);
  const custom = customOpen || !preset;
  // What is typed in the minutes box while it has focus. It can be empty while the viewer types a
  // new number: an empty box changes nothing (it would otherwise save 0 and show "0"), and the
  // saved number comes back when the box loses focus.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <fieldset className="plan-budget-row">
      <legend>{label}</legend>
      <div className="plan-segments">
        {PRESETS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={!custom && minutes === value}
            onClick={() => {
              setCustomOpen(false);
              onChange(value);
            }}
          >
            {value / 60}h
          </button>
        ))}
        <button type="button" aria-pressed={custom} onClick={() => setCustomOpen(true)}>Custom</button>
      </div>
      {custom && (
        <label className="plan-custom" htmlFor={inputId}>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_BUDGET_MINUTES}
            step={15}
            value={draft ?? String(minutes)}
            onChange={(event) => {
              const text = event.target.value;
              setDraft(text);
              if (text.trim() === "") return;
              const value = Number(text);
              if (Number.isFinite(value)) onChange(Math.min(MAX_BUDGET_MINUTES, Math.max(0, Math.round(value))));
            }}
            onBlur={() => setDraft(null)}
          />
          <span>minutes</span>
        </label>
      )}
    </fieldset>
  );
}

function FitRow({ suggestion, onOpen }: { suggestion: FitSuggestion; onOpen: (item: ContentItem) => void }) {
  const source = suggestion.source === "in-progress" ? "In progress" : `${UNIVERSE_LABEL[suggestion.source]} · next`;
  return (
    <li>
      <button type="button" onClick={() => onOpen(suggestion.item)}>
        <span className="plan-fit-copy">
          <small>{source}{suggestion.item.required ? "" : " · optional"}{suggestion.skipped ? " · skipped" : ""}</small>
          <strong>{unitLabel(suggestion)}</strong>
        </span>
        <span className="plan-fit-time">{formatDuration(suggestion.seconds)}</span>
      </button>
    </li>
  );
}

/**
 * The Plan (package 3.3, `view=plan`): a dated schedule of the readiness titles still to watch,
 * built from the viewer's weeknight and weekend budget (kept on this device). It shows the finish
 * date against the mission date, the finish at the viewer's recent pace, what fits in a given
 * number of minutes, and downloads the plan as a calendar file. It also opens the Essential-path
 * dialog (3.2).
 */
export function PlanPanel({
  mission,
  state,
  index,
  now,
  today,
  onClose,
  onOpenItem,
  onOpenTriage,
  onEssentialPath,
}: {
  mission: Mission;
  state: ViewingState;
  index: ViewingIndex;
  /** The clock (ms) the locks and the recent pace are measured against. */
  now: number;
  /** The viewer's calendar day, `YYYY-MM-DD`: the plan's first day ("Tonight"). */
  today: string;
  onClose: () => void;
  /** Opens a title's drawer. */
  onOpenItem: (item: ContentItem) => void;
  /** Opens the Essential-path dialog; left out when there is nothing it could do. */
  onOpenTriage?: () => void;
  /** Titles are skipped by the Essential path. */
  onEssentialPath: boolean;
}) {
  const dialogRef = useDialogBehavior(onClose);
  const timeId = useId();
  const [budget, setBudget] = usePlanBudget();
  const [fitMinutes, setFitMinutes] = useState<number>(60);
  const [startTime, setStartTime] = useState(DEFAULT_START_TIME);

  const stats = missionStats(mission, index);
  const schedule = useMemo(() => buildSchedule(queueUnits(mission, index), budget, today, mission.releaseDate), [mission, index, budget, today]);
  const pace = recentPace(state, now);
  const paceFinish = projectedFinish(stats.remainingRuntime, pace.minutesPerDay, today);
  const hasSkipped = schedule.days.some((day) => day.units.some((unit) => unit.skipped));
  const essentialFinish = hasSkipped ? finishWithoutSkipped(schedule) : null;
  const daysLeft = Math.max(0, Math.round((Date.parse(`${mission.releaseDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000));
  const fits = whatFits(index, now, fitMinutes);
  const setDay = (key: keyof Budget) => (minutes: number) => setBudget({ ...budget, [key]: minutes });

  function downloadCalendar() {
    const text = scheduleCalendar(schedule, { mission, now, startTime });
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${mission.id}-watch-plan.ics`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="confirmation-shell catchup-shell">
      <button className="confirmation-backdrop" onClick={onClose} aria-label="Close the plan" />
      <section ref={dialogRef} className="catchup-dialog plan-dialog" role="dialog" aria-modal="true" aria-labelledby="plan-title" tabIndex={-1}>
        <header className="catchup-header">
          <div className="catchup-header-actions">
            <button type="button" className="account-close" onClick={onClose} aria-label="Close the plan"><X size={18} /></button>
          </div>
          <p className="eyebrow"><CalendarDays size={14} /> WATCH PLAN</p>
          <h2 id="plan-title">Your plan for {mission.shortTitle}</h2>
          <p className={`plan-finish ${schedule.finishDate && !schedule.fitsBeforeDeadline && today < mission.releaseDate ? "late" : ""}`} role="status">
            {finishSentence(schedule, mission, today)}
          </p>
        </header>

        <div className="catchup-body plan-body">
          <section className="plan-section plan-summary" aria-label="Pace">
            <ul>
              {daysLeft > 0 && stats.remainingRuntime > 0 && (
                <li><Gauge size={15} aria-hidden="true" /> About {formatMinutes(stats.remainingRuntime / 60 / daysLeft)} a day finishes {formatDuration(stats.remainingRuntime)} in the {plural(daysLeft, "day")} left.</li>
              )}
              <li>
                <Timer size={15} aria-hidden="true" />{" "}
                {pace.watchedSeconds > 0
                  ? paceFinish
                    ? `At your recent pace (${formatMinutes(pace.minutesPerDay)} a day over the last ${pace.days} days) you finish on ${formatLongDay(paceFinish)}.`
                    : `Your recent pace is ${formatMinutes(pace.minutesPerDay)} a day.`
                  : `Nothing watched in the last ${pace.days} days yet, so there is no recent pace. Titles marked by catch-up don't count.`}
              </li>
              {essentialFinish && (
                <li><SkipForward size={15} aria-hidden="true" /> Skipped titles come last. Without them you finish on {formatLongDay(essentialFinish)}.</li>
              )}
            </ul>
            {onOpenTriage && (
              <button type="button" className="secondary-action plan-triage" onClick={onOpenTriage}>
                <Route size={16} /> {onEssentialPath ? "Essential path settings" : "Compare the Essential path"}
              </button>
            )}
          </section>

          <section className="plan-section" aria-labelledby="plan-budget-title">
            <h3 id="plan-budget-title">Viewing budget</h3>
            <div className="plan-budget">
              <BudgetRow label="Weeknights (Mon–Fri)" minutes={budget.weekdayMinutes} onChange={setDay("weekdayMinutes")} />
              <BudgetRow label="Weekends (Sat and Sun)" minutes={budget.weekendMinutes} onChange={setDay("weekendMinutes")} />
            </div>
          </section>

          {schedule.days.length > 0 && (
            <section className="plan-section" aria-labelledby="plan-days-title">
              <h3 id="plan-days-title">Day by day</h3>
              <ol className="plan-days" aria-label="Schedule">
                {schedule.days.map((day) => {
                  const late = day.date >= mission.releaseDate;
                  return (
                    <li key={day.date} className={late ? "late" : undefined}>
                      <div className="plan-day-head">
                        <strong>{dayHeading(day.date, today)}</strong>
                        {day.date !== today && day.date !== addDays(today, 1) ? null : <small>{formatDay(day.date)}</small>}
                        {late && <em>After release</em>}
                        <span>{formatMinutes(day.minutes)}</span>
                      </div>
                      <ul>
                        {groupUnits(day.units).map((group) => (
                          <li key={`${group.item.id}-${group.label}`} className={group.skipped ? "skipped" : undefined}>
                            <button type="button" onClick={() => onOpenItem(group.item)}>{group.label}</button>
                            <span>{group.skipped ? "Skipped · " : ""}{formatDuration(group.seconds)}</span>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          <section className="plan-section" aria-labelledby="plan-fit-title">
            <h3 id="plan-fit-title">What fits in {fitMinutes} minutes</h3>
            <div className="plan-segments" role="group" aria-label="Minutes free">
              {FIT_OPTIONS.map((value) => (
                <button key={value} type="button" aria-pressed={fitMinutes === value} onClick={() => setFitMinutes(value)}>{value}m</button>
              ))}
            </div>
            {fits.length ? (
              <ul className="plan-fits" aria-label="Fits now">
                {fits.map((suggestion) => <FitRow key={suggestion.item.id} suggestion={suggestion} onOpen={onOpenItem} />)}
              </ul>
            ) : (
              <p className="plan-empty">Nothing you can watch next is that short.</p>
            )}
          </section>
        </div>

        <div className="catchup-footer plan-footer">
          <label className="plan-time" htmlFor={timeId}>
            <CalendarClock size={15} aria-hidden="true" /> Starts at
            <input id={timeId} type="time" value={startTime} onChange={(event) => setStartTime(event.target.value || DEFAULT_START_TIME)} />
          </label>
          <button type="button" className="primary-action" disabled={schedule.days.length === 0} onClick={downloadCalendar}>
            <CalendarPlus size={16} /> Add to calendar
          </button>
        </div>
      </section>
    </div>
  );
}
