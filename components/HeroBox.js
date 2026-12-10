"use client";

// Home page hero: a real die-cut that folds itself into a box and spins,
// wearing a small sample design. Uses the same generator + 3D viewer as the
// die-cut builder, so it shows exactly what the app makes.
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { buildCustomDieCut } from "../lib/dielines/boxModel";

const Box3DViewer = dynamic(() => import("./Box3DViewer"), {
  ssr: false,
  loading: () => <div className="h-[420px] w-full animate-pulse bg-primary/5" />,
});

// Paint a simple sample artwork on the flat sheet (canvas, in mm -> px)
function paintSampleArt(model) {
  const px = 1400;
  const k = px / model.flatWidth;
  const c = document.createElement("canvas");
  c.width = px;
  c.height = Math.round(model.flatHeight * k);
  const g = c.getContext("2d");
  g.fillStyle = "#0B4635";
  g.fillRect(0, 0, c.width, c.height);
  const face = (id) => model.faces.find((f) => f.id === id);
  const R = (f) => [f.x * k, f.y * k, f.w * k, f.h * k];

  // Gold band around the body
  for (const id of ["front", "back", "leftSide", "rightSide"]) {
    const f = face(id);
    if (!f) continue;
    const [x, y, w, h] = R(f);
    g.fillStyle = "#C8941A";
    g.fillRect(x, y + h * 0.66, w, h * 0.07);
  }
  const front = face("front");
  if (front) {
    const [x, y, w, h] = R(front);
    g.fillStyle = "#FFF4DC";
    g.textAlign = "center";
    g.font = `700 ${w * 0.15}px Poppins, system-ui, sans-serif`;
    g.fillText("Berry", x + w / 2, y + h * 0.3);
    g.fillText("Bites", x + w / 2, y + h * 0.3 + w * 0.17);
    g.font = `500 ${w * 0.07}px Inter, system-ui, sans-serif`;
    g.fillText("BUTTER BISCUITS", x + w / 2, y + h * 0.53);
    g.beginPath();
    g.arc(x + w / 2, y + h * 0.84, w * 0.09, 0, Math.PI * 2);
    g.fill();
  }
  for (const id of ["leftSide", "rightSide"]) {
    const f = face(id);
    if (!f) continue;
    const [x, y, w, h] = R(f);
    g.save();
    g.translate(x + w / 2, y + h * 0.4);
    g.rotate(-Math.PI / 2);
    g.fillStyle = "#FFF4DC";
    g.textAlign = "center";
    g.font = `600 ${w * 0.28}px Poppins, system-ui, sans-serif`;
    g.fillText("PackForge", 0, w * 0.1);
    g.restore();
  }
  return c.toDataURL("image/png");
}

export default function HeroBox({ height = 420 }) {
  const dieCut = useMemo(
    () => buildCustomDieCut("reverse-tuck", { length: 80, width: 40, height: 130 }),
    []
  );
  const [art, setArt] = useState(null);
  useEffect(() => {
    if (dieCut.ok) setArt(paintSampleArt(dieCut.model));
  }, [dieCut]);
  if (!dieCut.ok || !art) return <div style={{ height }} />;
  return (
    <Box3DViewer model={dieCut.model} svgText={dieCut.svgText} artUrl={art} height={height} showControls={false} autoRotate />
  );
}
