"use client";

import { useState, useEffect } from "react";
import useEscapeKey from "./ui/useEscapeKey";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import Box3D from "./Box3D";

const MOCKUP_SCENES = [
  {
    id: "front",
    name: "Front Box",
    bgUrl: "/mockups/box-front.svg",
    transform: "none",
    boxStyle: {
      top: "17.6%",
      left: "26.9%",
      width: "46.25%",
      height: "64.8%",
    },
  },
  {
    id: "angle",
    name: "Angled Box",
    bgUrl: "/mockups/box-angle.svg",
    transform: "skewY(-6.8deg)",
    boxStyle: {
      top: "25.9%",
      left: "40.6%",
      width: "31.25%",
      height: "53.7%",
    },
  },
];

// Modal with "Flat design" and "On a box" (supports Real 3D Mockup API + local fallback)
export default function PreviewModal({
  isOpen,
  onClose,
  flatImageUrl,
  boxImageUrl,
  dielineId,
  projectName,
  faces = null,
  boxType = null,
  shape = null, // the die-cut on the canvas, for the real folded 3D box
}) {
  const [tab, setTab] = useState("flat");
  const [sceneId, setSceneId] = useState("angle");
  const [real3dUrl, setReal3dUrl] = useState(null);
  const [loading3d, setLoading3d] = useState(false);
  const [error3d, setError3d] = useState(null);

  // Reset cached 3D mockup whenever modal reopens with a fresh export
  useEffect(() => {
    if (isOpen) {
      setReal3dUrl(null);
      setError3d(null);
    }
  }, [isOpen, boxImageUrl, dielineId]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const scene =
    MOCKUP_SCENES.find((s) => s.id === sceneId) || MOCKUP_SCENES[0];

  const handleRenderReal3D = async () => {
    if (!dielineId || !boxImageUrl) return;
    setLoading3d(true);
    setError3d(null);

    try {
      const res = await fetch("/api/mockup3d", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({
          dielineId,
          artworkDataUrl: boxImageUrl,
          name: projectName || "PackForge Box",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError3d(data?.error || "Could not generate 3D mockup right now.");
        return;
      }
      setReal3dUrl(data.mockupUrl);
    } catch {
      setError3d("3D mockup service is busy. Please try again.");
    } finally {
      setLoading3d(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="preview-modal-title" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="pf-pop-in bg-bg rounded-[12px] max-w-3xl w-full shadow-xl border border-primary/15 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-primary/10 flex items-center justify-between">
          <h2 id="preview-modal-title" className="text-lg font-bold text-primary">Design Preview</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-[12px] bg-panel text-sm font-semibold text-ink hover:bg-primary hover:text-white transition cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("flat")}
            className={`px-4 py-2 rounded-[12px] text-sm font-semibold transition cursor-pointer ${
              tab === "flat"
                ? "bg-primary text-white"
                : "bg-panel text-ink/80 hover:bg-primary/10"
            }`}
          >
            Flat design
          </button>
          <button
            type="button"
            onClick={() => setTab("box")}
            className={`px-4 py-2 rounded-[12px] text-sm font-semibold transition cursor-pointer ${
              tab === "box"
                ? "bg-primary text-white"
                : "bg-panel text-ink/80 hover:bg-primary/10"
            }`}
          >
            On a box
          </button>
        </div>

        {/* Content */}
        <div className="p-5">
          {tab === "flat" && (
            <div className="bg-white rounded-[12px] border border-primary/10 p-3 flex items-center justify-center">
              {flatImageUrl ? (
                <img
                  src={flatImageUrl}
                  alt="Flat packaging design"
                  className="max-h-[420px] w-auto object-contain rounded-lg"
                />
              ) : (
                <p className="text-sm text-ink/65 py-12">
                  Preparing flat preview...
                </p>
              )}
            </div>
          )}

          {tab === "box" && (
            <div className="space-y-3">
              {/* Real 3D Mockup bar + local scene switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {!faces?.dims && MOCKUP_SCENES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setReal3dUrl(null);
                        setSceneId(item.id);
                      }}
                      className={`px-3 py-1.5 rounded-[12px] text-xs font-semibold border cursor-pointer ${
                        !real3dUrl && sceneId === item.id
                          ? "bg-accent text-white border-accent"
                          : "bg-white text-ink/80 border-primary/15 hover:border-primary"
                      }`}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>

                {dielineId ? (
                  <button
                    type="button"
                    disabled={loading3d}
                    onClick={handleRenderReal3D}
                    className="px-3.5 py-1.5 rounded-[12px] bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 flex items-center gap-2 cursor-pointer"
                  >
                    {loading3d && (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    )}
                    {loading3d ? "Rendering 3D..." : "Render Real 3D Mockup"}
                  </button>
                ) : (
                  <span className="text-[11px] text-ink/60">
                    Photo-real 3D render needs the die-cut API key
                  </span>
                )}
              </div>

              {error3d && (
                <div className="rounded-[12px] bg-error/10 border border-error/30 text-error px-3 py-2 text-xs">
                  {error3d}
                </div>
              )}

              {!real3dUrl && faces?.dims ? (
                <div className="w-full max-w-[680px] mx-auto rounded-[12px] border border-primary/10 bg-gradient-to-b from-white to-panel py-4 flex justify-center">
                  <Box3D
                    length={(faces.mm || faces.dims).length}
                    width={(faces.mm || faces.dims).width}
                    height={(faces.mm || faces.dims).height}
                    images={faces.images}
                    color={faces.color}
                    topFlipped={faces.topFlipped}
                    boxType={boxType}
                    shape={shape}
                    sheetUrl={faces.sheetUrl}
                    size={360}
                    showLabel={Boolean(faces.mm)}
                  />
                </div>
              ) : real3dUrl ? (
                <div className="w-full max-w-[680px] mx-auto rounded-[12px] overflow-hidden border border-primary/15 bg-white p-2 flex items-center justify-center">
                  <img
                    src={real3dUrl}
                    alt="Real 3D Box Mockup"
                    className="max-h-[400px] w-auto object-contain rounded-lg"
                  />
                </div>
              ) : (
                <div className="relative w-full max-w-[680px] mx-auto rounded-[12px] overflow-hidden border border-primary/10 bg-white">
                  <img
                    src={scene.bgUrl}
                    alt={scene.name}
                    className="w-full h-auto block"
                  />
                  {boxImageUrl && (
                    <div
                      className="absolute overflow-hidden rounded-sm shadow-inner"
                      style={{
                        ...scene.boxStyle,
                        transform: scene.transform,
                      }}
                    >
                      <img
                        src={boxImageUrl}
                        alt="Design on box"
                        className="w-full h-full object-contain bg-white"
                      />
                    </div>
                  )}
                </div>
              )}

              <p className="text-center text-xs text-ink/65">
                {real3dUrl
                  ? "Real 3D mockup generated from your custom die-cut."
                  : faces?.dims
                    ? "Your design folded onto the box. Drag to turn it."
                    : "Simple draft box preview."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
