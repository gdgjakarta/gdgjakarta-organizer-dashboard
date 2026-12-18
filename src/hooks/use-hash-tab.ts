"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Syncs a page's active tab with the URL `#hash` so refreshing or sharing the URL
 * preserves the selected tab without triggering hydration mismatches or scroll jumps.
 */
export function useHashTab<T extends string = string>(
  defaultTab: T,
  validTabs?: readonly T[],
): [T, (nextTab: string) => void] {
  const [activeTab, setActiveTab] = useState<T>(defaultTab);
  const validTabsRef = useRef(validTabs);
  validTabsRef.current = validTabs;

  const isAllowed = useCallback((candidate: string): candidate is T => {
    if (!candidate) return false;
    const allowed = validTabsRef.current;
    return !allowed || allowed.includes(candidate as T);
  }, []);

  useEffect(() => {
    const syncFromHash = () => {
      if (typeof window === "undefined") return;
      const raw = decodeURIComponent(window.location.hash.replace(/^#/, "").trim());
      if (isAllowed(raw)) {
        setActiveTab(raw);
      }
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [isAllowed]);

  const setHashTab = useCallback(
    (nextTab: string) => {
      if (!isAllowed(nextTab)) return;
      setActiveTab(nextTab);
      if (typeof window !== "undefined") {
        const nextUrl = `${window.location.pathname}${window.location.search}#${encodeURIComponent(nextTab)}`;
        window.history.replaceState(null, "", nextUrl);
      }
    },
    [isAllowed],
  );

  return [activeTab, setHashTab];
}
