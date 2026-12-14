"use client";

import { LIGHT_DIRECTIONS, DEFAULT_LIGHTING } from "../lib/lightingPresets.js";

// "Lighting" card: where the light comes from and how strong it is.
// The AI design draws one light (glow behind the product, light wash on the
// background, shadows that fall away from the light). This card moves it.
// Props: value {angle, strength}, onChange(next) -> editor calls
// applySceneLighting(canvas, next) from lib/sceneLighting.js.
export default function LightingControls({ value, onChange, disabled = false }) {
  const v = { ...DEFAULT_LIGHTING, ...(value || {}) };
  const set = (patch) => onChange?.({ ...v, ...patch });
  const pct = Math.round(v.strength * 100);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Light comes from
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {LIGHT_DIRECTIONS.map((d) => {
            const active = Math.abs(((v.angle - d.angle + 540) % 360) - 180) < 20;
            return (
              <button
                key={d.label}
                type="button"
                disabled={disabled}
                onClick={() => set({ angle: d.angle })}
                className={`rounded-lg border px-2 py-1.5 text-xs transition ${
                  active
                    ? "border-violet-600 bg-violet-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-violet-400"
                } disabled:opacity-40`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className="flex justify-between text-xs text-slate-600">
          <span>Angle</span>
          <span>{Math.round(v.angle)}°</span>
        </span>
        <input
          type="range"
          min={-180}
          max={180}
          step={5}
          value={Math.round(v.angle)}
          disabled={disabled}
          onChange={(e) => set({ angle: Number(e.target.value) })}
          className="accent-violet-600"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="flex justify-between text-xs text-slate-600">
          <span>Strength</span>
          <span>{pct}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={pct}
          disabled={disabled}
          onChange={(e) => set({ strength: Number(e.target.value) / 100 })}
          className="accent-violet-600"
        />
      </label>

      {disabled && (
        <p className="text-xs text-slate-500">
          Generate an AI design first. Its light can then be moved here.
        </p>
      )}
    </div>
  );
}
