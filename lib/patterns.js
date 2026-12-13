import * as fabric from "fabric";
import { makeId, getLuminance } from "./layouts/helpers.js";
import { MOTIFS, transformPathD } from "./motifs.js";

// Style-matched default patterns (Step V2 specification)
export const STYLE_PATTERNS = {
  Premium: ["lattice", "scallops", "stars"],
  Festive: ["stars", "sparkles", "sunburst"],
  Modern: ["stripes", "dots", "hex"],
  Minimal: ["thinLines", "dots"],
  Kids: ["dots", "waves", "stars"],
  Vintage: ["scallops", "lattice", "sunburst"],
  Organic: ["waves", "thinLines", "dots"],
  Pop: ["stripes", "sunburst", "hex"],
  Fresh: ["waves", "dots", "sparkles"],
};

export const PATTERN_IDS = [
  "lattice",
  "dots",
  "stripes",
  "chevron",
  "scallops",
  "stars",
  "sparkles",
  "leaves",
  "waves",
  "sunburst",
  "hex",
  "thinLines",
  // Theme patterns (learned from the reference packs)
  "arabesque",
  "beans",
  "botanical",
  "confetti",
  "halftone",
];

// Build an SVG path segment string for a polygon star centered at (cx, cy)
function starPathAt(cx, cy, outerR, innerR, points = 5) {
  const step = Math.PI / points;
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = i * step - Math.PI / 2;
    const px = (cx + Math.cos(a) * r).toFixed(1);
    const py = (cy + Math.sin(a) * r).toFixed(1);
    d += i === 0 ? `M ${px} ${py} ` : `L ${px} ${py} `;
  }
  return `${d}Z `;
}

// Build an SVG circle path centered at (cx, cy) with radius r
function circlePathAt(cx, cy, r) {
  const rad = r.toFixed(1);
  const x0 = (cx - r).toFixed(1);
  const y0 = cy.toFixed(1);
  return `M ${x0} ${y0} a ${rad} ${rad} 0 1 0 ${(r * 2).toFixed(1)} 0 a ${rad} ${rad} 0 1 0 ${(-r * 2).toFixed(1)} 0 `;
}

// Compute a bounded grid around (0, 0) so shapes stay lightweight (< 250 sub-shapes)
function getGridMetrics(rect, targetCell = 26) {
  const span = Math.hypot(rect.w || 200, rect.h || 200) * 1.1;
  const maxCols = 11;
  const cell = Math.max(targetCell, span / maxCols);
  const halfSteps = Math.min(5, Math.ceil(span / (2 * cell)));
  return { span, cell, halfSteps };
}

function generatePatternPaths(patternId, rect, rng) {
  const minDim = Math.min(rect.w || 180, rect.h || 180);
  const baseCell = Math.max(18, Math.min(34, Math.round(minDim * 0.145)));
  const { span, cell, halfSteps } = getGridMetrics(rect, baseCell);

  let baseD = "";
  let accentD = "";
  let fillMode = false;

  switch (patternId) {
    case "lattice": {
      fillMode = false;
      const half = cell * 0.5;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        for (let c = -halfSteps; c <= halfSteps; c++) {
          const x = c * cell;
          const y = r * cell;
          baseD += `M ${x.toFixed(1)} ${(y - half).toFixed(1)} L ${(x + half).toFixed(1)} ${y.toFixed(1)} L ${x.toFixed(1)} ${(y + half).toFixed(1)} L ${(x - half).toFixed(1)} ${y.toFixed(1)} Z `;
          if ((r + c) % 2 === 0) {
            accentD += circlePathAt(x, y, Math.max(1.8, cell * 0.1));
          }
        }
      }
      break;
    }

    case "dots": {
      fillMode = true;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const offsetX = r % 2 === 0 ? 0 : cell * 0.5;
        for (let c = -halfSteps; c <= halfSteps; c++) {
          const x = c * cell + offsetX;
          const y = r * cell * 0.9;
          const jitter = 0.65 + rng() * 0.7;
          const rad = Math.max(2, cell * 0.16 * jitter);
          baseD += circlePathAt(x, y, rad);
          if ((r + c) % 2 === 0) {
            accentD += circlePathAt(
              x + cell * 0.42,
              y + cell * 0.35,
              Math.max(1.4, rad * 0.45)
            );
          }
        }
      }
      break;
    }

    case "stripes": {
      fillMode = false;
      const halfSpan = span * 0.55;
      const step = Math.max(14, cell * 0.75);
      const count = Math.min(18, Math.ceil(span / step));
      for (let i = -count; i <= count; i++) {
        const x = i * step;
        baseD += `M ${x.toFixed(1)} ${(-halfSpan).toFixed(1)} L ${x.toFixed(1)} ${halfSpan.toFixed(1)} `;
        if (i % 2 === 0) {
          const ax = x + step * 0.38;
          accentD += `M ${ax.toFixed(1)} ${(-halfSpan).toFixed(1)} L ${ax.toFixed(1)} ${halfSpan.toFixed(1)} `;
        }
      }
      break;
    }

    case "chevron": {
      fillMode = false;
      const amp = cell * 0.36;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const y0 = r * cell * 0.82;
        let rowPath = "";
        for (let c = -halfSteps - 1; c <= halfSteps + 1; c++) {
          const x = c * cell;
          const y = y0 + (Math.abs(c) % 2 === 0 ? -amp : amp);
          rowPath +=
            c === -halfSteps - 1
              ? `M ${x.toFixed(1)} ${y.toFixed(1)} `
              : `L ${x.toFixed(1)} ${y.toFixed(1)} `;
          if (r % 2 === 0 && Math.abs(c) % 2 === 0) {
            accentD += circlePathAt(x, y + amp * 0.8, 1.8);
          }
        }
        baseD += rowPath;
      }
      break;
    }

    case "scallops": {
      fillMode = false;
      const rad = cell * 0.52;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const offsetX = r % 2 === 0 ? 0 : rad;
        const y = r * (rad * 0.85);
        for (let c = -halfSteps; c <= halfSteps; c++) {
          const x = c * (rad * 2) + offsetX;
          baseD += `M ${(x - rad).toFixed(1)} ${y.toFixed(1)} A ${rad.toFixed(1)} ${rad.toFixed(1)} 0 0 1 ${(x + rad).toFixed(1)} ${y.toFixed(1)} `;
          if ((r + c) % 2 === 0) {
            const innerR = rad * 0.62;
            accentD += `M ${(x - innerR).toFixed(1)} ${(y + 2).toFixed(1)} A ${innerR.toFixed(1)} ${innerR.toFixed(1)} 0 0 1 ${(x + innerR).toFixed(1)} ${(y + 2).toFixed(1)} `;
          }
        }
      }
      break;
    }

    case "stars": {
      fillMode = true;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const offsetX = r % 2 === 0 ? 0 : cell * 0.5;
        for (let c = -halfSteps; c <= halfSteps; c++) {
          const x = c * cell * 1.15 + offsetX;
          const y = r * cell * 1.05;
          const rad = Math.max(4, cell * 0.24 * (0.8 + rng() * 0.35));
          baseD += starPathAt(x, y, rad, rad * 0.44, 5);
          if ((r + c) % 2 === 0) {
            accentD += starPathAt(
              x + cell * 0.52,
              y + cell * 0.42,
              rad * 0.65,
              rad * 0.22,
              4
            );
          }
        }
      }
      break;
    }

    case "sparkles": {
      fillMode = true;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const offsetX = r % 2 === 0 ? 0 : cell * 0.48;
        for (let c = -halfSteps; c <= halfSteps; c++) {
          const x = c * cell * 1.1 + offsetX;
          const y = r * cell;
          const rad = Math.max(4, cell * 0.26 * (0.75 + rng() * 0.4));
          baseD += starPathAt(x, y, rad, rad * 0.26, 4);
          if ((r + c) % 2 === 1) {
            accentD += circlePathAt(x + cell * 0.4, y - cell * 0.35, 1.9);
          }
        }
      }
      break;
    }

    case "leaves": {
      fillMode = true;
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const offsetX = r % 2 === 0 ? 0 : cell * 0.5;
        for (let c = -halfSteps; c <= halfSteps; c++) {
          const x = c * cell * 1.1 + offsetX;
          const y = r * cell;
          const len = cell * 0.36;
          const wid = cell * 0.2;
          baseD += `M ${x.toFixed(1)} ${(y - len).toFixed(1)} Q ${(x + wid).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${(y + len).toFixed(1)} Q ${(x - wid).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${(y - len).toFixed(1)} Z `;
          if ((r + c) % 2 === 0) {
            accentD += circlePathAt(x + cell * 0.44, y + cell * 0.2, 2.0);
          }
        }
      }
      break;
    }

    case "waves": {
      fillMode = false;
      const halfSpan = span * 0.55;
      const amp = cell * 0.26;
      const waveLen = cell * 1.25;
      const segs = Math.min(12, Math.ceil(span / waveLen));
      for (let r = -halfSteps; r <= halfSteps; r++) {
        const y = r * cell * 0.85;
        let d = `M ${(-halfSpan).toFixed(1)} ${y.toFixed(1)} `;
        for (let s = -Math.ceil(segs / 2); s <= Math.ceil(segs / 2); s++) {
          const x0 = s * waveLen;
          d += `Q ${(x0 + waveLen * 0.25).toFixed(1)} ${(y - amp).toFixed(1)} ${(x0 + waveLen * 0.5).toFixed(1)} ${y.toFixed(1)} `;
          d += `Q ${(x0 + waveLen * 0.75).toFixed(1)} ${(y + amp).toFixed(1)} ${(x0 + waveLen).toFixed(1)} ${y.toFixed(1)} `;
        }
        baseD += d;
        if (r % 2 === 0) {
          accentD += `M ${(-halfSpan).toFixed(1)} ${(y + cell * 0.42).toFixed(1)} L ${halfSpan.toFixed(1)} ${(y + cell * 0.42).toFixed(1)} `;
        }
      }
      break;
    }

    case "sunburst": {
      fillMode = true;
      const rayCount = 16;
      const maxR = span * 0.65;
      const rayHalfAngle = (Math.PI / rayCount) * 0.38;
      for (let i = 0; i < rayCount; i++) {
        const a = (i * 2 * Math.PI) / rayCount;
        const x1 = Math.cos(a - rayHalfAngle) * maxR;
        const y1 = Math.sin(a - rayHalfAngle) * maxR;
        const x2 = Math.cos(a + rayHalfAngle) * maxR;
        const y2 = Math.sin(a + rayHalfAngle) * maxR;
        const target = `M 0 0 L ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} Z `;
        if (i % 2 === 0) {
          baseD += target;
        } else {
          accentD += target;
        }
      }
      break;
    }

    case "hex": {
      fillMode = false;
      const r = cell * 0.48;
      const dx = r * 1.732;
      const dy = r * 1.5;
      const hexSteps = Math.min(4, halfSteps);
      for (let row = -hexSteps; row <= hexSteps; row++) {
        const offsetX = Math.abs(row) % 2 === 1 ? dx * 0.5 : 0;
        for (let col = -hexSteps; col <= hexSteps; col++) {
          const cx = col * dx + offsetX;
          const cy = row * dy;
          let h = "";
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI / 3) * k - Math.PI / 6;
            const px = (cx + Math.cos(ang) * r).toFixed(1);
            const py = (cy + Math.sin(ang) * r).toFixed(1);
            h += k === 0 ? `M ${px} ${py} ` : `L ${px} ${py} `;
          }
          baseD += `${h}Z `;
          if ((row + col) % 2 === 0) {
            accentD += circlePathAt(cx, cy, Math.max(1.6, r * 0.18));
          }
        }
      }
      break;
    }

    // Islamic 8-point star tiling (dates, Arabic sweets)
    case "arabesque": {
      fillMode = false;
      const step = cell * 1.5;
      const hs = Math.min(4, Math.ceil(span / (2 * step)));
      for (let r = -hs; r <= hs; r++) {
        for (let c = -hs; c <= hs; c++) {
          const x = c * step;
          const y = r * step;
          baseD += transformPathD(MOTIFS.star8.d, x, y, step / 104, 0);
          accentD += circlePathAt(x + step / 2, y + step / 2, Math.max(1.6, step * 0.05));
        }
      }
      break;
    }

    // Scattered coffee beans (coffee, chocolate)
    case "beans": {
      fillMode = true;
      const step = cell * 1.25;
      const hs = Math.min(5, Math.ceil(span / (2 * step)));
      for (let r = -hs; r <= hs; r++) {
        for (let c = -hs; c <= hs; c++) {
          const x = c * step + (r % 2 ? step / 2 : 0) + (rng() - 0.5) * step * 0.3;
          const y = r * step + (rng() - 0.5) * step * 0.3;
          const motif = (r + c) % 3 === 0 ? accentD : baseD;
          const d = transformPathD(MOTIFS.bean.d, x, y, step * 0.0042, rng() * 360);
          if (motif === accentD) accentD += d;
          else baseD += d;
        }
      }
      break;
    }

    // Botanical sprigs (tea, spices, beauty)
    case "botanical": {
      fillMode = false;
      const step = cell * 1.7;
      const hs = Math.min(4, Math.ceil(span / (2 * step)));
      for (let r = -hs; r <= hs; r++) {
        for (let c = -hs; c <= hs; c++) {
          const x = c * step + (r % 2 ? step / 2 : 0);
          const y = r * step;
          baseD += transformPathD(MOTIFS.sprig.d, x, y, step * 0.0062, (r + c) % 2 ? 25 : -25);
        }
      }
      break;
    }

    // Kids confetti: little stars, dots and squiggles
    case "confetti": {
      fillMode = true;
      const step = cell * 0.95;
      const hs = Math.min(6, Math.ceil(span / (2 * step)));
      for (let r = -hs; r <= hs; r++) {
        for (let c = -hs; c <= hs; c++) {
          const x = c * step + (rng() - 0.5) * step * 0.7;
          const y = r * step + (rng() - 0.5) * step * 0.7;
          const pick = rng();
          if (pick < 0.33) baseD += transformPathD(MOTIFS.star.d, x, y, step * 0.0042, rng() * 90);
          else if (pick < 0.66) accentD += circlePathAt(x, y, Math.max(1.5, step * 0.1));
          else baseD += transformPathD(MOTIFS.sparkle.d, x, y, step * 0.0036, 0);
        }
      }
      break;
    }

    // Comic-style halftone dots that grow towards one corner (snacks)
    case "halftone": {
      fillMode = true;
      const step = Math.max(9, cell * 0.55);
      const hs = Math.min(14, Math.ceil(span / (2 * step)));
      for (let r = -hs; r <= hs; r++) {
        for (let c = -hs; c <= hs; c++) {
          const x = c * step + (r % 2 ? step / 2 : 0);
          const y = r * step;
          const t = (c + r + hs * 2) / (hs * 4);
          const rad = step * 0.42 * Math.max(0.08, t);
          if (rad < 0.8) continue;
          baseD += circlePathAt(x, y, rad);
        }
      }
      break;
    }

    case "thinLines":
    default: {
      fillMode = false;
      const halfSpan = span * 0.55;
      const step = Math.max(16, cell * 0.8);
      const count = Math.min(16, Math.ceil(span / step));
      for (let i = -count; i <= count; i++) {
        const pos = i * step;
        baseD += `M ${(-halfSpan).toFixed(1)} ${pos.toFixed(1)} L ${halfSpan.toFixed(1)} ${pos.toFixed(1)} `;
        if (i % 3 === 0) {
          accentD += `M ${pos.toFixed(1)} ${(-halfSpan).toFixed(1)} L ${pos.toFixed(1)} ${halfSpan.toFixed(1)} `;
        }
      }
      break;
    }
  }

  return { baseD, accentD, fillMode, span };
}

/**
 * Generate ONE panel-clipped Fabric Group named "Pattern" with rotated tone-on-tone
 * vector paths (0.06-0.18 opacity) plus a secondary accent depth layer (0.06-0.10 opacity).
 */
export function createPatternLayer(patternId, rect, palette, rng, opts = {}) {
  if (!rect || rect.w < 10 || rect.h < 10) return null;
  // "theme" / "none": the layout draws its own product-themed pattern instead
  if (!patternId || patternId === "theme" || patternId === "none") return null;
  const safeRng = typeof rng === "function" ? rng : Math.random;

  const isLightBg = getLuminance(palette?.dominant || "#1B1B1B") > 0.25;
  const toneColor = isLightBg
    ? palette?.dominantDark || palette?.ink || "#1B1B1B"
    : palette?.dominantLight || palette?.cream || "#FFFFFF";
  const accentColor = palette?.accent || (isLightBg ? "#C8941A" : "#FFF4DC");

  const { baseD, accentD, fillMode } = generatePatternPaths(
    patternId,
    rect,
    safeRng
  );

  // Opacity strictly 0.06 - 0.18 for base, 0.06 - 0.10 for accent depth layer
  const baseOpacity =
    opts.opacity !== undefined
      ? opts.opacity
      : Number((0.06 + safeRng() * 0.12).toFixed(3));
  const accentOpacity = Number((0.06 + safeRng() * 0.04).toFixed(3));
  const angle =
    opts.angle !== undefined
      ? opts.angle
      : patternId === "sunburst"
      ? Math.round(-15 + safeRng() * 30)
      : Math.round(-30 + safeRng() * 60);

  const subObjects = [];

  if (baseD) {
    const basePath = new fabric.Path(baseD, {
      left: 0,
      top: 0,
      originX: "center",
      originY: "center",
      fill: fillMode ? toneColor : "transparent",
      stroke: fillMode ? null : toneColor,
      strokeWidth: patternId === "thinLines" ? 0.9 : patternId === "arabesque" || patternId === "botanical" ? 1.1 : 1.5,
      opacity: baseOpacity,
    });
    subObjects.push(basePath);
  }

  if (accentD) {
    const accentPath = new fabric.Path(accentD, {
      left: 0,
      top: 0,
      originX: "center",
      originY: "center",
      fill: fillMode ? accentColor : "transparent",
      stroke: fillMode ? null : accentColor,
      strokeWidth: 1.1,
      opacity: accentOpacity,
    });
    subObjects.push(accentPath);
  }

  if (subObjects.length === 0) return null;

  const panelClip = new fabric.Rect({
    left: rect.cx,
    top: rect.cy,
    width: rect.w,
    height: rect.h,
    originX: "center",
    originY: "center",
    absolutePositioned: true,
  });

  return new fabric.Group(subObjects, {
    id: makeId(),
    layerName: opts.layerName || "Pattern",
    isAiLayer: true,
    isPatternLayer: true,
    left: rect.cx,
    top: rect.cy,
    originX: "center",
    originY: "center",
    angle,
    clipPath: panelClip,
    locked: false,
  });
}

// Named convenience factories matching (rect, palette, rng) signature
export const createLatticePattern = (rect, palette, rng) =>
  createPatternLayer("lattice", rect, palette, rng);
export const createDotsPattern = (rect, palette, rng) =>
  createPatternLayer("dots", rect, palette, rng);
export const createStripesPattern = (rect, palette, rng) =>
  createPatternLayer("stripes", rect, palette, rng);
export const createChevronPattern = (rect, palette, rng) =>
  createPatternLayer("chevron", rect, palette, rng);
export const createScallopsPattern = (rect, palette, rng) =>
  createPatternLayer("scallops", rect, palette, rng);
export const createStarsPattern = (rect, palette, rng) =>
  createPatternLayer("stars", rect, palette, rng);
export const createSparklesPattern = (rect, palette, rng) =>
  createPatternLayer("sparkles", rect, palette, rng);
export const createLeavesPattern = (rect, palette, rng) =>
  createPatternLayer("leaves", rect, palette, rng);
export const createWavesPattern = (rect, palette, rng) =>
  createPatternLayer("waves", rect, palette, rng);
export const createSunburstPattern = (rect, palette, rng) =>
  createPatternLayer("sunburst", rect, palette, rng);
export const createHexPattern = (rect, palette, rng) =>
  createPatternLayer("hex", rect, palette, rng);
export const createThinLinesPattern = (rect, palette, rng) =>
  createPatternLayer("thinLines", rect, palette, rng);
export const createArabesquePattern = (rect, palette, rng) =>
  createPatternLayer("arabesque", rect, palette, rng);
export const createBotanicalPattern = (rect, palette, rng) =>
  createPatternLayer("botanical", rect, palette, rng);
