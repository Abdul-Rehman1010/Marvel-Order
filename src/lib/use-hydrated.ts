import { useSyncExternalStore } from "react";

function subscribeNever() {
  return () => {};
}

/**
 * False on the server and during the first client render (hydration), true from then on. Values
 * that depend on the viewer's clock or time zone use it, so the first client render produces the
 * same HTML as the server (2.4 step C) and the real value follows straight after.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
