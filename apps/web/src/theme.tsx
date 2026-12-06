import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import type { ITheme } from "@xterm/xterm";

/**
 * PalmTTY presentation state.
 *
 * `glisse` owns the material; this module owns the two independent choices
 * that feed it: the resolved light/dark appearance (Glisse reads `data-theme`)
 * and the resolved render quality (Glisse reads `data-glisse-refraction`).
 * Nothing here touches Workspace, Session, authentication or Worker state.
 */

export type Appearance = "light" | "dark" | "system";
export type ResolvedAppearance = "light" | "dark";
export type RenderMode = "auto" | "full" | "reduced";
export type ResolvedRenderMode = "full" | "reduced";

const APPEARANCE_STORAGE_KEY = "palmtty.appearance";
const RENDER_STORAGE_KEY = "palmtty.render-mode";
const DEFAULT_APPEARANCE: Appearance = "system";
const DEFAULT_RENDER_MODE: RenderMode = "auto";

export const APPEARANCE_OPTIONS: readonly Appearance[] = [
  "light",
  "dark",
  "system"
];
export const RENDER_MODE_OPTIONS: readonly RenderMode[] = [
  "auto",
  "full",
  "reduced"
];

const DARK_QUERY = "(prefers-color-scheme: dark)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function isAppearance(value: string | null): value is Appearance {
  return value === "light" || value === "dark" || value === "system";
}

function isRenderMode(value: string | null): value is RenderMode {
  return value === "auto" || value === "full" || value === "reduced";
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The current page still keeps the selected appearance in memory.
  }
}

function storedAppearance(): Appearance {
  const value = readStorage(APPEARANCE_STORAGE_KEY);
  return isAppearance(value) ? value : DEFAULT_APPEARANCE;
}

function storedRenderMode(): RenderMode {
  const value = readStorage(RENDER_STORAGE_KEY);
  return isRenderMode(value) ? value : DEFAULT_RENDER_MODE;
}

function systemPrefersDark(): boolean {
  return window.matchMedia(DARK_QUERY).matches;
}

export function resolveAppearance(appearance: Appearance): ResolvedAppearance {
  if (appearance === "system") return systemPrefersDark() ? "dark" : "light";
  return appearance;
}

/**
 * `auto` follows the operating system's reduced-motion setting. Refraction is
 * the expensive half of liquid glass, so a phone that asked for less motion
 * also gets the flat material instead of a frame-rate tax.
 */
export function resolveRenderMode(
  mode: RenderMode,
  reducedMotion: boolean
): ResolvedRenderMode {
  if (mode === "auto") return reducedMotion ? "reduced" : "full";
  return mode;
}

function applyDocumentAppearance(
  appearance: ResolvedAppearance,
  renderMode: ResolvedRenderMode
): void {
  const root = document.documentElement;
  root.dataset.theme = appearance;
  root.dataset.render = renderMode;
  root.style.colorScheme = appearance;
  if (renderMode === "reduced") {
    root.setAttribute("data-glisse-refraction", "off");
  } else {
    root.removeAttribute("data-glisse-refraction");
  }
  // Browser chrome follows the same token the page uses; no second palette.
  const themeColor = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (themeColor) {
    const background = getComputedStyle(root).getPropertyValue("--bg-base").trim();
    if (background) themeColor.content = background;
  }
}

function applyDocumentMotionState(reducedMotion: boolean): void {
  document.documentElement.dataset.motion = document.hidden
    ? "paused"
    : reducedMotion
      ? "reduced"
      : "full";
}

/** Runs before React renders so the first paint already has the right theme. */
export function initializeThemeDocument(): void {
  const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY).matches;
  const appearance = storedAppearance();
  applyDocumentAppearance(
    resolveAppearance(appearance),
    resolveRenderMode(storedRenderMode(), reducedMotion)
  );
  applyDocumentMotionState(reducedMotion);
}

const TERMINAL_THEMES: Record<ResolvedAppearance, ITheme> = {
  dark: {
    background: "#080a0d",
    foreground: "#f1f4f8",
    cursor: "#ffffff",
    cursorAccent: "#080a0d",
    selectionBackground: "#0b8aff55",
    black: "#11161c",
    red: "#fe5b58",
    green: "#34d399",
    yellow: "#f4ba00",
    blue: "#3aa2ff",
    magenta: "#c58cff",
    cyan: "#39d0cf",
    white: "#d9e1ea",
    brightBlack: "#66717e",
    brightRed: "#ff7b78",
    brightGreen: "#63e6ae",
    brightYellow: "#ffd35a",
    brightBlue: "#70bcff",
    brightMagenta: "#d9a9ff",
    brightCyan: "#78e4e2",
    brightWhite: "#ffffff"
  },
  light: {
    background: "#f6f8fb",
    foreground: "#1b2b3d",
    cursor: "#0b72d5",
    cursorAccent: "#f6f8fb",
    selectionBackground: "#0b8aff33",
    black: "#263442",
    red: "#c84642",
    green: "#138a52",
    yellow: "#9a6d00",
    blue: "#0b72d5",
    magenta: "#8154b3",
    cyan: "#167d86",
    white: "#e6ebf1",
    brightBlack: "#637180",
    brightRed: "#de5d58",
    brightGreen: "#22a96b",
    brightYellow: "#b88400",
    brightBlue: "#238ee8",
    brightMagenta: "#9869c9",
    brightCyan: "#2499a4",
    brightWhite: "#ffffff"
  }
};

type ThemeContextValue = {
  appearance: Appearance;
  setAppearance(appearance: Appearance): void;
  resolvedAppearance: ResolvedAppearance;
  renderMode: RenderMode;
  setRenderMode(mode: RenderMode): void;
  resolvedRenderMode: ResolvedRenderMode;
  reducedMotion: boolean;
  terminalTheme: ITheme;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>(storedAppearance);
  const [renderMode, setRenderModeState] = useState<RenderMode>(storedRenderMode);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches
  );

  const resolvedAppearance: ResolvedAppearance =
    appearance === "system" ? (systemDark ? "dark" : "light") : appearance;
  const resolvedRenderMode = resolveRenderMode(renderMode, reducedMotion);

  useEffect(() => {
    applyDocumentAppearance(resolvedAppearance, resolvedRenderMode);
  }, [resolvedAppearance, resolvedRenderMode]);

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const onChange = () => setSystemDark(media.matches);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    const media = window.matchMedia(REDUCED_MOTION_QUERY);

    const applyMotionState = () => {
      setReducedMotion(media.matches);
      applyDocumentMotionState(media.matches);
    };

    applyMotionState();
    document.addEventListener("visibilitychange", applyMotionState);
    media.addEventListener?.("change", applyMotionState);

    return () => {
      document.removeEventListener("visibilitychange", applyMotionState);
      media.removeEventListener?.("change", applyMotionState);
    };
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === APPEARANCE_STORAGE_KEY && isAppearance(event.newValue)) {
        setAppearanceState(event.newValue);
      }
      if (event.key === RENDER_STORAGE_KEY && isRenderMode(event.newValue)) {
        setRenderModeState(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      appearance,
      setAppearance(next) {
        setAppearanceState(next);
        writeStorage(APPEARANCE_STORAGE_KEY, next);
      },
      resolvedAppearance,
      renderMode,
      setRenderMode(next) {
        setRenderModeState(next);
        writeStorage(RENDER_STORAGE_KEY, next);
      },
      resolvedRenderMode,
      reducedMotion,
      terminalTheme: TERMINAL_THEMES[resolvedAppearance]
    }),
    [appearance, resolvedAppearance, renderMode, resolvedRenderMode, reducedMotion]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
