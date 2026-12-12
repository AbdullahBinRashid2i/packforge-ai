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
    // Hanger stays standing up. Its second layer is glued flat against the
    // front of it (as the printer delivers it), printed side out, so the tab
    // never swings over the lid and its plain inside never shows.
    // Negative inset = it sits just in front of the hanger, not inside it.
    faceOf("hanger", xs[4], yFold, L, hangerH, "back", "bottom", 0, 0),
    faceOf("hangerBack", xs[4], yEnd, L, hangerH - 1, "hanger", "bottom", 180, 0, -0.3),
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


// =====================================================================
// Labels, cans and flexible packs (not folding boxes)
// Same SVG format: red cut lines, green crease (fold / seal) lines and the
// exact printable panels in <desc id="packforge-panels">. model.kind tells
// components/Box3D.js to show them in components/Pack3DViewer.js.
// =====================================================================

// Closed outline of a rectangle with round corners (r = 0 for sharp corners)
function roundedRect(pen, x, y, w, h, r) {
  if (r <= 0.01) {
    pen.cut(x, y, x + w, y);
    pen.cut(x + w, y, x + w, y + h);
    pen.cut(x + w, y + h, x, y + h);
    pen.cut(x, y + h, x, y);
    return;
  }
  pen.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
  pen.cut(x + r, y, x + w - r, y);
  pen.arc(x + w - r, y + r, r, 1.5 * Math.PI, 2 * Math.PI);
  pen.cut(x + w, y + r, x + w, y + h - r);
  pen.arc(x + w - r, y + h - r, r, 0, 0.5 * Math.PI);
  pen.cut(x + w - r, y + h, x + r, y + h);
  pen.arc(x + r, y + h - r, r, 0.5 * Math.PI, Math.PI);
  pen.cut(x, y + h - r, x, y + r);
}

// Zig-zag edge (the serrated edge a crimp sealer leaves), from (x1,y) to (x2,y).
// dir = +1 teeth point down (top edge of the sheet), -1 teeth point up.
function zigzagH(pen, x1, x2, y, depth, pitch, dir) {
  const n = Math.max(2, Math.round(Math.abs(x2 - x1) / pitch));
  const step = (x2 - x1) / n;
  let px = x1;
  let py = y;
  for (let i = 0; i < n; i++) {
    const mx = x1 + step * (i + 0.5);
    const nx = x1 + step * (i + 1);
    pen.cut(px, py, mx, y + dir * depth);
    pen.cut(mx, y + dir * depth, nx, y);
    px = nx;
    py = y;
  }
}
function zigzagV(pen, x, y1, y2, depth, pitch, dir) {
  const n = Math.max(2, Math.round(Math.abs(y2 - y1) / pitch));
  const step = (y2 - y1) / n;
  for (let i = 0; i < n; i++) {
    const my = y1 + step * (i + 0.5);
    pen.cut(x, y1 + step * i, x + dir * depth, my);
    pen.cut(x + dir * depth, my, x, y1 + step * (i + 1));
  }
}

// Wrap-around label / can print. Flat strip = the full way round the pack.
// Order left to right, like the boxes: [overlap][back][left][front][right],
// so the front sits in the middle and the info panels go round the back.
function buildWrapLabel(type) {
  return (D, _W, h) => {
    const pen = createPen();
    const C = Math.round(Math.PI * D * 10) / 10; // circumference
    const isCan = type.vessel === "can";
    const g = isCan ? 0 : clamp(Math.round(D * 0.12), 6, 12); // glued overlap
    const back = C * 0.34;
    const side = C * 0.16;
    const front = C * 0.34;
    const xs = [0, g, g + back, g + back + side, g + back + side + front, g + C];
    const r = isCan ? 0 : 2;
    roundedRect(pen, 0, 0, g + C, h, r);
    // Overlap edge: where the other end of the label is glued
    if (g > 0) pen.crease(g, 0, g, h);
    const body = (i) => ({ x: xs[i], y: 0, width: xs[i + 1] - xs[i], height: h });
    return {
      pen,
      width: g + C,
      height: h,
      faces: [],
      panels: {
        bodyTop: 0,
        bodyBottom: h,
        back: body(1),
        leftSide: body(2),
        front: body(3),
        rightSide: body(4),
      },
      pack: {
        kind: "wrap",
        vessel: type.vessel,
        wrap: {
          diameter: D,
          circumference: C,
          overlap: g,
          labelHeight: h,
          frontCenter: xs[3] + front / 2,
        },
      },
    };
  };
}

// Stand-up pouch: [front][back] side by side, each with half of the bottom
// gusset under it (it folds in so the pouch stands). Zip and tear notch on top.
// Sachet (sealAll): [front][back] sealed on all four sides, no gusset.
function buildTwoPanelPouch(type) {
  return (L, G, H) => {
    const pen = createPen();
    const sealAll = Boolean(type.sealAll);
    const gus = sealAll ? 0 : G / 2;
    const seal = sealAll ? clamp(Math.round(Math.min(L, H) * 0.08), 4, 10) : clamp(Math.round(H * 0.035), 5, 10);
    const zip = sealAll ? 0 : clamp(Math.round(H * 0.1), 15, 40);
    const W = 2 * L;
    const T = H + gus;
    const notchY = sealAll ? Math.min(H * 0.12, seal + 8) : Math.max(seal + 3, zip - 7);
    const n = 2.5; // tear notch size
    // Outline with a small V tear notch on both side edges
    const r = sealAll ? 2 : 4;
    pen.arc(r, r, r, Math.PI, 1.5 * Math.PI);
    pen.cut(r, 0, W - r, 0);
    pen.arc(W - r, r, r, 1.5 * Math.PI, 2 * Math.PI);
    pen.cut(W, r, W, notchY - n);
    pen.cut(W, notchY - n, W - n * 1.4, notchY);
    pen.cut(W - n * 1.4, notchY, W, notchY + n);
    pen.cut(W, notchY + n, W, T);
    pen.cut(W, T, 0, T);
    pen.cut(0, T, 0, notchY + n);
    pen.cut(0, notchY + n, n * 1.4, notchY);
    pen.cut(n * 1.4, notchY, 0, notchY - n);
    pen.cut(0, notchY - n, 0, r);
    // Side seal between front and back, gusset folds, zip line
    pen.crease(L, 0, L, T);
    if (gus > 0) pen.crease(0, H, W, H);
    if (zip > 0) pen.crease(0, zip, W, zip);
    if (sealAll) {
      pen.crease(0, seal, W, seal);
      pen.crease(0, H - seal, W, H - seal);
      for (const x of [seal, L - seal, L + seal, W - seal]) pen.crease(x, seal, x, H - seal);
    }
    const top = sealAll ? seal : zip + 4;
    const bottom = sealAll ? H - seal : H;
    const inX = sealAll ? seal : 4;
    const panel = (x0) => ({ x: x0 + inX, y: top, width: L - 2 * inX, height: bottom - top });
    return {
      pen,
      width: W,
      height: T,
      faces: [],
      panels: {
        bodyTop: top,
        bodyBottom: bottom,
        front: panel(0),
        back: panel(L),
        ...(gus > 0 ? { bottomFlap: { x: 0, y: H, width: L, height: gus } } : {}),
      },
      pack: {
        kind: "pouch",
        pouch: { L, H, gusset: gus, seal, zip, sealAll },
      },
    };
  };
}

// Pillow pouch / flow wrap: one film made into a tube.
// Around the tube: [fin][half back][front][half back][fin]; crimp seals at
// both ends of the tube with a zig-zag cut. The flow wrap is the same pack
// lying down, so its sheet is the pillow sheet turned on its side.
function buildPillow(type) {
  return (L, P, H) => {
    const horizontal = Boolean(type.horizontal);
    // Lc = across the front (around the tube), La = along the tube
    const Lc = horizontal ? H : L;
    const La = horizontal ? L : H;
    const fin = clamp(Math.round(Lc * 0.06), 8, 14);
    const crimp = clamp(Math.round(La * 0.07), 8, 18);
    const A = 2 * Lc + 2 * fin; // around
    const pen = createPen();
    // Draw in "tube space" (u around, v along), then turn the sheet if lying down
    const tube = createPen();
    tube.cut(A, 0, A, La);
    zigzagH(tube, A, 0, La, 2.5, 5, -1);
    tube.cut(0, La, 0, 0);
    zigzagH(tube, 0, A, 0, 2.5, 5, 1);
    for (const u of [fin, fin + Lc / 2, fin + 1.5 * Lc, fin + 2 * Lc]) {
      // fin folds and the two side edges of the pack
      if (u !== fin + Lc / 2 && u !== fin + 1.5 * Lc) tube.crease(u, 0, u, La);
      else tube.crease(u, crimp, u, La - crimp);
    }
    tube.crease(0, crimp, A, crimp);
    tube.crease(0, La - crimp, A, La - crimp);
    const map = horizontal ? (u, v) => [v, u] : (u, v) => [u, v];
    for (const c of tube.creases) {
      const [x1, y1] = map(c.x1, c.y1);
      const [x2, y2] = map(c.x2, c.y2);
      pen.crease(x1, y1, x2, y2);
    }
    for (const c of tube.cuts) {
      const [x1, y1] = map(c.x1, c.y1);
      const [x2, y2] = map(c.x2, c.y2);
      pen.cut(x1, y1, x2, y2);
    }
    const rect = (u, v, w, h) => (horizontal ? { x: v, y: u, width: h, height: w } : { x: u, y: v, width: w, height: h });
    const face = (u0) => rect(u0 + 3, crimp + 2, Lc / 2 - 6, La - 2 * crimp - 4);
    const front = rect(fin + Lc / 2 + 3, crimp + 2, Lc - 6, La - 2 * crimp - 4);
    const panels = horizontal
      ? { bodyTop: front.y, bodyBottom: front.y + front.height, front, back: face(fin) }
      : { bodyTop: crimp, bodyBottom: La - crimp, front, back: face(fin), rightSide: face(fin + 1.5 * Lc) };
    return {
      pen,
      width: horizontal ? La : A,
      height: horizontal ? A : La,
      faces: [],
      panels,
      pack: {
        kind: "pillow",
        pillow: { horizontal, across: Lc, along: La, puff: P, fin, crimp },
      },
    };
  };
}

const PACK_BUILDERS = Object.fromEntries(
  BOX_TYPES.filter((t) => t.kind && t.kind !== "box").map((t) => [
    t.id,
    t.kind === "wrap" ? buildWrapLabel(t) : t.kind === "pillow" ? buildPillow(t) : buildTwoPanelPouch(t),
  ])
);

const BUILDERS = {
  "reverse-tuck": buildReverseTuck,
  "tuck-glued-bottom": buildTuckTopGluedBottom,
  "seal-end": buildSealEnd,
  "hang-tab": buildHangTab,
  ...PACK_BUILDERS,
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
  if (W > L && (type.kind || "box") === "box") {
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
      // Labels, cans and pouches: what to show in 3D (components/Pack3DViewer.js)
      kind: built.pack?.kind || "box",
      ...(built.pack || {}),
      panels: built.panels,
    },
  };
}
