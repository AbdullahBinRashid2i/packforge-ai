import { ensureContrast, addCanvasRect, addPanelTextbox } from "./helpers";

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

export const SIDE_REGISTRY = {
  stripeVertical: drawStripeVertical,
};
