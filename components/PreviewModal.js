"use client";

import { useState } from "react";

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

// Modal with "Flat design" and "On a box" preview tabs
export default function PreviewModal({
  isOpen,
  onClose,
  flatImageUrl,
  boxImageUrl,
}) {
  const [tab, setTab] = useState("flat");
  const [sceneId, setSceneId] = useState("angle");

  if (!isOpen) return null;

  const scene =
    MOCKUP_SCENES.find((s) => s.id === sceneId) || MOCKUP_SCENES[0];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-bg rounded-[12px] max-w-3xl w-full shadow-xl border border-primary/15 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-primary/10 flex items-center justify-between">
          <h2 className="text-lg font-bold text-primary">Design Preview</h2>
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
              {/* Mockup photo switcher */}
              <div className="flex items-center gap-2">
                {MOCKUP_SCENES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSceneId(item.id)}
                    className={`px-3 py-1.5 rounded-[12px] text-xs font-semibold border cursor-pointer ${
                      sceneId === item.id
                        ? "bg-accent text-white border-accent"
                        : "bg-white text-ink/80 border-primary/15 hover:border-primary"
                    }`}
                  >
                    {item.name}
                  </button>
                ))}
              </div>

              {/* Box photo with tilted design overlay */}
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
              <p className="text-center text-xs text-ink/65">
                Simple preview on a box photo (draft view).
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
