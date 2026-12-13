// CMYK print colours for PDF export.
//
// Screens mix light (RGB). Printing presses mix inks: Cyan, Magenta, Yellow
// and Black (CMYK). A print shop wants a PDF whose colours are already CMYK.
// This file:
//  - converts RGB colours to CMYK (rgbToCmyk)
//  - makes jsPDF write every vector colour as CMYK (useCmykColors)
//  - adds pictures to the PDF as CMYK images (addCmykImage, prepareCmykImages)
//  - turns gradients into CMYK and checks the finished file (finishCmykPdf)
//
// The ink amounts come from lib/printColor.js: the same CMYK the editor
// designs with, so the PDF looks like the screen (no ICC profile embedded;
// a print shop may still fine-tune with their own press profile).

import { jsPDF } from "jspdf";
import { zlibSync, unzlibSync } from "fflate";
import { screenToCmyk, screenToCmykFast } from "../printColor";

// r, g, b: 0..255  ->  [c, m, y, k]: 0..1
export function rgbToCmyk(r, g, b) {
  return screenToCmyk(r, g, b);
}

export function parseCssColor(value) {
  if (!value || typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (v === "transparent" || v === "none") return null;
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(v);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (p.length >= 3) return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  return null;
}

export function toHex({ r, g, b }) {
  return `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export function cmykPercent(rgb) {
  return rgbToCmyk(rgb.r, rgb.g, rgb.b).map((n) => Math.round(n * 100));
}

// ---- vector colours ----------------------------------------------------

function argsToCmyk(args) {
  const [a, b, c, d] = args;
  if (typeof a === "number" && typeof b === "number" && typeof c === "number" && typeof d === "number") {
    return args; // already CMYK
  }
  let rgb = null;
  if (typeof a === "number" && b === undefined) rgb = { r: a, g: a, b: a };
  else if (typeof a === "number") rgb = { r: a, g: b, b: c };
  else if (typeof a === "string") rgb = parseCssColor(a);
  if (!rgb) return args;
  return rgbToCmyk(rgb.r, rgb.g, rgb.b);
}

// After this, setFillColor / setDrawColor / setTextColor always write
// "c m y k k" (CMYK) into the PDF, even when svg2pdf passes RGB.
export function useCmykColors(pdf) {
  ["setFillColor", "setDrawColor", "setTextColor"].forEach((name) => {
    const orig = pdf[name].bind(pdf);
    pdf[name] = (...args) => orig(...argsToCmyk(args));
  });
  return pdf;
}

// ---- images ------------------------------------------------------------

const pendingImages = new Map(); // alias -> processed image
let pluginInstalled = false;
function installPlugin() {
  if (pluginInstalled) return;
  pluginInstalled = true;
  // jsPDF calls process<FORMAT>() for addImage(..., "PFCMYK", ...)
  jsPDF.API.processPFCMYK = function (_data, index, alias) {
    const img = pendingImages.get(alias);
    if (!img) return null;
    pendingImages.delete(alias);
    return { ...img, index, alias };
  };
}

function bytesToBinaryString(bytes) {
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return out;
}

let aliasCounter = 0;
const MARKER = new Uint8Array([0x50, 0x46, 0x43, 0x4d, 0x59, 0x4b]); // "PFCMYK"

// Converts RGBA pixels to a CMYK image object jsPDF can write.
// jsPDF always adds /Decode [1 0 1 0 1 0 1 0] to CMYK images (made for
// Adobe JPEGs), so the samples are stored inverted to cancel that out.
function rgbaToCmykImage(rgba, width, height) {
  const n = width * height;
  const cmyk = new Uint8Array(n * 4);
  const alpha = new Uint8Array(n);
  let hasAlpha = false;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = rgba[j + 3];
    alpha[i] = a;
    if (a !== 255) hasAlpha = true;
    const [c, m, y, k] = screenToCmykFast(rgba[j], rgba[j + 1], rgba[j + 2]);
    cmyk[j] = 255 - Math.round(c * 255);
    cmyk[j + 1] = 255 - Math.round(m * 255);
    cmyk[j + 2] = 255 - Math.round(y * 255);
    cmyk[j + 3] = 255 - Math.round(k * 255);
  }
  const img = {
    data: bytesToBinaryString(zlibSync(cmyk, { level: 6 })),
    width,
    height,
    colorSpace: "DeviceCMYK",
    bitsPerComponent: 8,
    filter: "FlateDecode",
    predictor: 1,
  };
  if (hasAlpha) {
    img.sMask = bytesToBinaryString(zlibSync(alpha, { level: 6 }));
    img.sMaskBitsPerComponent = 8;
  }
  return img;
}

installPlugin();

// Draw a canvas (or image) into the PDF as a CMYK picture
export function addCmykImage(pdf, source, x, y, w, h) {
  installPlugin();
  // jsPDF copies its plugins onto each document when it is created
  if (!pdf.processPFCMYK) pdf.processPFCMYK = jsPDF.API.processPFCMYK;
  const width = source.width;
  const height = source.height;
  let ctx = source.getContext ? source.getContext("2d") : null;
  if (!ctx) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    ctx = c.getContext("2d");
    ctx.drawImage(source, 0, 0);
  }
  const { data } = ctx.getImageData(0, 0, width, height);
  const alias = `pfcmyk-${++aliasCounter}`;
  pendingImages.set(alias, rgbaToCmykImage(data, width, height));
  pdf.addImage(MARKER, "PFCMYK", x, y, w, h, alias);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

const MAX_IMAGE_SIDE = 4000;

// Before svg2pdf runs: turn every raster <image> in the SVG into a PNG data
// URL we know, and get its CMYK version ready. Returns a lookup used by
// useCmykImages(). SVG pictures stay vector (their colours go through
// useCmykColors).
export async function prepareCmykImages(svgEl) {
  const ready = new Map(); // dataUri -> { canvas }
  const images = Array.from(svgEl.querySelectorAll("image"));
  for (const el of images) {
    const href = el.getAttribute("href") || el.getAttribute("xlink:href") || el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
    if (!href) continue;
    if (/^data:image\/svg/i.test(href) || /\.svg(\?|#|$)/i.test(href)) continue;
    try {
      const img = await loadImageElement(href);
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const dataUri = c.toDataURL("image/png");
      el.setAttribute("href", dataUri);
      el.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", dataUri);
      ready.set(dataUri, c);
    } catch (err) {
      console.warn("[cmyk] could not prepare image", err);
    }
  }
  return ready;
}

// svg2pdf calls pdf.addImage(dataUri, ...): send known pictures as CMYK
export function useCmykImages(pdf, ready) {
  const orig = pdf.addImage.bind(pdf);
  const stats = { cmyk: 0, rgb: 0 };
  pdf.addImage = (imageData, format, x, y, w, h, ...rest) => {
    if (typeof imageData === "string" && ready.has(imageData)) {
      stats.cmyk++;
      addCmykImage(pdf, ready.get(imageData), x, y, w, h);
      return pdf;
    }
    stats.rgb++;
    return orig(imageData, format, x, y, w, h, ...rest);
  };
  return stats;
}

// ---- finishing the file -----------------------------------------------

function latin1(bytes) {
  return bytesToBinaryString(bytes);
}

function fromLatin1(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function hexDecode(hex) {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const out = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

function hexEncode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
  return `${s}>`;
}

// jsPDF writes gradients as RGB sample tables. Rewrite them as CMYK.
function convertShadings(pdfStr) {
  // 1. gradient colour tables (Function type 0 with 3 outputs)
  pdfStr = pdfStr.replace(
    /(\d+) 0 obj\s*<<((?:(?!endobj)[^])*?)>>\s*stream\r?\n([^]*?)\r?\nendstream/g,
    (whole, num, dict, data) => {
      if (!/\/FunctionType 0/.test(dict) || !/\/Range \[0\.0 1\.0 0\.0 1\.0 0\.0 1\.0\]/.test(dict)) return whole;
      let raw = fromLatin1(data);
      if (/\/FlateDecode/.test(dict)) raw = unzlibSync(raw);
      const rgb = hexDecode(latin1(raw).replace(/>.*$/s, ""));
      const cmyk = new Uint8Array((rgb.length / 3) * 4);
      for (let i = 0, j = 0; i + 2 < rgb.length; i += 3, j += 4) {
        const [c, m, y, k] = rgbToCmyk(rgb[i], rgb[i + 1], rgb[i + 2]);
        cmyk[j] = Math.round(c * 255);
        cmyk[j + 1] = Math.round(m * 255);
        cmyk[j + 2] = Math.round(y * 255);
        cmyk[j + 3] = Math.round(k * 255);
      }
      const hex = hexEncode(cmyk);
      const range = "[0.0 1.0 0.0 1.0 0.0 1.0 0.0 1.0]";
      const newDict = dict
        .replace(/\/Range \[[^\]]*\]/, `/Range ${range}`)
        .replace(/\/Decode \[[^\]]*\]/, `/Decode ${range}`)
        .replace(/\/Filter\s*(\[[^\]]*\]|\/\w+)/, "/Filter /ASCIIHexDecode")
        .replace(/\/Length \d+/, `/Length ${hex.length}`);
      return `${num} 0 obj\n<<${newDict}>>\nstream\n${hex}\nendstream`;
    }
  );
  // 2. the gradient objects themselves
  pdfStr = pdfStr.replace(/(\d+ 0 obj\s*<<\s*\/ShadingType[^]*?)\/ColorSpace \/DeviceRGB/g, "$1/ColorSpace /DeviceCMYK");
  return pdfStr;
}

// Object positions changed, so write a fresh cross-reference table
function rebuildXref(pdfStr) {
  const xrefAt = pdfStr.lastIndexOf("\nxref\n");
  const trailerAt = pdfStr.indexOf("trailer", xrefAt);
  if (xrefAt < 0 || trailerAt < 0) return pdfStr;
  const body = pdfStr.slice(0, xrefAt + 1);
  const offsets = [];
  const re = /(?:^|\n)(\d+) 0 obj/g;
  let m;
  while ((m = re.exec(body))) {
    const at = m.index + (body[m.index] === "\n" ? 1 : 0);
    offsets[Number(m[1])] = at;
  }
  const size = offsets.length;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let i = 1; i < size; i++) {
    xref += offsets[i] === undefined ? "0000000000 65535 f \n" : `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  let trailer = pdfStr.slice(trailerAt);
  trailer = trailer.replace(/\/Size \d+/, `/Size ${size}`).replace(/startxref\s*\d+/, `startxref\n${body.length}`);
  return body + xref + trailer;
}

// Count colour spaces and colour commands in a finished PDF (the proof)
export function inspectPdfColors(bytes) {
  const str = latin1(bytes);
  const report = {
    cmykImages: 0,
    rgbImages: 0,
    grayImages: 0,
    cmykGradients: 0,
    rgbGradients: 0,
    cmykColorOps: 0,
    rgbColorOps: 0,
    grayColorOps: 0,
  };
  const objRe = /(\d+) 0 obj\s*<<((?:(?!endobj)[^])*?)>>\s*(stream\r?\n|endobj)/g;
  let m;
  while ((m = objRe.exec(str))) {
    const dict = m[2];
    if (/\/Subtype \/Image/.test(dict)) {
      if (/\/DeviceCMYK/.test(dict)) report.cmykImages++;
      else if (/\/DeviceRGB/.test(dict)) report.rgbImages++;
      else if (/\/DeviceGray/.test(dict) && !isSoftMask(str, m[1])) report.grayImages++;
    } else if (/\/ShadingType/.test(dict)) {
      if (/\/DeviceCMYK/.test(dict)) report.cmykGradients++;
      else if (/\/DeviceRGB/.test(dict)) report.rgbGradients++;
    }
    if (m[3] && m[3] !== "endobj" && !/\/Subtype \/Image/.test(dict) && !/\/FunctionType/.test(dict)) {
      const len = Number((/\/Length (\d+)/.exec(dict) || [])[1]);
      if (!len) continue;
      const start = m.index + m[0].length;
      let raw = fromLatin1(str.slice(start, start + len));
      try {
        if (/\/FlateDecode/.test(dict)) raw = unzlibSync(raw);
      } catch {
        continue;
      }
      const content = latin1(raw);
      report.cmykColorOps += (content.match(/(?:^|\s)[\d.]+ [\d.]+ [\d.]+ [\d.]+ [kK](?=\s)/g) || []).length;
      report.rgbColorOps += (content.match(/(?:^|\s)[\d.]+ [\d.]+ [\d.]+ (?:rg|RG)(?=\s)/g) || []).length;
      report.grayColorOps += (content.match(/(?:^|\s)[\d.]+ [gG](?=\s)/g) || []).length;
    }
  }
  report.isCmyk = report.rgbImages === 0 && report.rgbGradients === 0 && report.rgbColorOps === 0;
  return report;
}

function isSoftMask(str, objNum) {
  return new RegExp(`/SMask ${objNum} 0 R`).test(str);
}

// Take a jsPDF document drawn with the helpers above and return the final
// CMYK PDF bytes plus a colour report.
export function finishCmykPdf(pdf) {
  const bytes = new Uint8Array(pdf.output("arraybuffer"));
  let str = latin1(bytes);
  if (/\/ShadingType/.test(str)) {
    str = rebuildXref(convertShadings(str));
  }
  const out = fromLatin1(str);
  return { bytes: out, report: inspectPdfColors(out) };
}

export function downloadBytes(bytes, filename, type = "application/pdf") {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
