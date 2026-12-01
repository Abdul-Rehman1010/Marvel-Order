"use client";

import { Fragment } from "react";

import { ACTIVE_MISSION, missionCaption, type Mission } from "@/lib/missions";
import { usePrefersReducedMotion } from "@/lib/use-motion";

type Unit = "days" | "hours" | "minutes" | "seconds";

function FlapDigit({ value }: { value: string }) {
  const reduced = usePrefersReducedMotion();
  return (
    <span className="flap-digit" aria-hidden="true">
      {reduced ? value : <span key={value} className="flap-digit-face">{value}</span>}
    </span>
  );
}

function FlapUnit({ unit, value }: { unit: Unit; value: number | null }) {
  const label = value === null ? "--" : String(value).padStart(2, "0");
  return (
    <div className="flap-unit">
      <div className="flap-digits">
        {label.split("").map((digit, index) => (
          <FlapDigit key={index} value={digit} />
        ))}
      </div>
      <span className="flap-label">{unit.slice(0, 3)}</span>
    </div>
  );
}

/** The countdown has reached zero (it stops there). */
export function hasArrived(countdown: Record<Unit, number> | null): boolean {
  return countdown !== null && countdown.days + countdown.hours + countdown.minutes + countdown.seconds === 0;
}

/**
 * `countdown` is `null` on the server and during hydration (2.4 step C): the digits read "--" until
 * the browser's own clock takes over, so the server HTML never shows a time that is already wrong.
 * Once it reaches zero the clock reads "DOOMSDAY IS HERE" (3.1). The title, the word and the date
 * come from the mission (src/lib/missions.ts).
 */
export function DoomClock({ countdown, compact = false, mission = ACTIVE_MISSION }: { countdown: Record<Unit, number> | null; compact?: boolean; mission?: Mission }) {
  const units: Unit[] = ["days", "hours", "minutes", "seconds"];
  const arrived = hasArrived(countdown);
  const word = mission.shortTitle.toUpperCase();
  const srText = arrived
    ? `${mission.title} is here`
    : countdown
      ? `${countdown.days} days, ${countdown.hours} hours, ${countdown.minutes} minutes, ${countdown.seconds} seconds until ${mission.title}`
      : `Counting down to ${mission.title}`;
  return (
    <div className={`doom-clock${compact ? " compact" : ""}${arrived ? " arrived" : ""}`}>
      <div className="doom-clock-head">
        <span className="pulse-dot" /> {arrived ? "NOW SHOWING" : `${word} ARRIVES`}
      </div>
      {arrived && <p className="doom-clock-arrived" aria-hidden="true">{word} IS HERE</p>}
      <div className="flap-row">
        {units.map((unit, index) => (
          <Fragment key={unit}>
            {index > 0 && <span className="flap-colon" aria-hidden="true">:</span>}
            <FlapUnit unit={unit} value={countdown ? countdown[unit] : null} />
          </Fragment>
        ))}
      </div>
      <p className="doom-clock-caption">{missionCaption(mission)}</p>
      <span className="sr-only">{srText}</span>
    </div>
  );
}
