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

// Measure and choose the cleanest font size (and orientation) that fits inside (w, h) px.
function fitLabel(ctx, text, w, h, { main, onArt }) {
  const tracking = 0.12;
  ctx.font = `700 100px "Plus Jakarta Sans", Arial, sans-serif`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${100 * tracking}px`;
  const refW = Math.max(1, ctx.measureText(text).width);

  const measureDir = (along, across) => {
    if (along <= 1 || across <= 1) return 0;
    // Allow thin strips to fill more of their height so labels stay readable in 3D,
    // while keeping medium/large panels tasteful.
    const acrossRatio = onArt ? 0.34 : across < 60 ? 0.48 : across < 120 ? 0.36 : 0.24;
    const alongRatio = onArt ? 0.72 : main ? 0.82 : 0.78;
    const byAlong = (along * alongRatio * 100) / refW;
    const byAcross = across * acrossRatio;
    return Math.min(byAlong, byAcross);
  };

  const horiz = measureDir(w, h);
  const vert = measureDir(h, w);
  // Keep main/short labels horizontal on normal upright packs; rotate narrow panels
  // (or longer side labels when vertical gives a noticeably bigger fit).
  const allowVert = w < h * 0.45 || (!main && text.length >= 7 && w < h * 0.85);
  const vertical = allowVert && vert > horiz * 1.12;
  const along = vertical ? h : w;
  const across = vertical ? w : h;
  const raw = vertical ? vert : horiz;
  const size = Math.max(4, Math.min(raw, across * (onArt ? 0.5 : 0.78)));
  return { size, vertical, maxW: Math.max(4, along * 0.92), tracking };
}

// ctx is the sheet canvas; k = pixels per mm. onArt = the design is under it.
export function drawFaceLabels(ctx, model, k, { onArt = false } = {}) {
  const list = regions(model);
  if (!list.length || !(k > 0)) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const r of list) {
    const rw = r.w * k;
    const rh = r.h * k;
    if (rw < 2 || rh < 2) continue;
    const cx = (r.x + r.w / 2) * k;
    const cy = (r.y + r.h / 2) * k;
    const { size, vertical, maxW, tracking } = fitLabel(ctx, r.name, rw, rh, { main: r.main, onArt });
    ctx.save();
    // Keep every label inside its own panel so it never bleeds across a fold line
    ctx.beginPath();
    ctx.rect(r.x * k, r.y * k, rw, rh);
    ctx.clip();
    ctx.translate(cx, cy);
    if (vertical) ctx.rotate(-Math.PI / 2);
    ctx.font = `700 ${size}px "Plus Jakarta Sans", Arial, sans-serif`;
    if ("letterSpacing" in ctx) ctx.letterSpacing = `${size * tracking}px`;
    const tw = Math.min(maxW, ctx.measureText(r.name).width);
    if (onArt) {
      // readable over any design: soft dark pill behind white words
      ctx.fillStyle = "rgba(20,14,40,0.62)";
      const ph = size * 1.55;
      const pw = Math.min(maxW + size * 0.4, tw + size * 1.2);
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-pw / 2, -ph / 2, pw, ph, ph / 2);
      else ctx.rect(-pw / 2, -ph / 2, pw, ph);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
    } else {
      ctx.fillStyle = r.main ? "rgba(75,50,195,0.88)" : "rgba(75,50,195,0.72)";
    }
    ctx.fillText(r.name, 0, size * 0.04, maxW);
    ctx.restore();
  }
  ctx.restore();
}
