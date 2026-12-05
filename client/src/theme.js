// Light/dark theme. The first choice follows the OS; a toggle in the header
// overrides it and is remembered. index.html applies it before first paint.
import { useSyncExternalStore } from "react";

const KEY = "pulse_theme";
const listeners = new Set();
const current = () => (document.documentElement.classList.contains("dark") ? "dark" : "light");

export function setTheme(theme) {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#16171c" : "#5a3bd0");
    try {
        localStorage.setItem(KEY, theme);
    } catch {
        /* private mode */
    }
    listeners.forEach(fn => fn());
}

const subscribe = fn => {
    listeners.add(fn);
    return () => listeners.delete(fn);
};

export const useTheme = () => useSyncExternalStore(subscribe, current);
