"use client";

import { useState } from "react";
import { screenToCmyk } from "../lib/printColor";
import {
  GRADIENT_PRESETS,
  BLEND_MODES,
  STYLE_PRESETS,
  gradientToCss,
  normalizeStops,
} from "../lib/effects";

// ---- small colour helpers: the colour box only knows #RRGGBB, so we keep the
// transparency (alpha) next to it as a separate slider.
function parseColor(c) {
  if (typeof c !== "string") return { hex: "#000000", alpha: 1 };
  const s = c.trim();
  let m = s.match(/^#([0-9a-f]{3})$/i);
  if (m) {
    const [r, g, b] = m[1].split("");
    return { hex: `#${r}${r}${g}${g}${b}${b}`.toUpperCase(), alpha: 1 };
  }
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (m) return { hex: `#${m[1]}`.toUpperCase(), alpha: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (m) {
    const hex =
      "#" +
      [m[1], m[2], m[3]]
        .map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
    return { hex, alpha: m[4] !== undefined ? Number(m[4]) : 1 };
  }
  return { hex: "#000000", alpha: 1 };
}

function makeColor(hex, alpha) {
  const a = Math.max(0, Math.min(1, Number(alpha)));
  if (a >= 0.999) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Number(a.toFixed(2))})`;
}

function Section({ title, children, defaultOpen = false }) {
  return (
    <details open={defaultOpen} className="group border-t border-primary/10 pt-2">
      <summary className="flex items-center justify-between cursor-pointer select-none list-none text-[11px] font-semibold text-primary py-0.5">
        {title}
        <span className="text-ink/40 transition-transform group-open:rotate-180" aria-hidden="true">
          ▾
        </span>
      </summary>
      <div className="pt-2 space-y-2">{children}</div>
    </details>
  );
}

function Slider({ label, value, min, max, step = 1, unit = "", onChange }) {
  return (
    <label className="block text-[10.5px] text-ink/75">
      <span className="flex items-center justify-between">
        <span>{label}</span>
        <span className="tabular-nums font-semibold text-ink/80">
          {Number(value).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0).replace(/\.0+$/, "")}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary cursor-pointer"
      />
    </label>
  );
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex bg-panel rounded-[9px] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 px-2 py-1 rounded-[7px] text-[11px] font-semibold cursor-pointer transition ${
            value === o.value ? "bg-white text-primary shadow-sm" : "text-ink/60 hover:text-primary"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// The "Style" tools shown for any selected item: quick looks, solid or
// gradient fill, shadow and glow, outline, opacity, blend mode, corners, blur.
export default function StyleControls({ item, onApplyStyle }) {
  const st = item?.style;
  const [activeStop, setActiveStop] = useState(0);
  if (!st) return null;

  const isImage = item.type === "image";
  const isLine = item.type === "line";
  const isText = item.type === "i-text" || item.type === "text" || item.type === "textbox";
  const grad = st.gradient || { angle: 0, stops: normalizeStops(["#4B32C3", "#D63A7A"]) };
  const stops = grad.stops;
  const stopIdx = Math.min(activeStop, stops.length - 1);
  const shadow = st.shadow;
  const solid = parseColor(item.fill);

  const sendFill = (patch) =>
    onApplyStyle({
      fill: {
        mode: st.fillMode === "solid" ? "linear" : st.fillMode,
        angle: grad.angle,
        stops,
        ...patch,
      },
    });

  const setStop = (i, patch) => {
    const next = stops.map((s, idx) => (idx === i ? { ...s, ...patch } : s));
    sendFill({ stops: next });
  };

  const sendShadow = (patch) =>
    onApplyStyle({
      shadow: {
        enabled: true,
        color: shadow.color,
        opacity: shadow.opacity,
        blur: shadow.blur,
        x: shadow.x,
        y: shadow.y,
        ...patch,
      },
    });

  const strokeColor = parseColor(st.strokeColor);
  const outlineName = isImage ? "Border" : isText ? "Outline" : "Stroke";

  return (
    <div className="space-y-2">
      {/* One-click looks */}
      <div>
        <div className="text-[11px] font-semibold text-primary mb-1.5">Quick looks</div>
        <div className="flex flex-wrap gap-1">
          {STYLE_PRESETS.filter((p) => st.canFill || !p.style.fill).map((p) => (
            <button
              key={p.name}
              type="button"
              onClick={() => onApplyStyle(p.style)}
              className="px-2 py-1 rounded-[8px] bg-bg border border-primary/15 text-[10.5px] font-medium text-ink hover:border-primary hover:text-primary cursor-pointer pf-press"
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      {/* Fill: solid or gradient */}
      {st.canFill && (
        <Section title="Fill & gradient" defaultOpen>
          <Segmented
            label="Fill type"
            value={st.fillMode}
            onChange={(mode) =>
              mode === "solid"
                ? onApplyStyle({ fill: { mode: "solid", color: stops[0]?.color || solid.hex } })
                : sendFill({ mode })
            }
            options={[
              { value: "solid", label: "Solid" },
              { value: "linear", label: "Linear" },
              { value: "radial", label: "Radial" },
            ]}
          />

          {st.fillMode === "solid" ? (
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={solid.hex}
                onChange={(e) => onApplyStyle({ fill: { mode: "solid", color: makeColor(e.target.value, solid.alpha) } })}
                className="w-9 h-8 rounded cursor-pointer border border-primary/20"
                aria-label="Fill color"
              />
              <span className="text-[11px] text-ink/60 font-mono" title={`Screen ${solid.hex}`}>{cmykLabel(solid.hex)}</span>
            </div>
          ) : (
            <>
              {/* Preview bar with stop markers */}
              <div className="relative">
                <div
                  className="h-6 rounded-[8px] border border-black/10"
                  style={{
                    background: `${gradientToCss({ type: "linear", angle: 0, stops })}, repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 10px 10px`,
                  }}
                  aria-hidden="true"
                />
                {stops.map((s, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setActiveStop(i)}
                    aria-label={`Colour stop ${i + 1}`}
                    className={`absolute -bottom-1.5 w-3 h-3 -translate-x-1/2 rotate-45 border-2 cursor-pointer ${
                      i === stopIdx ? "border-primary" : "border-white"
                    }`}
                    style={{ left: `${s.offset * 100}%`, background: parseColor(s.color).hex }}
                  />
                ))}
              </div>

              {/* Gradient presets */}
              <div className="flex flex-wrap gap-1 pt-1.5">
                {GRADIENT_PRESETS.map((g) => (
                  <button
                    key={g.name}
                    type="button"
                    title={g.name}
                    aria-label={`${g.name} gradient`}
                    onClick={() => {
                      setActiveStop(0);
                      sendFill({ stops: normalizeStops(g.stops) });
                    }}
                    className="w-6 h-6 rounded-full border border-black/10 cursor-pointer pf-press"
                    style={{ background: gradientToCss({ type: "linear", angle: 45, stops: g.stops }) }}
                  />
                ))}
              </div>

              {/* Edit the selected stop */}
              {stops[stopIdx] && (
                <div className="rounded-[10px] bg-bg border border-primary/10 p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-semibold text-ink/70">Stop {stopIdx + 1}</span>
                    <input
                      type="color"
                      value={parseColor(stops[stopIdx].color).hex}
                      onChange={(e) =>
                        setStop(stopIdx, {
                          color: makeColor(e.target.value, parseColor(stops[stopIdx].color).alpha),
                        })
                      }
                      className="w-8 h-7 rounded cursor-pointer border border-primary/20"
                      aria-label="Stop color"
                    />
                    <button
                      type="button"
                      disabled={stops.length <= 2}
                      onClick={() => {
                        sendFill({ stops: stops.filter((_, i) => i !== stopIdx) });
                        setActiveStop(0);
                      }}
                      className="text-[10.5px] font-semibold text-error disabled:opacity-30 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  <Slider
                    label="Position"
                    value={Math.round(stops[stopIdx].offset * 100)}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) => setStop(stopIdx, { offset: v / 100 })}
                  />
                  <Slider
                    label="See-through"
                    value={Math.round((1 - parseColor(stops[stopIdx].color).alpha) * 100)}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(v) =>
                      setStop(stopIdx, { color: makeColor(parseColor(stops[stopIdx].color).hex, 1 - v / 100) })
                    }
                  />
                </div>
              )}

              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={stops.length >= 5}
                  onClick={() => {
                    // New stop in the biggest gap
                    let best = 0;
                    for (let i = 0; i < stops.length - 1; i++) {
                      const gap = stops[i + 1].offset - stops[i].offset;
                      if (gap > stops[best + 1].offset - stops[best].offset) best = i;
                    }
                    const a = stops[best];
                    const b = stops[best + 1] || a;
                    const mid = (a.offset + b.offset) / 2;
                    const next = normalizeStops([...stops, { color: b.color, offset: mid }]);
                    sendFill({ stops: next });
                    setActiveStop(next.findIndex((s) => s.offset === mid));
                  }}
                  className="flex-1 py-1 rounded-[8px] bg-bg border border-primary/15 text-[10.5px] font-semibold text-ink hover:border-primary disabled:opacity-40 cursor-pointer"
                >
                  + Add stop
                </button>
                <button
                  type="button"
                  onClick={() => sendFill({ stops: stops.map((s) => ({ ...s, offset: 1 - s.offset })) })}
                  className="flex-1 py-1 rounded-[8px] bg-bg border border-primary/15 text-[10.5px] font-semibold text-ink hover:border-primary cursor-pointer"
                >
                  Reverse
                </button>
              </div>

              {st.fillMode === "linear" && (
                <Slider label="Angle" value={grad.angle} min={0} max={360} unit="°" onChange={(v) => sendFill({ angle: v })} />
              )}
            </>
          )}
        </Section>
      )}

      {/* Shadow & glow */}
      <Section title="Shadow & glow" defaultOpen={shadow.enabled}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onApplyStyle({ shadow: { ...shadow, enabled: !shadow.enabled } })}
            aria-pressed={shadow.enabled}
            className={`px-2.5 py-1 rounded-[8px] text-[11px] font-semibold border cursor-pointer ${
              shadow.enabled ? "bg-primary text-white border-primary" : "bg-bg text-ink border-primary/15 hover:border-primary"
            }`}
          >
            {shadow.enabled ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={() => sendShadow({ x: 0, y: 8, blur: 18, color: "#000000", opacity: 0.32 })}
            className="px-2 py-1 rounded-[8px] text-[10.5px] font-semibold bg-bg border border-primary/15 hover:border-primary cursor-pointer"
          >
            Drop shadow
          </button>
          <button
            type="button"
            onClick={() => sendShadow({ x: 0, y: 0, blur: 22, color: "#FFFFFF", opacity: 0.9 })}
            className="px-2 py-1 rounded-[8px] text-[10.5px] font-semibold bg-bg border border-primary/15 hover:border-primary cursor-pointer"
          >
            Glow
          </button>
        </div>
        {shadow.enabled && (
          <>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={parseColor(shadow.color).hex}
                onChange={(e) => sendShadow({ color: e.target.value })}
                className="w-8 h-7 rounded cursor-pointer border border-primary/20"
                aria-label="Shadow color"
              />
              <div className="flex-1">
                <Slider label="Strength" value={Math.round(shadow.opacity * 100)} min={0} max={100} unit="%" onChange={(v) => sendShadow({ opacity: v / 100 })} />
              </div>
            </div>
            <Slider label="Softness (blur)" value={shadow.blur} min={0} max={60} unit="px" onChange={(v) => sendShadow({ blur: v })} />
            <div className="grid grid-cols-2 gap-2">
              <Slider label="Move X" value={shadow.x} min={-40} max={40} unit="px" onChange={(v) => sendShadow({ x: v })} />
              <Slider label="Move Y" value={shadow.y} min={-40} max={40} unit="px" onChange={(v) => sendShadow({ y: v })} />
            </div>
          </>
        )}
      </Section>

      {/* Outline / stroke / border */}
      <Section title={outlineName} defaultOpen={st.strokeWidth > 0}>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={strokeColor.hex}
            onChange={(e) =>
              onApplyStyle({ stroke: { color: e.target.value, width: Math.max(isText ? 1 : 2, st.strokeWidth || 0) } })
            }
            className="w-8 h-7 rounded cursor-pointer border border-primary/20"
            aria-label={`${outlineName} color`}
          />
          <div className="flex-1">
            <Slider
              label="Thickness"
              value={st.strokeWidth || 0}
              min={isLine ? 1 : 0}
              max={isText ? 12 : 24}
              step={0.5}
              unit="px"
              onChange={(v) => onApplyStyle({ stroke: { color: makeColor(strokeColor.hex, strokeColor.alpha), width: v } })}
            />
          </div>
        </div>
      </Section>

      {/* Opacity + blend mode */}
      <Section title="Opacity & blend">
        <Slider
          label="Opacity"
          value={Math.round((item.opacity ?? 1) * 100)}
          min={5}
          max={100}
          unit="%"
          onChange={(v) => onApplyStyle({ opacity: v / 100 })}
        />
        <label className="block text-[10.5px] text-ink/75">
          Blend with layers below
          <select
            value={st.blendMode}
            onChange={(e) => onApplyStyle({ blendMode: e.target.value })}
            className="mt-1 w-full rounded-[8px] border border-primary/20 px-2 py-1.5 text-[11px] bg-bg focus:outline-none focus:border-primary"
          >
            {BLEND_MODES.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
      </Section>

      {st.cornerRadius !== null && st.cornerRadius !== undefined && (
        <Section title="Corners" defaultOpen>
          <Slider label="Corner radius" value={Math.round(st.cornerRadius)} min={0} max={120} unit="px" onChange={(v) => onApplyStyle({ cornerRadius: v })} />
        </Section>
      )}

      {isImage && (
        <Section title="Blur">
          <Slider
            label="Blur"
            value={Math.round(st.imageBlur * 100)}
            min={0}
            max={60}
            unit="%"
            onChange={(v) => onApplyStyle({ imageBlur: v / 100 })}
          />
        </Section>
      )}
    </div>
  );
}

// "#E05A2B" -> "C2 M77 Y92 K6": the ink this colour prints with
function cmykLabel(hex) {
  const n = parseInt(String(hex).slice(1, 7), 16);
  if (Number.isNaN(n)) return hex;
  const [c, m, y, k] = screenToCmyk((n >> 16) & 255, (n >> 8) & 255, n & 255).map((v) => Math.round(v * 100));
  return `C${c} M${m} Y${y} K${k}`;
}
