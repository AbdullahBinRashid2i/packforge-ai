// Face names (FRONT, BACK, LEFT SIDE, RIGHT SIDE, TOP, BOTTOM) painted on the
// die-cut sheet, so on a plain pack (or with "Face names" switched on) the
// user always sees which side is which in 3D and while changing the size.
// Works for every pack: folding boxes (model.faces) and cans, bottles, jars,
// pouches and wrappers (model.panels).

const BOX_FACE_NAMES = {
  front: "FRONT",
  back: "BACK",
  leftSide: "LEFT SIDE",
  rightSide: "RIGHT SIDE",
  topOuter: "TOP",
  topLid: "TOP",
  botOuter: "BOTTOM",
  bottomLid: "BOTTOM",
  botFront: "BOTTOM",
  hanger: "HANG TAB",
};

const PANEL_NAMES = {
  front: "FRONT",
  back: "BACK",
  leftSide: "LEFT SIDE",
  rightSide: "RIGHT SIDE",
  topFlap: "TOP",
  bottomFlap: "BOTTOM",
};

function regions(model) {
  const out = [];
  if (Array.isArray(model.faces) && model.faces.length) {
    for (const f of model.faces) {
      const name = BOX_FACE_NAMES[f.id];
      if (name) out.push({ name, x: f.x, y: f.y, w: f.w, h: f.h, main: f.id === "front" });
    }
    // A lid hinged on the back shows upside down when folded: say TOP anyway
    if (!out.some((r) => r.name === "TOP") && model.panels?.topFlap) {
      const p = model.panels.topFlap;
      out.push({ name: "TOP", x: p.x, y: p.y, w: p.width, h: p.height });
    }
    return out;
  }
  const kindNames = model.kind === "pouch" && model.panels?.bottomFlap ? { bottomFlap: "BOTTOM (gusset)" } : {};
  for (const [key, p] of Object.entries(model.panels || {})) {
    if (!p || typeof p !== "object" || !p.width) continue;
    const name = kindNames[key] || PANEL_NAMES[key];
    if (name) out.push({ name, x: p.x, y: p.y, w: p.width, h: p.height, main: key === "front" });
  }
  return out;
}

// ctx is the sheet canvas; k = pixels per mm. onArt = the design is under it.
export function drawFaceLabels(ctx, model, k, { onArt = false } = {}) {
  const list = regions(model);
  if (!list.length) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const r of list) {
    const cx = (r.x + r.w / 2) * k;
    const cy = (r.y + r.h / 2) * k;
    const vertical = r.w < r.h * 0.42;
    const along = (vertical ? r.h : r.w) * k;
    const across = (vertical ? r.w : r.h) * k;
    let size = Math.min(across * 0.2, (along * 0.62) / Math.max(4, r.name.length * 0.68));
    size = Math.max(8, size * (r.main ? 1.15 : 1));
    ctx.save();
    ctx.translate(cx, cy);
    if (vertical) ctx.rotate(-Math.PI / 2);
    ctx.font = `700 ${size}px "Plus Jakarta Sans", Arial, sans-serif`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${size * 0.12}px`;
    const tw = ctx.measureText(r.name).width;
    if (onArt) {
      // readable over any design: soft dark pill behind white words
      ctx.fillStyle = "rgba(20,14,40,0.55)";
      const ph = size * 1.6;
      const pw = tw + size * 1.4;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
      else ctx.rect(-pw / 2, -ph / 2, pw, ph);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
    } else {
      ctx.fillStyle = r.main ? "rgba(75,50,195,0.75)" : "rgba(75,50,195,0.5)";
    }
    ctx.fillText(r.name, 0, size * 0.04);
    ctx.restore();
  }
  ctx.restore();
}
