// Draws a whole poster on a 2D canvas: background scene, the light, the
// surface, the product (already rendered in 3D) with a shadow and glow that
// follow the light, particles in front and behind for depth, and the words.
// Every size is relative to the poster, so the small live preview and the
// full-size export look the same.

import { mulberry32 } from "../random.js";
import { mix, rgba, luminance, basePlacement } from "./posterStyles.js";

// ---------- fonts ----------
const FONT_VARS = {
  Poppins: "--font-poppins",
  Inter: "--font-inter",
  "Playfair Display": "--font-playfair",
  "Abril Fatface": "--font-abril",
  "Great Vibes": "--font-great-vibes",
  "Bebas Neue": "--font-bebas",
  "DM Serif Display": "--font-dm-serif",
  Montserrat: "--font-montserrat",
  Anton: "--font-anton",
  Fredoka: "--font-fredoka",
  Pacifico: "--font-pacifico",
  Amiri: "--font-amiri",
  "Reem Kufi": "--font-reem-kufi",
  Lalezar: "--font-lalezar",
};

export function fontFamily(label) {
  if (typeof window === "undefined") return label;
  const v = FONT_VARS[label];
  if (v) {
    const val = getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    if (val) return val;
  }
  return `"${label}", sans-serif`;
}

// Make sure the poster fonts are downloaded before drawing (canvas does not wait)
export async function loadPosterFonts(spec) {
  if (typeof document === "undefined" || !document.fonts) return;
  const f = spec.fonts;
  const list = [
    [f.headWeight, f.head],
    [f.kickerWeight, f.kicker],
    [500, f.body],
    [400, f.script],
    [400, f.arabic],
  ].filter(([, fam]) => fam);
  await Promise.all(
    list.map(([w, fam]) => document.fonts.load(`${w || 400} 40px ${fontFamily(fam)}`, "AaBb أ").catch(() => null))
  );
}

function setFont(ctx, weight, size, label) {
  ctx.font = `${weight || 400} ${Math.max(1, Math.round(size))}px ${fontFamily(label)}`;
}

function tracking(ctx, px) {
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${px}px`;
}

function fitSize(ctx, text, label, weight, maxW, maxSize, minSize = 8) {
  let size = maxSize;
  setFont(ctx, weight, size, label);
  const w = ctx.measureText(text).width;
  if (w > maxW) size = Math.max(minSize, (size * maxW) / w);
  return size;
}

// Split into 1-3 lines so the headline is as big as possible
function bestLines(ctx, text, label, weight, maxW, maxSize, maxLines = 2) {
  const words = String(text).split(/\s+/).filter(Boolean);
  let best = { lines: [text], size: fitSize(ctx, text, label, weight, maxW, maxSize) };
  if (words.length < 2) return best;
  for (let n = 2; n <= Math.min(maxLines, words.length); n++) {
    // balanced split
    const per = Math.ceil(words.length / n);
    const lines = [];
    for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(" "));
    const size = Math.min(...lines.map((l) => fitSize(ctx, l, label, weight, maxW, maxSize)));
    if (size > best.size * 1.18) best = { lines, size };
  }
  return best;
}

function kidsInk(P) {
  return mix(P.bg3, "#000000", 0.35);
}

function caseOf(spec, t) {
  return spec.headCase === "upper" ? String(t).toUpperCase() : t;
}

// ---------- placement and light ----------
// user = { zoom (1 = 100%), dx, dy (0..1 of the poster) }
export function computePlacement(spec, shape, W, H, user = {}, productAspect = 0.75) {
  const base = basePlacement(spec, shape);
  const zoom = user.zoom || 1;
  const h = base.h * zoom * H;
  const w = h * productAspect;
  const cx = (base.cx + (user.dx || 0)) * W;
  const floorY = (base.floor + (user.dy || 0)) * H;
  return { cx, floorY, w, h, x: cx - w / 2, y: floorY - h, baseH: base.h };
}

// Light direction on the product, from where the light is in the poster
// compared with where the product stands.
export function lightForProduct(spec, W, H, place) {
  const L = spec.light;
  const lx = L.x * W - place.cx;
  const ly = L.y * H - (place.floorY - place.h * 0.55);
  const len = Math.hypot(lx, ly) || 1;
  const v = { x: lx / len, y: ly / len }; // screen space, y down
  const side = 1 - L.front * 0.6;
  return {
    v,
    dir: { x: v.x * side, y: -v.y * side, z: L.front },
    color: L.color,
    intensity: L.intensity,
    rim: L.rim,
    rimIntensity: L.rimIntensity,
    sky: L.sky,
    ground: L.ground,
    fill: L.fill,
  };
}

export function describeLight(spec, light) {
  const { v } = light;
  const h = v.x < -0.35 ? "left" : v.x > 0.35 ? "right" : "";
  const vert = v.y < -0.35 ? "top" : v.y > 0.35 ? "bottom" : "";
  const where = vert && h ? `${vert} ${h}` : vert || h || "front";
  const [r, , b] = [1, 3, 5].map((i) => parseInt(String(spec.light.color).slice(i, i + 2), 16));
  const warm = r - b > 20 ? "warm" : "soft white";
  return `${warm} light from the ${where}`;
}

// ---------- small drawing helpers ----------
function blurred(ctx, px, fn) {
  ctx.save();
  if (px > 0.5 && "filter" in ctx) ctx.filter = `blur(${px}px)`;
  fn();
  ctx.restore();
}

function radial(ctx, x, y, r, stops) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(1, r));
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function makeLayer(W, H) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W));
  c.height = Math.max(1, Math.round(H));
  return c;
}

function star4(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.22;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function heart(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.35);
  ctx.bezierCurveTo(x - r * 1.1, y - r * 0.4, x - r * 0.45, y - r * 1.1, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.45, y - r * 1.1, x + r * 1.1, y - r * 0.4, x, y + r * 0.35);
  ctx.fill();
}

function leaf(ctx, x, y, r, a, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.quadraticCurveTo(0, -r * 0.6, r, 0);
  ctx.quadraticCurveTo(0, r * 0.6, -r, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, 0);
  ctx.lineTo(r * 0.85, 0);
  ctx.stroke();
  ctx.restore();
}

// ---------- background scenes ----------
function drawBackground(ctx, W, H, spec, place, rng) {
  const P = spec.palette;
  const M = Math.min(W, H);
  const Lx = spec.light.x * W;
  const Ly = spec.light.y * H;

  // Base gradient
  let g;
  if (spec.scene === "gradient") {
    g = ctx.createLinearGradient(Lx < W / 2 ? 0 : W, 0, Lx < W / 2 ? W : 0, H);
  } else {
    g = ctx.createLinearGradient(0, 0, 0, H);
  }
  g.addColorStop(0, P.bg1);
  g.addColorStop(0.55, P.bg2);
  g.addColorStop(1, P.bg3);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const pcx = place.cx;
  const pcy = place.floorY - place.h * 0.5;

  if (spec.scene === "spotlight") {
    // Glow round the light, then a soft cone of light down onto the product
    radial(ctx, Lx, Ly, M * 0.9, [[0, rgba(spec.light.color, 0.35)], [0.5, rgba(P.accent, 0.08)], [1, rgba(P.accent, 0)]]);
    blurred(ctx, M * 0.04, () => {
      const g2 = ctx.createLinearGradient(Lx, Ly, pcx, place.floorY);
      g2.addColorStop(0, rgba(spec.light.color, 0.32));
      g2.addColorStop(1, rgba(spec.light.color, 0.02));
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.moveTo(Lx - M * 0.03, Ly);
      ctx.lineTo(Lx + M * 0.03, Ly);
      ctx.lineTo(pcx + place.w * 1.25, place.floorY + place.h * 0.05);
      ctx.lineTo(pcx - place.w * 1.25, place.floorY + place.h * 0.05);
      ctx.closePath();
      ctx.fill();
    });
    // Warm haze behind the product
    radial(ctx, pcx, pcy, place.h * 1.1, [[0, rgba(P.accent, 0.22)], [1, rgba(P.accent, 0)]]);
  } else if (spec.scene === "bokeh") {
    radial(ctx, W * 0.5, pcy, M * 0.85, [[0, rgba(P.bg1, 0.9)], [0.45, rgba(P.bg2, 0.35)], [1, rgba(P.bg3, 0)]]);
    // Rays from the light
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rng() * 0.2;
      ctx.fillStyle = rgba("#FFFFFF", 0.035);
      ctx.beginPath();
      ctx.moveTo(Lx, Ly);
      ctx.lineTo(Lx + Math.cos(a) * M * 1.6, Ly + Math.sin(a) * M * 1.6);
      ctx.lineTo(Lx + Math.cos(a + 0.09) * M * 1.6, Ly + Math.sin(a + 0.09) * M * 1.6);
      ctx.fill();
    }
    ctx.restore();
    drawBokeh(ctx, W, H, P.bokeh, rng, 26, M, false);
  } else if (spec.scene === "gradient") {
    // Soft rings round the product and a beam of light from the side
    ctx.save();
    ctx.strokeStyle = rgba("#FFFFFF", 0.08);
    for (let i = 1; i <= 4; i++) {
      ctx.lineWidth = M * 0.004 * i;
      ctx.beginPath();
      ctx.arc(pcx, pcy, place.h * (0.45 + i * 0.22), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    blurred(ctx, M * 0.05, () => {
      const g2 = ctx.createLinearGradient(Lx, Ly, pcx, pcy);
      g2.addColorStop(0, rgba("#FFFFFF", 0.28));
      g2.addColorStop(1, rgba("#FFFFFF", 0));
      ctx.fillStyle = g2;
      ctx.beginPath();
      const nx = -(pcy - Ly);
      const ny = pcx - Lx;
      const nl = Math.hypot(nx, ny) || 1;
      ctx.moveTo(Lx + (nx / nl) * M * 0.05, Ly + (ny / nl) * M * 0.05);
      ctx.lineTo(Lx - (nx / nl) * M * 0.05, Ly - (ny / nl) * M * 0.05);
      ctx.lineTo(pcx - (nx / nl) * place.h * 0.7, pcy - (ny / nl) * place.h * 0.7);
      ctx.lineTo(pcx + (nx / nl) * place.h * 0.7, pcy + (ny / nl) * place.h * 0.7);
      ctx.fill();
    });
    radial(ctx, pcx, pcy, place.h, [[0, rgba(P.accent, 0.25)], [1, rgba(P.accent, 0)]]);
  } else if (spec.scene === "soft") {
    // A big soft disc behind the product and soft daylight from the window side
    blurred(ctx, M * 0.01, () => {
      ctx.fillStyle = rgba(P.accent, 0.08);
      ctx.beginPath();
      ctx.arc(pcx + (W * 0.5 - pcx) * 0.2, pcy - place.h * 0.1, place.h * 0.95, 0, Math.PI * 2);
      ctx.fill();
    });
    radial(ctx, Lx, Ly, M * 1.1, [[0, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]]);
  } else if (spec.scene === "sky") {
    // Sun, clouds and rolling hills
    radial(ctx, Lx, Ly + M * 0.06, M * 0.55, [[0, "rgba(255,250,210,0.95)"], [0.18, "rgba(255,236,150,0.7)"], [1, "rgba(255,236,150,0)"]]);
    for (let i = 0; i < 5; i++) {
      const cx = rng() * W;
      const cy = H * (0.08 + rng() * 0.35);
      const s = M * (0.05 + rng() * 0.05);
      blurred(ctx, s * 0.06, () => {
        ctx.fillStyle = `rgba(255,255,255,${0.55 + rng() * 0.35})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, s * 1.8, s * 0.7, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - s * 0.7, cy - s * 0.35, s * 0.8, s * 0.7, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + s * 0.5, cy - s * 0.5, s * 1, s * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
}

function drawBokeh(ctx, W, H, colors, rng, n, M, front) {
  for (let i = 0; i < n; i++) {
    const x = rng() * W;
    const y = rng() * H * (front ? 1 : 0.85);
    const r = M * (front ? 0.04 + rng() * 0.07 : 0.015 + rng() * 0.06);
    const c = colors[Math.floor(rng() * colors.length)];
    blurred(ctx, r * (front ? 0.35 : 0.12 + rng() * 0.25), () => {
      ctx.globalCompositeOperation = "screen";
      radial(ctx, x, y, r, [[0, rgba(c, 0.5)], [0.8, rgba(c, 0.28)], [1, rgba(c, 0)]]);
    });
  }
}

// Giant soft word behind everything (Modern)
function drawGiantWord(ctx, W, H, spec, place) {
  if (spec.style !== "Modern") return;
  const word = (spec.text.brand || spec.text.headline || "").split(/\s+/)[0]?.toUpperCase();
  if (!word) return;
  ctx.save();
  const size = fitSize(ctx, word, spec.fonts.head, spec.fonts.headWeight, W * 1.15, H * 0.55);
  setFont(ctx, spec.fonts.headWeight, size, spec.fonts.head);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(1, size * 0.012);
  ctx.strokeStyle = rgba("#FFFFFF", 0.16);
  ctx.fillStyle = rgba("#FFFFFF", 0.05);
  const y = place.floorY - place.h * 0.55;
  ctx.fillText(word, W / 2, y);
  ctx.strokeText(word, W / 2, y);
  ctx.restore();
}

// ---------- surfaces ----------
function drawSurface(ctx, W, H, spec, place) {
  const P = spec.palette;
  const M = Math.min(W, H);
  const fy = place.floorY;
  if (spec.surface === "glossy" || spec.surface === "floor") {
    const g = ctx.createLinearGradient(0, fy - place.h * 0.08, 0, H);
    g.addColorStop(0, rgba(P.floor, 0));
    g.addColorStop(0.25, rgba(P.floor, spec.surface === "glossy" ? 0.85 : 0.45));
    g.addColorStop(1, rgba(mix(P.floor, "#000000", 0.25), spec.surface === "glossy" ? 1 : 0.6));
    ctx.fillStyle = g;
    ctx.fillRect(0, fy - place.h * 0.08, W, H - fy + place.h * 0.08);
    // Light pool on the floor
    ctx.save();
    ctx.translate(place.cx, fy);
    ctx.scale(1, 0.18);
    radial(ctx, 0, 0, place.w * 1.6, [[0, rgba(spec.light.color, 0.28)], [1, rgba(spec.light.color, 0)]]);
    ctx.restore();
  } else if (spec.surface === "podium") {
    const rw = place.w * 0.95;
    const rh = rw * 0.2;
    const depth = M * 0.07;
    const top = fy + rh * 0.15;
    // body
    const gb = ctx.createLinearGradient(place.cx - rw, 0, place.cx + rw, 0);
    const lit = spec.light.x * W < place.cx;
    gb.addColorStop(0, mix(P.floor, lit ? P.accent : "#000", lit ? 0.25 : 0.4));
    gb.addColorStop(0.5, mix(P.floor, "#000", 0.1));
    gb.addColorStop(1, mix(P.floor, lit ? "#000" : P.accent, lit ? 0.45 : 0.25));
    ctx.fillStyle = gb;
    ctx.beginPath();
    ctx.ellipse(place.cx, top + depth, rw, rh, 0, 0, Math.PI);
    ctx.lineTo(place.cx - rw, top);
    ctx.ellipse(place.cx, top, rw, rh, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();
    // top face
    const gt = ctx.createRadialGradient(place.cx, top, 0, place.cx, top, rw);
    gt.addColorStop(0, mix(P.floor, P.accent, 0.25));
    gt.addColorStop(1, mix(P.floor, "#000", 0.15));
    ctx.fillStyle = gt;
    ctx.beginPath();
    ctx.ellipse(place.cx, top, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(P.accent, 0.35);
    ctx.lineWidth = Math.max(1, M * 0.0015);
    ctx.beginPath();
    ctx.ellipse(place.cx, top, rw, rh, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    // floor below the podium
    radial(ctx, place.cx, top + depth + rh, rw * 1.6, [[0, rgba("#000000", 0.35)], [1, rgba("#000000", 0)]]);
  } else if (spec.surface === "glow") {
    ctx.save();
    ctx.translate(place.cx, fy);
    ctx.scale(1, 0.22);
    radial(ctx, 0, 0, place.w * 1.7, [[0, rgba("#FFFFFF", 0.35)], [0.4, rgba(spec.palette.accent, 0.2)], [1, rgba(spec.palette.accent, 0)]]);
    ctx.restore();
  } else if (spec.surface === "hill") {
    const fun = spec.palette;
    const layers = [
      { y: fy - place.h * 0.12, amp: M * 0.05, c1: mix(fun.bg3, "#7ED957", 0.55), c2: mix(fun.bg3, "#3FAE5A", 0.6) },
      { y: fy - place.h * 0.02, amp: M * 0.035, c1: "#8EE27A", c2: "#4CB860" },
    ];
    for (const L of layers) {
      blurred(ctx, M * 0.002, () => {
        const g = ctx.createLinearGradient(0, L.y - L.amp, 0, H);
        g.addColorStop(0, L.c1);
        g.addColorStop(1, L.c2);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += W / 40) {
          ctx.lineTo(x, L.y + Math.sin((x / W) * Math.PI * 2.2 + L.amp) * L.amp);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fill();
      });
    }
  }
}

// Podium top is a little lower than the floor line; product stands on it
function floorFor(spec, place) {
  return place.floorY;
}

// ---------- product with its shadow, glow, reflection and light wrap ----------
function drawProduct(ctx, W, H, spec, place, light, product) {
  const M = Math.min(W, H);
  const { x, y, w, h } = place;
  const fy = floorFor(spec, place);
  const v = light.v;
  const darkBg = luminance(spec.palette.bg2) < 0.2;

  // Silhouette of the product, for shadows
  const sil = makeLayer(w, h);
  const sctx = sil.getContext("2d");
  sctx.drawImage(product, 0, 0, w, h);
  sctx.globalCompositeOperation = "source-in";
  sctx.fillStyle = "#000";
  sctx.fillRect(0, 0, w, h);

  // Glow behind the product (the light around it)
  const glowA = { Premium: 0.3, Festive: 0.55, Modern: 0.3, Minimal: 0.0, Kids: 0.35 }[spec.style] ?? 0.25;
  if (glowA > 0) {
    radial(ctx, place.cx - v.x * w * 0.15, y + h * 0.45, Math.max(w, h) * 0.85, [[0, rgba(spec.light.rim || spec.light.color, glowA)], [1, rgba(spec.light.rim || spec.light.color, 0)]]);
  }

  // Cast shadow: lies on the floor, falls away from the light
  {
    const shear = -v.x * 0.9; // light from the left -> shadow goes right
    const k = v.y < 0.4 ? 0.28 + 0.2 * (1 - Math.min(1, Math.abs(v.y))) : -0.3; // flat, going back
    const shadowAlpha = darkBg ? 0.55 : 0.32;
    blurred(ctx, M * 0.012, () => {
      ctx.globalAlpha = shadowAlpha;
      // x' = x + shear*(fy - y),  y' = fy - k*(fy - y)
      ctx.setTransform(1, 0, -shear, k, shear * fy, fy * (1 - k));
      ctx.drawImage(sil, x, y, w, h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    });
    // Contact shadow right under the product
    blurred(ctx, M * 0.006, () => {
      ctx.save();
      ctx.translate(place.cx - v.x * w * 0.06, fy - h * 0.01);
      ctx.scale(1, 0.12);
      radial(ctx, 0, 0, w * 0.62, [[0, `rgba(0,0,0,${darkBg ? 0.75 : 0.5})`], [0.7, "rgba(0,0,0,0.12)"], [1, "rgba(0,0,0,0)"]]);
      ctx.restore();
    });
  }

  // Reflection on a glossy floor
  if (spec.surface === "glossy") {
    const ref = makeLayer(w, h);
    const rctx = ref.getContext("2d");
    rctx.translate(0, h);
    rctx.scale(1, -1);
    rctx.drawImage(product, 0, 0, w, h);
    rctx.setTransform(1, 0, 0, 1, 0, 0);
    rctx.globalCompositeOperation = "destination-in";
    const g = rctx.createLinearGradient(0, 0, 0, h * 0.45);
    g.addColorStop(0, "rgba(0,0,0,0.32)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    rctx.fillStyle = g;
    rctx.fillRect(0, 0, w, h);
    blurred(ctx, M * 0.002, () => ctx.drawImage(ref, x, fy - h * 0.015, w, h));
  }

  // The product, with a touch of the scene's light colour on the lit side
  // and the scene's shade on the far side, so it sits IN the poster.
  const lit = makeLayer(w, h);
  const lctx = lit.getContext("2d");
  lctx.drawImage(product, 0, 0, w, h);
  lctx.globalCompositeOperation = "source-atop";
  const gx1 = w / 2 + v.x * w * 0.6;
  const gy1 = h / 2 + v.y * h * 0.6;
  const g = lctx.createLinearGradient(gx1, gy1, w - gx1, h - gy1);
  g.addColorStop(0, rgba(spec.light.color, 0.16));
  g.addColorStop(0.5, rgba(spec.light.color, 0));
  g.addColorStop(1, rgba(mix(spec.palette.bg3, "#000000", 0.3), darkBg ? 0.22 : 0.1));
  lctx.fillStyle = g;
  lctx.fillRect(0, 0, w, h);
  // ambient colour of the scene (very light)
  lctx.fillStyle = rgba(spec.palette.bg2, 0.05);
  lctx.fillRect(0, 0, w, h);
  ctx.drawImage(lit, x, y, w, h);
}

// ---------- particles ----------
function drawParticles(ctx, W, H, spec, place, rng, front) {
  const kind = spec.particles;
  if (!kind) return;
  const M = Math.min(W, H);
  const P = spec.palette;
  const count = front ? 10 : 40;
  const fun = P.fun || P.bokeh || ["#FFD36E", "#FF7AB6", "#7BD3FF", "#FFFFFF", "#9BE08F"];
  ctx.save();
  for (let i = 0; i < count; i++) {
    let px = rng() * W;
    let py = rng() * H;
    // keep away from the product's face (it should stay clean)
    if (Math.abs(px - place.cx) < place.w * 0.45 && py > place.y && py < place.floorY) px += (px < place.cx ? -1 : 1) * place.w * 0.6;
    const r = M * (front ? 0.018 + rng() * 0.03 : 0.004 + rng() * 0.012);
    const blur = front ? r * 0.35 : rng() < 0.3 ? r * 0.3 : 0;
    blurred(ctx, blur, () => {
      if (kind === "gold") {
        ctx.globalCompositeOperation = "screen";
        radial(ctx, px, py, r * 1.6, [[0, rgba(P.accent, 0.9)], [0.35, rgba(P.accent, 0.4)], [1, rgba(P.accent, 0)]]);
      } else if (kind === "confetti") {
        ctx.translate(px, py);
        ctx.rotate(rng() * Math.PI);
        ctx.fillStyle = fun[Math.floor(rng() * fun.length)];
        if (rng() < 0.6) ctx.fillRect(-r, -r * 0.35, r * 2, r * 0.7);
        else {
          ctx.lineWidth = r * 0.45;
          ctx.strokeStyle = ctx.fillStyle;
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.2, 0, Math.PI * 0.9);
          ctx.stroke();
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else if (kind === "snow") {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(px, py, r * 0.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === "stars") {
        ctx.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.95)" : rgba(P.accent === "#FFFFFF" ? "#FFE27A" : P.accent, 0.95);
        star4(ctx, px, py, r * 1.6);
      } else if (kind === "hearts") {
        ctx.fillStyle = rgba(rng() < 0.5 ? "#FF6B9A" : "#FFB3C7", 0.85);
        heart(ctx, px, py, r * 1.4);
      } else if (kind === "leaves") {
        leaf(ctx, px, py, r * 1.8, rng() * Math.PI, rng() < 0.5 ? "rgba(76,160,80,0.85)" : "rgba(140,200,90,0.85)");
      } else if (kind === "bubbles") {
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = Math.max(1, r * 0.12);
        ctx.beginPath();
        ctx.arc(px, py, r * 1.3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.beginPath();
        ctx.arc(px - r * 0.45, py - r * 0.45, r * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === "sunflare" && !front && i < 6) {
        const Lx = spec.light.x * W;
        const Ly = spec.light.y * H;
        const t = 0.25 + i * 0.22;
        const fx = Lx + (W / 2 - Lx) * t * 1.6;
        const fy = Ly + (H / 2 - Ly) * t * 1.6;
        ctx.globalCompositeOperation = "screen";
        radial(ctx, fx, fy, M * (0.02 + rng() * 0.05), [[0, "rgba(255,240,200,0.35)"], [1, "rgba(255,240,200,0)"]]);
      }
    });
  }
  ctx.restore();
  if (front && spec.scene === "bokeh") drawBokeh(ctx, W, H, P.bokeh, rng, 5, M, true);
}

// ---------- words ----------
function drawText(ctx, W, H, spec, place, shape, phase) {
  const T = spec.text;
  const P = spec.palette;
  const F = spec.fonts;
  const M = Math.min(W, H);
  const circle = shape === "circle";
  const m = circle ? W * 0.17 : M * 0.075;
  const layout = spec.layout;
  const softShadow = (blur, a = 0.35) => {
    ctx.shadowColor = `rgba(0,0,0,${a})`;
    ctx.shadowBlur = blur;
    ctx.shadowOffsetY = blur * 0.25;
  };
  const noShadow = () => {
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  };
  ctx.save();
  ctx.textBaseline = "alphabetic";
  const darkText = luminance(P.text) < 0.3;
  const headline = caseOf(spec, T.headline);

  // ---- "behind": giant headline behind the product
  if (layout === "behind") {
    // Small words on top (brand, kicker): measure them first, so the big
    // headline always starts below them.
    const topY = m + M * 0.02;
    const brandS = T.brand ? fitSize(ctx, T.brand.toUpperCase(), F.kicker, F.kickerWeight, W - m * 2, M * 0.032) : 0;
    const kickS = T.kicker ? fitSize(ctx, T.kicker, F.kicker, F.kickerWeight, W - m * 2.4, M * 0.024) : 0;
    const headerBottom = topY + brandS * 1.9 + kickS * 1.9 + M * 0.015;
    if (phase === "behind") {
      const maxW = W - m * 2;
      // room between the header and a little below the product's top
      const limit = place.y + Math.min(place.h * 0.14, M * 0.05);
      const room = Math.max(M * 0.08, limit - headerBottom);
      let best = bestLines(ctx, headline, F.head, F.headWeight, maxW, Math.min(H * (shape === "wide" ? 0.3 : 0.2), room * 0.9), 2);
      if (best.size * 0.92 * best.lines.length > room) {
        const one = bestLines(ctx, headline, F.head, F.headWeight, maxW, room * 0.9, 1);
        if (one.size > best.size * 0.8) best = one;
      }
      setFont(ctx, F.headWeight, best.size, F.head);
      ctx.textAlign = "center";
      ctx.fillStyle = spec.style === "Kids" ? "#FFFFFF" : P.text;
      if (spec.style === "Kids") softShadow(best.size * 0.12, 0.25);
      const lineH = best.size * 0.92;
      // The words sit just above the product and dip behind its top, so the
      // product looks like it stands in front of them (depth).
      const bottom = Math.max(headerBottom + lineH * best.lines.length, place.y + Math.min(place.h * 0.14, best.size * 0.3));
      const top = Math.max(headerBottom, bottom - lineH * best.lines.length);
      best.lines.forEach((ln, i) => ctx.fillText(ln, W / 2, top + lineH * (i + 0.86)));
      noShadow();
    } else {
      // kicker + brand top, cta bottom
      let ty = topY;
      ctx.textAlign = "center";
      if (T.brand) {
        const s = fitSize(ctx, T.brand.toUpperCase(), F.kicker, F.kickerWeight, W - m * 2, M * 0.032);
        setFont(ctx, F.kickerWeight, s, F.kicker);
        tracking(ctx, s * 0.35);
        ctx.fillStyle = spec.style === "Kids" ? kidsInk(P) : P.textSoft;
        ctx.fillText(T.brand.toUpperCase(), W / 2, ty + s);
        tracking(ctx, 0);
        ty += s * 1.9;
      }
      if (T.kicker) {
        const s = fitSize(ctx, T.kicker, F.kicker, F.kickerWeight, W - m * 2.4, M * 0.024);
        setFont(ctx, F.kickerWeight, s, F.kicker);
        tracking(ctx, s * 0.3);
        ctx.fillStyle = spec.style === "Kids" ? kidsInk(P) : P.accent;
        ctx.fillText(T.kicker, W / 2, ty + s);
        tracking(ctx, 0);
      }
      drawBottomLine(ctx, W, H, spec, place, m, shape);
    }
    ctx.restore();
    return;
  }
  if (phase === "behind") {
    ctx.restore();
    return;
  }

  // ---- "split": text block on one side
  if (layout === "split") {
    const onLeft = place.cx > W / 2;
    const colW = shape === "wide" ? W * 0.46 - m : W - m * 2;
    const x0 = onLeft ? m : W - m - colW;
    const align = shape === "wide" ? (onLeft ? "left" : "right") : "left";
    const ax = align === "left" ? x0 : x0 + colW;
    ctx.textAlign = align;
    let ty = shape === "wide" ? H * 0.24 : m + M * 0.02;
    if (T.brand) {
      const s = fitSize(ctx, T.brand.toUpperCase(), F.kicker, F.kickerWeight, colW, M * 0.024);
      setFont(ctx, F.kickerWeight, s, F.kicker);
      tracking(ctx, s * 0.35);
      ctx.fillStyle = P.textSoft;
      ctx.fillText(T.brand.toUpperCase(), ax, ty + s);
      tracking(ctx, 0);
      ty += s * 2.2;
    }
    if (T.kicker) {
      const s = fitSize(ctx, T.kicker, F.kicker, F.kickerWeight, colW, M * 0.026);
      setFont(ctx, F.kickerWeight, s, F.kicker);
      tracking(ctx, s * 0.3);
      ctx.fillStyle = spec.style === "Kids" ? kidsInk(P) : P.accent;
      ctx.fillText(T.kicker, ax, ty + s);
      tracking(ctx, 0);
      ty += s * 2;
    }
    const best = bestLines(ctx, headline, F.head, F.headWeight, colW, M * (shape === "wide" ? 0.15 : 0.12), 3);
    setFont(ctx, F.headWeight, best.size, F.head);
    ctx.fillStyle = P.text;
    if (!darkText) softShadow(best.size * 0.15, 0.25);
    best.lines.forEach((ln) => {
      ty += best.size * 0.95;
      ctx.fillText(ln, ax, ty);
    });
    noShadow();
    ty += best.size * 0.45;
    if (T.arabic && F.arabic) {
      const s = M * 0.05;
      setFont(ctx, 700, s, F.arabic);
      ctx.fillStyle = P.accent;
      ctx.fillText(T.arabic, ax, ty + s);
      ty += s * 1.5;
    }
    if (T.sub) {
      const s = fitSize(ctx, T.sub, F.body, 500, colW, M * 0.03);
      setFont(ctx, 500, s, F.body);
      ctx.fillStyle = P.textSoft;
      ctx.fillText(T.sub, ax, ty + s);
      ty += s * 2.2;
    }
    if (T.cta) {
      const s = M * 0.026;
      setFont(ctx, 700, s, F.body);
      ctx.fillStyle = P.text;
      ctx.fillText(T.cta, ax, ty + s);
      // thin accent underline
      const tw = ctx.measureText(T.cta).width;
      ctx.fillStyle = P.accent;
      const ux = align === "left" ? ax : ax - tw;
      ctx.fillRect(ux, ty + s * 1.45, Math.min(tw, s * 4), Math.max(1, s * 0.12));
    }
    drawOffer(ctx, W, H, spec, place, M);
    ctx.restore();
    return;
  }

  // ---- "center": headline on top, product in the middle, line at the bottom
  ctx.textAlign = "center";
  let ty = m + (circle ? M * 0.02 : 0);
  const colW = W - m * 2;
  if (T.kicker) {
    const s = fitSize(ctx, T.kicker, F.kicker, F.kickerWeight, colW * 0.9, M * 0.024);
    setFont(ctx, F.kickerWeight, s, F.kicker);
    tracking(ctx, s * 0.32);
    ctx.fillStyle = spec.style === "Kids" ? kidsInk(P) : P.accent;
    ctx.fillText(T.kicker, W / 2, ty + s);
    tracking(ctx, 0);
    ty += s * 1.9;
  }
  const subRoom = (T.sub ? M * 0.05 : 0) + (T.arabic ? M * 0.06 : 0);
  const room = Math.max(M * 0.05, place.y - ty - M * 0.03 - subRoom);
  const best = bestLines(ctx, headline, F.head, F.headWeight, colW, Math.min(M * 0.13, room * 0.55), 2);
  setFont(ctx, F.headWeight, best.size, F.head);
  if (spec.style === "Kids") {
    softShadow(best.size * 0.1, 0.3);
    const fun = P.fun || ["#FFFFFF"];
    best.lines.forEach((ln, li) => {
      ty += best.size * 0.95;
      // each word a happy colour
      const words = ln.split(" ");
      const widths = words.map((wd) => ctx.measureText(wd + " ").width);
      let cx = W / 2 - widths.reduce((a, b) => a + b, 0) / 2;
      ctx.textAlign = "left";
      words.forEach((wd, wi) => {
        ctx.fillStyle = "#FFFFFF";
        ctx.lineWidth = best.size * 0.12;
        ctx.strokeStyle = fun[(wi + li * 2) % fun.length];
        ctx.lineJoin = "round";
        ctx.strokeText(wd, cx, ty);
        ctx.fillText(wd, cx, ty);
        cx += widths[wi];
      });
      ctx.textAlign = "center";
    });
  } else {
    ctx.fillStyle = P.text;
    if (!darkText) softShadow(best.size * 0.18, 0.3);
    best.lines.forEach((ln) => {
      ty += best.size * 0.95;
      ctx.fillText(ln, W / 2, ty);
    });
  }
  noShadow();
  ty += best.size * 0.4;
  if (T.arabic && F.arabic) {
    const s = M * 0.04;
    setFont(ctx, 700, s, F.arabic);
    ctx.fillStyle = P.accent;
    ctx.fillText(T.arabic, W / 2, ty + s);
    ty += s * 1.4;
  }
  const subSize = fitSize(ctx, T.sub || "", F.body, 500, colW * 0.9, M * 0.028);
  if (T.sub && ty + subSize * 1.3 < place.y - M * 0.01) {
    const s = subSize;
    setFont(ctx, 500, s, F.body);
    ctx.fillStyle = P.textSoft;
    ctx.fillText(T.sub, W / 2, ty + s);
  }
  drawBottomLine(ctx, W, H, spec, place, m, shape);
  drawOffer(ctx, W, H, spec, place, M);
  ctx.restore();
}

function drawBottomLine(ctx, W, H, spec, place, m, shape) {
  const T = spec.text;
  const P = spec.palette;
  const F = spec.fonts;
  const M = Math.min(W, H);
  ctx.textAlign = "center";
  const by = H - m * (shape === "circle" ? 0.75 : 0.85);
  const s = M * 0.027;
  if (T.cta) {
    setFont(ctx, spec.style === "Kids" ? 700 : 600, s, spec.style === "Kids" ? F.head : F.body);
    ctx.fillStyle = spec.surface === "hill" ? "#FFFFFF" : P.text;
    if (spec.surface === "hill") {
      ctx.shadowColor = "rgba(0,0,0,0.25)";
      ctx.shadowBlur = s * 0.4;
    }
    const line = T.brand && spec.layout !== "behind" ? `${T.cta}  ·  ${T.brand}` : T.cta;
    ctx.fillText(line, W / 2, by);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
  }
  if (spec.layout === "behind") drawOffer(ctx, W, H, spec, place, M);
}

// Offer ("30% OFF", "SALE"): bright glowing words near the product, no hard badge
function drawOffer(ctx, W, H, spec, place, M) {
  const offer = spec.text.offer;
  if (!offer) return;
  const P = spec.palette;
  ctx.save();
  const s = M * 0.06;
  const x = Math.min(W - M * 0.1, place.x + place.w + s * 0.6);
  const y = place.y + place.h * 0.18;
  ctx.translate(x, y);
  ctx.rotate(-0.12);
  radial(ctx, 0, 0, s * 2.2, [[0, rgba(P.accent, 0.55)], [1, rgba(P.accent, 0)]]);
  setFont(ctx, 800, s, spec.fonts.head === "Fredoka" ? "Fredoka" : "Montserrat");
  ctx.textAlign = "center";
  ctx.fillStyle = luminance(P.accent) > 0.5 && luminance(P.bg2) > 0.5 ? P.text : "#FFFFFF";
  ctx.shadowColor = "rgba(0,0,0,0.3)";
  ctx.shadowBlur = s * 0.3;
  const parts = offer.split(" ");
  if (parts.length > 1) {
    ctx.fillText(parts[0], 0, 0);
    setFont(ctx, 800, s * 0.55, "Montserrat");
    ctx.fillText(parts.slice(1).join(" "), 0, s * 0.62);
  } else ctx.fillText(offer, 0, s * 0.3);
  ctx.restore();
}

// ---------- finish: vignette and film grain ----------
let grainTile = null;
function getGrain() {
  if (grainTile) return grainTile;
  grainTile = makeLayer(160, 160);
  const g = grainTile.getContext("2d");
  const img = g.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return grainTile;
}

function drawFinish(ctx, W, H, spec) {
  const dark = luminance(spec.palette.bg2) < 0.2;
  const g = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${dark ? 0.45 : spec.style === "Minimal" ? 0.05 : 0.18})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = dark ? 0.05 : 0.035;
  ctx.globalCompositeOperation = "overlay";
  ctx.fillStyle = ctx.createPattern(getGrain(), "repeat");
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// ---------- the whole poster ----------
// product = canvas from renderProductView (or null while it loads)
export function drawPoster(ctx, W, H, spec, { product, place, light, shape }) {
  const rng = mulberry32(spec.seed);
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  drawBackground(ctx, W, H, spec, place, rng);
  drawGiantWord(ctx, W, H, spec, place);
  drawParticles(ctx, W, H, spec, place, mulberry32(spec.seed + 7), false);
  drawText(ctx, W, H, spec, place, shape, "behind");
  drawSurface(ctx, W, H, spec, place);
  if (product) drawProduct(ctx, W, H, spec, place, light, product);
  drawParticles(ctx, W, H, spec, place, mulberry32(spec.seed + 13), true);
  drawText(ctx, W, H, spec, place, shape, "front");
  drawFinish(ctx, W, H, spec);
  if (shape === "circle") {
    ctx.globalCompositeOperation = "destination-in";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---------- layout guide (sent to the AI) ----------
// Just the user's product at its angle, size and place on a soft plain
// backdrop in the style's colours, with a contact shadow. The AI paints the
// real scene around it and re-renders the box in that scene.
export function drawGuide(ctx, W, H, spec, { product, place, light, shape }) {
  const P = spec.palette;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, P.bg1);
  g.addColorStop(1, P.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (product) {
    const M = Math.min(W, H);
    const v = light.v;
    blurred(ctx, M * 0.006, () => {
      ctx.translate(place.cx - v.x * place.w * 0.06, place.floorY - place.h * 0.01);
      ctx.scale(1, 0.12);
      radial(ctx, 0, 0, place.w * 0.62, [[0, "rgba(0,0,0,0.45)"], [0.7, "rgba(0,0,0,0.1)"], [1, "rgba(0,0,0,0)"]]);
    });
    ctx.drawImage(product, place.x, place.y, place.w, place.h);
  }
  if (shape === "circle") {
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
