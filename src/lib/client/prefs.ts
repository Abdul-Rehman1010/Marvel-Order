"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { Universe } from "@/lib/content";
import { DEFAULT_BUDGET, type Budget } from "@/lib/engine/schedule";

/**
 * Per-device preferences (plan §4.6), kept in localStorage behind `useSyncExternalStore`. The
 * server and the first client render always use the defaults (the server cannot read
 * localStorage), and the stored values take over straight after hydration.
 *
 * When localStorage is unavailable (blocked, private mode, quota), a choice still applies for the
 * rest of the visit: it is kept in memory instead.
 */

export const VIEW_MODE_KEY = "doomflix.view.mode";
export const COLLAPSED_KEY = "doomflix.view.collapsed.v1";
/** The Plan's viewing budget (3.3): `{ weekdayMinutes, weekendMinutes }`. */
export const PLAN_BUDGET_KEY = "doomflix.plan.budget.v1";
/** The one nightly figure the pace planner kept before 3.3; read once as the budget's starting value. */
export const LEGACY_NIGHTLY_KEY = "doomflix.pace.nightlyMinutes";

/** The longest budget a day can have: 12 hours. */
export const MAX_BUDGET_MINUTES = 720;

const budgetMinutes = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.min(MAX_BUDGET_MINUTES, Math.round(value)) : null;

/** The stored budget; else the old nightly figure for every day; else 2 hours a day. */
export function parseBudget(raw: string | null, legacyNightly: string | null = null): Budget {
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw);
      if (value && typeof value === "object") {
        const weekday = budgetMinutes((value as Record<string, unknown>).weekdayMinutes);
        const weekend = budgetMinutes((value as Record<string, unknown>).weekendMinutes);
        if (weekday !== null && weekend !== null) return { weekdayMinutes: weekday, weekendMinutes: weekend };
      }
    } catch {
      // Not JSON: fall through to the defaults.
    }
  }
  const nightly = legacyNightly ? budgetMinutes(Number(legacyNightly)) : null;
  return nightly ? { weekdayMinutes: nightly, weekendMinutes: nightly } : DEFAULT_BUDGET;
}

/** The archive's three layouts (package 2.7). */
export type ViewMode = "cards" | "compact" | "posters";
export const VIEW_MODES: readonly ViewMode[] = ["cards", "compact", "posters"];
export const DEFAULT_VIEW_MODE: ViewMode = "cards";

/** Explicit open/closed choices for phase groups, keyed by `phaseKey`. A phase with no entry uses its default. */
export type CollapsedPhases = Readonly<Record<string, boolean>>;

export function parseViewMode(raw: string | null): ViewMode {
  return VIEW_MODES.includes(raw as ViewMode) ? (raw as ViewMode) : DEFAULT_VIEW_MODE;
}

export function parseCollapsed(raw: string | null): CollapsedPhases {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"));
  } catch {
    return {};
  }
}

/** The key one phase group is stored under: its universe and its phase name. */
export function phaseKey(universe: Universe, phase: string) {
  return `${universe}:${phase}`;
}

// Values written while localStorage refused them; they win over storage for this visit.
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function readPref(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed a preference.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith("doomflix.view.") || event.key.startsWith("doomflix.plan.")) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The raw stored string; `null` on the server and during hydration. Strings keep the snapshot stable. */
function useStoredPref(key: string) {
  return useSyncExternalStore(
    subscribe,
    () => readPref(key),
    () => null,
  );
}

/** The archive's view mode and a setter that stores it. */
export function useViewMode(): [ViewMode, (mode: ViewMode) => void] {
  const raw = useStoredPref(VIEW_MODE_KEY);
  const setMode = useCallback((mode: ViewMode) => writePref(VIEW_MODE_KEY, mode), []);
  return [parseViewMode(raw), setMode];
}

/** The stored open/closed choices for phase groups, and a setter for one of them. */
export function useCollapsedPhases(): [CollapsedPhases, (key: string, collapsed: boolean) => void] {
  const raw = useStoredPref(COLLAPSED_KEY);
  const choices = useMemo(() => parseCollapsed(raw), [raw]);
  const setCollapsed = useCallback((key: string, collapsed: boolean) => {
    const current = parseCollapsed(readPref(COLLAPSED_KEY));
    writePref(COLLAPSED_KEY, JSON.stringify({ ...current, [key]: collapsed }));
  }, []);
  return [choices, setCollapsed];
}

/** The Plan's viewing budget (3.3) and a setter that stores it. 2 hours a day until hydration. */
export function usePlanBudget(): [Budget, (budget: Budget) => void] {
  const raw = useStoredPref(PLAN_BUDGET_KEY);
  const legacy = useStoredPref(LEGACY_NIGHTLY_KEY);
  const budget = useMemo(() => parseBudget(raw, legacy), [raw, legacy]);
  const setBudget = useCallback((next: Budget) => writePref(PLAN_BUDGET_KEY, JSON.stringify(parseBudget(JSON.stringify(next)))), []);
  return [budget, setBudget];
}
