import * as fabric from "fabric";
import {
  makeId,
  ensureContrast,
  addCanvasRect,
  addCanvasLine,
  addPanelTextbox,
} from "./helpers";

// Current back look registered as "centeredCard"
export async function drawCenteredCard(canvas, ctx) {
  const {
    panel: back,
    safe: backSafe,
    palette,
    fonts: pairing,
    plan,
    clipFactory,
  } = ctx;

  if (!back || !backSafe || back.w < 65) return;

  const { dominantDark, accent, cream, ink } = palette;
  const cardW = backSafe.w;
  const cardH = backSafe.h;
  const cardTop = backSafe.top;
  const padX = Math.max(8, cardW * 0.06);
  const innerW = Math.max(40, cardW - padX * 2);
  const leftEdge = backSafe.cx - innerW / 2;
  const rightEdge = backSafe.cx + innerW / 2;

  const cardInk = ensureContrast(ink, cream, 4.5, cream, ink);
  const cardTitleColor = ensureContrast(dominantDark, cream, 4.5, cream, ink);

  await addCanvasRect(canvas, clipFactory, {
    layerName: "Back Info Card",
    x: backSafe.cx,
    y: cardTop + cardH / 2,
    w: cardW,
    h: cardH,
    fill: cream,
    opacity: 0.95,
    rx: 6,
  });

  const headlineObj = await addPanelTextbox(
    canvas,
    clipFactory,
    plan?.backHeadline || "Crafted With Care",
    {
      layerName: "Back: Headline",
      x: backSafe.cx,
      y: cardTop + 14,
      maxW: innerW,
      fontSize: Math.max(10, Math.round(back.w * 0.085)),
      fontLabel: pairing.title,
      fill: cardTitleColor,
      fontWeight: "bold",
      maxLines: 2,
    }
  );

  const headlineBottom = headlineObj
    ? headlineObj.top + (headlineObj.height || 14) / 2
    : cardTop + 22;

  const bodyStartY = headlineBottom + 8;
  const bodyObj = await addPanelTextbox(canvas, clipFactory, plan?.backBody, {
    layerName: "Back: Story",
    x: backSafe.cx,
    y: bodyStartY,
    maxW: innerW,
    fontSize: Math.max(9, Math.round(back.w * 0.054)),
    fontLabel: pairing.body,
    fill: cardInk,
    lineHeight: 1.25,
    maxLines: 3,
  });

  let measuredBodyBottom = bodyStartY + 18;
  if (bodyObj) {
    const bh = bodyObj.height || 24;
    bodyObj.set("top", bodyStartY + bh / 2);
    bodyObj.setCoords();
    measuredBodyBottom = bodyStartY + bh;
  }

  const cardBottom = cardTop + cardH;
  const badgeLabel = (plan?.badgeText || "100% NATURAL").toUpperCase();
  const badgeTextObj = await addPanelTextbox(canvas, clipFactory, badgeLabel, {
    layerName: "Back: Badge",
    x: leftEdge + innerW * 0.28,
    y: cardBottom - 18,
    maxW: innerW * 0.52,
    fontSize: Math.max(9, Math.round(back.w * 0.048)),
    fontLabel: "Poppins",
    fill: ensureContrast(ink, accent, 4.5, cream, ink),
    fontWeight: "bold",
    maxLines: 1,
  });
  const badgeW = Math.min(
    innerW * 0.56,
    Math.max(58, (badgeTextObj?.width || 56) + 16)
  );
  const badgeH = Math.max(20, (badgeTextObj?.height || 12) + 8);
  const backFootY = cardBottom - badgeH / 2 - 6;
  const badgeCenterX = leftEdge + badgeW / 2;
  if (badgeTextObj) {
    badgeTextObj.set({ left: badgeCenterX, top: backFootY });
    badgeTextObj.setCoords();
  }

  const badgePill = new fabric.Rect({
    id: makeId(),
    layerName: "Back Badge Pill",
    isAiLayer: true,
    left: badgeCenterX,
    top: backFootY,
    originX: "center",
    originY: "center",
    width: badgeW,
    height: badgeH,
    rx: 4,
    ry: 4,
    fill: accent,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(badgePill);
  if (badgeTextObj) canvas.bringObjectToFront(badgeTextObj);

  const barAreaW = Math.min(innerW * 0.34, innerW - badgeW - 8);
  if (barAreaW >= 24) {
    const barStartX = rightEdge - barAreaW;
    const barPattern = [2, 1, 3, 1, 2, 2, 1, 3, 1, 2, 1, 2];
    const barStep = barAreaW / barPattern.length;
    for (let bIdx = 0; bIdx < barPattern.length; bIdx++) {
      await addCanvasRect(canvas, clipFactory, {
        layerName: `Barcode ${bIdx + 1}`,
        x: barStartX + barStep * bIdx + barStep / 2,
        y: backFootY,
        w: Math.max(1, barPattern[bIdx] * (barStep * 0.32)),
        h: badgeH,
        fill: "#1B1B1B",
      });
    }
  }

  const rows = Array.isArray(plan?.tableRows) ? plan.tableRows.slice(0, 4) : [];
  const tableTop = measuredBodyBottom + 8;
  const maxTableBottom = backFootY - badgeH / 2 - 8;
  const headerRowH = 20;
  const tableHeaderText = ensureContrast(cream, dominantDark, 4.5, cream, ink);
  const tableRowText = ensureContrast(ink, "#FFFFFF", 4.5, cream, ink);
  const tableValColor = ensureContrast(dominantDark, "#FFFFFF", 4.5, cream, ink);

  const builtRows = [];
  let cursorY = tableTop + headerRowH;
  const availPerRow = Math.max(
    16,
    (maxTableBottom - cursorY) / Math.max(rows.length, 1)
  );
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const [label, val] = rows[rIdx];
    const lblObj = await addPanelTextbox(canvas, clipFactory, label, {
      layerName: `Table Label: ${label}`,
      x: leftEdge + 5,
      y: cursorY + availPerRow / 2,
      maxW: innerW * 0.48,
      fontSize: Math.max(9, Math.round(back.w * 0.045)),
      fontLabel: pairing.body,
      fill: tableRowText,
      originX: "left",
      textAlign: "left",
      maxLines: 2,
    });
    const valObj = await addPanelTextbox(canvas, clipFactory, val, {
      layerName: `Table Value: ${val}`,
      x: rightEdge - 5,
      y: cursorY + availPerRow / 2,
      maxW: innerW * 0.44,
      fontSize: Math.max(9, Math.round(back.w * 0.045)),
      fontLabel: "Poppins",
      fill: tableValColor,
      fontWeight: "bold",
      originX: "right",
      textAlign: "right",
      maxLines: 2,
    });
    const cellH = Math.max(
      availPerRow,
      (lblObj?.height || 12) + 6,
      (valObj?.height || 12) + 6
    );
    const rowCenterY = cursorY + cellH / 2;
    if (lblObj) lblObj.set("top", rowCenterY);
    if (valObj) valObj.set("top", rowCenterY);
    builtRows.push({ rIdx, topY: cursorY, cellH, rowCenterY, lblObj, valObj });
    cursorY += cellH;
  }

  const tableH = Math.max(headerRowH + 20, cursorY - tableTop);

  const tableFrame = new fabric.Rect({
    id: makeId(),
    layerName: "Back Table Frame",
    isAiLayer: true,
    left: backSafe.cx,
    top: tableTop + tableH / 2,
    originX: "center",
    originY: "center",
    width: innerW,
    height: tableH,
    fill: "#FFFFFF",
    stroke: dominantDark,
    strokeWidth: 1,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(tableFrame);

  const tableHeaderRect = new fabric.Rect({
    id: makeId(),
    layerName: "Back Table Header",
    isAiLayer: true,
    left: backSafe.cx,
    top: tableTop + headerRowH / 2,
    originX: "center",
    originY: "center",
    width: innerW,
    height: headerRowH,
    fill: dominantDark,
    clipPath: clipFactory ? await clipFactory() : null,
    locked: false,
  });
  canvas.add(tableHeaderRect);

  await addPanelTextbox(
    canvas,
    clipFactory,
    (plan?.tableTitle || "SPECIFICATIONS").toUpperCase(),
    {
      layerName: "Back Table Title",
      x: leftEdge + 5,
      y: tableTop + headerRowH / 2,
      maxW: innerW - 10,
      fontSize: Math.max(9, Math.round(back.w * 0.056)),
      fontLabel: "Poppins",
      fill: tableHeaderText,
      fontWeight: "bold",
      originX: "left",
      textAlign: "left",
      charSpacing: 40,
      maxLines: 1,
    }
  );

  for (const row of builtRows) {
    if (row.rIdx % 2 === 1) {
      await addCanvasRect(canvas, clipFactory, {
        layerName: `Table Row Bg ${row.rIdx + 1}`,
        x: backSafe.cx,
        y: row.rowCenterY,
        w: innerW - 2,
        h: row.cellH - 1,
        fill: "#F3F5F4",
      });
    }
    if (row.rIdx > 0) {
      await addCanvasLine(canvas, clipFactory, {
        layerName: `Table Divider ${row.rIdx}`,
        x1: leftEdge,
        y1: row.topY,
        x2: rightEdge,
        y2: row.topY,
        stroke: "#D4DDD8",
        strokeWidth: 0.75,
      });
    }
    if (row.lblObj) canvas.bringObjectToFront(row.lblObj);
    if (row.valObj) canvas.bringObjectToFront(row.valObj);
  }
}

export async function drawTopFlap(canvas, ctx) {
  const { panel: topFlap, safe: topFlapSafe, palette, fixedFacts, plan, clipFactory } = ctx;
  if (!topFlap || !topFlapSafe || topFlap.h < 24) return;

  const { dominantDark, cream, ink } = palette;
  const flapTextColor = ensureContrast(cream, dominantDark, 4.5, cream, ink);
  const flapLabel = (
    plan?.flapText ||
    fixedFacts?.brandName ||
    plan?.brandName ||
    "OPEN HERE"
  ).toUpperCase();

  await addCanvasRect(canvas, clipFactory, {
    layerName: "Top Flap Band",
    x: topFlapSafe.cx,
    y: topFlapSafe.cy,
    w: topFlapSafe.w,
    h: topFlapSafe.h,
    fill: dominantDark,
    rx: 4,
  });

  await addPanelTextbox(canvas, clipFactory, flapLabel, {
    layerName: "Top Flap Text",
    x: topFlapSafe.cx,
    y: topFlapSafe.cy,
    maxW: topFlapSafe.w * 0.9,
    fontSize: Math.max(9, Math.round(topFlapSafe.h * 0.3)),
    fontLabel: "Poppins",
    fill: flapTextColor,
    fontWeight: "bold",
    angle: 180,
    charSpacing: 60,
    maxLines: 1,
  });
}

export const BACK_REGISTRY = {
  centeredCard: drawCenteredCard,
};
