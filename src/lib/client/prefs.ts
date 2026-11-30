"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { Universe } from "@/lib/content";

/**
 * Per-device preferences (plan §4.6), kept in localStorage behind `useSyncExternalStore`, as
 * `pace-planner.tsx` does. The server and the first client render always use the defaults (the
 * server cannot read localStorage), and the stored values take over straight after hydration.
 *
 * When localStorage is unavailable (blocked, private mode, quota), a choice still applies for the
 * rest of the visit: it is kept in memory instead.
 */

export const VIEW_MODE_KEY = "doomflix.view.mode";
export const COLLAPSED_KEY = "doomflix.view.collapsed.v1";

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
    if (event.key === null || event.key.startsWith("doomflix.view.")) listener();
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
