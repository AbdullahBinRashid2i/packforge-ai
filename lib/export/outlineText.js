// Turns the text of a Fabric canvas into vector outlines (paths) at export.
//
// Why: an SVG or PDF only names a font ("Anton", "Montserrat"...). The fonts
// in the editor come from the web page, so a viewer or printer that does not
// have them installed swaps in another font (often Times). Other letters have
// other widths, so the text moves, wraps and spills off panels. Outlined text
// carries the real letter shapes, so the file looks the same everywhere.
//
// How: we read the exact font files the page loaded (the @font-face rules),
// open them with fontkit, and draw each letter at the same spot Fabric uses
// on the canvas. Text whose font cannot be found stays as normal text.

import * as fabric from "fabric";

const GENERIC_FAMILIES = new Set([
  "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui",
  "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "emoji", "math",
]);

// Browsers slant a font that has no italic by about this much
const FAKE_ITALIC_SKEW = 0.2;

let fontkitPromise = null;
const fontFileCache = new Map(); // url -> Promise<fontkit font | null>
const loadedFonts = new Map(); // url -> fontkit font
const variationCache = new Map(); // url|weight -> font instance

function loadFontkit() {
  if (!fontkitPromise) {
    fontkitPromise = import("fontkit").then((m) => m.default || m);
  }
  return fontkitPromise;
}

function stripQuotes(s) {
  return String(s || "").trim().replace(/^['"]|['"]$/g, "").trim();
}

export function splitFamilyList(fontFamily) {
  return String(fontFamily || "")
    .split(",")
    .map(stripQuotes)
    .filter(Boolean);
}

function parseWeight(w) {
  if (w === undefined || w === null || w === "") return 400;
  const s = String(w).trim().toLowerCase();
  if (s === "normal") return 400;
  if (s === "bold") return 700;
  if (s === "bolder") return 700;
  if (s === "lighter") return 300;
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? n : 400;
}

function parseWeightRange(w) {
  const parts = String(w || "400").trim().split(/\s+/).map(parseWeight);
  return [parts[0], parts[1] ?? parts[0]];
}

function parseUnicodeRange(value) {
  if (!value) return null;
  const ranges = [];
  value.split(",").forEach((part) => {
    const p = part.trim().replace(/^u\+/i, "");
    if (!p) return;
    if (p.includes("?")) {
      ranges.push([parseInt(p.replace(/\?/g, "0"), 16), parseInt(p.replace(/\?/g, "F"), 16)]);
    } else if (p.includes("-")) {
      const [a, b] = p.split("-");
      ranges.push([parseInt(a, 16), parseInt(b, 16)]);
    } else {
      const n = parseInt(p, 16);
      ranges.push([n, n]);
    }
  });
  return ranges.length ? ranges : null;
}

function firstUrl(src, baseHref) {
  const m = /url\(\s*(['"]?)([^'")]+)\1\s*\)/i.exec(src || "");
  if (!m) return null;
  try {
    return new URL(m[2], baseHref || window.location.href).href;
  } catch {
    return null;
  }
}

// Every @font-face rule the page knows, grouped by family name
let faceIndex = null;
function getFaceIndex() {
  if (faceIndex) return faceIndex;
  const index = new Map();
  const walk = (rules, baseHref) => {
    for (const rule of Array.from(rules || [])) {
      if (rule instanceof CSSFontFaceRule) {
        const family = stripQuotes(rule.style.getPropertyValue("font-family"));
        const url = firstUrl(rule.style.getPropertyValue("src"), baseHref);
        if (!family || !url) continue;
        const face = {
          family,
          url,
          weight: parseWeightRange(rule.style.getPropertyValue("font-weight")),
          style: (rule.style.getPropertyValue("font-style") || "normal").trim().split(/\s+/)[0],
          ranges: parseUnicodeRange(rule.style.getPropertyValue("unicode-range")),
        };
        const key = family.toLowerCase();
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(face);
      } else if (rule.cssRules) {
        walk(rule.cssRules, baseHref);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // cross-origin sheet we may not read
    }
    walk(rules, sheet.href || window.location.href);
  }
  faceIndex = index;
  return index;
}

function coversCodePoint(face, cp) {
  if (!face.ranges) return true;
  return face.ranges.some(([a, b]) => cp >= a && cp <= b);
}

// CSS-like pick: same style if possible, then the closest weight
function pickFacesForWeight(faces, weight, style) {
  const wantItalic = style === "italic" || style === "oblique";
  let pool = faces.filter((f) => (f.style === "italic" || f.style === "oblique") === wantItalic);
  let synthItalic = false;
  if (!pool.length) {
    pool = faces;
    synthItalic = wantItalic;
  }
  const dist = (f) => (weight < f.weight[0] ? f.weight[0] - weight : weight > f.weight[1] ? weight - f.weight[1] : 0);
  const best = Math.min(...pool.map(dist));
  return { faces: pool.filter((f) => dist(f) === best), synthItalic };
}

// Which font file draws this character? Follows the family list in order,
// like the browser: the first family that has faces is the one used.
function resolveFace(familyList, weight, style, cp) {
  const index = getFaceIndex();
  for (const fam of familyList) {
    const lower = fam.toLowerCase();
    if (GENERIC_FAMILIES.has(lower)) return null;
    const faces = index.get(lower);
    if (!faces || !faces.length) continue;
    const { faces: candidates, synthItalic } = pickFacesForWeight(faces, weight, style);
    const face = candidates.find((f) => coversCodePoint(f, cp));
    if (face) return { face, synthItalic };
    // This family has no face for this character: the browser moves on to
    // the next family in the list (often a fallback we cannot outline).
  }
  return null;
}

async function loadFontFile(url) {
  if (!fontFileCache.has(url)) {
    fontFileCache.set(
      url,
      (async () => {
        const fontkit = await loadFontkit();
        const res = await fetch(url);
        if (!res.ok) throw new Error(`font ${res.status}`);
        let buf = new Uint8Array(await res.arrayBuffer());
        // WOFF2 (what the page uses) -> plain TrueType. fontkit can read WOFF2
        // itself, but then breaks on variable-weight fonts (Montserrat, Inter...).
        if (buf[0] === 0x77 && buf[1] === 0x4f && buf[2] === 0x46 && buf[3] === 0x32) {
          const { default: decompress } = await import("woff2-encoder/decompress");
          buf = new Uint8Array(await decompress(buf));
        }
        const font = fontkit.create(buf);
        loadedFonts.set(url, font);
        return font;
      })().catch((err) => {
        console.warn("[outlineText] could not load font", url, err);
        return null;
      })
    );
  }
  return fontFileCache.get(url);
}

function fontInstance(face, weight) {
  const base = loadedFonts.get(face.url);
  if (!base) return null;
  const axes = base.variationAxes || {};
  if (!axes.wght) return base;
  const w = Math.max(axes.wght.min, Math.min(axes.wght.max, weight));
  const key = `${face.url}|${w}`;
  if (!variationCache.has(key)) {
    try {
      variationCache.set(key, base.getVariation({ wght: w }));
    } catch {
      variationCache.set(key, base);
    }
  }
  return variationCache.get(key);
}

function styleAt(obj, lineIndex, charIndex) {
  const s = obj.getCompleteStyleDeclaration
    ? obj.getCompleteStyleDeclaration(lineIndex, charIndex)
    : {};
  return {
    fontFamily: s.fontFamily ?? obj.fontFamily,
    fontWeight: s.fontWeight ?? obj.fontWeight,
    fontStyle: s.fontStyle ?? obj.fontStyle,
  };
}

function allTextObjects(canvas) {
  const out = [];
  const walk = (objs) => {
    objs.forEach((o) => {
      if (o instanceof fabric.FabricText) out.push(o);
      if (typeof o.getObjects === "function") walk(o.getObjects());
    });
  };
  walk(canvas.getObjects());
  return out;
}

// Load every font file the canvas text needs. Returns how many text
// objects can be outlined and which fonts were missing.
export async function prepareTextOutlines(canvas) {
  if (typeof document === "undefined") return { ready: 0, missing: [] };
  if (document.fonts?.ready) await document.fonts.ready;
  faceIndex = null; // fonts may have been added since the last export
  const texts = allTextObjects(canvas);
  const urls = new Set();
  const missing = new Set();
  texts.forEach((obj) => {
    (obj._textLines || []).forEach((line, li) => {
      line.forEach((grapheme, ci) => {
        const st = styleAt(obj, li, ci);
        for (const ch of grapheme) {
          const cp = ch.codePointAt(0);
          if (/\s/.test(ch)) continue;
          const hit = resolveFace(splitFamilyList(st.fontFamily), parseWeight(st.fontWeight), st.fontStyle, cp);
          if (hit) urls.add(hit.face.url);
          else missing.add(splitFamilyList(st.fontFamily)[0] || "unknown");
        }
      });
    });
  });
  await Promise.all(Array.from(urls).map(loadFontFile));
  return { ready: texts.length, missing: Array.from(missing) };
}

const fmt = (n) => {
  const v = Math.round(n * 100) / 100;
  return Object.is(v, -0) ? "0" : String(v);
};

// fontkit path (font units, y up) -> SVG path data at (x, y) baseline
function glyphPathData(glyph, scale, x, y, skew) {
  const cmds = glyph.path?.commands || [];
  if (!cmds.length) return "";
  const P = (gx, gy) => `${fmt(x + (gx + skew * gy) * scale)} ${fmt(y - gy * scale)}`;
  let d = "";
  for (const c of cmds) {
    const a = c.args;
    switch (c.command) {
      case "moveTo": d += `M${P(a[0], a[1])}`; break;
      case "lineTo": d += `L${P(a[0], a[1])}`; break;
      case "quadraticCurveTo": d += `Q${P(a[0], a[1])} ${P(a[2], a[3])}`; break;
      case "bezierCurveTo": d += `C${P(a[0], a[1])} ${P(a[2], a[3])} ${P(a[4], a[5])}`; break;
      case "closePath": d += "Z"; break;
      default: break;
    }
  }
  return d;
}

// Split a chunk of text into runs that use the same font file
function splitRuns(text, familyList, weight, style) {
  const runs = [];
  for (const ch of Array.from(text)) {
    const cp = ch.codePointAt(0);
    let hit = resolveFace(familyList, weight, style, cp);
    if (!hit && /\s/.test(ch)) {
      // spaces: draw nothing, but keep their width from the previous font
      const prev = runs[runs.length - 1];
      if (prev) {
        prev.text += ch;
        continue;
      }
      hit = resolveFace(familyList, weight, style, 0x41);
    }
    if (!hit) return null;
    const font = fontInstance(hit.face, weight);
    if (!font) return null;
    const prev = runs[runs.length - 1];
    if (prev && prev.font === font && prev.synthItalic === hit.synthItalic) prev.text += ch;
    else runs.push({ font, text: ch, synthItalic: hit.synthItalic });
  }
  return runs;
}

function outlineChunk(obj, chars, styleDecl, left, top) {
  const familyList = splitFamilyList(styleDecl.fontFamily ?? obj.fontFamily);
  const weight = parseWeight(styleDecl.fontWeight ?? obj.fontWeight);
  const style = styleDecl.fontStyle ?? obj.fontStyle;
  const size = Number(styleDecl.fontSize ?? obj.fontSize) || 16;
  const runs = splitRuns(chars, familyList, weight, style);
  if (!runs) return null;

  const laid = runs.map((r) => {
    const scale = size / r.font.unitsPerEm;
    const glyphRun = r.font.layout(r.text);
    const advance = glyphRun.positions.reduce((s, p) => s + p.xAdvance, 0) * scale;
    return { ...r, scale, glyphRun, advance };
  });
  const total = laid.reduce((s, r) => s + r.advance, 0);
  let x = obj.direction === "rtl" ? left - total : left;
  const y = top + (Number(styleDecl.deltaY) || 0);
  let d = "";
  laid.forEach((r) => {
    const skew = r.synthItalic ? FAKE_ITALIC_SKEW : 0;
    r.glyphRun.glyphs.forEach((glyph, i) => {
      const pos = r.glyphRun.positions[i];
      d += glyphPathData(glyph, r.scale, x + pos.xOffset * r.scale, y - pos.yOffset * r.scale, skew);
      x += pos.xAdvance * r.scale;
    });
  });
  return d;
}

function canOutline(obj) {
  if (obj.path) return false; // text on a path: keep Fabric's own output
  return true;
}

// Underline / strike-through / overline as thin rectangles
function decorationRects(obj, textLeft, textTop) {
  const types = ["underline", "linethrough", "overline"].filter((t) => obj[t]);
  if (!types.length) return "";
  const offsets = obj.offsets || { underline: 0.1, linethrough: -0.315, overline: -0.88 };
  const thickness = ((obj.textDecorationThickness || 66.667) / 1000) * obj.fontSize;
  let out = "";
  let lineTop = textTop;
  for (let i = 0; i < obj._textLines.length; i++) {
    const lineHeight = obj.getHeightOfLine(i);
    const baseline = lineTop + (lineHeight * (1 - obj._fontSizeFraction)) / obj.lineHeight;
    let lineLeft = textLeft + obj._getLineLeftOffset(i);
    if (obj.direction === "rtl") lineLeft += obj.width - obj.getLineWidth(i);
    const width = obj.getLineWidth(i);
    types.forEach((t) => {
      const yy = baseline + offsets[t] * obj.fontSize - (t === "underline" ? 0 : thickness / 2);
      out += `<rect x="${fmt(lineLeft)}" y="${fmt(yy)}" width="${fmt(width)}" height="${fmt(thickness)}"/>`;
    });
    lineTop += lineHeight;
  }
  return out;
}

// Run fn() with Fabric's text-to-SVG code swapped for the outline version
export function withOutlinedText(fn) {
  const proto = fabric.FabricText.prototype;
  const origToSVG = proto._toSVG;
  const origSpan = proto._createTextCharSpan;
  let outlined = 0;
  let kept = 0;

  proto._createTextCharSpan = function (chars, styleDecl, left, top, charBox) {
    if (!this.__pfOutline) return origSpan.call(this, chars, styleDecl, left, top, charBox);
    if (!chars.trim()) return "";
    const d = outlineChunk(this, chars, styleDecl || {}, left, top);
    if (d === null) {
      this.__pfOutlineFailed = true;
      return "";
    }
    if (!d) return "";
    const css = this.getSvgSpanStyles(styleDecl || {}, false)
      .replace(/font-[a-z-]+:[^;]*;\s*/g, "")
      .replace(/text-decoration[a-z-]*:[^;]*;\s*/g, "")
      .trim();
    return `<path d="${d}"${css ? ` style="${css}"` : ""}/>`;
  };

  proto._toSVG = function () {
    if (!canOutline(this)) {
      kept++;
      return origToSVG.call(this);
    }
    this.__pfOutline = true;
    this.__pfOutlineFailed = false;
    try {
      const offsets = this._getSVGLeftTopOffsets();
      const { textBgRects, textSpans } = this._getSVGTextAndBg(offsets.textTop, offsets.textLeft);
      if (this.__pfOutlineFailed) {
        kept++;
        this.__pfOutline = false;
        return origToSVG.call(this);
      }
      outlined++;
      const css = this.getSvgStyles(true).replace(/text-decoration[a-z-]*:[^;]*;\s*/g, "").replace(/white-space:[^;]*;\s*/g, "");
      return [
        textBgRects.join(""),
        `\t\t<g data-pf-text="outlined" style="${css}"${this.addPaintOrder()}>`,
        textSpans.join(""),
        decorationRects(this, offsets.textLeft, offsets.textTop),
        "</g>\n",
      ];
    } finally {
      this.__pfOutline = false;
    }
  };

  try {
    const result = fn();
    return { result, outlined, kept };
  } finally {
    proto._toSVG = origToSVG;
    proto._createTextCharSpan = origSpan;
  }
}
