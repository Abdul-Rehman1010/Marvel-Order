/**
 * Missions (package 3.1): the date the app counts down to, the title it ends on, and the titles
 * that make a viewer ready for it. One mission today, Avengers: Doomsday; "Road to Secret Wars"
 * (5.4) adds the second.
 *
 * A mission's READINESS SET is every `required` title in its universes released before the
 * mission date, leaving out the finale itself. Readiness (the ring, "required time left", the
 * "Doomsday protocol complete" milestone) is measured over that set only. The finale is an
 * ordinary catalogue title: it locks behind its prerequisites and its release date like any other.
 *
 * Pure: no I/O, no clock. Imports are relative so scripts can load this file without the `@/` alias.
 */
import { CONTENT_BY_ID, UNIVERSE_CONTENT } from "./catalogue";
import type { ContentItem, Universe } from "./catalogue/types";
import { releaseMoment } from "./engine/release";
import type { ViewingIndex } from "./engine/state";
import { getStats, type Stats } from "./engine/stats";

export type Mission = {
  id: string;
  /** "Avengers: Doomsday" */
  title: string;
  /** "Doomsday": the word the dashboard uses ("Doomsday readiness", "to Doomsday"). */
  shortTitle: string;
  /** The catalogue id of the title the mission ends on. */
  finaleContentId: string;
  /** `YYYY-MM-DD`, the finale's release date. */
  releaseDate: string;
  /** The universes whose required titles count toward readiness. */
  universes: Universe[];
};

export const DOOMSDAY: Mission = {
  id: "doomsday",
  title: "Avengers: Doomsday",
  shortTitle: "Doomsday",
  finaleContentId: "avengers-doomsday",
  releaseDate: "2026-12-18",
  universes: ["mcu", "xmen"],
};

export const MISSIONS: readonly Mission[] = [DOOMSDAY];

/** The mission the dashboard shows. */
export const ACTIVE_MISSION: Mission = DOOMSDAY;

const readinessCache = new Map<string, ContentItem[]>();

/** The titles readiness is measured over, in universe order then release order. */
export function readinessSet(mission: Mission): ContentItem[] {
  let set = readinessCache.get(mission.id);
  if (!set) {
    set = mission.universes.flatMap((universe) =>
      UNIVERSE_CONTENT[universe].filter(
        (item) => item.required && item.id !== mission.finaleContentId && item.releaseDate < mission.releaseDate,
      ),
    );
    readinessCache.set(mission.id, set);
  }
  return set;
}

/** True when `item` counts toward the mission's readiness. */
export function countsTowardReadiness(mission: Mission, item: Pick<ContentItem, "id">): boolean {
  return readinessSet(mission).some((candidate) => candidate.id === item.id);
}

/** Readiness: the stats of the readiness set (skips cleared, pending series left out, as `getStats`). */
export function missionStats(mission: Mission, index: ViewingIndex): Stats {
  return getStats(readinessSet(mission), index);
}

/** The finale's catalogue entry. */
export function missionFinale(mission: Mission): ContentItem {
  const finale = CONTENT_BY_ID.get(mission.finaleContentId);
  if (!finale) throw new Error(`Mission "${mission.id}" names finale "${mission.finaleContentId}", which is not in the catalogue.`);
  return finale;
}

/** True for any mission's finale. */
export function isMissionFinale(item: Pick<ContentItem, "id">): boolean {
  return MISSIONS.some((mission) => mission.finaleContentId === item.id);
}

/** The instant the finale is out: 00:00 UTC on the mission date, the same clock the release lock uses. */
export function missionMoment(mission: Mission): number {
  return releaseMoment(mission);
}

/**
 * Midnight at the start of the mission date in the viewer's time zone: what the countdown reaches
 * zero at. Only call it in the browser after hydration; the server and the first client render
 * use `missionMoment` so both agree (2.4 step C).
 */
export function missionLocalMoment(mission: Mission): number {
  return new Date(`${mission.releaseDate}T00:00:00`).getTime();
}

const CAPTION_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** The clock's caption: "AVENGERS: DOOMSDAY · DEC 18 2026". */
export function missionCaption(mission: Mission): string {
  const date = CAPTION_DATE.format(new Date(`${mission.releaseDate}T00:00:00Z`)).replace(",", "");
  return `${mission.title} · ${date}`.toUpperCase();
}
