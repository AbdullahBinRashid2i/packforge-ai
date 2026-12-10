// Parametric die-cut (dieline) generator.
// Draws real, foldable box templates from Length x Width x Height in mm.
// Output uses the SAME SVG format as the Dielines API template we already use
// (tuck-top-api.svg): units in pt, <g id="crease"> green fold lines and
// <g id="cut"> red cut lines, one straight line or arc per <path>.
// Because of that, lib/dieCutMask.js (mask + panel detection) works unchanged.
//
// Panel order (left to right), same as the API box:
//   [glue tab] [P1 back, L] [P2 side, W] [P3 front, L] [P4 side, W]
// The hanging box uses [glue] [side W] [front L] [side W] [back L] so the
// front panel is still found first by the panel detector.

import { BOX_TYPES } from "./boxTypes.js";

const PT_PER_MM = 72 / 25.4;
const MARGIN_PT = 50; // same white margin as the API SVG

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const r2 = (v) => Math.round(v * 1000) / 1000;

function createPen() {
  const cuts = [];
  const creases = [];
  return {
    cuts,
    creases,
    cut(x1, y1, x2, y2) {
      if (Math.hypot(x2 - x1, y2 - y1) > 0.01) cuts.push({ kind: "L", x1, y1, x2, y2 });
    },
    crease(x1, y1, x2, y2) {
      if (Math.hypot(x2 - x1, y2 - y1) > 0.01) creases.push({ kind: "L", x1, y1, x2, y2 });
    },
    // Arc around (cx, cy) from angle a0 to a1 (radians, screen coords, y down).
    arc(cx, cy, r, a0, a1) {
      const x1 = cx + r * Math.cos(a0);
      const y1 = cy + r * Math.sin(a0);
      const x2 = cx + r * Math.cos(a1);
      const y2 = cy + r * Math.sin(a1);
      const delta = a1 - a0;
      cuts.push({
        kind: "A",
        x1,
        y1,
        x2,
        y2,
        r,
        large: Math.abs(delta) > Math.PI ? 1 : 0,
        sweep: delta > 0 ? 1 : 0,
      });
    },
  };
}

// ---------- Closure parts ----------
// dir = -1 draws upward from the body edge (top), +1 draws downward (bottom).

// Tuck lid: lid panel (depth W) + rounded tuck flap, with slit locks at both
// ends of the tuck fold (the dust flap shoulders catch in these slits).
function tuckLid(pen, xa, xb, yBase, dir, d) {
  const L = xb - xa;
  const lidDepth = d.W;
  const ySlit = yBase + dir * lidDepth;
  const yFold = ySlit - dir * 1; // tuck fold sits 1 mm inside the slit line
  const slit = clamp(L * 0.09, 4, 12);
  const clearance = 0.5;
  const tk = d.tuck;
  const r = Math.min(tk, (L - 2 * clearance) / 3);

  // Lid sides
  pen.cut(xa, yBase, xa, ySlit);
  pen.cut(xb, yBase, xb, ySlit);
  // Lid fold
  pen.crease(xa, yBase, xb, yBase);
  // Slit locks
  pen.cut(xa, ySlit, xa + slit, ySlit);
  pen.cut(xa + slit, ySlit, xa + slit, yFold);
  pen.cut(xb, ySlit, xb - slit, ySlit);
  pen.cut(xb - slit, ySlit, xb - slit, yFold);
  // Tuck fold
  pen.crease(xa + slit, yFold, xb - slit, yFold);

  // Tuck flap outline with rounded corners
  const tl = xa + clearance;
  const tr = xb - clearance;
  const yTop = ySlit + dir * tk;
  const up = dir < 0;
  // left corner: from (tl, ySlit) round to (tl + r, ySlit + dir*r)
  pen.cut(tl, ySlit, tl, ySlit + dir * (tk - r));
  if (up) pen.arc(tl + r, yTop + r, r, Math.PI, 1.5 * Math.PI);
  else pen.arc(tl + r, yTop - r, r, Math.PI, 0.5 * Math.PI);
  pen.cut(tl + r, yTop, tr - r, yTop);
  if (up) pen.arc(tr - r, yTop + r, r, 1.5 * Math.PI, 2 * Math.PI);
  else pen.arc(tr - r, yTop - r, r, 0.5 * Math.PI, 0);
  pen.cut(tr, ySlit + dir * (tk - r), tr, ySlit);
}

// Dust flap with a locking shoulder on one side and a straight edge on the
// other side (the straight side sits next to the tuck lid, like the API box).
function dustFlap(pen, xa, xb, yBase, dir, straightSide, d) {
  const W = xb - xa;
  const h = d.dust;
  const yTop = yBase + dir * h;
  const shoulderUp = clamp(h * 0.22, 3, 8);
  const shoulderIn = clamp(h * 0.1, 1.5, 3.5);
  const topInset = clamp(h * 0.29, 3, W * 0.3);
  const clearance = 0.5;

  pen.crease(xa, yBase, xb, yBase);

  // Build the outline from left base to right base
  const pts = [];
  if (straightSide === "left") {
    pts.push([xa, yBase], [xa, yTop]);
  } else {
    pts.push(
      [xa, yBase],
      [xa + clearance, yBase],
      [xa + clearance, yBase + dir * shoulderUp],
      [xa + clearance + shoulderIn, yBase + dir * (shoulderUp + shoulderIn)],
      [xa + topInset, yTop]
    );
  }
  if (straightSide === "right") {
    pts.push([xb, yTop], [xb, yBase]);
  } else {
    pts.push(
      [xb - topInset, yTop],
      [xb - clearance - shoulderIn, yBase + dir * (shoulderUp + shoulderIn)],
      [xb - clearance, yBase + dir * shoulderUp],
      [xb - clearance, yBase],
      [xb, yBase]
    );
  }
  for (let i = 0; i < pts.length - 1; i++) {
    pen.cut(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  }
}

// Glued-end major flap (full depth, small corner chamfers)
function majorFlap(pen, xa, xb, yBase, dir, depth) {
  const yTop = yBase + dir * depth;
  const ch = Math.min(3, depth * 0.15);
  pen.crease(xa, yBase, xb, yBase);
  pen.cut(xa, yBase, xa, yTop - dir * ch);
  pen.cut(xa, yTop - dir * ch, xa + ch, yTop);
  pen.cut(xa + ch, yTop, xb - ch, yTop);
  pen.cut(xb - ch, yTop, xb, yTop - dir * ch);
  pen.cut(xb, yTop - dir * ch, xb, yBase);
}

// Glued-end minor flap (tapered so it clears the major flaps)
function minorFlap(pen, xa, xb, yBase, dir, depth) {
  const yTop = yBase + dir * depth;
  const inset = Math.min(depth * 0.35, (xb - xa) * 0.2);
  pen.crease(xa, yBase, xb, yBase);
  pen.cut(xa, yBase, xa + inset, yTop);
  pen.cut(xa + inset, yTop, xb - inset, yTop);
  pen.cut(xb - inset, yTop, xb, yBase);
}

// Panel edge with no flap
function plainEdge(pen, xa, xb, y) {
  pen.cut(xa, y, xb, y);
}

// Euro hang slot (cut-out), centred on (cx, cy)
function euroSlot(pen, cx, cy) {
  const half = 11; // slot ends centre
  const rs = 3; // slot end radius
  const rc = 5.5; // centre round
  const ccy = cy - 2.5;
  const dy = cy - rs - ccy; // y of slot top relative to circle centre
  const ex = Math.sqrt(rc * rc - dy * dy);
  pen.cut(cx - half, cy + rs, cx + half, cy + rs); // bottom
  pen.arc(cx + half, cy, rs, 0.5 * Math.PI, -0.5 * Math.PI); // right end
  pen.cut(cx + half, cy - rs, cx + ex, cy - rs);
  const aR = Math.atan2(dy, ex);
  const aL = Math.atan2(dy, -ex);
  pen.arc(cx, ccy, rc, aR, aL - 2 * Math.PI); // over the top
  pen.cut(cx - ex, cy - rs, cx - half, cy - rs);
  pen.arc(cx - half, cy, rs, 1.5 * Math.PI, 0.5 * Math.PI); // left end
}


// ---------- 3D fold model ----------
// Every printable piece of the die-cut as a rectangle in mm (same flat
// coordinates as the cut lines above), which piece it hangs from, which of
// its edges is the fold line ("hinge"), how far it folds (degrees) and in
// which step of the fold animation. components/Box3DViewer.js folds these,
// so the 3D box always comes from the very same numbers as the printed die-cut.
// inset = how far (mm) the piece sits inside its neighbours, so tucked flaps
// do not flicker through the outside panels.
function faceOf(id, x, y, w, h, parent, hinge, fold, stage, inset = 0) {
  return { id, x, y, w, h, parent, hinge, fold, stage, inset };
}

// Body: [glue][back][left side][front][right side]; front is the root.
function stdBodyFaces(xs, yT, yB) {
  const H = yB - yT;
  const w = (i) => xs[i + 1] - xs[i];
  return [
    faceOf("front", xs[3], yT, w(3), H, null, null, 0, 0),
    faceOf("rightSide", xs[4], yT, w(4), H, "front", "left", 90, 0),
    faceOf("leftSide", xs[2], yT, w(2), H, "front", "right", 90, 0),
    faceOf("back", xs[1], yT, w(1), H, "leftSide", "right", 90, 0),
    faceOf("glue", xs[0], yT, w(0), H, "back", "right", 90, 0, 0.5),
  ];
}

const hingeFor = (dir) => (dir < 0 ? "bottom" : "top");

function lidFaces(faces, parent, xa, xb, yBase, dir, d, tag) {
  const L = xb - xa;
  const lidH = d.W - 1;
  const tuckH = d.tuck + 1;
  const lidY = dir < 0 ? yBase - lidH : yBase;
  const tuckY = dir < 0 ? yBase - lidH - tuckH : yBase + lidH;
  faces.push(faceOf(`${tag}Lid`, xa, lidY, L, lidH, parent, hingeFor(dir), 90, 2));
  faces.push(faceOf(`${tag}Tuck`, xa, tuckY, L, tuckH, `${tag}Lid`, hingeFor(dir), 90, 3, 0.6));
}

function flapFace(faces, id, parent, xa, xb, yBase, dir, depth, stage, inset) {
  const y = dir < 0 ? yBase - depth : yBase;
  faces.push(faceOf(id, xa, y, xb - xa, depth, parent, hingeFor(dir), 90, stage, inset));
}

// ---------- Box builders ----------

function closures(d) {
  return {
    W: d.W,
    tuck: clamp(Math.round(d.W * 0.3), 10, 18),
    dust: Math.min(d.W * 0.64, d.L * 0.45),
  };
}

function bodyAndGlue(pen, xs, yT, yB, glue) {
  // vertical folds between glue tab and panels
  for (let i = 1; i < xs.length - 1; i++) pen.crease(xs[i], yT, xs[i], yB);
  // right outer edge
  pen.cut(xs[xs.length - 1], yT, xs[xs.length - 1], yB);
  // glue tab (tapered)
  const taper = Math.min(glue * 0.75, 8);
  pen.cut(xs[1], yT, xs[0], yT + taper);
  pen.cut(xs[0], yT + taper, xs[0], yB - taper);
  pen.cut(xs[0], yB - taper, xs[1], yB);
}

function buildReverseTuck(L, W, H) {
  const pen = createPen();
  const d = { L, W, H, ...closures({ L, W }) };
  const g = clamp(Math.round(W * 0.28), 10, 15);
  const top = W + d.tuck;
  const xs = [0, g, g + L, g + L + W, g + 2 * L + W, g + 2 * L + 2 * W];
  const yT = top;
  const yB = top + H;

  bodyAndGlue(pen, xs, yT, yB, g);
  // Top: lid on front (P3)
  plainEdge(pen, xs[1], xs[2], yT);
  dustFlap(pen, xs[2], xs[3], yT, -1, "right", d);
  tuckLid(pen, xs[3], xs[4], yT, -1, d);
  dustFlap(pen, xs[4], xs[5], yT, -1, "left", d);
  // Bottom: lid on back (P1) = reverse tuck
  tuckLid(pen, xs[1], xs[2], yB, 1, d);
  dustFlap(pen, xs[2], xs[3], yB, 1, "left", d);
  plainEdge(pen, xs[3], xs[4], yB);
  dustFlap(pen, xs[4], xs[5], yB, 1, "right", d);

  const faces = stdBodyFaces(xs, yT, yB);
  flapFace(faces, "topDustL", "leftSide", xs[2], xs[3], yT, -1, d.dust, 1, 0.8);
  flapFace(faces, "topDustR", "rightSide", xs[4], xs[5], yT, -1, d.dust, 1, 0.8);
  lidFaces(faces, "front", xs[3], xs[4], yT, -1, d, "top");
  flapFace(faces, "botDustL", "leftSide", xs[2], xs[3], yB, 1, d.dust, 1, 0.8);
  flapFace(faces, "botDustR", "rightSide", xs[4], xs[5], yB, 1, d.dust, 1, 0.8);
  lidFaces(faces, "back", xs[1], xs[2], yB, 1, d, "bottom");

  return {
    pen,
    width: xs[5],
    height: yB + top,
    faces,
    panels: stdPanels(xs, yT, yB, {
      topFlap: lidRect(xs[3], xs[4], yT, -1, d),
      bottomFlap: lidRect(xs[1], xs[2], yB, 1, d),
    }),
  };
}

function buildTuckTopGluedBottom(L, W, H) {
  const pen = createPen();
  const d = { L, W, H, ...closures({ L, W }) };
  const g = clamp(Math.round(W * 0.28), 10, 15);
  const top = W + d.tuck;
  const majorDepth = W - 1;
  const minorDepth = Math.min(W * 0.5, L * 0.45);
  const xs = [0, g, g + L, g + L + W, g + 2 * L + W, g + 2 * L + 2 * W];
  const yT = top;
  const yB = top + H;

  bodyAndGlue(pen, xs, yT, yB, g);
  plainEdge(pen, xs[1], xs[2], yT);
  dustFlap(pen, xs[2], xs[3], yT, -1, "right", d);
  tuckLid(pen, xs[3], xs[4], yT, -1, d);
  dustFlap(pen, xs[4], xs[5], yT, -1, "left", d);
  // Glued bottom: inner major (P1), minor, outer major (P3), minor
  majorFlap(pen, xs[1], xs[2], yB, 1, majorDepth - 2);
  minorFlap(pen, xs[2], xs[3], yB, 1, minorDepth);
  majorFlap(pen, xs[3], xs[4], yB, 1, majorDepth);
  minorFlap(pen, xs[4], xs[5], yB, 1, minorDepth);

  const faces = stdBodyFaces(xs, yT, yB);
  flapFace(faces, "topDustL", "leftSide", xs[2], xs[3], yT, -1, d.dust, 1, 0.8);
  flapFace(faces, "topDustR", "rightSide", xs[4], xs[5], yT, -1, d.dust, 1, 0.8);
  lidFaces(faces, "front", xs[3], xs[4], yT, -1, d, "top");
  flapFace(faces, "botMinorL", "leftSide", xs[2], xs[3], yB, 1, minorDepth, 1, 0.9);
  flapFace(faces, "botMinorR", "rightSide", xs[4], xs[5], yB, 1, minorDepth, 1, 0.9);
  flapFace(faces, "botInner", "back", xs[1], xs[2], yB, 1, majorDepth - 2, 2, 0.5);
  flapFace(faces, "botOuter", "front", xs[3], xs[4], yB, 1, majorDepth, 3, 0.1);

  return {
    pen,
    width: xs[5],
    height: yB + majorDepth,
    faces,
    panels: stdPanels(xs, yT, yB, {
      topFlap: lidRect(xs[3], xs[4], yT, -1, d),
      bottomFlap: { x: xs[3], y: yB, width: L, height: majorDepth },
    }),
  };
}

function buildSealEnd(L, W, H) {
  const pen = createPen();
  const g = clamp(Math.round(W * 0.28), 10, 15);
  const majorDepth = W - 1;
  const minorDepth = Math.min(W * 0.5, L * 0.45);
  const xs = [0, g, g + L, g + L + W, g + 2 * L + W, g + 2 * L + 2 * W];
  const yT = majorDepth;
  const yB = yT + H;

  bodyAndGlue(pen, xs, yT, yB, g);
  for (const [y, dir] of [
    [yT, -1],
    [yB, 1],
  ]) {
    majorFlap(pen, xs[1], xs[2], y, dir, majorDepth - 2); // inner
    minorFlap(pen, xs[2], xs[3], y, dir, minorDepth);
    majorFlap(pen, xs[3], xs[4], y, dir, majorDepth); // outer (front)
    minorFlap(pen, xs[4], xs[5], y, dir, minorDepth);
  }
  const faces = stdBodyFaces(xs, yT, yB);
  for (const [y, dir, tag] of [
    [yT, -1, "top"],
    [yB, 1, "bot"],
  ]) {
    flapFace(faces, `${tag}MinorL`, "leftSide", xs[2], xs[3], y, dir, minorDepth, 1, 0.9);
    flapFace(faces, `${tag}MinorR`, "rightSide", xs[4], xs[5], y, dir, minorDepth, 1, 0.9);
    flapFace(faces, `${tag}Inner`, "back", xs[1], xs[2], y, dir, majorDepth - 2, 2, 0.5);
    flapFace(faces, `${tag}Outer`, "front", xs[3], xs[4], y, dir, majorDepth, 3, 0.1);
  }
  return {
    pen,
    width: xs[5],
    height: yB + majorDepth,
    faces,
    panels: stdPanels(xs, yT, yB, {
      topFlap: { x: xs[3], y: 0, width: L, height: majorDepth },
      bottomFlap: { x: xs[3], y: yB, width: L, height: majorDepth },
    }),
  };
}

function buildHangTab(L, W, H, hangerH = 35) {
  const pen = createPen();
  const d = { L, W, H, ...closures({ L, W }) };
  const g = clamp(Math.round(W * 0.28), 10, 15);
  const lidTop = W + d.tuck;
  const top = Math.max(lidTop, hangerH * 2 - 1);
  // [glue][S1 W][Front L][S2 W][Back L]
  const xs = [0, g, g + W, g + W + L, g + 2 * W + L, g + 2 * W + 2 * L];
  const yT = top;
  const yB = top + H;

  bodyAndGlue(pen, xs, yT, yB, g);
  // Top: lid on front, hanger on back
  dustFlap(pen, xs[1], xs[2], yT, -1, "right", d);
  tuckLid(pen, xs[2], xs[3], yT, -1, d);
  dustFlap(pen, xs[3], xs[4], yT, -1, "left", d);
  // Hanger: back panel continues up (front layer), folds over, back layer glued behind
  const yFold = yT - hangerH;
  const yEnd = yFold - (hangerH - 1);
  const ch = 3;
  pen.cut(xs[4], yT, xs[4], yEnd + ch);
  pen.cut(xs[5], yT, xs[5], yEnd + ch);
  pen.crease(xs[4], yFold, xs[5], yFold);
  pen.cut(xs[4], yEnd + ch, xs[4] + ch, yEnd);
  pen.cut(xs[4] + ch, yEnd, xs[5] - ch, yEnd);
  pen.cut(xs[5] - ch, yEnd, xs[5], yEnd + ch);
  // Matching euro slots on both layers (mirror around the fold)
  const cx = (xs[4] + xs[5]) / 2;
  const slotY = yFold + hangerH * 0.45;
  euroSlot(pen, cx, slotY);
  euroSlotMirrored(pen, cx, 2 * yFold - slotY);
  // Bottom: reverse tuck on the back panel
  dustFlap(pen, xs[1], xs[2], yB, 1, "left", d);
  plainEdge(pen, xs[2], xs[3], yB);
  dustFlap(pen, xs[3], xs[4], yB, 1, "right", d);
  tuckLid(pen, xs[4], xs[5], yB, 1, d);

  const body = (i) => ({ x: xs[i], y: yT, width: xs[i + 1] - xs[i], height: H });
  // [glue][S1][Front][S2][Back]: front is the root, back folds round from the right
  const faces = [
    faceOf("front", xs[2], yT, L, H, null, null, 0, 0),
    faceOf("leftSide", xs[1], yT, W, H, "front", "right", 90, 0),
    faceOf("glue", xs[0], yT, g, H, "leftSide", "right", 90, 0, 0.5),
    faceOf("rightSide", xs[3], yT, W, H, "front", "left", 90, 0),
    faceOf("back", xs[4], yT, L, H, "rightSide", "left", 90, 0),
    // Hanger stays standing up; its second layer folds flat behind it
    faceOf("hanger", xs[4], yFold, L, hangerH, "back", "bottom", 0, 0),
    faceOf("hangerBack", xs[4], yEnd, L, hangerH - 1, "hanger", "bottom", 180, 4, 0.3),
  ];
  flapFace(faces, "topDustL", "leftSide", xs[1], xs[2], yT, -1, d.dust, 1, 0.8);
  flapFace(faces, "topDustR", "rightSide", xs[3], xs[4], yT, -1, d.dust, 1, 0.8);
  lidFaces(faces, "front", xs[2], xs[3], yT, -1, d, "top");
  flapFace(faces, "botDustL", "leftSide", xs[1], xs[2], yB, 1, d.dust, 1, 0.8);
  flapFace(faces, "botDustR", "rightSide", xs[3], xs[4], yB, 1, d.dust, 1, 0.8);
  lidFaces(faces, "back", xs[4], xs[5], yB, 1, d, "bottom");
  return {
    pen,
    width: xs[5],
    height: yB + lidTop,
    faces,
    panels: {
      bodyTop: yT,
      bodyBottom: yB,
      leftSide: body(1),
      front: body(2),
      rightSide: body(3),
      back: body(4),
      topFlap: lidRect(xs[2], xs[3], yT, -1, d),
      bottomFlap: lidRect(xs[4], xs[5], yB, 1, d),
    },
  };
}

// Standard order [glue][back][side][front][side]
function stdPanels(xs, yT, yB, extra) {
  const body = (i) => ({ x: xs[i], y: yT, width: xs[i + 1] - xs[i], height: yB - yT });
  return {
    bodyTop: yT,
    bodyBottom: yB,
    back: body(1),
    leftSide: body(2),
    front: body(3),
    rightSide: body(4),
    ...extra,
  };
}

// The printable lid panel of a tuck end (between body fold and tuck fold)
function lidRect(xa, xb, yBase, dir, d) {
  const depth = d.W - 1;
  return { x: xa, y: dir < 0 ? yBase - depth : yBase, width: xb - xa, height: depth };
}

// Euro slot flipped upside down (for the back layer of the hanger)
function euroSlotMirrored(pen, cx, cy) {
  const tmp = createPen();
  euroSlot(tmp, cx, 0);
  for (const s of tmp.cuts) {
    if (s.kind === "L") pen.cut(s.x1, cy - s.y1, s.x2, cy - s.y2);
    else pen.cuts.push({ ...s, y1: cy - s.y1, y2: cy - s.y2, sweep: 1 - s.sweep });
  }
}

const BUILDERS = {
  "reverse-tuck": buildReverseTuck,
  "tuck-glued-bottom": buildTuckTopGluedBottom,
  "seal-end": buildSealEnd,
  "hang-tab": buildHangTab,
};

export const PARAMETRIC_TYPE_IDS = Object.keys(BUILDERS);

// ---------- SVG output ----------

function toSvg({ pen, width, height, panels }, title) {
  const s = (v) => r2(v * PT_PER_MM);
  const line = (seg, color) =>
    seg.kind === "L"
      ? `        <path d="M${s(seg.x1)} ${s(seg.y1)} L${s(seg.x2)} ${s(seg.y2)}" fill="none" stroke="${color}" stroke-width="1" id="Line"/>`
      : `        <path d="M ${s(seg.x1)} ${s(seg.y1)} A ${s(seg.r)} ${s(seg.r)} 0 ${seg.large} ${seg.sweep} ${s(seg.x2)} ${s(seg.y2)}" fill="none" stroke="${color}" stroke-width="1" id="Arc"/>`;
  const wPt = r2(width * PT_PER_MM + MARGIN_PT * 2);
  const hPt = r2(height * PT_PER_MM + MARGIN_PT * 2);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" xml:space="preserve" width="${wPt}pt" height="${hPt}pt" viewBox="-${MARGIN_PT} -${MARGIN_PT} ${wPt} ${hPt}" version="1.1" id="Die Cut Templates">`,
    `    <title>${title}</title>`,
    // Exact panel boxes (pt) so the editor places art without guessing
    `    <desc id="packforge-panels">${JSON.stringify(panelsToPt(panels))}</desc>`,
    `    <g id="crease">`,
    ...pen.creases.map((c) => line(c, "#00FF00")),
    `    </g>`,
    `    <g id="cut">`,
    ...pen.cuts.map((c) => line(c, "#FF0000")),
    `    </g>`,
    `</svg>`,
    ``,
  ].join("\n");
}

function panelsToPt(panels) {
  const k = PT_PER_MM;
  const out = {};
  for (const [name, v] of Object.entries(panels || {})) {
    out[name] =
      typeof v === "number"
        ? r2(v * k)
        : v && { x: r2(v.x * k), y: r2(v.y * k), width: r2(v.width * k), height: r2(v.height * k) };
  }
  return out;
}

// Main entry: returns { ok, svgText, artworkDimensions, templateName } or { ok:false, error }
export function generateDieline(typeId, { length, width, height } = {}) {
  const type = BOX_TYPES.find((t) => t.id === typeId);
  const build = BUILDERS[typeId];
  if (!type || !build) return { ok: false, error: "Unknown box type." };

  const L = Number(length ?? type.defaultSize.length);
  const W = Number(width ?? type.defaultSize.width);
  const H = Number(height ?? type.defaultSize.height);
  const lim = type.limits;
  if (![L, W, H].every(Number.isFinite)) {
    return { ok: false, error: "Please enter numbers for length, width, and height." };
  }
  if (L < lim.length[0] || L > lim.length[1] || W < lim.width[0] || W > lim.width[1] || H < lim.height[0] || H > lim.height[1]) {
    return {
      ok: false,
      error: `${type.name}: length ${lim.length[0]}-${lim.length[1]} mm, width ${lim.width[0]}-${lim.width[1]} mm, height ${lim.height[0]}-${lim.height[1]} mm.`,
    };
  }
  if (W > L) {
    return { ok: false, error: "Width (depth) should not be bigger than length for this box." };
  }

  const built = build(L, W, H);
  return {
    ok: true,
    templateName: `${type.name} ${L}x${W}x${H} mm`,
    svgText: toSvg(built, `${type.name} ${L} x ${W} x ${H} mm`),
    artworkDimensions: {
      unit: "mm",
      width: Math.round(built.width),
      height: Math.round(built.height),
    },
    // For the 3D box: exact flat size (mm) and the foldable pieces
    model: {
      size: { length: L, width: W, height: H },
      flatWidth: built.width,
      flatHeight: built.height,
      faces: built.faces || [],
    },
  };
}
