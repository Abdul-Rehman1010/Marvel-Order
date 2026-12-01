"use client";

import { BarChart3, Building2, Dna, Flame, Gem, PartyPopper, Trophy, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { MCU_CONTENT, UNIVERSE_CONTENT, type ContentItem } from "@/lib/content";
import { achievements, STONES, type Achievement } from "@/lib/engine/achievements";
import { formatDuration } from "@/lib/engine/format";
import { burnDown, daysBetween, addDays, type BurnDown, type BurnPoint } from "@/lib/engine/schedule";
import type { ViewingIndex, ViewingState } from "@/lib/engine/state";
import { dailyActivity, getStats, streaks, watchTotals } from "@/lib/engine/stats";
import type { Mission } from "@/lib/missions";
import { UNIVERSE_LABEL } from "@/components/nexus/up-next-hero";
import { useDialogBehavior } from "@/lib/use-motion";

const SHORT_DAY = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const LONG_DAY = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const shortDay = (date: string) => SHORT_DAY.format(new Date(`${date}T12:00:00Z`));
const longDay = (date: string) => LONG_DAY.format(new Date(`${date}T12:00:00Z`));
const plural = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;
const hours = (seconds: number) => `${Math.round(seconds / 3600).toLocaleString("en-US")}h`;

/** Each stone's colour: identity for the badge, not data. */
const STONE_COLOR: Record<string, string> = {
  "Space Stone": "#5b9cf0",
  "Mind Stone": "#f0c75e",
  "Reality Stone": "#ff6b6b",
  "Power Stone": "#a77bf3",
  "Time Stone": "#46e07c",
  "Soul Stone": "#f39a4a",
};

export function AchievementIcon({ achievement, size = 20 }: { achievement: Pick<Achievement, "kind" | "id" | "title">; size?: number }) {
  if (achievement.kind === "stone") return <Gem size={size} aria-hidden="true" />;
  if (achievement.kind === "streak") return <Flame size={size} aria-hidden="true" />;
  if (achievement.kind === "completionist") return <Trophy size={size} aria-hidden="true" />;
  return achievement.id === "xmen" ? <Dna size={size} aria-hidden="true" /> : <Building2 size={size} aria-hidden="true" />;
}

export function achievementColor(achievement: Pick<Achievement, "kind" | "title">): string {
  return achievement.kind === "stone" ? (STONE_COLOR[achievement.title] ?? "var(--global)") : "var(--global)";
}

// ---------------------------------------------------------------------------------------------
// Burn-down chart

/** The width of an element, measured after mount (640 until then, on the server too). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceStep(max: number) {
  for (const step of [5, 10, 20, 25, 50, 100, 200, 500]) if (max / step <= 5) return step;
  return 1000;
}

/** Linear value of a two-point line on `date`, or null outside it. */
function onLine(line: readonly [BurnPoint, BurnPoint] | null, date: string): number | null {
  if (!line) return null;
  const [from, to] = line;
  if (date < from.date || date > to.date) return null;
  const span = daysBetween(from.date, to.date);
  if (span === 0) return from.seconds;
  return from.seconds + ((to.seconds - from.seconds) * daysBetween(from.date, date)) / span;
}

export type BurnRow = { date: string; actual: number | null; ideal: number | null; projection: number | null };

/** The three series on one day. */
export function burnRow(data: BurnDown, date: string): BurnRow {
  const actual = date <= data.today ? (data.actual.find((point) => point.date === date)?.seconds ?? null) : null;
  return { date, actual, ideal: onLine(data.ideal, date), projection: onLine(data.projection, date) };
}

/** The rows of the table view: the start, every day the time left changed, today, the projection's end and the mission date. */
export function burnTableRows(data: BurnDown): BurnRow[] {
  const dates = new Set<string>([data.start, data.today, data.end]);
  data.actual.forEach((point, position) => {
    if (position > 0 && point.seconds !== data.actual[position - 1].seconds) dates.add(point.date);
  });
  if (data.projection) dates.add(data.projection[1].date);
  return [...dates].sort().map((date) => burnRow(data, date));
}

const SERIES = [
  { key: "actual", label: "Time left", className: "burn-actual" },
  { key: "ideal", label: "Even pace to the date", className: "burn-ideal" },
  { key: "projection", label: "At your recent pace", className: "burn-projection" },
] as const;

function BurnDownChart({ data, mission }: { data: BurnDown; mission: Mission }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const height = width < 480 ? 210 : 250;
  const margin = { left: 46, right: 14, top: 14, bottom: 28 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const last = data.end > data.today ? data.end : data.today;
  const span = Math.max(1, daysBetween(data.start, last));
  const maxHours = Math.max(1, data.totalSeconds / 3600);
  const step = niceStep(maxHours);
  const top = Math.ceil(maxHours / step) * step;
  const x = (date: string) => margin.left + (daysBetween(data.start, date) / span) * plotWidth;
  const y = (seconds: number) => margin.top + plotHeight - (seconds / 3600 / top) * plotHeight;

  const actualPath = data.actual
    .map((point, position) => (position === 0 ? `M${x(point.date)},${y(point.seconds)}` : `H${x(point.date)}V${y(point.seconds)}`))
    .join("");
  const linePath = (line: readonly [BurnPoint, BurnPoint]) => `M${x(line[0].date)},${y(line[0].seconds)}L${x(line[1].date)},${y(line[1].seconds)}`;
  const yTicks = Array.from({ length: top / step + 1 }, (_, position) => position * step);
  // Date ticks: the start, today and the mission date, dropping one that would collide.
  const xTicks = [data.start, data.today, data.end].filter((date, position, all) => all.indexOf(date) === position);
  const shownTicks = xTicks.filter((date, position) => position === 0 || xTicks.slice(0, position).every((other) => Math.abs(x(other) - x(date)) > 64));
  const current = data.actual.at(-1)!;
  const row = hover ? burnRow(data, hover) : null;

  function dateAt(clientX: number, rect: DOMRect) {
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - margin.left) / plotWidth));
    return addDays(data.start, Math.round(ratio * span));
  }
  function onPointer(event: PointerEvent<SVGRectElement>) {
    const svg = event.currentTarget.ownerSVGElement;
    if (svg) setHover(dateAt(event.clientX, svg.getBoundingClientRect()));
  }
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const move = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (!move && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    if (event.key === "Home") return setHover(data.start);
    if (event.key === "End") return setHover(last);
    const next = addDays(hover ?? data.today, move);
    setHover(next < data.start ? data.start : next > last ? last : next);
  }

  const tooltipLeft = row ? Math.min(Math.max(x(row.date) + 12, 8), width - 200) : 0;
  const summary = `${hours(current.seconds)} of ${hours(data.totalSeconds)} left on ${longDay(data.today)}; ${mission.shortTitle} is on ${longDay(data.end)}.`;

  return (
    <div className="burn-chart" ref={ref}>
      <ul className="chart-legend" aria-label="Lines">
        {SERIES.filter((series) => series.key !== "projection" || data.projection).map((series) => (
          <li key={series.key}><i className={`legend-line ${series.className}`} aria-hidden="true" />{series.label}</li>
        ))}
      </ul>
      <div
        className="burn-plot"
        tabIndex={0}
        role="group"
        aria-label={`Burn-down chart. ${summary} Use the arrow keys to read each day.`}
        onKeyDown={onKey}
        onFocus={() => setHover((value) => value ?? data.today)}
        onBlur={() => setHover(null)}
      >
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          {yTicks.map((tick) => (
            <g key={tick}>
              <line className="chart-grid" x1={margin.left} x2={width - margin.right} y1={y(tick * 3600)} y2={y(tick * 3600)} />
              <text className="chart-tick" x={margin.left - 8} y={y(tick * 3600)} dy="0.32em" textAnchor="end">{tick}h</text>
            </g>
          ))}
          {shownTicks.map((date, position) => (
            <text key={date} className="chart-tick" x={x(date)} y={height - 8} textAnchor={position === 0 ? "start" : date === last ? "end" : "middle"}>
              {date === data.today ? "Today" : shortDay(date)}
            </text>
          ))}
          <line className="chart-deadline" x1={x(data.end)} x2={x(data.end)} y1={margin.top} y2={margin.top + plotHeight} />
          <path className="burn-line burn-ideal" d={linePath(data.ideal)} />
          {data.projection && <path className="burn-line burn-projection" d={linePath(data.projection)} />}
          <path className="burn-line burn-actual" d={actualPath} />
          <circle className="burn-dot burn-actual" cx={x(current.date)} cy={y(current.seconds)} r={4} />
          {row && (
            <g className="chart-crosshair">
              <line x1={x(row.date)} x2={x(row.date)} y1={margin.top} y2={margin.top + plotHeight} />
              {row.actual !== null && <circle className="burn-dot burn-actual" cx={x(row.date)} cy={y(row.actual)} r={4} />}
              {row.ideal !== null && <circle className="burn-dot burn-ideal" cx={x(row.date)} cy={y(row.ideal)} r={4} />}
              {row.projection !== null && <circle className="burn-dot burn-projection" cx={x(row.date)} cy={y(row.projection)} r={4} />}
            </g>
          )}
          <rect
            className="chart-hit"
            x={margin.left}
            y={margin.top}
            width={plotWidth}
            height={plotHeight}
            onPointerMove={onPointer}
            onPointerDown={onPointer}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        <span className="burn-end-label" style={{ left: Math.min(x(current.date) + 8, width - 96), top: Math.max(y(current.seconds) - 26, 0) }}>
          {hours(current.seconds)} left
        </span>
        {row && (
          <div className="chart-tooltip" style={{ left: tooltipLeft }} role="status">
            <small>{longDay(row.date)}</small>
            {SERIES.map((series) => {
              const value = row[series.key];
              return value === null ? null : (
                <p key={series.key}><i className={`legend-line ${series.className}`} aria-hidden="true" /><strong>{formatDuration(value)}</strong> {series.label.toLowerCase()}</p>
              );
            })}
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>Show the numbers</summary>
        <table>
          <thead><tr><th scope="col">Day</th><th scope="col">Time left</th><th scope="col">Even pace</th><th scope="col">Recent pace</th></tr></thead>
          <tbody>
            {burnTableRows(data).map((entry) => (
              <tr key={entry.date}>
                <th scope="row">{longDay(entry.date)}</th>
                <td>{entry.actual === null ? "—" : formatDuration(entry.actual)}</td>
                <td>{entry.ideal === null ? "—" : formatDuration(entry.ideal)}</td>
                <td>{entry.projection === null ? "—" : formatDuration(entry.projection)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Bars and the activity grid

function Bars({ label, rows }: { label: string; rows: { name: string; percent: number; done: number; total: number }[] }) {
  return (
    <ul className="stat-bars" aria-label={label}>
      {rows.map((row) => (
        <li key={row.name}>
          <span className="stat-bar-name">{row.name}</span>
          <span className="stat-bar-track" role="progressbar" aria-label={row.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.percent}>
            <span style={{ width: `${row.percent}%` }} />
          </span>
          <span className="stat-bar-value"><strong>{row.percent}%</strong> {row.done} of {row.total}</span>
        </li>
      ))}
    </ul>
  );
}

const WEEKS = 12;

/** The 12 weeks (Monday first) ending with the week of `today`, as columns of seven days. */
export function activityWeeks(today: string): string[][] {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday 0
  const firstMonday = addDays(today, -weekday - (WEEKS - 1) * 7);
  return Array.from({ length: WEEKS }, (_, week) => Array.from({ length: 7 }, (_, day) => addDays(firstMonday, week * 7 + day)));
}

/** 0 for nothing, then 1 (up to 30 min), 2 (up to an hour), 3 (up to two hours), 4 (more). */
export function activityLevel(seconds: number): number {
  if (seconds <= 0) return 0;
  const minutes = seconds / 60;
  return minutes <= 30 ? 1 : minutes <= 60 ? 2 : minutes <= 120 ? 3 : 4;
}

function ActivityGrid({ activity, today }: { activity: Map<string, number>; today: string }) {
  const weeks = activityWeeks(today);
  const [hover, setHover] = useState<{ date: string; left: number; top: number } | null>(null);
  const days = weeks.flat().filter((date) => date <= today);
  const active = days.filter((date) => (activity.get(date) ?? 0) > 0);
  const total = active.reduce((sum, date) => sum + (activity.get(date) ?? 0), 0);
  return (
    <div className="activity">
      <p className="activity-summary">{plural(active.length, "active day")} · {formatDuration(total)} watched in the last {WEEKS} weeks</p>
      <div className="activity-frame">
        <div className="activity-grid" role="img" aria-label={`Activity over the last ${WEEKS} weeks: ${plural(active.length, "day")} with something watched, ${formatDuration(total)} in all.`} onPointerLeave={() => setHover(null)}>
          {weeks.map((week) => (
            <div key={week[0]} className="activity-week">
              {week.map((date) => {
                const seconds = activity.get(date) ?? 0;
                return (
                  <span
                    key={date}
                    className={`activity-cell level-${date > today ? "future" : activityLevel(seconds)}`}
                    onPointerEnter={(event) => {
                      if (date > today) return setHover(null);
                      const cell = event.currentTarget.getBoundingClientRect();
                      const frame = event.currentTarget.closest(".activity-frame")!.getBoundingClientRect();
                      setHover({ date, left: cell.left - frame.left + cell.width / 2, top: cell.top - frame.top });
                    }}
                  />
                );
              })}
            </div>
          ))}
        </div>
        {hover && (
          <div className="chart-tooltip activity-tooltip" style={{ left: hover.left, top: hover.top } as CSSProperties} aria-hidden="true">
            <strong>{formatDuration(activity.get(hover.date) ?? 0)}</strong> <small>{longDay(hover.date)}</small>
          </div>
        )}
      </div>
      <div className="activity-legend" aria-hidden="true">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((level) => <i key={level} className={`activity-cell level-${level}`} />)}
        <span>More</span>
      </div>
      {active.length > 0 && (
        <details className="chart-table">
          <summary>Show the days</summary>
          <table>
            <thead><tr><th scope="col">Day</th><th scope="col">Watched</th></tr></thead>
            <tbody>
              {active.map((date) => <tr key={date}><th scope="row">{longDay(date)}</th><td>{formatDuration(activity.get(date) ?? 0)}</td></tr>)}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

function Gauntlet({ list }: { list: Achievement[] }) {
  const earned = list.filter((entry) => entry.earned).length;
  return (
    <section className="stats-section" aria-labelledby="stats-achievements-title">
      <h3 id="stats-achievements-title">Achievements <span>{earned} of {list.length}</span></h3>
      <ul className="gauntlet" aria-label="Achievements">
        {list.map((entry) => (
          <li key={entry.id} className={`badge ${entry.kind} ${entry.earned ? "earned" : "locked"}`} style={{ "--badge": achievementColor(entry) } as CSSProperties}>
            <span className="badge-icon"><AchievementIcon achievement={entry} /></span>
            <span className="badge-copy">
              <strong>{entry.title}</strong>
              <small>{entry.detail}</small>
              <em>{entry.earned ? "Earned" : `${entry.done} of ${entry.total}${entry.kind === "streak" ? " days" : ""}`}</em>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------

const MCU_PHASES = STONES.map(({ phase }) => ({ phase, items: MCU_CONTENT.filter((item) => item.required && item.phase === phase) }));

function barRow(name: string, items: ContentItem[], index: ViewingIndex) {
  const stats = getStats(items, index);
  return { name, percent: stats.percent, done: stats.watchedMovies + stats.watchedSeries + stats.watchedSpecials, total: stats.movies + stats.series + stats.specials };
}

/**
 * Stats (package 3.4, `view=stats`): what has been watched, the streaks, the achievements, a
 * burn-down of the readiness hours left, completion per MCU phase and per archive, and the last 12
 * weeks of activity. Days are the viewer's own (`timeZone`, "UTC" until hydration).
 */
export function StatsPanel({
  mission,
  state,
  index,
  now,
  today,
  timeZone,
  onClose,
  onOpenWrapped,
}: {
  mission: Mission;
  state: ViewingState;
  index: ViewingIndex;
  now: number;
  /** The viewer's day in `timeZone`. */
  today: string;
  timeZone: string;
  onClose: () => void;
  /** Opens Doomsday Wrapped (3.5). */
  onOpenWrapped?: () => void;
}) {
  const dialogRef = useDialogBehavior(onClose);
  const totals = useMemo(() => watchTotals(state, index, [...UNIVERSE_CONTENT.mcu, ...UNIVERSE_CONTENT.xmen, ...UNIVERSE_CONTENT.street]), [state, index]);
  const streak = useMemo(() => streaks(state, today, timeZone), [state, today, timeZone]);
  const list = useMemo(() => achievements(state, index, today, timeZone), [state, index, today, timeZone]);
  const burn = useMemo(() => burnDown(mission, state, now, timeZone), [mission, state, now, timeZone]);
  const activity = useMemo(() => dailyActivity(state, timeZone), [state, timeZone]);
  const phases = MCU_PHASES.map(({ phase, items }) => barRow(phase, items, index));
  const universes = (["mcu", "xmen", "street"] as const).map((universe) => barRow(UNIVERSE_LABEL[universe], UNIVERSE_CONTENT[universe].filter((item) => item.required), index));

  const tiles = [
    { label: "Hours watched", value: formatDuration(totals.seconds) },
    { label: "Titles watched", value: totals.titles.toLocaleString("en-US") },
    { label: "Episodes watched", value: totals.episodes.toLocaleString("en-US") },
    { label: "Current streak", value: plural(streak.current, "day") },
    { label: "Longest streak", value: plural(streak.longest, "day") },
  ];

  return (
    <div className="confirmation-shell catchup-shell">
      <button className="confirmation-backdrop" onClick={onClose} aria-label="Close stats" />
      <section ref={dialogRef} className="catchup-dialog stats-dialog" role="dialog" aria-modal="true" aria-labelledby="stats-title" tabIndex={-1}>
        <header className="catchup-header">
          <div className="catchup-header-actions">
            <button type="button" className="account-close" onClick={onClose} aria-label="Close stats"><X size={18} /></button>
          </div>
          <p className="eyebrow"><BarChart3 size={14} /> STATS</p>
          <h2 id="stats-title">Your road to {mission.shortTitle}</h2>
        </header>
        <div className="catchup-body stats-body">
          <dl className="stat-tiles">
            {tiles.map((tile) => (
              <div key={tile.label}><dt>{tile.label}</dt><dd>{tile.value}</dd></div>
            ))}
          </dl>
          {onOpenWrapped && (
            <button type="button" className="secondary-action stats-wrapped-entry" onClick={onOpenWrapped}>
              <PartyPopper size={16} /> {mission.shortTitle} Wrapped and the share card
            </button>
          )}
          <p className="stats-note">Streaks count days with something marked as you watched it; titles marked by catch-up are in the totals but not the streaks.</p>

          <Gauntlet list={list} />

          <section className="stats-section" aria-labelledby="stats-burn-title">
            <h3 id="stats-burn-title">Required hours left</h3>
            <p className="stats-sub">{mission.shortTitle} readiness, day by day, against an even pace to {longDay(mission.releaseDate)}{burn.projection ? " and your pace over the last 14 days" : ""}.</p>
            <BurnDownChart data={burn} mission={mission} />
          </section>

          <div className="stats-columns">
            <section className="stats-section" aria-labelledby="stats-phases-title">
              <h3 id="stats-phases-title">MCU phases</h3>
              <p className="stats-sub">Required titles, by runtime watched</p>
              <Bars label="MCU phases" rows={phases} />
            </section>
            <section className="stats-section" aria-labelledby="stats-universes-title">
              <h3 id="stats-universes-title">Archives</h3>
              <p className="stats-sub">Required titles, by runtime watched</p>
              <Bars label="Archives" rows={universes} />
            </section>
          </div>

          <section className="stats-section" aria-labelledby="stats-activity-title">
            <h3 id="stats-activity-title">Last 12 weeks</h3>
            <ActivityGrid activity={activity} today={today} />
          </section>
        </div>
      </section>
    </div>
  );
}
