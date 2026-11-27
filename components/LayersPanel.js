"use client";

const FONT_OPTIONS = ["Inter", "Poppins", "Georgia", "Courier New"];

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
  onApplyLighting,
  onRelightImage,
  relighting,
  onDeleteSelected,
  onSelectLayer,
  onToggleLock,
  onToggleVisible,
  onMoveLayer,
  onDeleteLayer,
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
    <aside className="lg:col-span-3 order-3 bg-panel rounded-[12px] p-4 shadow-sm border border-primary/10 space-y-5">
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
        <h2 className="text-base font-semibold text-primary mb-2">Layers</h2>
        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
          {layers.map((layer) => {
            const isSelected = selectedItem?.id === layer.id;

            return (
              <div
                key={layer.id}
                className={`bg-white rounded-[12px] p-2.5 border transition ${
                  isSelected
                    ? "border-primary ring-2 ring-primary/20"
                    : "border-primary/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectLayer(layer.id)}
                    disabled={layer.isDieCut || layer.locked}
                    className={`text-left text-xs font-medium truncate flex-1 ${
                      layer.isDieCut || layer.locked
                        ? "text-ink/60 cursor-default"
                        : "text-ink hover:text-primary cursor-pointer"
                    }`}
                    title={layer.layerName}
                  >
                    {layer.layerName}
                  </button>

                  {layer.isDieCut && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary shrink-0">
                      Locked
                    </span>
                  )}
                </div>

                {/* Layer controls */}
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => onToggleVisible(layer.id)}
                    className="px-2 py-1 rounded-lg bg-bg border border-primary/15 text-[11px] font-medium text-ink/80 hover:border-primary cursor-pointer"
                  >
                    {layer.visible ? "Hide" : "Show"}
                  </button>

                  {!layer.isDieCut && (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleLock(layer.id)}
                        className={`px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          layer.locked
                            ? "bg-primary text-white border-primary"
                            : "bg-bg border-primary/15 text-ink/80 hover:border-primary"
                        }`}
                      >
                        {layer.locked ? "Unlock" : "Lock"}
                      </button>

                      <button
                        type="button"
                        onClick={() => onMoveLayer(layer.id, "up")}
                        className="px-2 py-1 rounded-lg bg-bg border border-primary/15 text-[11px] font-medium text-ink/80 hover:border-primary cursor-pointer"
                        title="Move layer up"
                      >
                        Up
                      </button>

                      <button
                        type="button"
                        onClick={() => onMoveLayer(layer.id, "down")}
                        className="px-2 py-1 rounded-lg bg-bg border border-primary/15 text-[11px] font-medium text-ink/80 hover:border-primary cursor-pointer"
                        title="Move layer down"
                      >
                        Down
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteLayer(layer.id)}
                        className="px-2 py-1 rounded-lg bg-error/10 text-error text-[11px] font-medium hover:bg-error hover:text-white cursor-pointer"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
