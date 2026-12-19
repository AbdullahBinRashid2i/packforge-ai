"use client";

// 3D box used everywhere in the app (create page, AI Designer, Edit Mode card,
// Preview, home page).
// - When the die-cut is known (the 4 boxes PackForge draws, any custom size of
//   them, and the Tuck-Top box), it shows the REAL die-cut folded in three.js:
//   the same panels and flaps that print (components/Box3DViewer.js).
//   sheetUrl = the flat design cut to the die-cut, so the design wraps the box.
// - Cans, bottle / jar labels, pouches and wrappers (model.kind wrap, pouch,
//   pillow) show in components/Pack3DViewer.js: the label wraps round a 3D
//   bottle, can or jar, the pouch folds and fills.
// - Otherwise (for example a Tuck-Top box at a custom size from the API) it
//   falls back to the simple CSS box (components/Box3DCss.js).
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Box3DCss from "./Box3DCss";
import { getModelForShape, getSvgTextForShape } from "../lib/dielines/boxModel";
import { generateDieline } from "../lib/dielines/generateDieline";

const Box3DViewer = dynamic(() => import("./Box3DViewer"), {
  ssr: false,
  loading: () => <div className="pf-shimmer w-full h-full rounded-[10px]" />,
});
// Cans, bottle and jar labels, pouches and wrappers (not folding boxes)
const Pack3DViewer = dynamic(() => import("./Pack3DViewer"), {
  ssr: false,
  loading: () => <div className="pf-shimmer w-full h-full rounded-[10px]" />,
});

export default function Box3D(props) {
  const { shape = null, boxType = null, length, width, height, sheetUrl = null, size = 260, autoRotate = true, className = "" } = props;

  // Which die-cut: an explicit shape wins, else boxType + size.
  // Round dimensions once so target identity only changes on whole-mm steps.
  const rL = Math.round(length);
  const rW = Math.round(width);
  const rH = Math.round(height);

  // Compute model + SVG together synchronously when possible (parametric shapes
  // or shapes that already carry svgText) so the viewer never receives a new
  // model paired with an old/mismatched SVG mask mid-drag.
  const resolved = useMemo(() => {
    const target = shape
      ? shape
      : boxType
        ? { boxType, size: { length: rL, width: rW, height: rH } }
        : rL === 100 && rW === 50 && rH === 150
          ? { id: "tuck-top-box", svgUrl: "/templates/tuck-top-api.svg" }
          : null;
    if (!target) return { target: null, model: null, svgText: null, needsFetch: false };
    try {
      if (target.boxType && !target.svgText) {
        const r = generateDieline(target.boxType, target.size || target.defaultSize || {});
        return r.ok
          ? { target, model: r.model, svgText: r.svgText, needsFetch: false }
          : { target, model: null, svgText: null, needsFetch: false };
      }
      const model = getModelForShape(target);
      if (!model) return { target, model: null, svgText: null, needsFetch: false };
      if (target.svgText) return { target, model, svgText: target.svgText, needsFetch: false };
      return { target, model, svgText: null, needsFetch: Boolean(target.svgUrl) };
    } catch {
      return { target, model: null, svgText: null, needsFetch: false };
    }
  }, [shape, boxType, rL, rW, rH]);

  const fetchUrl = resolved.needsFetch ? resolved.target?.svgUrl : null;
  const [fetched, setFetched] = useState({ url: null, text: null });
  useEffect(() => {
    let cancelled = false;
    if (!fetchUrl) return;
    getSvgTextForShape({ svgUrl: fetchUrl }).then((t) => {
      if (!cancelled) setFetched({ url: fetchUrl, text: t });
    });
    return () => {
      cancelled = true;
    };
  }, [fetchUrl]);

  const model = resolved.model;
  const svgText = resolved.needsFetch ? (fetched.url === fetchUrl ? fetched.text : null) : resolved.svgText;

  if (!model) return <Box3DCss {...props} />;

  return (
    <div className={`w-full ${className}`} style={{ minWidth: Math.min(size, 220) }}>
      {svgText && model.kind && model.kind !== "box" ? (
        <Pack3DViewer
          model={model}
          svgText={svgText}
          artUrl={sheetUrl}
          height={size}
          autoRotate={autoRotate}
          showControls={size >= 180}
          compact={size < 300}
        />
      ) : svgText ? (
        <Box3DViewer
          model={model}
          svgText={svgText}
          artUrl={sheetUrl}
          height={size}
          autoRotate={autoRotate}
          showControls={size >= 180}
          compact={size < 300}
        />
      ) : (
        <div className="pf-shimmer w-full rounded-[10px]" style={{ height: size }} />
      )}
    </div>
  );
}
