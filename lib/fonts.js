// Font pairings for AI packaging designs
export const FONT_PAIRINGS = {
  scriptSerif: {
    brand: "Great Vibes",
    title: "Playfair Display",
    body: "Inter",
  },
  boldDisplay: {
    brand: "Abril Fatface",
    title: "Poppins",
    body: "Inter",
  },
  condensedModern: {
    brand: "Bebas Neue",
    title: "Inter",
    body: "Inter",
  },
  classicSerif: {
    brand: "Playfair Display",
    title: "Playfair Display",
    body: "Inter",
  },
};

export const STYLE_DEFAULT_PAIRING = {
  Premium: "scriptSerif",
  Festive: "boldDisplay",
  Modern: "condensedModern",
  Minimal: "classicSerif",
  Kids: "boldDisplay",
};

export function getFontPairing(pairingName, style = "Modern") {
  if (pairingName && FONT_PAIRINGS[pairingName]) {
    return FONT_PAIRINGS[pairingName];
  }
  const fallbackKey = STYLE_DEFAULT_PAIRING[style] || "condensedModern";
  return FONT_PAIRINGS[fallbackKey];
}
