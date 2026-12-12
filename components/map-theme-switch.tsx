"use client";

import { Moon, Sun } from "lucide-react";
import type { MapTheme } from "@/lib/map-theme";

const OPTIONS = [
  { id: "light", label: "Дневен", Icon: Sun },
  { id: "dark", label: "Нощен", Icon: Moon },
] as const;

export function ThemeSwitch({ theme, onChange, compact = false }: { theme: MapTheme; onChange: (next: MapTheme) => void; compact?: boolean }) {
  return (
    <div role="group" aria-label="Тема на картата" className="mx-segment">
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={theme === id}
          aria-label={`${label} режим`}
          title={`${label} режим`}
          className="mx-segment-item"
          onClick={() => onChange(id)}
        >
          <Icon className="h-4 w-4" aria-hidden />
          {compact ? null : <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}
