// Nutrition label: data model + SVG drawing.
// Formats follow the US FDA "Nutrition Facts" panel: standard vertical,
// dual column (per serving + per container) and simplified.
// The SVG is plain rects + text so Fabric loads it as an editable vector group
// and it stays sharp in the print PDF.

export const NUTRITION_FORMATS = [
  { id: "fda-vertical", label: "FDA Vertical", hint: "The most common label" },
  { id: "dual-column", label: "Dual Column", hint: "Per serving and per package" },
  { id: "simplified", label: "Simplified", hint: "Small packs, few nutrients" },
];

// dv = FDA Daily Value for adults and children 4+ (21 CFR 101.9). null = no %DV shown.
export const NUTRIENTS = [
  { key: "totalFat", label: "Total Fat", unit: "g", dv: 78, bold: true },
  { key: "satFat", label: "Saturated Fat", unit: "g", dv: 20, indent: 1 },
  { key: "transFat", label: "Trans Fat", unit: "g", dv: null, indent: 1 },
  { key: "cholesterol", label: "Cholesterol", unit: "mg", dv: 300, bold: true },
  { key: "sodium", label: "Sodium", unit: "mg", dv: 2300, bold: true },
  { key: "totalCarb", label: "Total Carbohydrate", unit: "g", dv: 275, bold: true },
  { key: "fiber", label: "Dietary Fiber", unit: "g", dv: 28, indent: 1 },
  { key: "totalSugars", label: "Total Sugars", unit: "g", dv: null, indent: 1 },
  { key: "addedSugars", label: "Added Sugars", unit: "g", dv: 50, indent: 2 },
  { key: "protein", label: "Protein", unit: "g", dv: null, bold: true },
  { key: "vitaminD", label: "Vitamin D", unit: "mcg", dv: 20, vitamin: true },
  { key: "calcium", label: "Calcium", unit: "mg", dv: 1300, vitamin: true },
  { key: "iron", label: "Iron", unit: "mg", dv: 18, vitamin: true },
  { key: "potassium", label: "Potassium", unit: "mg", dv: 4700, vitamin: true },
];

// Simplified format must still show these, even at zero (21 CFR 101.9(f)).
const SIMPLIFIED_ALWAYS = ["totalFat", "sodium", "totalCarb", "protein"];

export const NUTRITION_FONTS = ["Arial", "Inter", "Montserrat", "Poppins", "Playfair Display"];
export const NUTRITION_PANELS = [
  { id: "auto", label: "Auto (recommended)" },
  { id: "back", label: "Back" },
  { id: "leftSide", label: "Left side" },
  { id: "rightSide", label: "Right side" },
  { id: "front", label: "Front" },
];
export const NUTRITION_SPOTS = [
  { id: "top", label: "Top" },
  { id: "center", label: "Middle" },
  { id: "bottom", label: "Bottom" },
];

export function defaultNutrition() {
  return {
    format: "fda-vertical",
    servingsPerContainer: "8",
    servingSize: "2/3 cup (55g)",
    calories: "230",
    values: {
      totalFat: "8", satFat: "1", transFat: "0", cholesterol: "0", sodium: "160",
      totalCarb: "37", fiber: "4", totalSugars: "12", addedSugars: "10", protein: "3",
      vitaminD: "2", calcium: "260", iron: "8", potassium: "240",
    },
    style: { text: "#000000", background: "#FFFFFF", font: "Arial", fontScale: 1, border: true },
    place: { panel: "auto", spot: "center", size: 0.62 },
  };
}

const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
// Keep 1 decimal at most so "per container" maths stays readable
const fmt = (n) => String(Math.round(n * 10) / 10);

// shortcut: %DV is a plain round, not the full FDA rounding table; the user checks values before print.
export function percentDV(amount, dv) {
  if (!dv) return null;
  return Math.round((num(amount) / dv) * 100);
}

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const estimate = (text, size, bold) => String(text).length * size * (bold ? 0.58 : 0.52);

function wrap(text, maxW, size, measure) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (line && measure(t, size, false) > maxW) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

// Returns { svg, width, height }. measure(text, size, bold) -> px width (browser can pass a canvas measure).
export function buildNutritionSvg(data, { fontFamily, measure = estimate } = {}) {
  const d = data || defaultNutrition();
  const st = { ...defaultNutrition().style, ...(d.style || {}) };
  const f = Math.min(1.6, Math.max(0.7, Number(st.fontScale) || 1));
  const ink = esc(st.text);
  const family = esc(fontFamily || st.font || "Arial");
  const dual = d.format === "dual-column";
  const simplified = d.format === "simplified";
  const W = dual ? 330 : 240;
  const pad = 6;
  const inner = W - pad * 2;
  const L = pad;
  const R = W - pad;
  const parts = [];
  let y = pad;

  const text = (x, yy, s, size, { bold = false, anchor = "start", italic = false } = {}) =>
    parts.push(
      `<text x="${x.toFixed(2)}" y="${yy.toFixed(2)}" font-family="${family}" font-size="${(size).toFixed(2)}" font-weight="${bold ? "bold" : "normal"}"${italic ? ' font-style="italic"' : ""} text-anchor="${anchor}" fill="${ink}">${esc(s)}</text>`
    );
  const bar = (h) => {
    parts.push(`<rect x="${L}" y="${y.toFixed(2)}" width="${inner}" height="${h}" fill="${ink}"/>`);
    y += h;
  };
  const rule = (x1 = L) => {
    parts.push(`<rect x="${x1.toFixed(2)}" y="${y.toFixed(2)}" width="${(R - x1).toFixed(2)}" height="0.6" fill="${ink}"/>`);
    y += 0.6;
  };
  // Label "Total Fat" bold + amount "8g" regular on one line
  const pair = (x, yy, label, amount, size, bold) => {
    text(x, yy, label, size, { bold });
    if (amount) text(x + measure(label + " ", size, bold), yy, amount, size);
  };

  const vals = d.values || {};
  const servings = num(d.servingsPerContainer);
  const perPack = (v) => num(v) * (servings || 1);

  // Header
  y += 22 * f;
  text(L, y, "Nutrition Facts", 25 * f, { bold: true });
  y += 3;
  rule();
  y += 11 * f;
  text(L, y, `${d.servingsPerContainer || "—"} servings per container`, 10 * f);
  y += 13 * f;
  text(L, y, "Serving size", 11.5 * f, { bold: true });
  text(R, y, d.servingSize || "—", 11.5 * f, { bold: true, anchor: "end" });
  y += 3;
  bar(8);

  let shown = NUTRIENTS;
  let notSignificant = [];
  if (simplified) {
    shown = NUTRIENTS.filter((n) => SIMPLIFIED_ALWAYS.includes(n.key) || num(vals[n.key]) > 0);
    notSignificant = NUTRIENTS.filter((n) => !shown.includes(n)).map((n) => n.label.toLowerCase());
  }

  if (!dual) {
    y += 9 * f;
    text(L, y, "Amount per serving", 8.5 * f, { bold: true });
    y += 20 * f;
    text(L, y, "Calories", 20 * f, { bold: true });
    text(R, y, String(d.calories || "0"), 26 * f, { bold: true, anchor: "end" });
    y += 4;
    bar(4);
    y += 9 * f;
    text(R, y, "% Daily Value*", 8 * f, { bold: true, anchor: "end" });
    y += 3;

    let thickDone = false;
    for (const n of shown) {
      if (n.vitamin && !thickDone) {
        y += 1;
        bar(8);
        thickDone = true;
      } else rule(n.indent && !n.vitamin ? L + 10 : L);
      const rowH = 11 * f;
      y += rowH - 2;
      const x = L + (n.indent || 0) * 10;
      const amt = `${fmt(num(vals[n.key]))}${n.unit}`;
      if (n.key === "addedSugars") text(x, y, `Includes ${amt} Added Sugars`, 9 * f);
      else pair(x, y, n.label, amt, 9 * f, !!n.bold);
      const pct = percentDV(vals[n.key], n.dv);
      if (pct !== null) text(R, y, `${pct}%`, 9 * f, { bold: true, anchor: "end" });
      y += 2;
    }
    if (!thickDone) {
      y += 1;
      bar(8);
    }
  } else {
    // Dual column: name | per serving (amount + %DV) | per container (amount + %DV)
    const c1 = L + inner * 0.42;
    const c2 = L + inner * 0.71;
    const colRule = (yy, h) => {
      parts.push(`<rect x="${(c1 - 3).toFixed(2)}" y="${yy.toFixed(2)}" width="0.6" height="${h.toFixed(2)}" fill="${ink}"/>`);
      parts.push(`<rect x="${(c2 - 3).toFixed(2)}" y="${yy.toFixed(2)}" width="0.6" height="${h.toFixed(2)}" fill="${ink}"/>`);
    };
    const top = y;
    y += 11 * f;
    text(c1, y, "Per serving", 9 * f, { bold: true });
    text(c2, y, "Per container", 9 * f, { bold: true });
    y += 4;
    rule(c1 - 3);
    y += 20 * f;
    text(L, y, "Calories", 18 * f, { bold: true });
    text(c1, y, String(d.calories || "0"), 22 * f, { bold: true });
    text(c2, y, fmt(perPack(d.calories)), 22 * f, { bold: true });
    y += 4;
    bar(4);
    y += 9 * f;
    text(c2 - 6, y, "% DV*", 8 * f, { bold: true, anchor: "end" });
    text(R, y, "% DV*", 8 * f, { bold: true, anchor: "end" });
    y += 3;
    for (const n of NUTRIENTS) {
      rule(n.indent ? L + 10 : L);
      y += 11 * f - 2;
      const x = L + (n.indent || 0) * 8;
      const label = n.key === "addedSugars" ? "Incl. Added Sugars" : n.label;
      text(x, y, label, 8.5 * f, { bold: !!n.bold });
      const a1 = num(vals[n.key]);
      text(c1, y, `${fmt(a1)}${n.unit}`, 8.5 * f);
      text(c2, y, `${fmt(perPack(vals[n.key]))}${n.unit}`, 8.5 * f);
      const p1 = percentDV(a1, n.dv);
      const p2 = percentDV(perPack(vals[n.key]), n.dv);
      if (p1 !== null) text(c2 - 6, y, `${p1}%`, 8.5 * f, { bold: true, anchor: "end" });
      if (p2 !== null) text(R, y, `${p2}%`, 8.5 * f, { bold: true, anchor: "end" });
      y += 2;
    }
    colRule(top, y - top);
    y += 1;
    bar(8);
  }

  // Footnotes
  const note = simplified && notSignificant.length
    ? `Not a significant source of ${notSignificant.join(", ")}.`
    : "";
  const foot = "* The % Daily Value (DV) tells you how much a nutrient in a serving of food contributes to a daily diet. 2,000 calories a day is used for general nutrition advice.";
  for (const para of [note, foot].filter(Boolean)) {
    y += 2;
    for (const line of wrap(para, inner, 7 * f, measure)) {
      y += 8.5 * f;
      text(L, y, line, 7 * f);
    }
  }
  y += pad;

  const H = Math.ceil(y);
  const border = st.border ? ` stroke="${ink}" stroke-width="1.2"` : "";
  const bg = `<rect x="0.6" y="0.6" width="${W - 1.2}" height="${H - 1.2}" fill="${esc(st.background)}"${border}/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg}${parts.join("")}</svg>`;
  return { svg, width: W, height: H };
}
