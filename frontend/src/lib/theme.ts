import { useState } from "react";

export type Theme = "light" | "dark";

// Same key as before the move, so a choice saved earlier still applies.
const KEY = "citysight.theme";

function initialTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Blocked storage: follow the system.
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The colour theme: the user's last choice, else the system setting. */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const setTheme = (next: Theme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Not saved; the choice lasts until the page closes.
    }
  };
  return { theme, setTheme };
}
