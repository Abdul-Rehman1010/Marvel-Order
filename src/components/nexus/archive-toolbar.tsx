import { Search } from "lucide-react";
import type { Dispatch, RefObject, SetStateAction } from "react";

import type { Universe } from "@/lib/content";

export type RequirementFilter = "all" | "doomsday" | "optional";
export type FormatFilter = "all" | "movie" | "series" | "special";
/** "Unwatched" is every title still to do (neither watched nor skipped); "Skipped" is the skipped ones. */
export type ProgressFilter = "all" | "unwatched" | "skipped";

export function ArchiveToolbar({
  universe,
  searchQuery,
  setSearchQuery,
  searchInputRef,
  requirementFilter,
  setRequirementFilter,
  formatFilter,
  setFormatFilter,
  progressFilter,
  setProgressFilter,
}: {
  universe: Universe;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  searchInputRef: RefObject<HTMLInputElement | null>;
  requirementFilter: RequirementFilter;
  setRequirementFilter: Dispatch<SetStateAction<RequirementFilter>>;
  formatFilter: FormatFilter;
  setFormatFilter: Dispatch<SetStateAction<FormatFilter>>;
  progressFilter: ProgressFilter;
  setProgressFilter: Dispatch<SetStateAction<ProgressFilter>>;
}) {
  return (
    <div className="archive-heading">
      <div><p className="eyebrow">ARCHIVE // {universe === "mcu" ? "MARVEL CINEMATIC UNIVERSE" : universe === "xmen" ? "LEGACY MUTANT UNIVERSE" : "NEW YORK STREET-LEVEL CONTINUITY"}</p><h2>{universe === "mcu" ? "The Infinity & Multiverse Sagas" : universe === "xmen" ? "The X-Men Film Timeline" : "The Street-Level Saga"}</h2></div>
      <div className="archive-tools">
        <label className="search-field"><Search size={16} /><span className="sr-only">Search this archive</span><input ref={searchInputRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search this archive" /></label>
        <div className="filter-groups">
          <div className="filter-group"><span>Mission</span><div className="filter-row" role="group" aria-label="Filter by Doomsday necessity">
            {([['all', 'All'], ['doomsday', 'Necessary for Doomsday'], ['optional', 'Optional']] as [RequirementFilter, string][]).map(([value, label]) => <button key={value} aria-pressed={requirementFilter === value} disabled={universe === "street" && value === "doomsday"} title={universe === "street" && value === "doomsday" ? "Street-Level entries do not count toward Doomsday readiness" : undefined} className={requirementFilter === value ? "active" : ""} onClick={() => setRequirementFilter(value)}>{label}</button>)}
          </div></div>
          <div className="filter-group"><span>Format</span><div className="filter-row" role="group" aria-label="Filter by format">
            {([['all', 'All'], ['movie', 'Movies'], ['series', 'TV shows'], ['special', 'Specials']] as [FormatFilter, string][]).map(([value, label]) => <button key={value} aria-pressed={formatFilter === value} className={formatFilter === value ? "active" : ""} onClick={() => setFormatFilter(value)}>{label}</button>)}
          </div></div>
          <div className="filter-group"><span>Progress</span><div className="filter-row progress-filter" role="group" aria-label="Filter by viewing progress">
            {([['unwatched', 'Unwatched'], ['skipped', 'Skipped']] as [ProgressFilter, string][]).map(([value, label]) => <button key={value} aria-pressed={progressFilter === value} className={progressFilter === value ? "active" : ""} onClick={() => setProgressFilter((current) => (current === value ? "all" : value))}>{label}</button>)}
          </div></div>
        </div>
      </div>
    </div>
  );
}
