"use client";

import Icon from "./ui/Icons";

const FONT_OPTIONS = [
  "Inter",
  "Poppins",
  "Playfair Display",
  "Abril Fatface",
  "Great Vibes",
  "Bebas Neue",
  "Georgia",
  "Courier New",
];

const LIGHTING_PRESETS = [
  { name: "Original", brightness: 0, contrast: 0, saturation: 0, hue: 0 },
  { name: "Studio", brightness: 0.1, contrast: 0.12, saturation: 0.05, hue: 0 },
  { name: "Warm", brightness: 0.06, contrast: 0.08, saturation: 0.14, hue: 0.05 },
  { name: "Cool", brightness: 0.05, contrast: 0.1, saturation: -0.06, hue: -0.08 },
  { name: "Pop", brightness: 0.04, contrast: 0.2, saturation: 0.22, hue: 0 },
];

// Right panel: Properties of selected item (including Lighting) + Layers list
export default function LayersPanel({
  layers,
  selectedItem,
  onUpdateProp,
  onApplyEffects,
  onApplyLighting,
  onRelightImage,
  relighting,
  onDeleteSelected,
  onSelectLayer,
  onToggleLock,
  onToggleVisible,
  onMoveLayer,
  onDeleteLayer,
  floating = false,
}) {
  const isText =
    selectedItem &&
    (selectedItem.type === "i-text" ||
      selectedItem.type === "text" ||
      selectedItem.type === "textbox");
  const isImage = selectedItem && selectedItem.type === "image";
  const isShape =
    selectedItem && (selectedItem.type === "rect" || selectedItem.type === "line");

  const currentLighting = {
    brightness: selectedItem?.brightness ?? 0,
    contrast: selectedItem?.contrast ?? 0,
    saturation: selectedItem?.saturation ?? 0,
    hue: selectedItem?.hue ?? 0,
  };

  return (
    <aside
      className={
        floating
          ? "pf-float pf-pop-in h-full overflow-y-auto p-4 space-y-5"
          : "lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto order-3 bg-panel rounded-[12px] p-4 shadow-sm border border-primary/10 space-y-5"
      }
    >
      {/* PROPERTIES */}
      <div>
        <h2 className="text-base font-semibold text-primary mb-2">
          Properties
        </h2>

        {!selectedItem && (
          <div className="bg-white rounded-[12px] p-4 border border-primary/10 text-xs text-ink/70 leading-relaxed">
            Click any text, product image, band, or logo on the canvas to edit
            its typography, color, or lighting. Double-click text to type.
          </div>
        )}

        {isText && (
          <div className="bg-white rounded-[12px] p-4 border border-primary/10 space-y-3">
            <div className="text-xs font-semibold text-primary">
              Text settings
            </div>

            <div>
              <label className="block text-xs text-ink/75 mb-1">Font</label>
              <select
                value={selectedItem.fontFamily}
                onChange={(e) => onUpdateProp("fontFamily", e.target.value)}
                className="w-full rounded-[12px] border border-primary/20 px-3 py-2 text-sm bg-bg focus:outline-none focus:border-primary"
              >
                {FONT_OPTIONS.map((font) => (
                  <option key={font} value={font}>
                    {font}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-ink/75 mb-1">
                <span>Size</span>
                <span className="font-semibold">{selectedItem.fontSize}px</span>
              </div>
              <input
                type="range"
                min="8"
                max="96"
                value={selectedItem.fontSize}
                onChange={(e) =>
                  onUpdateProp("fontSize", Number(e.target.value))
                }
                className="w-full accent-primary cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-ink/75 cursor-pointer">
                <span>Color</span>
                <input
                  type="color"
                  value={selectedItem.fill}
                  onChange={(e) => onUpdateProp("fill", e.target.value)}
                  className="w-9 h-8 rounded cursor-pointer border border-primary/20"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  onUpdateProp(
                    "fontWeight",
                    selectedItem.fontWeight === "bold" ? "normal" : "bold"
                  )
                }
                className={`px-3 py-1.5 rounded-[12px] text-xs font-bold border transition cursor-pointer ${
                  selectedItem.fontWeight === "bold"
                    ? "bg-primary text-white border-primary"
                    : "bg-bg text-ink border-primary/20 hover:border-primary"
                }`}
              >
                Bold
              </button>
            </div>

            {/* A5: Text Orientation (0, 90, 180 + Flip 180 for flaps) */}
            <div className="border-t border-primary/10 pt-2.5 space-y-1.5">
              <div className="text-[11px] font-semibold text-primary">
                Orientation
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[0, 90, 180].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => onUpdateProp("angle", deg)}
                    className={`px-2.5 py-1 rounded-[10px] text-[11px] font-semibold border cursor-pointer ${
                      Math.round(((selectedItem.angle || 0) % 360 + 360) % 360) === deg
                        ? "bg-primary text-white border-primary"
                        : "bg-bg text-ink border-primary/15 hover:border-primary"
                    }`}
                  >
                    {deg}&deg;
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProp(
                      "angle",
                      ((Math.round(selectedItem.angle || 0) + 180) % 360 + 360) % 360
                    )
                  }
                  className="px-2.5 py-1 rounded-[10px] text-[11px] font-semibold bg-accent/15 text-primary border border-accent/30 hover:bg-accent hover:text-white cursor-pointer"
                >
                  Flip 180&deg;
                </button>
              </div>
              {(/flap/i.test(selectedItem.layerName || "") ||
                Math.round(((selectedItem.angle || 0) % 360 + 360) % 360) === 180) && (
                <p className="text-[10px] text-ink/65 leading-snug">
                  Tip: Top flap text is upside-down (180&deg;) by default so it reads right-side up when the box is closed.
                </p>
              )}
            </div>

            {/* Photoshop-style Text Effects: Shadow/Glow, Stroke, Gradient, Spacing, Skew */}
            <div className="border-t border-primary/10 pt-3 space-y-2.5">
              <div className="text-[11px] font-semibold text-primary">
                Effects (Shadow, Stroke, Gradient)
              </div>

              {/* Shadow / Glow */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onApplyEffects?.({
                      shadowEnabled: !selectedItem.shadowEnabled,
                      shadowColor: selectedItem.shadowColor || "rgba(0,0,0,0.35)",
                      shadowBlur: selectedItem.shadowBlur ?? 12,
                      shadowOffsetY: selectedItem.shadowOffsetY ?? 4,
                    })
                  }
                  className={`px-2.5 py-1 rounded-[10px] text-[11px] font-semibold border cursor-pointer ${
                    selectedItem.shadowEnabled
                      ? "bg-primary text-white border-primary"
                      : "bg-bg text-ink border-primary/15 hover:border-primary"
                  }`}
                >
                  {selectedItem.shadowEnabled ? "Shadow / Glow: ON" : "+ Shadow / Glow"}
                </button>
                {selectedItem.shadowEnabled && (
                  <input
                    type="color"
                    value={
                      selectedItem.shadowColor?.startsWith("#")
                        ? selectedItem.shadowColor
                        : "#000000"
                    }
                    onChange={(e) =>
                      onApplyEffects?.({
                        shadowEnabled: true,
                        shadowColor: e.target.value,
                        shadowBlur: selectedItem.shadowBlur ?? 12,
                        shadowOffsetY: selectedItem.shadowOffsetY ?? 4,
                      })
                    }
                    className="w-7 h-7 rounded border border-primary/20 cursor-pointer"
                    title="Shadow / Glow color"
                  />
                )}
              </div>

              {selectedItem.shadowEnabled && (
                <label className="block text-[11px] text-ink/75">
                  Glow / Blur ({selectedItem.shadowBlur ?? 12}px)
                  <input
                    type="range"
                    min="0"
                    max="35"
                    value={selectedItem.shadowBlur ?? 12}
                    onChange={(e) =>
                      onApplyEffects?.({
                        shadowEnabled: true,
                        shadowColor: selectedItem.shadowColor || "#000000",
                        shadowBlur: Number(e.target.value),
                        shadowOffsetY: selectedItem.shadowOffsetY ?? 4,
                      })
                    }
                    className="w-full accent-primary cursor-pointer"
                  />
                </label>
              )}

              {/* Text Outline / Stroke */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-ink/75">
                  Outline ({selectedItem.strokeWidth ?? 0}px)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedItem.stroke || "#FFFFFF"}
                    onChange={(e) =>
                      onApplyEffects?.({
                        stroke: e.target.value,
                        strokeWidth: Math.max(1, selectedItem.strokeWidth || 2),
                      })
                    }
                    className="w-7 h-7 rounded border border-primary/20 cursor-pointer"
                    title="Outline color"
                  />
                  <input
                    type="range"
                    min="0"
                    max="8"
                    step="0.5"
                    value={selectedItem.strokeWidth ?? 0}
                    onChange={(e) =>
                      onApplyEffects?.({
                        stroke: selectedItem.stroke || "#FFFFFF",
                        strokeWidth: Number(e.target.value),
                      })
                    }
                    className="w-20 accent-primary cursor-pointer"
                  />
                </div>
              </div>

              {/* Gradient Fill */}
              <button
                type="button"
                onClick={() =>
                  onApplyEffects?.({
                    gradientEnabled: !selectedItem.hasGradient,
                    gradStart: "#0B4635",
                    gradEnd: "#C8941A",
                    solidFill: selectedItem.fill || "#1B1B1B",
                  })
                }
                className={`w-full py-1.5 rounded-[10px] text-[11px] font-semibold border cursor-pointer ${
                  selectedItem.hasGradient
                    ? "bg-accent text-white border-accent"
                    : "bg-bg text-ink border-primary/15 hover:border-primary"
                }`}
              >
                {selectedItem.hasGradient ? "Gradient Fill: ON" : "Apply Gold-Green Gradient"}
              </button>

              {/* Letter Spacing & Slant */}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[10px] text-ink/75">
                  Spacing
                  <input
                    type="range"
                    min="-50"
                    max="400"
                    step="10"
                    value={selectedItem.charSpacing ?? 0}
                    onChange={(e) =>
                      onApplyEffects?.({ charSpacing: Number(e.target.value) })
                    }
                    className="w-full accent-primary cursor-pointer"
                  />
                </label>
                <label className="text-[10px] text-ink/75">
                  Slant ({selectedItem.skewX ?? 0}°)
                  <input
                    type="range"
                    min="-25"
                    max="25"
                    value={selectedItem.skewX ?? 0}
                    onChange={(e) =>
                      onApplyEffects?.({ skewX: Number(e.target.value) })
                    }
                    className="w-full accent-primary cursor-pointer"
                  />
                </label>
              </div>
            </div>

            <button
              type="button"
              onClick={onDeleteSelected}
              className="w-full mt-2 py-2 rounded-[12px] bg-error/10 text-error text-xs font-semibold hover:bg-error hover:text-white transition cursor-pointer"
            >
              Delete text
            </button>
          </div>
        )}

        {isShape && (
          <div className="bg-white rounded-[12px] p-4 border border-primary/10 space-y-3">
            <div className="text-xs font-semibold text-primary">
              Panel / Shape settings
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs text-ink/75">Color</span>
              <input
                type="color"
                value={selectedItem.fill || "#0B4635"}
                onChange={(e) => onUpdateProp("fill", e.target.value)}
                className="w-9 h-8 rounded cursor-pointer border border-primary/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-ink/75 mb-1">
                <span>Opacity</span>
                <span className="font-semibold">
                  {Math.round(selectedItem.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={selectedItem.opacity}
                onChange={(e) =>
                  onUpdateProp("opacity", Number(e.target.value))
                }
                className="w-full accent-primary cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={onDeleteSelected}
              className="w-full mt-2 py-2 rounded-[12px] bg-error/10 text-error text-xs font-semibold hover:bg-error hover:text-white transition cursor-pointer"
            >
              Delete shape
            </button>
          </div>
        )}

        {isImage && (
          <div className="bg-white rounded-[12px] p-4 border border-primary/10 space-y-3.5">
            <div className="text-xs font-semibold text-primary">
              Product / Logo Lighting &amp; Opacity
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-ink/75 mb-1">
                <span>Opacity</span>
                <span className="font-semibold">
                  {Math.round(selectedItem.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={selectedItem.opacity}
                onChange={(e) =>
                  onUpdateProp("opacity", Number(e.target.value))
                }
                className="w-full accent-primary cursor-pointer"
              />
            </div>

            {/* 1-click non-destructive lighting presets */}
            <div className="border-t border-primary/10 pt-3 space-y-2">
              <div className="text-[11px] font-semibold text-primary">
                Lighting presets (keeps product exact)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LIGHTING_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => onApplyLighting?.(preset)}
                    className="px-2 py-1 rounded-[10px] bg-bg border border-primary/15 text-[11px] font-medium text-ink hover:border-primary cursor-pointer"
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Fine-tune Brightness / Contrast / Warmth */}
            <div className="space-y-2">
              <label className="block text-[11px] text-ink/75">
                Brightness ({Math.round(currentLighting.brightness * 100)}%)
                <input
                  type="range"
                  min="-0.4"
                  max="0.4"
                  step="0.02"
                  value={currentLighting.brightness}
                  onChange={(e) =>
                    onApplyLighting?.({
                      ...currentLighting,
                      brightness: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary cursor-pointer"
                />
              </label>

              <label className="block text-[11px] text-ink/75">
                Contrast ({Math.round(currentLighting.contrast * 100)}%)
                <input
                  type="range"
                  min="-0.4"
                  max="0.4"
                  step="0.02"
                  value={currentLighting.contrast}
                  onChange={(e) =>
                    onApplyLighting?.({
                      ...currentLighting,
                      contrast: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary cursor-pointer"
                />
              </label>

              <label className="block text-[11px] text-ink/75">
                Color / Warmth
                <input
                  type="range"
                  min="-0.25"
                  max="0.25"
                  step="0.01"
                  value={currentLighting.hue}
                  onChange={(e) =>
                    onApplyLighting?.({
                      ...currentLighting,
                      hue: Number(e.target.value),
                    })
                  }
                  className="w-full accent-primary cursor-pointer"
                />
              </label>
            </div>

            {onRelightImage && (
              <button
                type="button"
                disabled={relighting}
                onClick={onRelightImage}
                className="w-full py-2 px-3 rounded-[12px] bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {relighting && (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                {relighting
                  ? "Matching lighting..."
                  : "AI Match Lighting & Clean BG"}
              </button>
            )}

            <button
              type="button"
              onClick={onDeleteSelected}
              className="w-full mt-1 py-2 rounded-[12px] bg-error/10 text-error text-xs font-semibold hover:bg-error hover:text-white transition cursor-pointer"
            >
              Delete image
            </button>
          </div>
        )}
      </div>

      {/* LAYERS */}
      <div>
        <h2 className="text-base font-semibold text-primary mb-2 flex items-center gap-2">
          Layers
          <span className="text-[11px] font-medium text-ink/50">{layers.length}</span>
        </h2>
        <ul className={`space-y-1 overflow-y-auto pr-1 ${floating ? "" : "max-h-[380px]"}`}>
          {layers.map((layer) => {
            const isSelected = selectedItem?.id === layer.id;
            const btn =
              "w-6 h-6 rounded-md flex items-center justify-center text-ink/55 hover:text-primary hover:bg-primary/10 transition cursor-pointer";

            return (
              <li
                key={layer.id}
                className={`group flex items-center gap-1.5 rounded-[10px] pl-2.5 pr-1 py-1.5 border transition ${
                  isSelected
                    ? "bg-primary/10 border-primary/40"
                    : "bg-white border-transparent hover:border-primary/15"
                } ${layer.visible ? "" : "opacity-55"}`}
              >
                <button
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  disabled={layer.isDieCut || layer.locked}
                  className={`text-left text-xs font-medium truncate flex-1 min-w-0 ${
                    layer.isDieCut || layer.locked
                      ? "text-ink/60 cursor-default"
                      : "text-ink hover:text-primary cursor-pointer"
                  }`}
                  title={layer.layerName}
                >
                  {layer.layerName}
                </button>

                {layer.isDieCut && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary shrink-0">
                    Die-cut
                  </span>
                )}

                {/* Layer controls: icons, Figma style */}
                <div className="flex items-center shrink-0">
                  {!layer.isDieCut && (
                    <>
                      <button type="button" onClick={() => onMoveLayer(layer.id, "up")} className={`${btn} opacity-0 group-hover:opacity-100 focus:opacity-100`} title="Move layer up" aria-label={`Move ${layer.layerName} up`}>
                        <Icon name="up" size={13} />
                      </button>
                      <button type="button" onClick={() => onMoveLayer(layer.id, "down")} className={`${btn} opacity-0 group-hover:opacity-100 focus:opacity-100`} title="Move layer down" aria-label={`Move ${layer.layerName} down`}>
                        <Icon name="down" size={13} />
                      </button>
                      <button type="button" onClick={() => onDeleteLayer(layer.id)} className={`${btn} opacity-0 group-hover:opacity-100 focus:opacity-100 hover:!text-error hover:!bg-error/10`} title="Delete layer" aria-label={`Delete ${layer.layerName}`}>
                        <Icon name="trash" size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleLock(layer.id)}
                        className={`${btn} ${layer.locked ? "!text-primary" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                        title={layer.locked ? "Unlock layer" : "Lock layer"}
                        aria-label={layer.locked ? `Unlock ${layer.layerName}` : `Lock ${layer.layerName}`}
                        aria-pressed={Boolean(layer.locked)}
                      >
                        <Icon name={layer.locked ? "lock" : "unlock"} size={13} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onToggleVisible(layer.id)}
                    className={btn}
                    title={layer.visible ? "Hide layer" : "Show layer"}
                    aria-label={layer.visible ? `Hide ${layer.layerName}` : `Show ${layer.layerName}`}
                  >
                    <Icon name={layer.visible ? "eye" : "eyeOff"} size={13} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}
