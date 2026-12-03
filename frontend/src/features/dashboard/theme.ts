import { useState } from "react";

export type Theme = "light" | "dark";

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

/** The dashboard's colour theme: the operator's last choice, else the system setting. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Not saved; the choice lasts until the page closes.
    }
  };
  return { theme, toggle };
}
