"use client";

import { useMemo } from "react";
import {
  NUTRITION_FORMATS,
  NUTRIENTS,
  NUTRITION_FONTS,
  NUTRITION_PANELS,
  NUTRITION_SPOTS,
  buildNutritionSvg,
  percentDV,
} from "../lib/nutritionLabel";

const inputCls =
  "w-full rounded-xl border border-primary/20 bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10";

const PREVIEW_FONT = {
  Inter: "var(--font-inter)",
  Montserrat: "var(--font-montserrat)",
  Poppins: "var(--font-poppins)",
  "Playfair Display": "var(--font-playfair)",
};

// Nutrition label form + live preview. Used by /create (optional step) and the editor's Nutrition tab.
// showPlace = false hides "Position on box" (the create step has no box yet).
export default function NutritionLabelForm({ value, onChange, showPlace = true, compact = false }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const setVal = (key, v) => onChange({ ...value, values: { ...value.values, [key]: v } });
  const setStyle = (patch) => onChange({ ...value, style: { ...value.style, ...patch } });
  const setPlace = (patch) => onChange({ ...value, place: { ...value.place, ...patch } });
  // SVG text inherits the font from the wrapper, so next/font CSS variables work in the preview
  const preview = useMemo(() => buildNutritionSvg(value, { fontFamily: "inherit" }).svg, [value]);
  const cssFont = PREVIEW_FONT[value.style.font] || "Arial, Helvetica, sans-serif";

  return (
    <div className={compact ? "space-y-5" : "grid gap-6 md:grid-cols-[minmax(0,1fr)_260px]"}>
      <div className="space-y-5">
        <fieldset>
          <legend className="text-sm font-bold">Label type</legend>
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Label type">
            {NUTRITION_FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={value.format === f.id}
                onClick={() => set({ format: f.id })}
                className="pf-option rounded-2xl px-3 py-2 text-left"
              >
                <span className="block text-sm font-bold">{f.label}</span>
                <span className="block text-xs text-ink/55">{f.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs font-semibold text-ink/70">
            Servings per pack
            <input className={`${inputCls} mt-1`} inputMode="decimal" value={value.servingsPerContainer} onChange={(e) => set({ servingsPerContainer: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-ink/70">
            Serving size
            <input className={`${inputCls} mt-1`} maxLength={30} value={value.servingSize} onChange={(e) => set({ servingSize: e.target.value })} />
          </label>
          <label className="text-xs font-semibold text-ink/70">
            Calories
            <input className={`${inputCls} mt-1`} inputMode="decimal" value={value.calories} onChange={(e) => set({ calories: e.target.value })} />
          </label>
        </div>

        <fieldset>
          <legend className="text-sm font-bold">Nutrients per serving</legend>
          <p className="text-xs text-ink/55">% Daily Value is worked out for you. Leave 0 for none.</p>
          <div className="mt-2 grid grid-cols-1 gap-y-1.5">
            {NUTRIENTS.map((n) => {
              const pct = percentDV(value.values?.[n.key], n.dv);
              const id = `nut-${n.key}`;
              return (
                <div key={n.key} className="flex items-center gap-2">
                  <label htmlFor={id} className={`flex-1 text-sm ${n.bold ? "font-semibold" : "text-ink/75"}`} style={{ paddingInlineStart: (n.indent || 0) * 10 }}>
                    {n.key === "addedSugars" ? "Added Sugars" : n.label}
                  </label>
                  <div className="relative w-28 shrink-0">
                    <input id={id} className={`${inputCls} pr-9 text-right`} inputMode="decimal" value={value.values?.[n.key] ?? ""} onChange={(e) => setVal(n.key, e.target.value)} />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-ink/45">{n.unit}</span>
                  </div>
                  <span className="w-9 text-right text-xs tabular-nums text-ink/55">{pct === null ? "" : `${pct}%`}</span>
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-bold">Look</legend>
          <div className={`mt-2 grid grid-cols-2 gap-3 ${compact ? "" : "xl:grid-cols-4"}`}>
            <label className="text-xs font-semibold text-ink/70">
              Text colour
              <input type="color" className="mt-1 block h-9 w-full cursor-pointer rounded-lg border border-primary/20" value={value.style.text} onChange={(e) => setStyle({ text: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-ink/70">
              Background
              <input type="color" className="mt-1 block h-9 w-full cursor-pointer rounded-lg border border-primary/20" value={value.style.background} onChange={(e) => setStyle({ background: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-ink/70">
              Font
              <select className={`${inputCls} mt-1`} value={value.style.font} onChange={(e) => setStyle({ font: e.target.value })}>
                {NUTRITION_FONTS.map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-ink/70">
              Text size {Math.round(value.style.fontScale * 100)}%
              <input type="range" min="0.8" max="1.4" step="0.05" className="mt-3 w-full" value={value.style.fontScale} onChange={(e) => setStyle({ fontScale: Number(e.target.value) })} />
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!value.style.border} onChange={(e) => setStyle({ border: e.target.checked })} />
            Outline border
          </label>
        </fieldset>

        {showPlace && (
          <fieldset>
            <legend className="text-sm font-bold">Position on box</legend>
            <p className="mt-1 text-xs text-ink/55">
              Auto finds the panel, size and spot with the most free space, and moves again if you make a new design.
            </p>
            <label className="mt-2 block text-xs font-semibold text-ink/70">
              Panel
              <select className={`${inputCls} mt-1`} value={value.place.panel} onChange={(e) => setPlace({ panel: e.target.value })}>
                {NUTRITION_PANELS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </label>
            {value.place.panel !== "auto" && (
              <>
            <div className="mt-2 grid grid-cols-1 gap-3">
              <label className="text-xs font-semibold text-ink/70">
                Size {Math.round(value.place.size * 100)}% of panel
                <input type="range" min="0.3" max="0.95" step="0.05" className="mt-3 w-full" value={value.place.size} onChange={(e) => setPlace({ size: Number(e.target.value) })} />
              </label>
            </div>
            <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Spot on panel">
              {NUTRITION_SPOTS.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={value.place.spot === s.id} onClick={() => setPlace({ spot: s.id })} className="pf-option flex-1 rounded-full px-3 py-1.5 text-sm font-semibold">
                  {s.label}
                </button>
              ))}
            </div>
              </>
            )}
            <p className="mt-1.5 text-xs text-ink/55">You can also drag the label on the box.</p>
          </fieldset>
        )}
      </div>

      <div className={compact ? "" : "md:sticky md:top-24 self-start"}>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink/50">Preview</p>
        <div
          className="rounded-2xl bg-panel p-3 [&_svg]:h-auto [&_svg]:w-full"
          data-no-translate
          translate="no"
          role="img"
          aria-label="Nutrition label preview"
          style={{ fontFamily: cssFont }}
          dangerouslySetInnerHTML={{ __html: preview }}
        />
      </div>
    </div>
  );
}
