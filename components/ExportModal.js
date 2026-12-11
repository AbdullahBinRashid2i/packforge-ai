"use client";

import { useState, useEffect, useCallback } from "react";
import useEscapeKey from "./ui/useEscapeKey";
import { jsPDF } from "jspdf";
import { svg2pdf } from "svg2pdf.js";

const CANVAS_W = 800;
const CANVAS_H = 600;
const MAX_RASTER_SIDE = 8000;

// Compute 300 DPI multiplier for the real flat size in mm, capped at 8000 px longest side
function computeHybridMultiplier(pdfWidthMm, pdfHeightMm) {
  const targetW = (300 / 25.4) * pdfWidthMm;
  const targetH = (300 / 25.4) * pdfHeightMm;
  const rawMultiplier = Math.max(targetW / CANVAS_W, targetH / CANVAS_H);
  const maxAllowedMultiplier = MAX_RASTER_SIDE / Math.max(CANVAS_W, CANVAS_H);

  if (rawMultiplier > maxAllowedMultiplier) {
    const realDpi = Math.round(300 * (maxAllowedMultiplier / rawMultiplier));
    return { multiplier: maxAllowedMultiplier, capped: true, realDpi };
  }

  return { multiplier: Math.max(1, rawMultiplier), capped: false, realDpi: 300 };
}

const PRINT_MARGIN_MM = 10; // white border around the box on the PDF page

// Find where the die-cut lines sit on the 800x600 canvas (in canvas pixels)
function measureDieCut(dieCutSvg) {
  if (!dieCutSvg || typeof document === "undefined") return null;
  const holder = document.createElement("div");
  holder.style.cssText = "position:absolute;left:-10000px;top:0;width:800px;height:600px;";
  holder.innerHTML = dieCutSvg;
  document.body.appendChild(holder);
  try {
    const svgEl = holder.querySelector("svg");
    if (!svgEl) return null;
    const origin = svgEl.getBoundingClientRect();
    // Only the solid cut lines (fabric writes hidden layers too, so skip everything else)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    svgEl.querySelectorAll("path, line, polyline, polygon").forEach((el) => {
      const style = el.getAttribute("style") || "";
      if (getComputedStyle(el).visibility === "hidden") return;
      if (!/stroke:\s*rgb\(27,\s*27,\s*27\)/.test(style)) return;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) return;
      minX = Math.min(minX, r.left - origin.left);
      minY = Math.min(minY, r.top - origin.top);
      maxX = Math.max(maxX, r.right - origin.left);
      maxY = Math.max(maxY, r.bottom - origin.top);
    });
    if (!Number.isFinite(minX) || maxX - minX < 10 || maxY - minY < 10) return null;
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  } catch {
    return null;
  } finally {
    holder.remove();
  }
}

// Place the canvas on the PDF so the die-cut prints at its REAL size in mm.
// (Before, the whole 800x600 canvas was squeezed onto a page of the flat size,
// so the printed box came out about 30% too small.)
function getTrueScaleLayout(dieCutSvg, flatWidthMm) {
  const box = measureDieCut(dieCutSvg);
  if (!box || !flatWidthMm) return null;
  const pxPerMm = box.width / flatWidthMm;
  const boxHeightMm = box.height / pxPerMm;
  return {
    pageW: Math.round((flatWidthMm + PRINT_MARGIN_MM * 2) * 10) / 10,
    pageH: Math.round((boxHeightMm + PRINT_MARGIN_MM * 2) * 10) / 10,
    drawW: CANVAS_W / pxPerMm,
    drawH: CANVAS_H / pxPerMm,
    offsetX: PRINT_MARGIN_MM - box.x / pxPerMm,
    offsetY: PRINT_MARGIN_MM - box.y / pxPerMm,
    // canvas multiplier that gives 300 DPI at real size, capped like before
    multiplier: Math.min(
      MAX_RASTER_SIDE / Math.max(CANVAS_W, CANVAS_H),
      Math.max(1, 300 / 25.4 / pxPerMm)
    ),
  };
}

// Export modal: Hybrid 300 DPI PDF (default), Experimental Full Vector PDF, SVG, or 3x PNG
export default function ExportModal({
  isOpen,
  onClose,
  onGetExportDataUrl,
  onGetExportSvg,
  onGetDieCutSvg,
  onRunPreflight,
  onSelectIssueLayer,
  flatDimensions,
  projectName,
}) {
  const [format, setFormat] = useState("pdf");
  const [includeDieCut, setIncludeDieCut] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [preflight, setPreflight] = useState(null);

  const runCheck = useCallback(() => {
    if (!onRunPreflight) return;
    const res = onRunPreflight();
    setPreflight(res || null);
  }, [onRunPreflight]);

  // Run print-readiness check automatically when Export modal opens
  useEffect(() => {
    if (isOpen) {
      runCheck();
    }
  }, [isOpen, runCheck]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const pdfWidth = flatDimensions?.width || 280;
  const pdfHeight = flatDimensions?.height || 220;
  const dpiInfo = computeHybridMultiplier(pdfWidth, pdfHeight);

  const getSafeName = () =>
    (projectName || "packforge-design")
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "packforge-design";

  const getPdfPlacement = () => {
    const canvasAspect = CANVAS_W / CANVAS_H;
    let drawW = pdfWidth;
    let drawH = pdfWidth / canvasAspect;
    if (drawH > pdfHeight) {
      drawH = pdfHeight;
      drawW = pdfHeight * canvasAspect;
    }
    return {
      drawW,
      drawH,
      offsetX: (pdfWidth - drawW) / 2,
      offsetY: (pdfHeight - drawH) / 2,
    };
  };

  const handleHybridPdf = async () => {
    if (typeof document !== "undefined" && document.fonts) {
      await document.fonts.ready;
    }

    const dieCutSvg = onGetDieCutSvg?.();
    const trueScale = getTrueScaleLayout(dieCutSvg, pdfWidth);
    const artworkDataUrl = onGetExportDataUrl?.(
      false,
      trueScale ? trueScale.multiplier : dpiInfo.multiplier
    );
    if (!artworkDataUrl) {
      setErrorMsg("Could not prepare the artwork image. Please try again.");
      return false;
    }

    const pageW = trueScale ? trueScale.pageW : pdfWidth;
    const pageH = trueScale ? trueScale.pageH : pdfHeight;
    const orientation = pageW >= pageH ? "landscape" : "portrait";
    const pdf = new jsPDF({
      orientation,
      unit: "mm",
      format: [pageW, pageH],
      compress: true,
    });

    pdf.setProperties({
      title: projectName || "PackForge AI Design",
      subject: "Draft file. A print shop must check it before printing.",
      creator: "PackForge AI",
    });

    const { drawW, drawH, offsetX, offsetY } = trueScale || getPdfPlacement();
    pdf.addImage(artworkDataUrl, "PNG", offsetX, offsetY, drawW, drawH);

    if (includeDieCut) {
      if (dieCutSvg) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(dieCutSvg, "image/svg+xml");
        const svgEl = doc.documentElement;
        await svg2pdf(svgEl, pdf, {
          x: offsetX,
          y: offsetY,
          width: drawW,
          height: drawH,
        });
      }
    }

    pdf.save(`${getSafeName()}.pdf`);
    return true;
  };

  const handleExperimentalVectorPdf = async () => {
    const svgText = onGetExportSvg?.(includeDieCut, true);
    if (!svgText) {
      setErrorMsg("Could not prepare the vector PDF. Please try again.");
      return false;
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, "image/svg+xml");
    const svgEl = doc.documentElement;

    const trueScale = getTrueScaleLayout(onGetDieCutSvg?.(), pdfWidth);
    const pageW = trueScale ? trueScale.pageW : pdfWidth;
    const pageH = trueScale ? trueScale.pageH : pdfHeight;
    const orientation = pageW >= pageH ? "landscape" : "portrait";
    const pdf = new jsPDF({
      orientation,
      unit: "mm",
      format: [pageW, pageH],
      compress: true,
    });

    pdf.setProperties({
      title: projectName || "PackForge AI Design",
      subject: "Draft file. A print shop must check it before printing.",
      creator: "PackForge AI",
    });

    const { drawW, drawH, offsetX, offsetY } = trueScale || getPdfPlacement();
    await svg2pdf(svgEl, pdf, {
      x: offsetX,
      y: offsetY,
      width: drawW,
      height: drawH,
    });

    pdf.save(`${getSafeName()}-vector-exp.pdf`);
    return true;
  };

  const handleDownload = async (useExperimentalVector = false) => {
    setErrorMsg(null);
    setExporting(true);

    try {
      const safeName = getSafeName();

      if (format === "png") {
        if (typeof document !== "undefined" && document.fonts) {
          await document.fonts.ready;
        }
        const dataUrl = onGetExportDataUrl?.(includeDieCut, 3);
        if (!dataUrl) {
          setErrorMsg("Could not prepare the PNG image. Please try again.");
          return;
        }
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = `${safeName}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else if (format === "svg") {
        const svgText = onGetExportSvg?.(includeDieCut, false);
        if (!svgText) {
          setErrorMsg("Could not prepare the SVG file. Please try again.");
          return;
        }
        const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${safeName}.svg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else if (useExperimentalVector) {
        const ok = await handleExperimentalVectorPdf();
        if (!ok) return;
      } else {
        const ok = await handleHybridPdf();
        if (!ok) return;
      }

      onClose();
    } catch (err) {
      console.error("[ExportModal] Export error:", err);
      setErrorMsg("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="export-modal-title" className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-bg rounded-[12px] max-w-md w-full shadow-xl border border-primary/15 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-primary/10 flex items-center justify-between">
          <h2 id="export-modal-title" className="text-lg font-bold text-primary">Export Design</h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-[12px] bg-panel text-sm font-semibold text-ink hover:bg-primary hover:text-white transition cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Format choice */}
          <div>
            <div className="text-xs font-semibold text-primary mb-2">
              File format
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setFormat("pdf")}
                className={`py-2.5 px-2 rounded-[12px] text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                  format === "pdf"
                    ? "bg-primary text-white border-primary"
                    : "bg-white text-ink border-primary/15 hover:border-primary"
                }`}
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => setFormat("svg")}
                className={`py-2.5 px-2 rounded-[12px] text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                  format === "svg"
                    ? "bg-primary text-white border-primary"
                    : "bg-white text-ink border-primary/15 hover:border-primary"
                }`}
              >
                SVG (Vector)
              </button>
              <button
                type="button"
                onClick={() => setFormat("png")}
                className={`py-2.5 px-2 rounded-[12px] text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                  format === "png"
                    ? "bg-primary text-white border-primary"
                    : "bg-white text-ink border-primary/15 hover:border-primary"
                }`}
              >
                PNG (3x HD)
              </button>
            </div>
          </div>

          <div className="text-[11px] text-primary bg-primary/10 rounded-[12px] px-3 py-2">
            {format === "png"
              ? "Exports a crisp 2400 × 1800 px high-resolution PNG image."
              : format === "svg"
              ? "Editable SVG export. Note: Google Fonts (Poppins, Inter, Playfair, etc.) must be installed on your computer to open it with the exact same look."
              : `Hybrid PDF: ${dpiInfo.realDpi} DPI artwork${
                  dpiInfo.capped ? " (capped at 8000px)" : ""
                } + sharp vector die-cut lines on top.`}
          </div>

          {/* Include die-cut lines switch */}
          <label className="flex items-center justify-between bg-white rounded-[12px] p-3 border border-primary/15 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-ink">
                Include die-cut lines
              </div>
              <div className="text-xs text-ink/65">
                Keep cut and fold lines on the exported file
              </div>
            </div>
            <input
              type="checkbox"
              checked={includeDieCut}
              onChange={(e) => setIncludeDieCut(e.target.checked)}
              className="w-5 h-5 accent-primary cursor-pointer"
            />
          </label>

          {format === "pdf" && (
            <div className="text-xs text-ink/75 bg-panel rounded-[12px] px-3 py-2 border border-primary/10">
              Box flat size: <strong>{pdfWidth} x {pdfHeight} mm</strong>, printed at real size
              with a {PRINT_MARGIN_MM} mm white border.
            </div>
          )}

          {/* Required print shop note */}
          <div className="text-xs text-ink/80 bg-accent/15 border border-accent/30 rounded-[12px] px-3 py-2.5">
            Draft file. A print shop must check it before printing.
          </div>

          {/* Print-readiness preflight check */}
          <div className="bg-white rounded-[12px] p-3 border border-primary/15 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-primary">
                Print readiness
              </div>
              <button
                type="button"
                onClick={runCheck}
                className="px-2.5 py-1 rounded-[10px] bg-panel text-primary text-[11px] font-semibold hover:bg-primary hover:text-white transition cursor-pointer"
              >
                Check print readiness
              </button>
            </div>

            {preflight && (
              <>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded-full bg-error/10 text-error">
                    Errors: {preflight.counts.errors}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-accent/20 text-ink">
                    Warnings: {preflight.counts.warnings}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-success/15 text-success">
                    OK: {preflight.counts.ok}
                  </span>
                </div>

                {preflight.counts.errors > 0 && (
                  <div className="text-[11px] text-error font-medium">
                    Warning: this design has {preflight.counts.errors} print error(s). You can still export, or click an item below to fix it.
                  </div>
                )}

                <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                  {preflight.issues.map((item, idx) => {
                    const badgeCls =
                      item.severity === "error"
                        ? "bg-error text-white"
                        : item.severity === "warning"
                        ? "bg-accent text-white"
                        : "bg-success text-white";
                    const label =
                      item.severity === "error"
                        ? "Error"
                        : item.severity === "warning"
                        ? "Warning"
                        : "OK";
                    return (
                      <button
                        key={`${item.category}-${idx}`}
                        type="button"
                        disabled={!item.layerId}
                        onClick={() => item.layerId && onSelectIssueLayer?.(item.layerId)}
                        className={`w-full text-left flex items-start gap-2 p-1.5 rounded-lg text-[11px] border border-primary/10 ${
                          item.layerId
                            ? "hover:bg-panel cursor-pointer"
                            : "cursor-default bg-bg/60"
                        }`}
                      >
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${badgeCls}`}
                        >
                          {label}
                        </span>
                        <span className="text-ink/85 leading-snug">
                          {item.message}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="text-[10px] text-ink/65 space-y-0.5 pt-1 border-t border-primary/10">
                  <div>{preflight.bleedNote || "Bleed is not included in this draft."}</div>
                  <div>This is a draft check. A print shop must verify the file.</div>
                </div>
              </>
            )}
          </div>

          {errorMsg && (
            <div className="text-xs text-error bg-error/10 border border-error/30 rounded-[12px] px-3 py-2">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={exporting}
            onClick={() => handleDownload(false)}
            className="w-full py-3 rounded-[12px] bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {exporting && (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            )}
            {exporting
              ? "Preparing file..."
              : `Download ${format.toUpperCase()}`}
          </button>

          {format === "pdf" && (
            <div className="pt-1 space-y-1">
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleDownload(true)}
                className="w-full py-2 rounded-[12px] bg-white border border-primary/20 text-primary text-xs font-semibold hover:bg-panel transition cursor-pointer disabled:opacity-60"
              >
                Full vector PDF (experimental)
              </button>
              <p className="text-[10px] text-ink/60 text-center">
                Experimental: custom fonts, glows, and text gradients may flatten in full vector PDF.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
