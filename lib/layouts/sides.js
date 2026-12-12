import {
  ensureContrast,
  addCanvasRect,
  addPanelTextbox,
  addInfoText,
  addCanvasLine,
  resolveDesignFonts,
} from "./helpers";
import { getDesignTheme, addThemePattern, addClaimIcon, addMotifIcon } from "./decor";

// Current side look registered as "stripeVertical"
export async function drawStripeVertical(canvas, ctx) {
  const {
    panel: side,
    safe,
    dir,
    label,
    palette,
    fonts: pairing,
    fixedFacts,
    plan,
    clipFactory,
  } = ctx;

  if (!side || !safe || side.w < 22) return;

  const { dominantDark, accent, cream, ink } = palette;
  const sideTextColor = ensureContrast(accent, dominantDark, 4.5, cream, ink);
  const brandOrSide = (
    plan?.sideText ||
    fixedFacts?.brandName ||
    plan?.brandName ||
    ""
  ).toUpperCase();

  await addCanvasRect(canvas, clipFactory, {
    layerName: `${label} Band`,
    x: side.cx,
    y: side.cy,
    w: side.w,
    h: side.h,
    fill: dominantDark,
    opacity: 0.54,
  });

  await addCanvasRect(canvas, clipFactory, {
    layerName: `${label} Accent Stripe`,
    x: side.cx + (dir === -1 ? side.w * 0.36 : -side.w * 0.36),
    y: side.cy,
    w: 2,
    h: safe.h,
    fill: accent,
  });

  await addPanelTextbox(canvas, clipFactory, brandOrSide, {
    layerName: `${label} Text`,
    x: safe.cx,
    y: safe.cy,
    maxW: safe.h * 0.9,
    fontSize: Math.max(9, Math.round(safe.w * 0.28)),
    fontLabel: pairing.title,
    fill: sideTextColor,
    fontWeight: "bold",
    angle: dir * 90,
    charSpacing: 50,
    maxLines: 1,
  });
}

function sideBottom(obj, fallback) {
  if (!obj) return fallback;
  obj.setCoords();
  const br = obj.getBoundingRect();
  return br.top + br.height;
}

// Claims column with round icons (like the spice pack side: "No artificial colours"...)
export async function drawClaimsColumn(canvas, ctx) {
  const { panel: side, safe, palette, plan, fixedFacts } = ctx;
  if (!side || !safe) return;
  if (side.w < 34) return drawStripeVertical(canvas, ctx);
  const fonts = ctx.fonts;
  const theme = getDesignTheme(plan);
  const ink = ensureContrast(palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink);
  const accentInk = ensureContrast(palette.accent, palette.dominant, 3, palette.cream, palette.ink);
  const pad = Math.max(3, safe.w * 0.06);
  const W = safe.w - pad * 2;
  let y = safe.top + pad;

  const name = (fixedFacts?.productName || plan?.productName || theme.label).toUpperCase();
  const t = await addInfoText(canvas, ctx.clipFactory, name, {
    layerName: `${ctx.label} Title`, x: safe.cx, y, maxW: W, fontSize: Math.max(6, Math.min(11, W * 0.14)),
    fontLabel: fonts.title, fill: accentInk, fontWeight: "bold", textAlign: "center", originX: "center", maxLines: 3, lineHeight: 1.05,
  });
  y = sideBottom(t, y + 12) + 4;
  await addCanvasLine(canvas, ctx.clipFactory, {
    layerName: `${ctx.label} Divider`, x1: safe.cx - W * 0.3, y1: y, x2: safe.cx + W * 0.3, y2: y, stroke: palette.accent, strokeWidth: 0.8,
  });
  y += 6;

  const claims = (plan?.claims && plan.claims.length ? plan.claims : theme.claims || []).slice(0, 4);
  const kinds = ["check", theme.accentMotif || "leaf", "check", theme.motif || "leaf"];
  const r = Math.max(5, Math.min(11, W * 0.16));
  const storageH = safe.h * 0.2;
  const limit = safe.bottom - storageH;
  for (let i = 0; i < claims.length; i++) {
    if (y + r * 2 + 10 > limit) break;
    await addClaimIcon(canvas, ctx, { x: safe.cx, y: y + r, r, color: accentInk, kind: kinds[i % kinds.length] });
    y += r * 2 + 3;
    const c = await addInfoText(canvas, ctx.clipFactory, String(claims[i]).toUpperCase(), {
      layerName: `${ctx.label} Claim ${i + 1}`, x: safe.cx, y, maxW: W, fontSize: Math.max(4.8, Math.min(7, W * 0.085)),
      fontLabel: fonts.body, fill: ink, fontWeight: "bold", textAlign: "center", originX: "center", maxLines: 2, charSpacing: 30,
    });
    y = sideBottom(c, y + 8) + 6;
  }

  const storage = plan?.storage || theme.storage;
  if (storage) {
    const lbl = await addInfoText(canvas, ctx.clipFactory, "STORAGE:", {
      layerName: `${ctx.label} Storage Label`, x: safe.cx, y: Math.max(y, limit + 2), maxW: W, fontSize: Math.max(4.8, Math.min(6.5, W * 0.08)),
      fontLabel: fonts.body, fill: accentInk, fontWeight: "bold", textAlign: "center", originX: "center", maxLines: 1,
    });
    const yy = sideBottom(lbl, limit + 10) + 1;
    await addInfoText(canvas, ctx.clipFactory, storage, {
      layerName: `${ctx.label} Storage`, x: safe.cx, y: yy, maxW: W, fontSize: Math.max(4.5, Math.min(6, W * 0.075)),
      fontLabel: fonts.body, fill: ink, textAlign: "center", originX: "center", maxLines: 5,
    });
  }
}

// Story panel with line-art motifs (like the coffee carton sides)
export async function drawStoryPanel(canvas, ctx) {
  const { panel: side, safe, palette, plan } = ctx;
  if (!side || !safe) return;
  if (side.w < 34) return drawStripeVertical(canvas, ctx);
  const fonts = ctx.fonts;
  const theme = getDesignTheme(plan);
  const ink = ensureContrast(palette.cream, palette.dominant, 4.5, "#FFFFFF", palette.ink);
  const accentInk = ensureContrast(palette.accent, palette.dominant, 3, palette.cream, palette.ink);
  const pad = Math.max(3, safe.w * 0.06);
  const W = safe.w - pad * 2;
  const story = plan?.story || theme.story || [plan?.backHeadline, plan?.backBody];
  const iconSize = Math.min(W * 0.62, safe.h * 0.2);

  await addMotifIcon(canvas, ctx, {
    x: safe.cx, y: safe.top + pad + iconSize / 2, size: iconSize, color: accentInk,
    motifId: theme.accentMotif || theme.motif, lineArt: true, angle: -12, layerName: `${ctx.label} Illustration`,
  });
  let y = safe.top + pad + iconSize + 8;
  const h = await addInfoText(canvas, ctx.clipFactory, String(story[0] || "").toUpperCase(), {
    layerName: `${ctx.label} Heading`, x: safe.cx, y, maxW: W, fontSize: Math.max(6, Math.min(10, W * 0.12)),
    fontLabel: fonts.title, fill: ink, fontWeight: "bold", textAlign: "center", originX: "center", maxLines: 3, lineHeight: 1.1, charSpacing: 40,
  });
  y = sideBottom(h, y + 12) + 5;
  await addMotifIcon(canvas, ctx, { x: safe.cx, y: y + 3, size: 7, color: accentInk, motifId: "heart", layerName: `${ctx.label} Divider` });
  y += 11;
  await addInfoText(canvas, ctx.clipFactory, story[1] || "", {
    layerName: `${ctx.label} Story`, x: safe.cx, y, maxW: W, fontSize: Math.max(4.8, Math.min(7, W * 0.085)),
    fontLabel: fonts.body, fill: ink, textAlign: "center", originX: "center", maxLines: 8, lineHeight: 1.3,
  });
  await addMotifIcon(canvas, ctx, {
    x: safe.cx, y: safe.bottom - pad - iconSize * 0.4, size: iconSize * 0.8, color: accentInk,
    motifId: theme.motif, lineArt: true, angle: 20, layerName: `${ctx.label} Illustration 2`,
  });
}

// Every side: option fonts + product pattern behind
function withSideDesign(drawFn) {
  return async (canvas, ctx) => {
    if (!ctx?.panel) return;
    const fonts = await resolveDesignFonts(ctx);
    const next = { ...ctx, fonts };
    addThemePattern(canvas, next, ctx.panel);
    return drawFn(canvas, next);
  };
}

export const SIDE_REGISTRY = {
  stripeVertical: withSideDesign(drawStripeVertical),
  claimsColumn: withSideDesign(drawClaimsColumn),
  storyPanel: withSideDesign(drawStoryPanel),
};
