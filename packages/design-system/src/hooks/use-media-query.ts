"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Phones: below this the workspace layouts stack their panels instead of placing them side by side. */
export const PHONE_QUERY = "(max-width: 767px)";

/**
 * Whether a CSS media query matches, kept current as it changes (resize, rotation, input device).
 * Server render and first paint assume it doesn't match; it is read right after hydration.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
