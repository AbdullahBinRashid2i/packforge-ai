"use client";

import { useMemo } from "react";
import Box3D from "./Box3D";
import { describeSize, getBoxType, getPackKind, getSizeFields } from "../lib/dielines/boxTypes";
import { generateDieline } from "../lib/dielines/generateDieline";

const DEFAULT_LIMITS = { length: [20, 500], width: [20, 500], height: [20, 500] };

// What length / width / height mean depends on the pack (a can has a
// diameter, a pouch has a bottom gusset...). lib/dielines/boxTypes.js says.
const fieldsFor = (shape) => getSizeFields(shape?.boxType);

// Limits (min/max mm) for a box shape. Shapes PackForge draws itself have their own limits.
export function getSizeLimits(shape) {
  return shape?.limits || getBoxType(shape?.boxType)?.limits || DEFAULT_LIMITS;
}

// Check a size before using it. Returns an error sentence or null.
export function checkBoxSize(shape, dims) {
  const lim = getSizeLimits(shape);
  for (const f of fieldsFor(shape)) {
    const v = Number(dims?.[f.key]);
    const [lo, hi] = lim[f.key];
    if (!Number.isFinite(v) || v < lo || v > hi) {
      return `${f.label || f.key} must be between ${lo} and ${hi} mm.`;
    }
  }
  // Every tuck box needs width (depth) <= length, the online die-cut service too
  // (cans, labels and pouches do not have this rule)
  if (getPackKind(shape?.boxType) === "box" && Number(dims.width) > Number(dims.length)) {
    return "Width (depth) should not be bigger than length for this box.";
  }
  return null;
}

// Draw the die-cut in the browser for shapes PackForge knows (instant, no server call).
// Returns null for the API shape (Tuck-Top Box), which still needs "Get die-cut".
export function buildLocalDieCut(shape, dims) {
  if (!shape?.boxType) return null;
  if (checkBoxSize(shape, dims)) return null;
  const out = generateDieline(shape.boxType, dims);
  if (!out.ok) return null;
  const { length: l, width: w, height: h } = dims;
  return {
    shape: {
      id: `custom-${shape.boxType}-${l}x${w}x${h}`,
      name: `${getBoxType(shape.boxType)?.name || "Custom"} ${describeSize(shape.boxType, dims)}`,
      boxType: shape.boxType,
      svgText: out.svgText,
      defaultSize: { length: l, width: w, height: h },
    },
    flatDimensions: out.artworkDimensions,
    svgText: out.svgText,
  };
}

// Custom box size: a slider + an exact mm box for length, width and height,
// with a live 3D box and the flat die-cut that updates as you change them.
export default function BoxSizeDesigner({
  shape,
  value,
  onChange,
  compact = false,
  boxSize = 230,
  showDieline = true,
  showBox = true, // false when the page already shows a big 3D box
}) {
  const limits = getSizeLimits(shape);
  const dims = {
    length: Number(value?.length) || limits.length[0],
    width: Number(value?.width) || limits.width[0],
    height: Number(value?.height) || limits.height[0],
  };
  const error = checkBoxSize(shape, value || dims);

  // Live flat die-cut drawing (only for shapes drawn in the browser)
  const dieline = useMemo(() => {
    if (!showDieline || !shape?.boxType) return null;
    const out = buildLocalDieCut(shape, dims);
    if (!out) return null;
    return {
      url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(out.svgText)}`,
      flat: out.flatDimensions,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showDieline, shape?.boxType, dims.length, dims.width, dims.height]);

  const set = (key, raw) => {
    const next = { ...(value || dims), [key]: raw === "" ? "" : Number(raw) };
    onChange?.(next);
  };

  return (
    <div className={`grid gap-4 ${compact || !showBox ? "grid-cols-1" : "grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto]"} items-center`}>
      <div className="space-y-3">
        {fieldsFor(shape).filter((f) => !f.hidden).map((f) => {
          const [lo, hi] = limits[f.key];
          const v = value?.[f.key] ?? dims[f.key];
          const pct = ((Math.min(hi, Math.max(lo, Number(v) || lo)) - lo) / (hi - lo)) * 100;
          return (
            <div key={f.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={`size-${f.key}`} className="text-xs font-semibold text-primary">
                  {f.label} <span className="font-normal text-ink/55">({f.hint})</span>
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id={`size-${f.key}`}
                    type="number"
                    inputMode="numeric"
                    min={lo}
                    max={hi}
                    value={v}
                    onChange={(e) => set(f.key, e.target.value)}
                    className="w-[72px] rounded-[10px] border border-primary/20 bg-white px-2 py-1 text-right text-xs font-semibold text-ink tabular-nums focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                  />
                  <span className="text-[11px] text-ink/60">mm</span>
                </div>
              </div>
              <input
                type="range"
                min={lo}
                max={hi}
                step={1}
                value={Math.min(hi, Math.max(lo, Number(v) || lo))}
                onChange={(e) => set(f.key, e.target.value)}
                aria-label={`${f.label} slider`}
                className="pf-range"
                style={{ "--pf-fill": `${pct}%` }}
              />
            </div>
          );
        })}
        {error ? (
          <p role="alert" className="text-[11px] font-medium text-error">{error}</p>
        ) : (
          dieline?.flat && (
            <p className="text-[11px] text-ink/65">
              Flat sheet: <strong className="text-ink tabular-nums">{dieline.flat.width} × {dieline.flat.height} mm</strong>
            </p>
          )
        )}
      </div>

      {showBox && (
      <div className={`flex ${compact ? "flex-row justify-center" : "flex-col"} items-center gap-2`}>
        <div className="pf-stage w-full rounded-[16px] border border-primary/10 px-2 pt-1 pb-2">
          <Box3D
            length={dims.length}
            width={dims.width}
            height={dims.height}
            boxType={shape?.boxType}
            size={boxSize}
          />
        </div>
        {dieline && (
          <div className="hidden sm:block rounded-[12px] bg-white border border-primary/10 p-1.5" title="Flat die-cut for this size">
            <img src={dieline.url} alt="Flat die-cut for this size" className="h-20 w-auto object-contain" />
          </div>
        )}
      </div>
      )}
    </div>
  );
}
