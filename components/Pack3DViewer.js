"use client";

// Real-time 3D preview (three.js) for packs that are not folding boxes:
// - wrap   : a label wrapped round a bottle or jar, or the print on a drink can
// - pouch  : stand-up pouch (with bottom gusset) and sachet / stick pack
// - pillow : chips bag and lying-down flow wrap (biscuits)
// Like components/Box3DViewer.js it uses the SAME flat die-cut that is
// printed (model from lib/dielines/generateDieline.js), so what you see in 3D
// is exactly the flat design, bent into shape.
// The slider goes from the flat sheet (0) to the finished pack (1). On load it
// plays once: the label flies in, spins round and sticks to the bottle; the
// pouch folds over and fills up.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildDieCutMaskSvg } from "../lib/dieCutMask";
import { cropSvgToSheet } from "../lib/dielines/boxModel";
import { drawFaceLabels } from "../lib/dielines/faceLabels";

const PAPER = "#FAF6EE"; // plain label / film before a design exists

// Same print finishes as the box preview
const FINISHES = {
  plain: { label: "Plain", hint: "The design as printed, no coating", roughness: 0.9, clearcoat: 0, clearcoatRoughness: 0, env: 0.08 },
  matte: { label: "Matte", hint: "Soft matte film", roughness: 0.72, clearcoat: 0, clearcoatRoughness: 0, env: 0.25 },
  glossy: { label: "Glossy", hint: "Shiny gloss film", roughness: 0.42, clearcoat: 0.65, clearcoatRoughness: 0.22, env: 0.6 },
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => t * t * (3 - 2 * t);
const smooth = (a, b, x) => ease(clamp01((x - a) / (b - a || 1)));

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function svgToImage(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  return loadImage(url).finally(() => URL.revokeObjectURL(url));
}

// The flat design cut to the die-cut outline, plus a few print details
// (crimp ridges, zip line). Also returns the main colour of the art, used to
// fill the bottle or jar.
export async function buildArt(model, svgText, artUrl, labels = false) {
  const px = artUrl ? 2048 : 1400;
  const lines = cropSvgToSheet(svgText, model, px);
  if (!lines) return null;
  const { pxWidth: W, pxHeight: H } = lines;
  const k = W / model.flatWidth; // px per mm
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  if (artUrl) {
    ctx.drawImage(await loadImage(artUrl), 0, 0, W, H);
  } else {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, W, H);
    const styled = lines.svg
      .replace(/#FF0000/gi, "#A39886")
      .replace(/stroke="#00FF00"/gi, 'stroke="#0B4635" stroke-opacity="0.55" stroke-dasharray="6 4"');
    try {
      ctx.drawImage(await svgToImage(styled), 0, 0, W, H);
    } catch {
      /* lines are only decoration */
    }
  }

  // Face names (FRONT, BACK, SIDES...) so the user sees which side is which
  if (labels) drawFaceLabels(ctx, model, k, { onArt: Boolean(artUrl) });

  // Crimp ridges on the heat seals of flexible packs
  const ridges = (x, y, w, h, vertical) => {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    const step = Math.max(2, 1.6 * k);
    if (vertical) for (let xx = x; xx < x + w; xx += step) ctx.fillRect(xx, y, Math.max(1, step * 0.35), h);
    else for (let yy = y; yy < y + h; yy += step) ctx.fillRect(x, yy, w, Math.max(1, step * 0.35));
    ctx.restore();
  };
  if (model.kind === "pillow") {
    const { horizontal, crimp, along } = model.pillow;
    const c = crimp * k;
    if (horizontal) {
      ridges(0, 0, c, H, false);
      ridges((along - crimp) * k, 0, c, H, false);
    } else {
      ridges(0, 0, W, c, true);
      ridges(0, (along - crimp) * k, W, c, true);
    }
  } else if (model.kind === "pouch") {
    const { seal, zip, sealAll, L, H: ph } = model.pouch;
    if (sealAll) {
      ridges(0, 0, W, seal * k, true);
      ridges(0, (ph - seal) * k, W, seal * k, true);
      for (const x of [0, L - seal, L, 2 * L - seal]) ridges(x * k, 0, seal * k, H, false);
    } else {
      ridges(0, 0, W, seal * k, true);
      if (zip) {
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(0, zip * k - k * 0.6, W, k * 0.5);
        ctx.fillRect(0, zip * k + k * 1.2, W, k * 0.5);
      }
    }
  }

  // Cut to the die-cut outline (zig-zag crimp edges, round corners, notches)
  const maskSvg = buildDieCutMaskSvg(svgText);
  const mask = maskSvg ? cropSvgToSheet(maskSvg, model, px) : null;
  if (mask) {
    try {
      const maskImg = await svgToImage(mask.svg);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(maskImg, 0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    } catch {
      /* rectangle edges are fine */
    }
  }

  // Main colour of the art (colourful pixels count more), for bottle contents
  let tint = null;
  try {
    const sw = 48;
    const sh = Math.max(8, Math.round((sw * H) / W));
    const small = document.createElement("canvas");
    small.width = sw;
    small.height = sh;
    const sctx = small.getContext("2d");
    sctx.drawImage(canvas, 0, 0, sw, sh);
    const d = sctx.getImageData(0, 0, sw, sh).data;
    let r = 0, g = 0, b = 0, wsum = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]);
      const mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const sat = (mx - mn) / 255;
      const wgt = 0.002 + sat * sat * sat; // the boldest colour wins (accent)
      r += d[i] * wgt;
      g += d[i + 1] * wgt;
      b += d[i + 2] * wgt;
      wsum += wgt;
    }
    if (wsum > 0) tint = new THREE.Color(r / wsum / 255, g / wsum / 255, b / wsum / 255);
  } catch {
    tint = null;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, tint: artUrl ? tint : null };
}

// ---------- The bottle, jar or can under the label ----------
// Returns { group, labelBottom, radius, height } (mm, y up from the floor).
function buildVessel(model, tint, envMap) {
  const { vessel, wrap } = model;
  const R = wrap.diameter / 2;
  const h = wrap.labelHeight;
  const group = new THREE.Group();
  const pts = [];
  const P = (r, y) => pts.push(new THREE.Vector2(Math.max(0.01, r), y));
  let labelBottom = 0;
  let top = 0;
  const mats = [];
  const add = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    group.add(m);
    mats.push(mat);
    return m;
  };

  if (vessel === "can") {
    labelBottom = 7;
    const yb = labelBottom + h;
    P(0, 1.5); P(R * 0.62, 1.2); P(R * 0.78, 0); P(R * 0.86, 0.6); P(R * 0.94, 2.6); P(R, 6.2); P(R, labelBottom);
    // Shoulder, neck, then a real can end: rolled rim (double seam),
    // countersink groove, recessed lid panel with pressed rings.
    const rr = R * 0.84;
    P(R, yb); P(R * 0.985, yb + 2.5); P(R * 0.9, yb + 7.5); P(rr + 0.2, yb + 10.2); P(rr, yb + 11);
    P(rr + 0.55, yb + 11.5); P(rr + 0.65, yb + 12.1); P(rr + 0.35, yb + 12.6); P(rr - 0.25, yb + 12.65); P(rr - 0.65, yb + 12.2);
    P(rr - 0.85, yb + 10.7); P(rr - 1.6, yb + 10.35); P(rr - 2.4, yb + 10.6);
    P(rr * 0.8, yb + 10.75); P(rr * 0.77, yb + 10.95); P(rr * 0.74, yb + 10.75);
    P(rr * 0.42, yb + 10.85); P(rr * 0.4, yb + 11.0); P(rr * 0.38, yb + 10.85); P(0, yb + 10.95);
    top = yb + 12.65;
    const metal = new THREE.MeshPhysicalMaterial({ color: 0xd6d9dd, metalness: 1, roughness: 0.28, envMap, envMapIntensity: 1 });
    add(new THREE.LatheGeometry(pts, 128), metal);
    const lidY = yb + 10.95;
    // Score line of the opening (front half of the lid)
    const scoreMat = new THREE.MeshPhysicalMaterial({ color: 0x9aa0a6, metalness: 1, roughness: 0.45, envMap, envMapIntensity: 0.8 });
    const ow = rr * 0.36;
    const oz0 = rr * 0.12;
    const oz1 = rr * 0.7;
    const score = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-ow * 0.55, lidY + 0.05, oz0),
        new THREE.Vector3(-ow, lidY + 0.05, (oz0 + oz1) * 0.5),
        new THREE.Vector3(-ow * 0.45, lidY + 0.05, oz1),
        new THREE.Vector3(ow * 0.45, lidY + 0.05, oz1),
        new THREE.Vector3(ow, lidY + 0.05, (oz0 + oz1) * 0.5),
        new THREE.Vector3(ow * 0.55, lidY + 0.05, oz0),
      ],
      true
    );
    add(new THREE.TubeGeometry(score, 80, 0.16, 6, true), scoreMat);
    // Stay-on tab: rounded plate with a finger hole, held by a rivet
    const tw = rr * 0.42;
    const tl = rr * 0.95;
    const shape = new THREE.Shape();
    const rad = tw * 0.5;
    shape.moveTo(-tw / 2, -tl * 0.32);
    shape.lineTo(-tw / 2, tl * 0.68 - rad);
    shape.absarc(0, tl * 0.68 - rad, rad, Math.PI, 0, true);
    shape.lineTo(tw / 2, -tl * 0.32);
    shape.absarc(0, -tl * 0.32, tw / 2, 0, Math.PI, true);
    const hole = new THREE.Path();
    hole.absellipse(0, tl * 0.38, tw * 0.3, tl * 0.17, 0, Math.PI * 2, false);
    shape.holes.push(hole);
    const tabGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.18, bevelSegments: 2, curveSegments: 24 });
    tabGeo.rotateX(Math.PI / 2);
    const tabMat = new THREE.MeshPhysicalMaterial({ color: 0xc9cdd2, metalness: 1, roughness: 0.22, envMap, envMapIntensity: 1.1 });
    const tab = add(tabGeo, tabMat);
    // finger hole towards the back, nose over the opening at the front
    tab.rotation.y = Math.PI;
    tab.position.set(0, lidY + 0.6, 0);
    const rivet = add(new THREE.CylinderGeometry(rr * 0.07, rr * 0.08, 0.6, 24), metal);
    rivet.position.set(0, lidY + 0.55, 0);
  } else {
    const isJar = vessel === "jar";
    const margin = isJar ? Math.max(6, h * 0.14) : Math.max(14, h * 0.28);
    const body = h + margin * 2;
    labelBottom = (isJar ? 4 : 3) + margin * (isJar ? 1 : 0.8);
    P(0, 0); P(R - 4, 0); P(R - 1, 0.8); P(R, 4);
    P(R, body);
    let neckR;
    let neckTop;
    if (isJar) {
      neckR = R * 0.86;
      P(R * 0.97, body + R * 0.1); P(neckR, body + R * 0.2); P(neckR, body + R * 0.3);
      neckTop = body + R * 0.3;
    } else {
      neckR = Math.max(8, R * 0.32);
      const sh = R * 1.15;
      for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        P(neckR + (R - neckR) * (0.5 + 0.5 * Math.cos(Math.PI * t)), body + sh * t);
      }
      P(neckR, body + sh + R * 0.75);
      neckTop = body + sh + R * 0.75;
    }
    const outerCount = pts.length; // the outside of the glass ends here
    P(neckR - 1.5, neckTop); P(neckR - 1.5, body * 0.5); P(0.01, body * 0.5);
    const glass = new THREE.MeshPhysicalMaterial({
      color: isJar ? 0xf4f7f6 : 0xe9efe8,
      metalness: 0,
      roughness: 0.04,
      transparent: true,
      opacity: 0.2,
      envMap,
      envMapIntensity: 1.2,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const glassMesh = add(new THREE.LatheGeometry(pts, 96), glass);
    glassMesh.renderOrder = 2;
    // What is inside: coloured from the design (sauce, oil, juice)
    // model.fillColor = what is inside (set by the poster studio from the product name)
    const fill = model.fillColor ? new THREE.Color(model.fillColor) : tint ? tint.clone() : new THREE.Color(isJar ? 0x8a2a14 : 0xb5621e);
    const hsl = {};
    fill.getHSL(hsl);
    if (!model.fillColor) fill.setHSL(hsl.h, Math.max(hsl.s, 0.6), 0.38); // rich and juicy, light shines through it
    const inner = [];
    const fillTop = isJar ? body + R * 0.05 : body + R * 0.5;
    inner.push(new THREE.Vector2(0.01, 1.2), new THREE.Vector2(R - 2.2, 1.2), new THREE.Vector2(R - 1.2, 4));
    // follow only the OUTSIDE wall of the glass (not the neck's inner wall),
    // so the liquid is one clean solid with a flat surface
    for (const p of pts.slice(0, outerCount)) {
      if (p.y > 4 && p.y < fillTop && p.x > 2) inner.push(new THREE.Vector2(p.x - 1.2, p.y));
    }
    const lastR = inner[inner.length - 1].x;
    inner.push(new THREE.Vector2(lastR, fillTop), new THREE.Vector2(0.01, fillTop));
    const liquid = new THREE.MeshPhysicalMaterial({ color: fill, emissive: fill.clone().multiplyScalar(model.fillColor ? 0.05 : 0.18), roughness: 0.12, metalness: 0, clearcoat: 0.6, envMap, envMapIntensity: 0.5 });
    add(new THREE.LatheGeometry(inner, 72), liquid);
    // Lid / cap
    const capColor = isJar ? 0x161616 : tint ? tint.clone().multiplyScalar(0.45) : new THREE.Color(0x222222);
    const capMat = new THREE.MeshPhysicalMaterial({ color: capColor, roughness: 0.42, metalness: 0.15, clearcoat: 0.6, envMap, envMapIntensity: 0.6 });
    const capH = isJar ? R * 0.42 : R * 0.6;
    const capR = isJar ? R * 0.93 : neckR + 1.4;
    const cap = add(new THREE.CylinderGeometry(capR, capR, capH, 72, 1), capMat);
    cap.position.y = neckTop - (isJar ? R * 0.08 : R * 0.2) + capH / 2;
    top = cap.position.y + capH / 2;
    // Fine grip ridges round the lid
    const ridgeGeo = new THREE.CylinderGeometry(capR + 0.35, capR + 0.35, capH * 0.82, 120, 1, true);
    const ridge = add(ridgeGeo, new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.6, wireframe: false, transparent: true, opacity: 0.5 }));
    ridge.position.copy(cap.position);
  }
  return { group, labelBottom, radius: R, height: top, materials: mats };
}

// ---------- Where every point of the flat sheet goes, for progress p ----------
// sx, sy = point on the flat sheet (mm, y down). Returns [x, y, z] in mm.

function wrapPoint(model, vesselInfo, sx, sy, p) {
  const { wrap } = model;
  const fc = wrap.frontCenter;
  const R0 = wrap.diameter / 2 + 0.35;
  const s = sx - fc;
  // The part past a full turn (glued overlap) lies on top of the other end
  const r = sx < wrap.overlap ? R0 + 0.35 : R0;
  const smax = Math.max(fc, model.flatWidth - fc);
  const reach = ease(clamp01(p)) * smax * 1.02;
  let x;
  let z;
  if (Math.abs(s) <= reach) {
    const th = s / r;
    x = r * Math.sin(th);
    z = r * Math.cos(th);
  } else {
    const sg = Math.sign(s);
    const th = (sg * reach) / r;
    const extra = Math.abs(s) - reach;
    x = r * Math.sin(th) + sg * Math.cos(th) * extra;
    z = r * Math.cos(th) - sg * Math.sin(th) * extra;
  }
  // Before it touches, the flat label floats a little in front of the pack
  z += (1 - ease(clamp01(p * 3))) * wrap.diameter * 0.55;
  const y = vesselInfo.labelBottom + (wrap.labelHeight - sy);
  return [x, y, z];
}

function pillowPoint(model, sx, sy, p) {
  const { horizontal, across: Lc, along: La, puff, fin, crimp } = model.pillow;
  const u = horizontal ? sy : sx;
  const w = horizontal ? sx : sy;
  const k1 = ease(clamp01(p * 2));
  const k2 = ease(clamp01(p * 2 - 1));
  const th = Math.PI * k1;
  const fl = fin + Lc / 2;
  const fr = fin + 1.5 * Lc;
  let X;
  let Z = 0;
  let sign = 1;
  if (u < fl || u > fr) {
    sign = -1;
    const d = u < fl ? fl - u : u - fr;
    const side = u < fl ? -1 : 1;
    X = side * (Lc / 2 + d * Math.cos(th));
    Z = -d * Math.sin(th) - 0.8 * Math.sin(th / 2);
    if (u < fin || u > 2 * Lc + fin) Z -= 0.5 * Math.sin(th / 2); // fin seal lies on the back
  } else {
    X = u - (fin + Lc);
  }
  const b = w / La;
  const c = crimp / La;
  const env = smooth(c, c + 0.16, b) * smooth(c, c + 0.16, 1 - b);
  const a = clamp01((X + Lc / 2) / Lc);
  const T = (puff / 2) * Math.pow(Math.sin(Math.PI * a), 0.6) * env;
  Z += sign * T * k2;
  X *= 1 - 0.06 * k2 * env;
  const Y = (horizontal ? 1 : -1) * (w - La / 2);
  return horizontal ? [Y, -X, Z] : [X, Y, Z];
}

function pouchPoint(model, sx, sy, p) {
  const { L, H, gusset: gus, seal, zip, sealAll } = model.pouch;
  const k1 = ease(clamp01(p * 2));
  const k2 = ease(clamp01(p * 2 - 1));
  const th = Math.PI * k1;
  let X;
  let Z = 0;
  let sign = 1;
  if (sx <= L) {
    X = sx - L / 2;
  } else {
    sign = -1;
    const d = sx - L;
    X = L / 2 + d * Math.cos(th);
    Z = -d * Math.sin(th) - 0.8 * Math.sin(th / 2);
  }
  const a = clamp01((X + L / 2) / L);
  // How far the film bulges out at (a, b)
  const bulge = (bb) => {
    if (sealAll) {
      const ia = clamp01((a * L - seal) / Math.max(1, L - 2 * seal));
      const ib = clamp01((bb * H - seal) / Math.max(1, H - 2 * seal));
      const puff = Math.min(L, H) * 0.07;
      return puff * Math.pow(Math.sin(Math.PI * ia), 0.6) * Math.pow(Math.sin(Math.PI * ib), 0.6);
    }
    const rise = Math.pow(smooth((zip * 0.5) / H, 0.8, bb), 0.75);
    return gus * Math.pow(Math.sin(Math.PI * a), 0.5) * rise;
  };
  let Y;
  if (sy <= H) {
    Z += sign * bulge(sy / H) * k2;
    Y = -sy;
  } else {
    // Bottom gusset: folds in under the pouch so it can stand
    const e = clamp01((sy - H) / gus);
    Z += sign * bulge(1) * (1 - e) * k2;
    Y = -H - (sy - H) * (1 - k2);
  }
  X -= (L / 2) * (1 - k1); // keep the flat sheet centred
  return [X, Y, Z];
}

// ---------- Build the meshes ----------

function makeSheetMesh(rect, model, segU, segV, outsideMat, insideMat) {
  const geo = new THREE.PlaneGeometry(1, 1, segU, segV);
  const uv = geo.attributes.uv;
  const n = uv.count;
  const sheet = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const fu = uv.getX(i);
    const fv = 1 - uv.getY(i);
    const sx = rect.x + fu * rect.w;
    const sy = rect.y + fv * rect.h;
    sheet[i * 2] = sx;
    sheet[i * 2 + 1] = sy;
    uv.setXY(i, sx / model.flatWidth, 1 - sy / model.flatHeight);
  }
  uv.needsUpdate = true;
  const out = new THREE.Mesh(geo, outsideMat);
  const inn = new THREE.Mesh(geo, insideMat);
  out.castShadow = true;
  inn.castShadow = true;
  return { geo, sheet, meshes: [out, inn] };
}

export function buildPack(model, art, finish, envMap) {
  const root = new THREE.Group();
  const isWrap = model.kind === "wrap";
  const isCanPrint = isWrap && model.vessel === "can";
  const outsideMat = new THREE.MeshPhysicalMaterial({
    map: art?.tex || null,
    color: 0xffffff,
    metalness: isCanPrint ? 0.35 : 0,
    envMap,
    alphaTest: 0.5,
    side: THREE.FrontSide,
  });
  const insideMat = new THREE.MeshStandardMaterial({
    color: isWrap ? 0xf1ede4 : 0xc9cdd1, // label paper / metallised film inside
    metalness: isWrap ? 0 : 0.75,
    roughness: isWrap ? 0.9 : 0.35,
    envMap,
    envMapIntensity: 0.6,
    map: art?.tex || null, // only its alpha is used, for the cut outline
    alphaTest: 0.5,
    side: THREE.BackSide,
  });
  insideMat.onBeforeCompile = (shader) => {
    // keep the outline (alpha) of the art, but not its colours
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "#ifdef USE_MAP\n vec4 sampledDiffuseColor = texture2D( map, vMapUv );\n diffuseColor.a *= sampledDiffuseColor.a;\n#endif"
    );
  };

  let vesselInfo = null;
  if (isWrap) {
    vesselInfo = buildVessel(model, art?.tint, envMap);
    root.add(vesselInfo.group);
  }
  const label = new THREE.Group();
  root.add(label);
  const sheet = { x: 0, y: 0, w: model.flatWidth, h: model.flatHeight };
  const segU = isWrap ? 180 : 64;
  const segV = isWrap ? 4 : 64;
  const piece = makeSheetMesh(sheet, model, segU, segV, outsideMat, insideMat);
  piece.meshes.forEach((m) => label.add(m));

  const pointFn = isWrap
    ? (sx, sy, p) => wrapPoint(model, vesselInfo, sx, sy, p)
    : model.kind === "pillow"
      ? (sx, sy, p) => pillowPoint(model, sx, sy, p)
      : (sx, sy, p) => pouchPoint(model, sx, sy, p);

  const pack = {
    root,
    label,
    piece,
    pointFn,
    vesselInfo,
    model,
    materials: [outsideMat, insideMat, ...(vesselInfo?.materials || [])],
    art,
  };
  applyFinish(pack, finish);
  return pack;
}

function applyFinish(pack, key) {
  const fin = FINISHES[key] || FINISHES.matte;
  const m = pack.materials[0];
  const can = pack.model.kind === "wrap" && pack.model.vessel === "can";
  m.roughness = can ? Math.min(fin.roughness, 0.45) : fin.roughness;
  m.clearcoat = fin.clearcoat;
  m.clearcoatRoughness = fin.clearcoatRoughness;
  m.envMapIntensity = can ? fin.env + 0.5 : fin.env;
  m.needsUpdate = true;
}

// Bend the sheet for progress p (0 = flat sheet, 1 = finished pack)
export function posePack(s, p) {
  const { pack } = s;
  const { geo, sheet } = pack.piece;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = pack.pointFn(sheet[i * 2], sheet[i * 2 + 1], p);
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const model = pack.model;
  if (model.kind === "wrap") {
    // The label spins once round the pack while it wraps on
    pack.label.rotation.y = -2 * Math.PI * ease(clamp01(p));
    const v = pack.vesselInfo;
    const flatH = model.flatHeight;
    // Centre: the pack when wrapped, the flat label when flat
    const k = ease(clamp01(p * 1.5));
    const k3 = ease(clamp01(p * 3));
    pack.label.position.x = (model.wrap.frontCenter - model.flatWidth / 2) * (1 - k3);
    const cy = (v.height / 2) * k + (v.labelBottom + flatH / 2) * (1 - k);
    pack.root.position.set(0, -cy, 0);
    s.ground.position.y = -cy - 0.5;
    s.frameH = Math.max((v.height / 2) * k + (flatH / 2) * (1 - k), flatH / 2) * 1.2;
    s.frameW = (model.flatWidth / 2) * (1 - k) + v.radius * 1.3 * k;
  } else {
    // Centre whatever shape the sheet has right now; stand it on the floor
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const c = bb.getCenter(new THREE.Vector3());
    pack.root.position.set(-c.x, -c.y, -c.z);
    const size = bb.getSize(new THREE.Vector3());
    s.ground.position.y = -size.y / 2 - 0.5;
    s.frameH = size.y / 2 + size.z * 0.2;
    s.frameW = size.x / 2 + size.z * 0.2;
  }
}

export function disposePack(pack) {
  pack.root.traverse((o) => {
    if (o.isMesh) o.geometry.dispose();
  });
  pack.materials.forEach((m) => m.dispose());
  pack.art?.tex.dispose();
}

const DONE_LABEL = {
  can: "On can",
  bottle: "On bottle",
  jar: "On jar",
  pouch: "Pouch",
  pillow: "Pack",
};

export default function Pack3DViewer({
  model,
  svgText,
  artUrl = null,
  className = "",
  autoRotate = true,
  showControls = true,
  initialFold = 1,
  playOnLoad = true,
  height = 320,
  compact = false,
  initialFinish = "glossy",
  faceLabels = null, // true / false; null = names on a plain pack, off once there is a design
}) {
  const mountRef = useRef(null);
  const stateRef = useRef(null);
  const foldRef = useRef(initialFold);
  const targetFoldRef = useRef(initialFold);
  const [fold, setFold] = useState(initialFold);
  const [spin, setSpin] = useState(autoRotate);
  const [finish, setFinish] = useState(initialFinish);
  const finishRef = useRef(initialFinish);
  const [webglOk, setWebglOk] = useState(true);
  const [namesOn, setNamesOn] = useState(null);
  const showNames = namesOn ?? faceLabels ?? !artUrl;
  const playedRef = useRef(false);

  // 1. Scene, camera, lights, controls (once)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      setWebglOk(false);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 20000);
    camera.position.set(200, 120, 400);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d0c4, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-160, 380, 360);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -400;
    sc.right = sc.top = 400;
    sc.far = 2000;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xfff1dd, 1.3);
    rim.position.set(300, 160, -260);
    scene.add(rim);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: 0.16 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const holder = new THREE.Group();
    scene.add(holder);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.autoRotateSpeed = 1.6;

    const resize = () => {
      const w = mount.clientWidth || 300;
      const h = mount.clientHeight || 300;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const stopSpin = () => setSpin(false);
    controls.addEventListener("start", stopSpin);
    const onWheel = () => {
      if (stateRef.current) stateRef.current.userZoomed = true;
    };
    renderer.domElement.addEventListener("wheel", onWheel, { passive: true });

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = stateRef.current;
      // Move toward the target at a steady speed, so the wrap is easy to watch
      const diff = targetFoldRef.current - foldRef.current;
      if (Math.abs(diff) > 0.0005 && s?.pack) {
        foldRef.current += Math.sign(diff) * Math.min(Math.abs(diff), 0.011);
        posePack(s, foldRef.current);
      }
      // Auto-frame until the user zooms by hand
      if (s?.pack && !s.userZoomed && s.frameH) {
        const t = Math.tan((camera.fov * Math.PI) / 360);
        const want = Math.max(s.frameH / t, s.frameW / t / Math.max(camera.aspect, 0.35)) * 1.3;
        const cur = camera.position.length();
        if (Math.abs(want - cur) / want > 0.002) camera.position.setLength(cur + (want - cur) * 0.12);
        controls.minDistance = want * 0.4;
        controls.maxDistance = want * 3;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    stateRef.current = { renderer, scene, camera, controls, holder, ground, key, envTex, pack: null };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("start", stopSpin);
      renderer.domElement.removeEventListener("wheel", onWheel);
      controls.dispose();
      const s = stateRef.current;
      if (s?.pack) disposePack(s.pack);
      ground.geometry.dispose();
      ground.material.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const s = stateRef.current;
    if (s) s.controls.autoRotate = spin;
  }, [spin]);

  // 2. (Re)build whenever the die-cut, its size or the art changes
  useEffect(() => {
    const s = stateRef.current;
    if (!s || !model || !svgText) return;
    let cancelled = false;
    (async () => {
      let art = null;
      try {
        art = await buildArt(model, svgText, artUrl, showNames);
      } catch {
        art = null;
      }
      if (cancelled || !stateRef.current) {
        art?.tex.dispose();
        return;
      }
      const prev = s.pack;
      const built = buildPack(model, art, finishRef.current, s.envTex);
      s.holder.add(built.root);
      s.pack = built;
      if (prev) {
        s.holder.remove(prev.root);
        disposePack(prev);
      }
      const span = Math.max(model.flatWidth, model.flatHeight, built.vesselInfo?.height || 0);
      if (s.key) {
        const sc = s.key.shadow.camera;
        const pad = Math.max(250, span * 0.85);
        sc.left = sc.bottom = -pad;
        sc.right = sc.top = pad;
        sc.far = Math.max(2000, span * 4);
        sc.updateProjectionMatrix();
      }
      if (!s.lastSpan || Math.abs(span - s.lastSpan) / s.lastSpan > 0.35) {
        s.userZoomed = false;
        s.lastSpan = span;
      }
      if (playOnLoad && !playedRef.current) {
        playedRef.current = true;
        foldRef.current = 0;
        targetFoldRef.current = 1;
        setFold(1);
      }
      posePack(s, foldRef.current);
    })();
    return () => {
      cancelled = true;
    };
  }, [model, svgText, artUrl, playOnLoad, showNames]);

  useEffect(() => {
    finishRef.current = finish;
    const s = stateRef.current;
    if (s?.pack) applyFinish(s.pack, finish);
  }, [finish]);

  const setFoldTarget = (v) => {
    targetFoldRef.current = v;
    setFold(v);
  };

  if (!webglOk) {
    return (
      <div className={`flex items-center justify-center text-xs text-ink/60 ${className}`} style={{ height }}>
        3D preview needs WebGL, which this browser has turned off.
      </div>
    );
  }

  const doneLabel = DONE_LABEL[model?.kind === "wrap" ? model.vessel : model?.kind] || "Pack";
  const replay = () => {
    foldRef.current = 0;
    setFoldTarget(1);
  };

  return (
    <div className={`relative select-none ${className}`}>
      <div
        ref={mountRef}
        className="w-full cursor-grab active:cursor-grabbing"
        style={{ height }}
        aria-label="3D pack preview. Drag to rotate, scroll to zoom."
        role="img"
      />
      {showControls && (
        <div
          role="radiogroup"
          aria-label="Print finish"
          className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full bg-white/85 backdrop-blur border border-primary/10 shadow-sm p-0.5 text-[11px] font-semibold text-primary whitespace-nowrap max-w-[calc(100%-16px)]"
        >
          {Object.entries(FINISHES).map(([id, f]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={finish === id}
              title={f.hint}
              onClick={() => setFinish(id)}
              className={`${compact ? "px-2" : "px-2.5"} py-0.5 rounded-full transition ${finish === id ? "bg-primary text-white" : "hover:bg-primary/10"}`}
            >
              {f.label}
            </button>
          ))}
          <span className="w-px h-3.5 bg-primary/15 mx-0.5 shrink-0" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={showNames}
            title="Show which side is the front, back, sides, top and bottom"
            onClick={() => setNamesOn(!showNames)}
            className={`${compact ? "px-2" : "px-2.5"} py-0.5 rounded-full transition ${showNames ? "bg-accent text-white" : "hover:bg-primary/10"}`}
          >
            Names
          </button>
        </div>
      )}
      {showControls && (
        <div className={`absolute inset-x-2 bottom-2 flex items-center rounded-full bg-white/85 backdrop-blur border border-primary/10 shadow-sm text-[11px] font-semibold text-primary ${compact ? "gap-1 px-1.5 py-1" : "gap-2 px-3 py-1.5"}`}>
          <button
            type="button"
            onClick={() => setFoldTarget(0)}
            className={`px-2 py-0.5 rounded-full transition ${fold < 0.05 ? "bg-primary text-white" : "hover:bg-primary/10"}`}
          >
            Flat
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={fold}
            onChange={(e) => setFoldTarget(Number(e.target.value))}
            aria-label={model?.kind === "wrap" ? "Wrap the label" : "Fill the pack"}
            className="flex-1 min-w-0 accent-primary cursor-pointer"
          />
          <button
            type="button"
            onClick={() => setFoldTarget(1)}
            className={`px-2 py-0.5 rounded-full transition whitespace-nowrap ${fold > 0.95 ? "bg-primary text-white" : "hover:bg-primary/10"}`}
          >
            {doneLabel}
          </button>
          {!compact && (
            <>
              <button
                type="button"
                onClick={replay}
                title="Play the animation again"
                className="w-6 h-6 rounded-full flex items-center justify-center transition hover:bg-primary/10"
                aria-label="Play again"
              >
                ▶
              </button>
              <button
                type="button"
                onClick={() => setSpin((v) => !v)}
                title={spin ? "Stop spinning" : "Spin"}
                aria-pressed={spin}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition ${spin ? "bg-primary text-white" : "hover:bg-primary/10"}`}
              >
                ⟳
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
