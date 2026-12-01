import { LayoutGrid, LayoutList, List, Search, SlidersHorizontal, X } from "lucide-react";
import type { Dispatch, RefObject, SetStateAction } from "react";

import type { ViewMode } from "@/lib/client/prefs";
import type { Universe } from "@/lib/content";
import { useDialogBehavior } from "@/lib/use-motion";

export type RequirementFilter = "all" | "doomsday" | "essential" | "optional";
export type FormatFilter = "all" | "movie" | "series" | "special";
/** "Unwatched" is every title still to do (neither watched nor skipped); "Skipped" is the skipped ones. */
export type ProgressFilter = "all" | "unwatched" | "skipped";

export type ArchiveFilters = {
  requirementFilter: RequirementFilter;
  setRequirementFilter: Dispatch<SetStateAction<RequirementFilter>>;
  formatFilter: FormatFilter;
  setFormatFilter: Dispatch<SetStateAction<FormatFilter>>;
  progressFilter: ProgressFilter;
  setProgressFilter: Dispatch<SetStateAction<ProgressFilter>>;
};

const ARCHIVE_TITLE: Record<Universe, string> = { mcu: "MCU archive", xmen: "X-Men archive", street: "Street-Level archive" };

/** How many of the three filters are not on "All" (the phone's Filters button shows it). */
export function activeFilterCount({ requirementFilter, formatFilter, progressFilter }: Pick<ArchiveFilters, "requirementFilter" | "formatFilter" | "progressFilter">) {
  return [requirementFilter, formatFilter, progressFilter].filter((value) => value !== "all").length;
}

type Option<T extends string> = { value: T; label: string; title?: string; disabled?: boolean };

/** A segmented control whose label sits inside its own border, so it can never drift away from its buttons. */
function Segmented<T extends string>({
  label,
  groupLabel,
  options,
  value,
  onSelect,
  className = "",
}: {
  label: string;
  groupLabel: string;
  options: Option<T>[];
  value: T;
  onSelect: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={`segmented ${className}`} role="group" aria-label={groupLabel}>
      <span className="segmented-label" aria-hidden="true">{label}</span>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={option.disabled}
          title={option.title}
          onClick={() => onSelect(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** Mission, Format and Progress. Progress buttons toggle: pressing the active one goes back to everything. */
function FilterGroups({ universe, filters }: { universe: Universe; filters: ArchiveFilters }) {
  const { requirementFilter, setRequirementFilter, formatFilter, setFormatFilter, progressFilter, setProgressFilter } = filters;
  return (
    <>
      <Segmented
        label="Mission"
        groupLabel="Filter by Doomsday necessity"
        value={requirementFilter}
        onSelect={setRequirementFilter}
        options={[
          { value: "all", label: "All" },
          {
            value: "doomsday",
            label: "Doomsday",
            title: universe === "street" ? "Street-Level entries do not count toward Doomsday readiness" : "Necessary for Doomsday",
            disabled: universe === "street",
          },
          {
            value: "essential",
            label: "Essential",
            title: universe === "street" ? "Street-Level entries are not on the Essential path" : "On the Essential path (3.2)",
            disabled: universe === "street",
          },
          { value: "optional", label: "Optional" },
        ]}
      />
      <Segmented
        label="Format"
        groupLabel="Filter by format"
        value={formatFilter}
        onSelect={setFormatFilter}
        options={[
          { value: "all", label: "All" },
          { value: "movie", label: "Movies" },
          { value: "series", label: "TV shows" },
          { value: "special", label: "Specials" },
        ]}
      />
      <Segmented
        label="Progress"
        groupLabel="Filter by viewing progress"
        value={progressFilter}
        onSelect={(value) => setProgressFilter((current) => (current === value ? "all" : value))}
        options={[
          { value: "unwatched", label: "Unwatched" },
          { value: "skipped", label: "Skipped" },
        ]}
      />
    </>
  );
}

const VIEW_OPTIONS: { mode: ViewMode; label: string; Icon: typeof List }[] = [
  { mode: "cards", label: "Cards", Icon: LayoutList },
  { mode: "compact", label: "Compact", Icon: List },
  { mode: "posters", label: "Posters", Icon: LayoutGrid },
];

/** Phones: the filters in a sheet, applied as they are pressed. */
function FilterSheet({
  universe,
  filters,
  shownCount,
  onReset,
  onClose,
}: {
  universe: Universe;
  filters: ArchiveFilters;
  shownCount: number;
  onReset: () => void;
  onClose: () => void;
}) {
  const sheetRef = useDialogBehavior(onClose);
  const active = activeFilterCount(filters);
  return (
    <div className="confirmation-shell filter-sheet-shell">
      <button type="button" className="confirmation-backdrop" onClick={onClose} aria-label="Close filters" tabIndex={-1} />
      <section ref={sheetRef} className="filter-sheet" role="dialog" aria-modal="true" aria-labelledby="filter-sheet-title" tabIndex={-1}>
        <div className="filter-sheet-head">
          <h2 id="filter-sheet-title">Filters</h2>
          <button type="button" className="filter-sheet-close" onClick={onClose} aria-label="Close filters"><X size={18} /></button>
        </div>
        <div className="filter-sheet-groups">
          <FilterGroups universe={universe} filters={filters} />
        </div>
        <div className="filter-sheet-actions">
          <button type="button" className="secondary-action" onClick={onReset} disabled={!active}>Reset</button>
          <button type="button" className="primary-action" onClick={onClose} data-autofocus>
            Show {shownCount} {shownCount === 1 ? "title" : "titles"}
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * The archive toolbar (package 2.7): one sticky row with the archive's name and count, search,
 * the three filters as segmented controls, and the view-mode switch. Below 820 px the filters move
 * into a sheet behind a "Filters" button that shows how many are active.
 */
export function ArchiveToolbar({
  universe,
  shownCount,
  totalCount,
  searchQuery,
  setSearchQuery,
  searchInputRef,
  filters,
  viewMode,
  onViewMode,
  filtersOpen,
  onFiltersOpen,
  onResetFilters,
}: {
  universe: Universe;
  shownCount: number;
  totalCount: number;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  searchInputRef: RefObject<HTMLInputElement | null>;
  filters: ArchiveFilters;
  viewMode: ViewMode;
  onViewMode: (mode: ViewMode) => void;
  /** The phone filter sheet. Kept by the shell, so keyboard shortcuts know a dialog is open. */
  filtersOpen: boolean;
  onFiltersOpen: (open: boolean) => void;
  /** Clears the three filters (not the search). */
  onResetFilters: () => void;
}) {
  const active = activeFilterCount(filters);
  return (
    <>
      <div className="archive-toolbar">
        <div className="archive-title">
          <h2>{ARCHIVE_TITLE[universe]}</h2>
          <span className="archive-count" aria-live="polite">
            {shownCount === totalCount ? `${totalCount} titles` : `${shownCount} of ${totalCount} titles`}
          </span>
        </div>
        <label className="search-field">
          <Search size={16} />
          <span className="sr-only">Search this archive</span>
          <input ref={searchInputRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search titles" />
        </label>
        <div className="archive-filters">
          <FilterGroups universe={universe} filters={filters} />
        </div>
        <button
          type="button"
          className={`filters-button${active ? " has-active" : ""}`}
          aria-haspopup="dialog"
          aria-label={active ? `Filters, ${active} active` : "Filters"}
          onClick={() => onFiltersOpen(true)}
        >
          <SlidersHorizontal size={16} />
          <span>Filters</span>
          {active > 0 && <span className="filters-count" aria-hidden="true">{active}</span>}
        </button>
        <div className="view-switch" role="group" aria-label="View mode">
          {VIEW_OPTIONS.map(({ mode, label, Icon }) => (
            <button key={mode} type="button" aria-pressed={viewMode === mode} aria-label={label} title={label} onClick={() => onViewMode(mode)}>
              <Icon size={17} />
            </button>
          ))}
        </div>
      </div>
      {filtersOpen && (
        <FilterSheet universe={universe} filters={filters} shownCount={shownCount} onReset={onResetFilters} onClose={() => onFiltersOpen(false)} />
      )}
    </>
  );
}
