import * as fabric from "fabric";
import {
  makeId,
  ensureContrast,
  addCanvasRect,
  addCanvasLine,
  addPanelTextbox,
  addInfoText,
  resolveDesignFonts,
} from "./helpers";
import {
  getDesignTheme,
  addThemePattern,
  addBlob,
  addMotifIcon,
  addBarcode,
  addRecycleMark,
} from "./decor";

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

// Box top (lid): plain art only, no words. Text here showed upside down on
// the flat sheet and every box got the same label square.
export async function drawTopFlap(canvas, ctx) {
  const { panel: topFlap, safe, palette, plan, layoutSpec } = ctx;
  if (!topFlap || !safe || topFlap.h < 24) return;
  const seed = Number(layoutSpec?.seed) || 1;

  // Light kept small enough to fade out before the lid's edges (no visible cut line)
  addBlob(canvas, topFlap, {
    x: safe.cx,
    y: topFlap.cy,
    r: topFlap.h * 0.35,
    fill: palette.accent,
    opacity: 0.3,
    seed,
    layerName: "Top: Soft Light",
  });
  addThemePattern(canvas, ctx, topFlap, { opacity: 0.08 });
  const motif = await addMotifIcon(canvas, ctx, {
    x: safe.cx,
    y: safe.cy,
    size: Math.min(safe.h * 0.6, safe.w * 0.3),
    color: palette.accentDark || palette.dominant,
    motifId: getDesignTheme(plan).motif,
    angle: 180, // upright once the lid is closed
    lineArt: true,
    layerName: "Top: Motif",
  });
  motif.set("opacity", 0.55);
}

function infoBottom(obj, fallback) {
  if (!obj) return fallback;
  obj.setCoords();
  const br = obj.getBoundingRect();
  return br.top + br.height;
}

function brandSlug(brand) {
  return String(brand || "brand").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

// Real back panel: ingredients, nutrition table, storage, directions,
// barcode, recycling mark and maker's details (like the reference packs).
// dark = text straight on the box colour (coffee / cookie packs),
// otherwise a cream info card.
async function drawInfoPanel(canvas, ctx, dark) {
  const { panel: back, safe, palette, plan, fixedFacts, clipFactory } = ctx;
  if (!back || !safe || back.w < 60) return;
  const fonts = await resolveDesignFonts(ctx);
  const theme = getDesignTheme(plan);
  addThemePattern(canvas, ctx, back, { opacity: dark ? 0.08 : 0.06 });

  const cardFill = palette.cream;
  const bg = dark ? palette.dominant : cardFill;
  const ink = ensureContrast(dark ? palette.cream : palette.ink, bg, 4.5, "#FFFFFF", "#111111");
  const head = dark
    ? ensureContrast(palette.accent, bg, 3.5, palette.cream, "#FFFFFF")
    : ensureContrast(palette.dominant, bg, 4.5, palette.dominantDark, palette.ink);
  const rule = dark ? palette.accent : palette.dominant;

  if (!dark) {
    await addCanvasRect(canvas, clipFactory, {
      layerName: "Back Info Card",
      x: safe.cx,
      y: safe.cy,
      w: safe.w,
      h: safe.h,
      fill: cardFill,
      opacity: 0.97,
      rx: 5,
    });
  }

  const pad = Math.max(5, safe.w * 0.065);
  const L = safe.left + pad;
  const W = safe.w - pad * 2;
  const wide = safe.w > safe.h * 1.05;
  const fs = Math.max(4.6, Math.min(7, (wide ? W * 0.5 : W) * 0.05));
  const brand = fixedFacts?.brandName || plan?.brandName || theme.brands[0];
  const product = fixedFacts?.productName || plan?.productName || theme.label;
  let y = safe.top + pad;

  const b = await addPanelTextbox(canvas, clipFactory, brand, {
    layerName: "Back: Brand",
    x: safe.cx, y: y + 7, maxW: W * 0.8, fontSize: Math.max(10, W * 0.1),
    fontLabel: fonts.brand, fill: head, fontWeight: "bold", maxLines: 1,
  });
  y = infoBottom(b, y + 14) + 1;
  const p = await addInfoText(canvas, clipFactory, product.toUpperCase(), {
    layerName: "Back: Product", x: safe.cx, y, maxW: W, fontSize: fs * 1.05,
    fontLabel: fonts.body, fill: ink, fontWeight: "bold", textAlign: "center", originX: "center", charSpacing: 120, maxLines: 1,
  });
  y = infoBottom(p, y + 8) + 3;
  await addCanvasLine(canvas, clipFactory, { layerName: "Back: Rule", x1: L, y1: y, x2: L + W, y2: y, stroke: rule, strokeWidth: 0.6 });
  y += 4;

  // Bottom zone: barcode + recycling + maker
  const barW = Math.min(W * (wide ? 0.3 : 0.46), 70);
  const barH = barW * 0.52;
  const makerH = fs * 2.6;
  const zoneTop = safe.bottom - pad - barH - makerH - 4;

  const col1 = { x: L, w: wide ? W * 0.5 : W };
  const col2 = wide ? { x: L + W * 0.54, w: W * 0.46 } : col1;
  let y1 = y;
  const placed = [];

  const section = async (label, text, col, yy, maxLines = 6) => {
    if (!text || yy + fs * 3 > zoneTop) return yy;
    const l = await addInfoText(canvas, clipFactory, label, {
      layerName: `Back: ${label}`, x: col.x, y: yy, maxW: col.w, fontSize: fs, fontLabel: fonts.body, fill: head, fontWeight: "bold", maxLines: 1, charSpacing: 40,
    });
    let ny = infoBottom(l, yy + fs * 1.3) + 0.5;
    const t = await addInfoText(canvas, clipFactory, text, {
      layerName: `Back: ${label} text`, x: col.x, y: ny, maxW: col.w, fontSize: fs * 0.95, fontLabel: fonts.body, fill: ink, maxLines, lineHeight: 1.22,
    });
    ny = infoBottom(t, ny + fs * 2);
    if (ny > zoneTop) {
      canvas.remove(l);
      canvas.remove(t);
      return yy;
    }
    placed.push(l, t);
    return ny + fs * 0.7;
  };

  y1 = await section(theme.nonFood ? "KEY INGREDIENTS:" : "INGREDIENTS:", plan?.ingredients || theme.ingredients, col1, y1);

  // Nutrition / specs table
  const rows = theme.nonFood || !theme.nutrition
    ? (plan?.specs || theme.specs || plan?.tableRows || [])
    : (plan?.nutrition || theme.nutrition || plan?.tableRows || []);
  const tableTitle = theme.nonFood || !theme.nutrition ? "SPECIFICATIONS" : "NUTRITION INFORMATION";
  let y2 = wide ? y : y1;
  const rowH = fs * 1.55;
  const tableHead = fs * 3.4;
  const fitRows = Math.max(0, Math.min(rows.length, Math.floor((zoneTop - y2 - tableHead - 4) / rowH)));
  if (fitRows >= 3) {
    const tw = col2.w;
    const tH = tableHead + fitRows * rowH + 3;
    await addCanvasRect(canvas, clipFactory, {
      layerName: "Back: Table Box", x: col2.x + tw / 2, y: y2 + tH / 2, w: tw, h: tH,
      fill: dark ? "rgba(0,0,0,0.18)" : "#FFFFFF", stroke: rule, strokeWidth: 0.7, rx: 1.5,
    });
    await addInfoText(canvas, clipFactory, tableTitle, {
      layerName: "Back: Table Title", x: col2.x + tw / 2, y: y2 + fs * 0.5, maxW: tw - 4, fontSize: fs * 1.05,
      fontLabel: fonts.body, fill: head, fontWeight: "bold", textAlign: "center", originX: "center", maxLines: 1,
    });
    await addInfoText(canvas, clipFactory, theme.nonFood || !theme.nutrition ? "Product details" : "Typical values per 100 g", {
      layerName: "Back: Table Note", x: col2.x + tw / 2, y: y2 + fs * 1.8, maxW: tw - 4, fontSize: fs * 0.85,
      fontLabel: fonts.body, fill: ink, textAlign: "center", originX: "center", maxLines: 1,
    });
    let ry = y2 + tableHead;
    await addCanvasLine(canvas, clipFactory, { layerName: "Back: Table Rule", x1: col2.x + 2, y1: ry - 1, x2: col2.x + tw - 2, y2: ry - 1, stroke: rule, strokeWidth: 0.9 });
    for (let i = 0; i < fitRows; i++) {
      const [label, value] = rows[i];
      const sub = /^of which/i.test(label);
      await addInfoText(canvas, clipFactory, label, {
        layerName: `Back: Row ${i + 1}`, x: col2.x + (sub ? fs * 1.2 : 3), y: ry + rowH * 0.18, maxW: tw * 0.62, fontSize: fs * 0.9,
        fontLabel: fonts.body, fill: ink, fontWeight: sub ? "normal" : "bold", maxLines: 1,
      });
      await addInfoText(canvas, clipFactory, value, {
        layerName: `Back: Value ${i + 1}`, x: col2.x + tw - 3, y: ry + rowH * 0.18, maxW: tw * 0.36, fontSize: fs * 0.9,
        fontLabel: fonts.body, fill: ink, textAlign: "right", originX: "right", maxLines: 1,
      });
      ry += rowH;
      if (i < fitRows - 1) {
        await addCanvasLine(canvas, clipFactory, { layerName: `Back: Row Line ${i + 1}`, x1: col2.x + 2, y1: ry - 0.5, x2: col2.x + tw - 2, y2: ry - 0.5, stroke: rule, strokeWidth: 0.3 });
      }
    }
    y2 = y2 + tH + fs * 0.8;
  }
  if (!wide) y1 = y2;

  y1 = await section("STORAGE:", plan?.storage || theme.storage, col1, y1, 3);
  y1 = await section(theme.nonFood ? "HOW TO USE:" : "DIRECTIONS:", plan?.directions || theme.directions, col1, y1, 3);
  if (wide) await section("STORAGE:", null, col2, y2);

  // Barcode + recycling + maker details
  const seedNum = Number(ctx.layoutSpec?.seed) || 1;
  const digits = `50${String(100000000 + (seedNum * 7919) % 899999999).slice(0, 9)}${seedNum % 10}`.slice(0, 13).padEnd(13, "0");
  await addBarcode(canvas, ctx, { x: L, y: zoneTop + 2, w: barW, h: barH, digits });
  const rx = L + W - barH * 0.45;
  await addRecycleMark(canvas, ctx, { x: rx, y: zoneTop + 2 + barH * 0.35, size: barH * 0.55, color: ink });
  await addInfoText(canvas, clipFactory, "PLEASE RECYCLE", {
    layerName: "Back: Recycle Text", x: rx, y: zoneTop + 2 + barH * 0.72, maxW: W * 0.35, fontSize: fs * 0.75,
    fontLabel: fonts.body, fill: ink, fontWeight: "bold", textAlign: "center", originX: "center", maxLines: 1,
  });
  await addInfoText(canvas, clipFactory, `BEST BEFORE & BATCH: SEE TOP · PF${String(seedNum).padStart(6, "0")}`, {
    layerName: "Back: Best Before", x: L + barW + 4, y: zoneTop + 2 + barH * 0.08, maxW: Math.max(20, W - barW - barH * 0.9 - 8), fontSize: fs * 0.75,
    fontLabel: fonts.body, fill: ink, maxLines: 3,
  });
  await addInfoText(canvas, clipFactory, `Made by ${brand} Co., Industrial Estate · care@${brandSlug(brand)}.com`, {
    layerName: "Back: Maker", x: L, y: zoneTop + barH + 5, maxW: W, fontSize: fs * 0.8,
    fontLabel: fonts.body, fill: ink, maxLines: 2,
  });
  void placed;
}

export async function drawInfoCard(canvas, ctx) {
  return drawInfoPanel(canvas, ctx, false);
}

export async function drawInfoDark(canvas, ctx) {
  return drawInfoPanel(canvas, ctx, true);
}

export const BACK_REGISTRY = {
  centeredCard: drawCenteredCard,
  infoCard: drawInfoCard,
  infoDark: drawInfoDark,
};
