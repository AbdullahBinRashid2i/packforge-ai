"use client";

import { useState, useEffect } from "react";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import Box3D from "./Box3D";
import { getPackKind } from "../lib/dielines/boxTypes";
import ModalShell from "./ui/ModalShell";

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
  const [tab, setTab] = useState("box");
  const [stageH, setStageH] = useState(520);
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

  // Open on the 3D box, and make it as tall as the window allows
  useEffect(() => {
    if (!isOpen) return;
    setTab("box");
    const fit = () => setStageH(Math.max(340, window.innerHeight - 230));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [isOpen]);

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

  // Labels, cans and pouches are not boxes: name the 3D tab for what it shows
  const kind = getPackKind(shape?.boxType || boxType);
  const thing = kind === "wrap" ? "pack" : kind === "box" ? "box" : "pouch";
  const tabs = [
    ["box", kind === "box" ? "3D box" : "3D view"],
    ["flat", "Flat design"],
  ];

  return (
    <ModalShell onClose={onClose} labelledBy="preview-title" overlayClassName="!p-3 sm:!p-5 !bg-black/70 backdrop-blur-sm" panelClassName="w-full h-full max-w-[1500px]">
      <div className="pf-pop-in flex h-full w-full flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl">
        {/* Header: title, tabs, close */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/10 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h2 id="preview-title" className="truncate text-lg font-extrabold">{projectName || "Design preview"}</h2>
            <p className="text-xs text-ink/55">Preview</p>
          </div>
          <div role="tablist" aria-label="Preview type" className="flex rounded-full bg-panel p-1">
            {tabs.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`rounded-full px-5 py-2 text-sm font-bold transition cursor-pointer ${
                  tab === id ? "bg-white text-primary shadow-sm" : "text-ink/60 hover:text-primary"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-panel text-ink/70 hover:bg-primary hover:text-white transition cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>

        {/* Content */}
        <div className="pf-stage relative flex-1 min-h-0 overflow-auto">
          {tab === "flat" && (
            <div className="flex h-full w-full items-center justify-center p-4 sm:p-8">
              {flatImageUrl ? (
                <img
                  src={flatImageUrl}
                  alt="Flat packaging design"
                  className="max-h-full max-w-full object-contain drop-shadow-xl"
                  style={{ maxHeight: stageH + 40 }}
                />
              ) : (
                <p className="text-sm text-ink/65 py-12">Preparing flat preview...</p>
              )}
            </div>
          )}

          {tab === "box" && (
            <div className="flex h-full flex-col">
              {(dielineId || (!faces?.dims && MOCKUP_SCENES.length > 0)) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 sm:px-6">
                <div className="flex items-center gap-2">
                  {!faces?.dims && MOCKUP_SCENES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setReal3dUrl(null);
                        setSceneId(item.id);
                      }}
                      aria-pressed={!real3dUrl && sceneId === item.id}
                      className="pf-option rounded-full px-4 py-1.5 text-xs font-bold"
                    >
                      {item.name}
                    </button>
                  ))}
                </div>

                {dielineId && (
                  <button
                    type="button"
                    disabled={loading3d}
                    onClick={handleRenderReal3D}
                    className="pf-cta rounded-full px-4 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    {loading3d && (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    )}
                    {loading3d ? "Rendering 3D..." : "Render photo-real 3D mockup"}
                  </button>
                )}
              </div>
              )}

              {error3d && (
                <div className="mx-4 mt-3 rounded-xl bg-error/10 border border-error/30 text-error px-3 py-2 text-xs sm:mx-6">
                  {error3d}
                </div>
              )}

              <div className="flex flex-1 items-center justify-center px-2 sm:px-6">
              {!real3dUrl && faces?.dims ? (
                <div className="w-full max-w-[1100px]">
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
                    size={stageH}
                    showLabel={Boolean(faces.mm)}
                  />
                </div>
              ) : real3dUrl ? (
                <img
                  src={real3dUrl}
                  alt="Real 3D Box Mockup"
                  className="max-w-full object-contain rounded-xl"
                  style={{ maxHeight: stageH }}
                />
              ) : (
                <div className="relative w-full max-w-[900px] rounded-2xl overflow-hidden border border-primary/10 bg-white">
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
              </div>

              <p className="pb-4 text-center text-xs text-ink/60">
                {real3dUrl
                  ? "Real 3D mockup generated from your custom die-cut."
                  : faces?.dims
                    ? kind === "wrap"
                      ? "Drag to turn it. Scroll to zoom. Press ▶ to watch the label wrap on again."
                      : `Drag to turn the ${thing}. Scroll to zoom. Use the slider to unfold it.`
                    : "Simple draft box preview."}
              </p>
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
