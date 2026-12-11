"use client";

import Link from "next/link";
import Box3D from "./Box3D";
import Icon from "./ui/Icons";

// Edit Mode, Figma style: the whole screen is the canvas and these small cards
// float on top of it. Nothing here changes saving, export or AI logic; every
// button calls the same handler the old toolbar used.
export default function EditModeOverlay({
  projectName,
  onProjectName,
  statusText,
  onAiMode,
  onPreview,
  onExport,
  onSave,
  saving,
  user,
  onLogout,
  toolMode,
  setToolMode,
  historyState,
  onUndo,
  onRedo,
  showGuides,
  setShowGuides,
  showTexture,
  setShowTexture,
  onAddText,
  onAddLogo,
  bgColor,
  onBgColor,
  vectorOpen,
  setVectorOpen,
  vectorPrompt,
  setVectorPrompt,
  vectorLoading,
  onAddVector,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  flatDimensions,
  show3D,
  setShow3D,
  boxFaces,
  shape = null,
  boxType,
  errorMsg,
  onDismissError,
  isSmallScreen = false,
  panelOpen = false,
  onTogglePanel,
}) {
  const sep = <span aria-hidden="true" className="mx-1 h-5 w-px bg-primary/15" />;
  const mm = boxFaces?.mm;
  const dims = mm || boxFaces?.dims;

  return (
    <>
      {/* Top left: back to AI Designer, logo, file name, save status */}
      <div className="pf-float pf-pop-in absolute top-3 left-3 z-30 flex items-center gap-2 pl-1.5 pr-3 py-1.5 max-w-[calc(100vw-24px)]">
        <button
          type="button"
          onClick={onAiMode}
          className="pf-tool"
          title="Back to AI Designer"
          aria-label="Back to AI Designer"
        >
          <Icon name="back" size={16} />
        </button>
        <Link
          href="/"
          className="hidden sm:inline text-sm font-bold text-primary tracking-tight whitespace-nowrap"
          style={{ fontFamily: "var(--font-poppins)" }}
        >
          PackForge
        </Link>
        <span aria-hidden="true" className="hidden sm:inline text-ink/25">/</span>
        <input
          type="text"
          value={projectName}
          onChange={(e) => onProjectName(e.target.value)}
          maxLength={60}
          aria-label="Project name"
          className="text-sm font-medium text-ink bg-transparent px-1.5 py-1 rounded-md w-40 border border-transparent hover:border-primary/15 focus:border-primary focus:bg-white focus:outline-none"
        />
        <span
          aria-live="polite"
          className={`hidden md:inline text-[11px] truncate max-w-[180px] ${
            saving || statusText?.startsWith("Unsaved") ? "text-accent" : "text-ink/55"
          }`}
        >
          {statusText}
        </span>
      </div>

      {/* Top right: mode switch + Preview / Export / Save / account */}
      <div className="pf-float pf-pop-in pf-delay-1 absolute top-[60px] md:top-3 right-3 z-30 flex items-center gap-1.5 p-1.5">
        <div className="hidden md:flex items-center bg-panel rounded-[10px] p-0.5">
          <button type="button" onClick={onAiMode} className="px-2.5 py-1 rounded-[8px] text-xs font-semibold text-ink/70 hover:text-primary cursor-pointer">
            AI Designer
          </button>
          <span aria-pressed="true" className="px-2.5 py-1 rounded-[8px] text-xs font-semibold bg-primary text-white shadow-sm">
            Edit Mode
          </span>
        </div>
        {isSmallScreen && (
          <button type="button" onClick={onTogglePanel} aria-pressed={panelOpen} className={`pf-press px-3 py-1.5 rounded-[10px] text-xs font-semibold cursor-pointer ${panelOpen ? "bg-primary/10 text-primary" : "text-primary bg-white border border-primary/15"}`}>
            Layers
          </button>
        )}
        <button type="button" onClick={onPreview} className="pf-press px-3 py-1.5 rounded-[10px] text-xs font-semibold text-primary bg-panel hover:bg-primary/10 cursor-pointer">
          Preview
        </button>
        <button type="button" onClick={onExport} className="pf-press px-3 py-1.5 rounded-[10px] text-xs font-semibold text-white bg-accent hover:opacity-90 cursor-pointer">
          Export
        </button>
        <button type="button" onClick={onSave} disabled={saving} className="pf-press px-3 py-1.5 rounded-[10px] text-xs font-semibold text-white bg-primary hover:opacity-90 disabled:opacity-60 cursor-pointer">
          {saving ? "Saving…" : "Save"}
        </button>
        {user ? (
          <>
            <Link href="/projects" className="hidden md:inline px-2.5 py-1.5 rounded-[10px] text-xs font-semibold text-primary hover:bg-primary/10">
              Projects
            </Link>
            <button type="button" onClick={onLogout} className="hidden md:inline px-2.5 py-1.5 rounded-[10px] text-xs font-semibold text-ink/70 hover:bg-primary/10 cursor-pointer">
              Log out
            </button>
          </>
        ) : (
          <Link href="/login" className="px-2.5 py-1.5 rounded-[10px] text-xs font-semibold text-primary hover:bg-primary/10">
            Log in
          </Link>
        )}
      </div>

      {/* Error message: small toast at the top */}
      {errorMsg && (
        <div
          role="alert"
          className="pf-pop-in absolute top-[112px] md:top-[68px] left-1/2 -translate-x-1/2 z-40 flex items-start gap-3 rounded-[12px] border border-error/30 bg-white px-4 py-2.5 text-sm text-error shadow-lg max-w-[min(560px,calc(100vw-24px))]"
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={onDismissError} className="shrink-0 font-semibold underline cursor-pointer" aria-label="Dismiss error">
            Dismiss
          </button>
        </div>
      )}

      {/* Left: live 3D box with the design on it */}
      {show3D && (
        <div className="pf-float pf-pop-in pf-delay-2 absolute top-[112px] md:top-[68px] left-3 z-20 w-[236px] p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
              <Icon name="cube" size={14} /> 3D box
            </span>
            <button type="button" onClick={() => setShow3D(false)} className="pf-tool !min-w-0 !h-6 !px-1" aria-label="Close 3D box" title="Close 3D box">
              <Icon name="close" size={13} />
            </button>
          </div>
          {dims ? (
            <Box3D
              length={dims.length}
              width={dims.width}
              height={dims.height}
              images={boxFaces.images}
              color={boxFaces.color}
              topFlipped={boxFaces.topFlipped}
              boxType={boxType}
              shape={shape}
              sheetUrl={boxFaces.sheetUrl}
              size={210}
              showLabel={Boolean(mm)}
            />
          ) : (
            <div className="pf-shimmer h-[210px] rounded-[10px]" aria-label="Loading 3D box" />
          )}
          <p className="text-[10px] text-ink/50 text-center mt-0.5">Updates as you edit</p>
          <div className="mt-2 pt-2 border-t border-primary/10 flex items-center justify-between text-[10px] text-ink/60">
            {flatDimensions && (
              <span className="font-semibold text-primary tabular-nums">
                Flat {flatDimensions.width} × {flatDimensions.height} {flatDimensions.unit || "mm"}
              </span>
            )}
            <span className="flex items-center gap-2">
              <span className="flex items-center gap-1"><span className="inline-block w-3 border-t-2 border-ink" />Cut</span>
              <span className="flex items-center gap-1"><span className="inline-block w-3 border-t-2 border-dashed border-primary" />Fold</span>
            </span>
          </div>
        </div>
      )}

      {/* Bottom left: zoom + flat size + line legend */}
      <div className="pf-float pf-pop-in pf-delay-2 absolute bottom-[68px] md:bottom-3 left-3 z-20 flex items-center gap-1 p-1">
        <button type="button" onClick={onZoomOut} className="pf-tool" aria-label="Zoom out" title="Zoom out (Ctrl + -)">
          <Icon name="minus" size={15} />
        </button>
        <button type="button" onClick={onZoomFit} className="pf-tool !min-w-[52px] tabular-nums" title="Fit the box on screen (Ctrl+0)" aria-label="Fit to screen">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" onClick={onZoomIn} className="pf-tool" aria-label="Zoom in" title="Zoom in (Ctrl + =)">
          <Icon name="plus" size={15} />
        </button>
        <button type="button" onClick={onZoomFit} className="pf-tool" aria-label="Fit to screen" title="Fit (Ctrl+0)">
          <Icon name="fit" size={15} />
        </button>
      </div>

      {/* Bottom centre: main tool bar */}
      <div
        role="toolbar"
        aria-label="Edit tools"
        className="pf-float pf-pop-in pf-delay-1 absolute bottom-3 -translate-x-1/2 z-30 flex items-center gap-0.5 p-1.5 max-w-[calc(100vw-16px)] overflow-x-auto"
        style={{ left: isSmallScreen ? "50%" : "calc(50% - 27px)" }}
      >
        <button type="button" onClick={() => setToolMode("select")} aria-pressed={toolMode === "select"} className="pf-tool" title="Select & move (V)" aria-label="Select tool">
          <Icon name="select" size={16} />
        </button>
        <button type="button" onClick={() => setToolMode("hand")} aria-pressed={toolMode === "hand"} className="pf-tool" title="Hand: drag to move the canvas (H, or hold Space)" aria-label="Hand tool">
          <Icon name="hand" size={16} />
        </button>
        <button type="button" onClick={() => setToolMode("zoom")} aria-pressed={toolMode === "zoom"} className="pf-tool" title="Zoom: click to zoom in, Alt+click to zoom out (Z)" aria-label="Zoom tool">
          <Icon name="zoom" size={16} />
        </button>
        {sep}
        <button type="button" onClick={onAddText} className="pf-tool" title="Add text" aria-label="Add text">
          <Icon name="text" size={16} /> <span className="hidden md:inline">Text</span>
        </button>
        <button type="button" onClick={onAddLogo} className="pf-tool" title="Add logo or image (PNG, JPG, SVG up to 2 MB)" aria-label="Add logo">
          <Icon name="image" size={16} /> <span className="hidden md:inline">Logo</span>
        </button>
        <label className="pf-tool" title="Box color">
          <span className="relative w-4 h-4 rounded-full border border-black/15" style={{ background: bgColor }} />
          <span className="hidden md:inline">Color</span>
          <input
            type="color"
            value={bgColor}
            onChange={(e) => onBgColor(e.target.value)}
            className="sr-only"
            aria-label="Box background color"
          />
        </label>
        <div className="relative">
          <button
            type="button"
            onClick={() => setVectorOpen((v) => !v)}
            aria-pressed={vectorOpen}
            aria-expanded={vectorOpen}
            className="pf-tool"
            title="AI element: describe a small graphic (seal, stars, splash)"
            aria-label="AI vector element"
          >
            <Icon name="sparkle" size={16} /> <span className="hidden md:inline">AI element</span>
          </button>
          {vectorOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddVector();
              }}
              className="pf-float pf-pop-in absolute bottom-[calc(100%+10px)] left-1/2 -translate-x-1/2 w-[300px] p-2 flex gap-1.5"
            >
              <input
                autoFocus
                type="text"
                value={vectorPrompt}
                onChange={(e) => setVectorPrompt(e.target.value)}
                placeholder="e.g. gold seal, milk splash, stars"
                maxLength={120}
                className="flex-1 min-w-0 rounded-[10px] border border-primary/20 bg-white px-2.5 py-1.5 text-xs text-ink placeholder:text-ink/45 focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={vectorLoading}
                className="px-3 py-1.5 rounded-[10px] bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {vectorLoading ? "…" : "Add"}
              </button>
            </form>
          )}
        </div>
        {sep}
        <button type="button" onClick={onUndo} disabled={!historyState.canUndo} className="pf-tool" title="Undo (Ctrl+Z)" aria-label="Undo">
          <Icon name="undo" size={16} />
        </button>
        <button type="button" onClick={onRedo} disabled={!historyState.canRedo} className="pf-tool" title="Redo (Ctrl+Y)" aria-label="Redo">
          <Icon name="redo" size={16} />
        </button>
        {sep}
        <button type="button" onClick={() => setShowGuides(!showGuides)} aria-pressed={showGuides} className="pf-tool" title="Show safe-area guides" aria-label="Show guides">
          <Icon name="grid" size={16} />
        </button>
        <button type="button" onClick={() => setShowTexture(!showTexture)} aria-pressed={showTexture} className="pf-tool" title="Paper texture" aria-label="Paper texture">
          <Icon name="texture" size={16} />
        </button>
        <button type="button" onClick={() => setShow3D(!show3D)} aria-pressed={show3D} className="pf-tool" title="Show the 3D box" aria-label="Show 3D box">
          <Icon name="cube" size={16} />
        </button>
      </div>
    </>
  );
}
