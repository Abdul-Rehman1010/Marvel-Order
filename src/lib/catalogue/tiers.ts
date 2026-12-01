/**
 * Tiers (package 3.2). Every `required` title is `essential` or `recommended`; every other title is
 * `optional`. The tier only matters for the Essential path (triage): a recommended title still counts
 * toward Doomsday readiness and locks exactly like any required title.
 *
 * The owner's final list (2026-12-01): 40 essential titles, 31 MCU and 9 X-Men. The other 15
 * required MCU and X-Men titles are recommended. Required Street-Level titles are recommended too,
 * though triage never touches them (they are not part of Doomsday readiness).
 *
 * Imports are relative so scripts can load this file without the `@/` alias.
 */
import type { ContentItem } from "./types";

export type Tier = "essential" | "recommended" | "optional";

export const ESSENTIAL_IDS: ReadonlySet<string> = new Set([
  // MCU
  "iron-man",
  "captain-america-first-avenger",
  "avengers",
  "winter-soldier",
  "guardians-1",
  "age-of-ultron",
  "civil-war",
  "doctor-strange",
  "thor-ragnarok",
  "black-panther",
  "infinity-war",
  "ant-man-wasp",
  "endgame",
  "far-from-home",
  "wandavision",
  "falcon-winter-soldier",
  "loki-1",
  "black-widow",
  "shang-chi",
  "no-way-home",
  "multiverse-of-madness",
  "wakanda-forever",
  "quantumania",
  "loki-2",
  "the-marvels",
  "agatha",
  "brave-new-world",
  "thunderbolts",
  "fantastic-four-first-steps",
  "brand-new-day",
  "visionquest",
  // X-Men
  "xmen-2000",
  "x2",
  "last-stand",
  "first-class",
  "days-future-past",
  "deadpool",
  "logan",
  "deadpool-2",
  "deadpool-wolverine",
]);

export function tierOf(item: Pick<ContentItem, "id" | "required">): Tier {
  if (!item.required) return "optional";
  return ESSENTIAL_IDS.has(item.id) ? "essential" : "recommended";
}

export function isEssential(item: Pick<ContentItem, "id" | "required">): boolean {
  return tierOf(item) === "essential";
}
