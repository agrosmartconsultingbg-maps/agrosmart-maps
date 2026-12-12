"use client";

import { useCallback, useState } from "react";

export type MapTheme = "light" | "dark";

const STORAGE_KEY = "agrosmart-map-theme";

function readStoredTheme(): MapTheme {
  if (typeof window === "undefined") return "light";
  return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
}

export function useMapTheme() {
  const [theme, setThemeState] = useState<MapTheme>(readStoredTheme);
  const setTheme = useCallback((next: MapTheme) => {
    window.localStorage.setItem(STORAGE_KEY, next);
    setThemeState(next);
  }, []);
  return [theme, setTheme] as const;
}
