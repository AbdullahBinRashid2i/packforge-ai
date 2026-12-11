"use client";

import { FRONT_ARCHETYPE_LABELS } from "../lib/layouts/chooseLayoutSpec";
import useEscapeKey from "./ui/useEscapeKey";

// Step V4 (Front First): "Choose your front" 3-option picker reusing 1 AI generation
export default function ChooseFrontModal({
  isOpen,
  options = [],
  rendering = false,
  aiLoading = false,
  frontAspect = 0.67,
  onUseFront,
  onMoreOptions,
  onNewArtwork,
  onClose,
}) {
  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="choose-front-title" className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-bg rounded-[16px] border border-primary/20 shadow-xl p-5 sm:p-6 space-y-5 my-auto">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="choose-front-title" className="text-xl font-bold text-primary">Choose your front</h2>
            <p className="text-xs text-ink/75 mt-0.5">
              Pick a front layout below. All 3 options reuse the same AI artwork (no extra AI cost), and the sides &amp; back will match automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-[10px] bg-white border border-primary/20 text-xs font-semibold text-ink/75 hover:border-primary hover:text-primary cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* 3 Front Option Cards */}
        {rendering ? (
          <div className="bg-white rounded-[12px] border border-primary/10 p-12 text-center text-sm text-ink/70 flex flex-col items-center gap-3">
            <span className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            <span>Rendering 3 front layouts...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {options.map((opt, idx) => {
              const archetypeLabel =
                FRONT_ARCHETYPE_LABELS[opt.layoutSpec?.frontArchetype] ||
                opt.layoutSpec?.frontArchetype;

              return (
                <div
                  key={`${opt.seed}-${idx}`}
                  data-front-option={idx}
                  className="bg-white rounded-[14px] border border-primary/15 shadow-sm p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-primary">
                        Option {idx + 1} &middot; {archetypeLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-panel text-[10px] font-semibold text-primary">
                        {opt.layoutSpec?.patternId}
                      </span>
                    </div>

                    {/* Front-only preview using real panel aspect ratio */}
                    <div className="w-full bg-panel rounded-[10px] p-3 flex items-center justify-center min-h-[210px]">
                      {opt.previewUrl ? (
                        <img
                          src={opt.previewUrl}
                          alt={`Front option ${idx + 1}: ${archetypeLabel}`}
                          className="max-h-[270px] w-auto rounded shadow-sm object-contain"
                          style={{ aspectRatio: String(frontAspect || 0.67) }}
                        />
                      ) : (
                        <div className="text-xs text-ink/50">No preview</div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[10px] text-ink/75">
                      <span className="px-2 py-0.5 rounded bg-bg border border-primary/10">
                        Wordmark: {opt.layoutSpec?.wordmarkStyle}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-bg border border-primary/10">
                        {opt.layoutSpec?.wordmarkOrientation}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-bg border border-primary/10">
                        Seed #{opt.seed}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onUseFront?.(opt)}
                    className="w-full py-2.5 px-4 rounded-[12px] bg-primary text-white text-xs sm:text-sm font-semibold hover:opacity-90 transition cursor-pointer"
                  >
                    Use this front
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-primary/10">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={rendering || aiLoading}
              onClick={onMoreOptions}
              className="px-4 py-2 rounded-[12px] bg-white border border-primary/25 text-primary text-xs sm:text-sm font-semibold hover:bg-panel disabled:opacity-50 transition cursor-pointer"
            >
              More options
            </button>
            <button
              type="button"
              disabled={rendering || aiLoading}
              onClick={onNewArtwork}
              className="px-4 py-2 rounded-[12px] bg-accent text-white text-xs sm:text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition flex items-center gap-2 cursor-pointer"
            >
              {aiLoading && (
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              {aiLoading ? "Making new artwork..." : "New artwork"}
            </button>
          </div>
          <span className="text-[11px] text-ink/65">
            &ldquo;More options&rdquo; uses your existing artwork (instant, 0 AI calls).
          </span>
        </div>
      </div>
    </div>
  );
}
