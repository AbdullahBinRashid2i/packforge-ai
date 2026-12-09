import * as fabric from "fabric";
import {
  makeId,
  ensureContrast,
  lightenHex,
  resolveFontFamily,
} from "./layouts/helpers.js";
import { makeCutoutShadow } from "./effects.js";

// Simple neutral vector icons mapped to packaging details
const ICON_PATHS = {
  wheat:
    "M 0 10 L 0 -10 M 0 -2 Q -6 -4 -5 -9 Q -1 -6 0 -2 M 0 -2 Q 6 -4 5 -9 Q 1 -6 0 -2 M 0 3 Q -6 1 -5 -4 Q -1 -1 0 3 M 0 3 Q 6 1 5 -4 Q 1 -1 0 3",
  cocoa:
    "M 0 -10 C 7 -7 8 4 0 10 C -8 4 -7 -7 0 -10 Z M 0 -8 L 0 8 M -4 -3 Q 0 0 4 -3 M -4 3 Q 0 5 4 3",
  milk:
    "M 0 -10 C 5 -2 8 2 8 6 A 8 8 0 1 1 -8 6 C -8 2 -5 -2 0 -10 Z",
  star:
    "M 0 -10 L 2.9 -3.2 L 10 -2.4 L 4.6 2.5 L 6.1 9.5 L 0 5.8 L -6.1 9.5 L -4.6 2.5 L -10 -2.4 L -2.9 -3.2 Z",
  leaf:
    "M -8 8 Q -7 -7 8 -8 Q 7 7 -8 8 Z M -7 7 Q 0 0 6 -6",
};

function starburstPathD(outerR, innerR, spikes = 14) {
  let d = "";
  const step = Math.PI / spikes;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = i * step - Math.PI / 2;
    const px = (Math.cos(a) * r).toFixed(1);
    const py = (Math.sin(a) * r).toFixed(1);
    d += i === 0 ? `M ${px} ${py} ` : `L ${px} ${py} `;
  }
  return `${d}Z`;
}

// 1. Tilted starburst / seal badge with editable vector group + shadow
export async function addStarburstBadge(
  canvas,
  clipFactory,
  {
    x,
    y,
    radius = 22,
    text = "FRESH",
    palette,
    fonts,
    angle = -10,
    isLightBg = false,
  }
) {
  const accent = palette?.accent || "#C8941A";
  const accentDark = palette?.accentDark || "#8C6209";
  const badgeFill = accent;
  const textColor = ensureContrast(
    palette?.ink || "#1B1B1B",
    badgeFill,
    4.5,
    "#FFFFFF",
    "#111111"
  );

  const burst = new fabric.Path(starburstPathD(radius, radius * 0.8, 16), {
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    fill: badgeFill,
    stroke: accentDark,
    strokeWidth: 1,
  });

  const innerRing = new fabric.Circle({
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    radius: radius * 0.68,
    fill: "transparent",
    stroke: textColor,
    strokeWidth: 0.7,
    opacity: 0.45,
  });

  const cleanLabel = String(text || "QUALITY").toUpperCase();
  const fontScale = cleanLabel.length > 7 ? 0.23 : cleanLabel.length > 5 ? 0.27 : 0.32;
  const label = new fabric.Textbox(cleanLabel, {
    left: 0,
    top: 0,
    width: radius * 1.18,
    originX: "center",
    originY: "center",
    fontFamily: resolveFontFamily(fonts?.body || "Poppins"),
    fontSize: Math.max(6.5, Math.round(radius * fontScale)),
    fontWeight: "bold",
    fill: textColor,
    textAlign: "center",
    lineHeight: 1.05,
  });

  const group = new fabric.Group([burst, innerRing, label], {
    id: makeId(),
    layerName: "Ornament: Seal Badge",
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    angle,
    shadow: makeCutoutShadow(isLightBg, "soft"),
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });

  canvas.add(group);
  return group;
}

// 2. Ribbon banner with folded swallowtail ends and shadow
export async function addRibbonBanner(
  canvas,
  clipFactory,
  {
    x,
    y,
    w = 130,
    h = 24,
    text = "",
    palette,
    fonts,
    angle = 0,
    isLightBg = false,
  }
) {
  const mainFill = palette?.accent || "#C8941A";
  const tailFill = palette?.accentDark || "#8C6209";
  const textColor = ensureContrast(
    palette?.ink || "#1B1B1B",
    mainFill,
    4.5,
    "#FFFFFF",
    "#111111"
  );

  const halfW = w / 2;
  const halfH = h / 2;
  const tailW = Math.min(16, w * 0.14);

  const leftTail = new fabric.Path(
    `M ${-halfW + 4} ${-halfH + 4} L ${-halfW - tailW} ${-halfH + 4} L ${-halfW - tailW * 0.55} ${0} L ${-halfW - tailW} ${halfH + 4} L ${-halfW + 4} ${halfH + 4} Z`,
    { left: 0, top: 0, originX: "center", originY: "center", fill: tailFill }
  );

  const rightTail = new fabric.Path(
    `M ${halfW - 4} ${-halfH + 4} L ${halfW + tailW} ${-halfH + 4} L ${halfW + tailW * 0.55} ${0} L ${halfW + tailW} ${halfH + 4} L ${halfW - 4} ${halfH + 4} Z`,
    { left: 0, top: 0, originX: "center", originY: "center", fill: tailFill }
  );

  const centerBody = new fabric.Rect({
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    width: w,
    height: h,
    rx: 2,
    ry: 2,
    fill: mainFill,
  });

  const parts = [leftTail, rightTail, centerBody];
  if (text) {
    parts.push(
      new fabric.Textbox(String(text), {
        left: 0,
        top: 0,
        width: w * 0.88,
        originX: "center",
        originY: "center",
        fontFamily: resolveFontFamily(fonts?.body || "Poppins"),
        fontSize: Math.max(9, Math.round(h * 0.48)),
        fontWeight: "bold",
        fill: textColor,
        textAlign: "center",
      })
    );
  }

  const group = new fabric.Group(parts, {
    id: makeId(),
    layerName: "Ornament: Ribbon Banner",
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    angle,
    shadow: makeCutoutShadow(isLightBg, "soft"),
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });

  canvas.add(group);
  return group;
}

// 3. Corner flourish brackets inside safe rect
export async function addCornerFlourish(
  canvas,
  clipFactory,
  { safe, palette }
) {
  if (!safe || safe.w < 40 || safe.h < 40) return null;
  const stroke = palette?.accent || "#C8941A";
  const hw = safe.w / 2 - 2;
  const hh = safe.h / 2 - 2;
  const len = Math.min(14, Math.min(safe.w, safe.h) * 0.1);

  const d = [
    `M ${-hw} ${-hh + len} L ${-hw} ${-hh} L ${-hw + len} ${-hh}`,
    `M ${hw - len} ${-hh} L ${hw} ${-hh} L ${hw} ${-hh + len}`,
    `M ${-hw} ${hh - len} L ${-hw} ${hh} L ${-hw + len} ${hh}`,
    `M ${hw - len} ${hh} L ${hw} ${hh} L ${hw} ${hh - len}`,
  ].join(" ");

  const flourish = new fabric.Path(d, {
    id: makeId(),
    layerName: "Ornament: Corner Flourish",
    isAiLayer: true,
    isOrnamentLayer: true,
    isBackgroundBand: true,
    left: safe.cx,
    top: safe.cy,
    originX: "center",
    originY: "center",
    fill: "transparent",
    stroke,
    strokeWidth: 1.4,
    opacity: 0.72,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });

  canvas.add(flourish);
  return flourish;
}

// 4. Double border frame inside safe rect
export async function addDoubleBorderFrame(
  canvas,
  clipFactory,
  { safe, palette }
) {
  if (!safe || safe.w < 44 || safe.h < 44) return null;
  const stroke = palette?.accent || "#C8941A";

  const outer = new fabric.Rect({
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    width: safe.w - 2,
    height: safe.h - 2,
    fill: "transparent",
    stroke,
    strokeWidth: 1.1,
    opacity: 0.55,
  });
  const inner = new fabric.Rect({
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    width: Math.max(20, safe.w - 10),
    height: Math.max(20, safe.h - 10),
    fill: "transparent",
    stroke: lightenHex(stroke, 0.25),
    strokeWidth: 0.7,
    opacity: 0.4,
  });

  const group = new fabric.Group([outer, inner], {
    id: makeId(),
    layerName: "Ornament: Double Frame",
    isAiLayer: true,
    isOrnamentLayer: true,
    isBackgroundBand: true,
    left: safe.cx,
    top: safe.cy,
    originX: "center",
    originY: "center",
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });

  canvas.add(group);
  return group;
}

// 5. Divider line with center diamond
export async function addDiamondDivider(
  canvas,
  clipFactory,
  { x, y, w = 100, palette }
) {
  const stroke = palette?.accent || "#C8941A";
  const hw = w / 2;
  const gap = 8;
  const leftLine = new fabric.Line([-hw, 0, -gap, 0], {
    stroke,
    strokeWidth: 1.2,
  });
  const rightLine = new fabric.Line([gap, 0, hw, 0], {
    stroke,
    strokeWidth: 1.2,
  });
  const diamond = new fabric.Rect({
    left: 0,
    top: 0,
    originX: "center",
    originY: "center",
    width: 6,
    height: 6,
    angle: 45,
    fill: stroke,
  });

  const group = new fabric.Group([leftLine, rightLine, diamond], {
    id: makeId(),
    layerName: "Ornament: Diamond Divider",
    isAiLayer: true,
    isOrnamentLayer: true,
    isBackgroundBand: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(group);
  return group;
}

// 6. Dotted divider line
export async function addDottedLine(
  canvas,
  clipFactory,
  { x, y, w = 80, palette, vertical = false }
) {
  const stroke = palette?.accent || "#C8941A";
  const coords = vertical
    ? [x, y - w / 2, x, y + w / 2]
    : [x - w / 2, y, x + w / 2, y];

  const line = new fabric.Line(coords, {
    id: makeId(),
    layerName: "Ornament: Dotted Line",
    isAiLayer: true,
    isOrnamentLayer: true,
    isBackgroundBand: true,
    stroke,
    strokeWidth: 1.6,
    strokeDashArray: [2, 5],
    strokeLineCap: "round",
    opacity: 0.78,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(line);
  return line;
}

// 7. Simple editable vector icon ("wheat" | "cocoa" | "milk" | "star" | "leaf")
export async function addSimpleIcon(
  canvas,
  clipFactory,
  iconName = "star",
  { x, y, size = 18, color = "#C8941A", angle = 0 }
) {
  const d = ICON_PATHS[iconName] || ICON_PATHS.star;
  const fillMode = iconName === "star" || iconName === "milk";
  const icon = new fabric.Path(d, {
    id: makeId(),
    layerName: `Ornament: Icon (${iconName})`,
    isAiLayer: true,
    isOrnamentLayer: true,
    left: x,
    top: y,
    originX: "center",
    originY: "center",
    fill: fillMode ? color : "transparent",
    stroke: color,
    strokeWidth: fillMode ? 0.8 : 1.5,
    strokeLineCap: "round",
    strokeLineJoin: "round",
    scaleX: size / 20,
    scaleY: size / 20,
    angle,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(icon);
  return icon;
}
