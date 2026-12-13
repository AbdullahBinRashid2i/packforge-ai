// Font pairings for AI packaging designs.
// brand = logo / wordmark, title = product name, body = small text.
export const FONT_PAIRINGS = {
  scriptSerif: { brand: "Great Vibes", title: "Playfair Display", body: "Inter" },
  boldDisplay: { brand: "Abril Fatface", title: "Poppins", body: "Inter" },
  condensedModern: { brand: "Bebas Neue", title: "Inter", body: "Inter" },
  classicSerif: { brand: "Playfair Display", title: "Playfair Display", body: "Inter" },
  // New pairings learned from the reference packs
  editorialSerif: { brand: "DM Serif Display", title: "DM Serif Display", body: "Montserrat" },
  luxeScript: { brand: "Great Vibes", title: "DM Serif Display", body: "Montserrat" },
  snackPunch: { brand: "Anton", title: "Anton", body: "Montserrat" },
  roundedFun: { brand: "Fredoka", title: "Fredoka", body: "Montserrat" },
  casualScript: { brand: "Pacifico", title: "Montserrat", body: "Montserrat" },
  geometricClean: { brand: "Montserrat", title: "Montserrat", body: "Inter" },
  posterCondensed: { brand: "Bebas Neue", title: "Anton", body: "Montserrat" },
  // Arabic-style pairings (for dates, Arabic sweets, Middle-East products)
  arabicLuxe: { brand: "Reem Kufi", title: "Amiri", body: "Montserrat", arabic: "Amiri" },
  arabicBold: { brand: "Lalezar", title: "Reem Kufi", body: "Montserrat", arabic: "Lalezar" },
  arabicClassic: { brand: "Amiri", title: "Amiri", body: "Inter", arabic: "Amiri" },
};

// Fonts with only one weight: never ask the browser to fake a bold version
export const SINGLE_WEIGHT_FONTS = [
  "Great Vibes",
  "Abril Fatface",
  "Bebas Neue",
  "Anton",
  "Pacifico",
  "Lalezar",
  "DM Serif Display",
];

export const STYLE_DEFAULT_PAIRING = {
  Premium: "luxeScript",
  Festive: "boldDisplay",
  Modern: "posterCondensed",
  Minimal: "geometricClean",
  Kids: "roundedFun",
  Vintage: "classicSerif",
  Organic: "editorialSerif",
  Pop: "snackPunch",
  Fresh: "casualScript",
};

// Every style has its own font personality. Front options pick from these.
export const STYLE_FONT_POOLS = {
  Premium: ["luxeScript", "editorialSerif", "scriptSerif", "classicSerif"],
  Festive: ["boldDisplay", "casualScript", "luxeScript"],
  Modern: ["posterCondensed", "snackPunch", "condensedModern", "geometricClean"],
  Minimal: ["geometricClean", "editorialSerif", "classicSerif"],
  Kids: ["roundedFun", "casualScript", "snackPunch"],
  Vintage: ["classicSerif", "boldDisplay", "editorialSerif", "scriptSerif"],
  Organic: ["editorialSerif", "casualScript", "geometricClean"],
  Pop: ["snackPunch", "posterCondensed", "boldDisplay", "condensedModern"],
  Fresh: ["casualScript", "roundedFun", "geometricClean", "posterCondensed"],
};

// Arabic pairing per style (used when the product is Arabic-market, e.g. dates)
export const ARABIC_STYLE_PAIRING = {
  Premium: "arabicLuxe",
  Festive: "arabicBold",
  Modern: "arabicBold",
  Minimal: "arabicClassic",
  Kids: "arabicBold",
  Vintage: "arabicClassic",
  Organic: "arabicClassic",
  Pop: "arabicBold",
  Fresh: "arabicBold",
};

export function getFontPairing(pairingName, style = "Modern") {
  if (pairingName && FONT_PAIRINGS[pairingName]) {
    return FONT_PAIRINGS[pairingName];
  }
  const fallbackKey = STYLE_DEFAULT_PAIRING[style] || "condensedModern";
  return FONT_PAIRINGS[fallbackKey];
}

// Pick a pairing for a style (and Arabic themes) from a seed
export function pickFontPairing(style = "Modern", seed = 1, { arabic = false } = {}) {
  if (arabic) return ARABIC_STYLE_PAIRING[style] || "arabicLuxe";
  const pool = STYLE_FONT_POOLS[style] || STYLE_FONT_POOLS.Modern;
  const idx = Math.abs(Math.floor(Number(seed) || 0)) % pool.length;
  return pool[idx];
}
