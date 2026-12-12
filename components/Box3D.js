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

  // Which die-cut: an explicit shape wins, else boxType + size
  const target = useMemo(() => {
    if (shape) return shape;
    if (boxType) return { boxType, size: { length: Math.round(length), width: Math.round(width), height: Math.round(height) } };
    // The Tuck-Top die-cut from the API only exists at 100 x 50 x 150 mm
    if (Math.round(length) === 100 && Math.round(width) === 50 && Math.round(height) === 150) {
      return { id: "tuck-top-box", svgUrl: "/templates/tuck-top-api.svg" };
    }
    return null;
  }, [shape, boxType, length, width, height]);

  const model = useMemo(() => {
    try {
      return target ? getModelForShape(target) : null;
    } catch {
      return null;
    }
  }, [target]);

  const [svgText, setSvgText] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!model) {
      setSvgText(null);
      return;
    }
    getSvgTextForShape(target).then((t) => {
      if (!cancelled) setSvgText(t);
    });
    return () => {
      cancelled = true;
    };
  }, [model, target]);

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
