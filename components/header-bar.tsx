"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ScenarioPreset } from "@/lib/git/types";
import {
  EyeIcon,
  GitBranchIcon,
  MonitorIcon,
  MoonIcon,
  RedoIcon,
  ResetIcon,
  SunIcon,
  UndoIcon,
} from "./icons";

export type ThemePreference = "system" | "light" | "dark";

const THEME_CHANGE_EVENT = "git-sim-theme-change";

interface HeaderBarProps {
  presets: ScenarioPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  showOrphaned: boolean;
  onToggleOrphaned: () => void;
  orphanedCount: number;
}

function readStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const val = window.localStorage.getItem("color-scheme");
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return "system";
}

function applyThemeMeta(pref: ThemePreference) {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", pref === "system" ? "light dark" : pref);
  }
}

function subscribeThemePreference(callback: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === "color-scheme" || e.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
  };
}

function subscribeSystemDark(callback: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getSystemDarkSnapshot(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function HeaderBar({
  presets,
  activePresetId,
  onSelectPreset,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onReset,
  showOrphaned,
  onToggleOrphaned,
  orphanedCount,
}: HeaderBarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const themePref = useSyncExternalStore<ThemePreference>(
    subscribeThemePreference,
    readStoredTheme,
    () => "system"
  );
  const systemDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDarkSnapshot,
    () => false
  );

  useEffect(() => {
    applyThemeMeta(themePref);
  }, [themePref]);

  // Roving tabindex fallback only when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || "focusGroup" in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>("button"));

    const items = getItems();
    items.forEach((btn, i) => {
      btn.tabIndex = i === 0 ? 0 : -1;
    });

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== "BUTTON") return;
      getItems().forEach((btn) => {
        btn.tabIndex = btn === target ? 0 : -1;
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const currentItems = getItems();
      const idx = currentItems.indexOf(document.activeElement as HTMLButtonElement);
      if (idx === -1) return;

      const isRtl = getComputedStyle(bar).direction === "rtl";
      const forward = isRtl ? "ArrowLeft" : "ArrowRight";
      const backward = isRtl ? "ArrowRight" : "ArrowLeft";

      let nextIdx = -1;
      if (e.key === forward) nextIdx = (idx + 1) % currentItems.length;
      else if (e.key === backward)
        nextIdx = (idx - 1 + currentItems.length) % currentItems.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = currentItems.length - 1;

      if (nextIdx !== -1) {
        e.preventDefault();
        currentItems[nextIdx]?.focus();
      }
    };

    bar.addEventListener("focusin", onFocusIn);
    bar.addEventListener("keydown", onKeyDown);
    return () => {
      bar.removeEventListener("focusin", onFocusIn);
      bar.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const cycleTheme = () => {
    const order: ThemePreference[] = ["system", "light", "dark"];
    const next = order[(order.indexOf(themePref) + 1) % order.length];
    applyThemeMeta(next);
    try {
      if (next === "system") {
        window.localStorage.removeItem("color-scheme");
      } else {
        window.localStorage.setItem("color-scheme", next);
      }
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  const themeLabel =
    themePref === "system"
      ? `System (${systemDark ? "Dark" : "Light"})`
      : themePref === "light"
        ? "Light"
        : "Dark";

  const focusgroupAttrs = {
    focusgroup: "toolbar wrap",
  } as React.HTMLAttributes<HTMLDivElement>;

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--accent-primary)]">
            <GitBranchIcon className="h-4 w-4" />
          </span>
          <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            Git Simulator
          </h1>
        </div>

        <span
          aria-hidden="true"
          className="hidden h-5 w-px bg-[var(--border-subtle)] sm:inline-block"
        />

        <div className="flex items-center gap-2">
          <label
            htmlFor="scenario-select"
            className="text-xs font-medium text-[var(--text-secondary)]"
          >
            Scenario
          </label>
          <select
            id="scenario-select"
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value)}
            className="min-h-8 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1 text-sm font-medium text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)]"
          >
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="History and display controls"
        aria-controls="commit-graph-canvas"
        {...focusgroupAttrs}
        className="flex flex-wrap items-center gap-1.5"
      >
        <div role="group" aria-label="History actions" className="flex items-center gap-1">
          <button
            type="button"
            aria-disabled={!canUndo}
            onClick={() => {
              if (canUndo) onUndo();
            }}
            title={canUndo ? "Undo last Git operation (Ctrl+Z)" : "Nothing to undo"}
            className="inline-flex min-h-8 min-w-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)] aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
          >
            <UndoIcon className="h-3.5 w-3.5" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            aria-disabled={!canRedo}
            onClick={() => {
              if (canRedo) onRedo();
            }}
            title={canRedo ? "Redo Git operation (Ctrl+Shift+Z)" : "Nothing to redo"}
            className="inline-flex min-h-8 min-w-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)] aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
          >
            <RedoIcon className="h-3.5 w-3.5" />
            <span>Redo</span>
          </button>

          <button
            type="button"
            onClick={onReset}
            title="Reset current scenario back to its initial commits"
            className="inline-flex min-h-8 min-w-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)]"
          >
            <ResetIcon className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 bg-[var(--border-subtle)] opacity-0 w-0 mx-0 sm:opacity-100 sm:w-px sm:mx-0.5"
        />

        <div role="group" aria-label="Canvas options" className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={showOrphaned}
            onClick={onToggleOrphaned}
            title="Show or hide superseded and unreachable commits left behind by rebase or branch deletion"
            className="inline-flex min-h-8 min-w-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] sim-transition hover:bg-[var(--bg-subtle)] aria-pressed:border-[var(--border-strong)] aria-pressed:bg-[var(--bg-subtle)] aria-pressed:text-[var(--text-primary)]"
          >
            <EyeIcon className="h-3.5 w-3.5" />
            <span>Unreachable</span>
            <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-primary)] border border-[var(--border-subtle)]">
              {orphanedCount}
            </span>
          </button>

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Color theme: ${themeLabel}. Click to cycle System, Light, and Dark.`}
            title={`Theme: ${themeLabel} (click to switch)`}
            className="inline-flex min-h-8 min-w-8 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] sim-transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            {themePref === "light" ? (
              <SunIcon className="h-3.5 w-3.5" />
            ) : themePref === "dark" ? (
              <MoonIcon className="h-3.5 w-3.5" />
            ) : (
              <MonitorIcon className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{themeLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
