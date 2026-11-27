"use client";

import { useState } from "react";
import { jsPDF } from "jspdf";

// Export modal: download PNG or PDF (with or without die-cut lines)
export default function ExportModal({
  isOpen,
  onClose,
  onGetExportDataUrl,
  flatDimensions,
  projectName,
}) {
  const [format, setFormat] = useState("pdf");
  const [includeDieCut, setIncludeDieCut] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  if (!isOpen) return null;

  // Use custom flat dimensions in mm, or a sensible default (280 x 210 mm)
  const pdfWidth = flatDimensions?.width || 280;
  const pdfHeight = flatDimensions?.height || 210;

  const handleDownload = async () => {
    setErrorMsg(null);
    setExporting(true);

    try {
      const dataUrl = onGetExportDataUrl?.(includeDieCut);
      if (!dataUrl) {
        setErrorMsg("Could not prepare the export image. Please try again.");
        return;
      }

      const safeName = (projectName || "packforge-design")
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-");

      if (format === "png") {
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = `${safeName}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const orientation = pdfWidth >= pdfHeight ? "landscape" : "portrait";
        const pdf = new jsPDF({
          orientation,
          unit: "mm",
          format: [pdfWidth, pdfHeight],
        });

        // Fit the 4:3 canvas proportionally inside the PDF page so nothing stretches
        const canvasAspect = 800 / 600;
        let drawW = pdfWidth;
        let drawH = pdfWidth / canvasAspect;
        if (drawH > pdfHeight) {
          drawH = pdfHeight;
          drawW = pdfHeight * canvasAspect;
        }
        const offsetX = (pdfWidth - drawW) / 2;
        const offsetY = (pdfHeight - drawH) / 2;

        pdf.addImage(dataUrl, "PNG", offsetX, offsetY, drawW, drawH);
        pdf.save(`${safeName}.pdf`);
      }

      onClose();
    } catch {
      setErrorMsg("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-bg rounded-[12px] max-w-md w-full shadow-xl border border-primary/15 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-primary/10 flex items-center justify-between">
          <h2 className="text-lg font-bold text-primary">Export Design</h2>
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
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormat("pdf")}
                className={`py-2.5 rounded-[12px] text-sm font-semibold border transition cursor-pointer ${
                  format === "pdf"
                    ? "bg-primary text-white border-primary"
                    : "bg-white text-ink border-primary/15 hover:border-primary"
                }`}
              >
                PDF (Print)
              </button>
              <button
                type="button"
                onClick={() => setFormat("png")}
                className={`py-2.5 rounded-[12px] text-sm font-semibold border transition cursor-pointer ${
                  format === "png"
                    ? "bg-primary text-white border-primary"
                    : "bg-white text-ink border-primary/15 hover:border-primary"
                }`}
              >
                PNG (Image)
              </button>
            </div>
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
              PDF page size: <strong>{pdfWidth} x {pdfHeight} mm</strong>
            </div>
          )}

          {/* Required print shop note */}
          <div className="text-xs text-ink/80 bg-accent/15 border border-accent/30 rounded-[12px] px-3 py-2.5">
            This is a draft file. A print shop must check it before printing.
          </div>

          {errorMsg && (
            <div className="text-xs text-error bg-error/10 border border-error/30 rounded-[12px] px-3 py-2">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={exporting}
            onClick={handleDownload}
            className="w-full py-3 rounded-[12px] bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {exporting && (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            )}
            {exporting
              ? "Preparing file..."
              : `Download ${format.toUpperCase()}`}
          </button>
        </div>
      </div>
    </div>
  );
}
