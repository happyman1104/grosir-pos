"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";

const STORAGE_KEY = "grosirpos_ambient_motion";

interface AmbientMotionToggleProps {
  variant?: "light" | "dark";
  compact?: boolean;
}

export function AmbientMotionToggle({
  variant = "light",
  compact = false,
}: AmbientMotionToggleProps) {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "paused") {
        setPaused(true);
        document.documentElement.dataset.ambientMotion = "paused";
      } else {
        document.documentElement.dataset.ambientMotion = "running";
      }
    } catch {
      // Abaikan jika storage dibatasi
    }
  }, []);

  function toggleMotion() {
    const next = !paused;
    setPaused(next);
    document.documentElement.dataset.ambientMotion = next
      ? "paused"
      : "running";
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "paused" : "running");
    } catch {
      // Abaikan jika storage dibatasi
    }
  }

  const label = paused ? "Putar Animasi Latar" : "Jeda Animasi Latar";
  const shortLabel = paused ? "Putar" : "Jeda";

  const colorClass =
    variant === "dark"
      ? "border-white/20 bg-white/10 text-[#d8ede4] hover:bg-white/20 hover:text-white focus-visible:outline-white"
      : "border-canvas-border bg-white text-ink-muted hover:border-pine hover:bg-surface-muted hover:text-ink";

  return (
    <button
      type="button"
      onClick={toggleMotion}
      aria-pressed={paused}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition ${colorClass}`}
    >
      {paused ? (
        <Play
          className={`h-3.5 w-3.5 shrink-0 ${
            variant === "dark" ? "text-[#f3b699]" : "text-copper"
          }`}
          aria-hidden="true"
        />
      ) : (
        <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {!compact && <span className="hidden xl:inline">{shortLabel}</span>}
    </button>
  );
}
