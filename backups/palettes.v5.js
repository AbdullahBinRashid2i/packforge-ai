// Curated retail packaging color palettes (Stage 1C)
export const PALETTES = [
  {
    id: "purple",
    label: "Purple & Gold",
    keywords: ["purple", "violet", "plum", "jamni"],
    colors: {
      dominant: "#4A1942",
      dominantDark: "#2A0C26",
      dominantLight: "#7A2F6E",
      accent: "#D9A93A",
      accentDark: "#9A6B06",
      cream: "#FFF4DC",
      ink: "#1B1020",
    },
  },
  {
    id: "cocoa",
    label: "Cocoa & Gold",
    keywords: ["brown", "cocoa", "chocolate", "coffee", "bhura"],
    colors: {
      dominant: "#4B2A1A",
      dominantDark: "#26130B",
      dominantLight: "#7A4A30",
      accent: "#E0B04A",
      accentDark: "#A8741A",
      cream: "#FFF3DE",
      ink: "#1E120B",
    },
  },
  {
    id: "crimson",
    label: "Crimson & Gold",
    keywords: ["red", "crimson", "maroon", "laal"],
    colors: {
      dominant: "#B3122B",
      dominantDark: "#6E0A1A",
      dominantLight: "#E03550",
      accent: "#F5C542",
      accentDark: "#B8860B",
      cream: "#FFF6E0",
      ink: "#2B0A10",
    },
  },
  {
    id: "emerald",
    label: "Emerald & Gold",
    keywords: ["green", "emerald", "hara"],
    colors: {
      dominant: "#0B5D3B",
      dominantDark: "#053823",
      dominantLight: "#1E8A5C",
      accent: "#F2C14E",
      accentDark: "#B8860B",
      cream: "#FFF8E6",
      ink: "#0A2016",
    },
  },
  {
    id: "teal",
    label: "Teal & Coral",
    keywords: ["teal", "turquoise", "aqua", "firozi"],
    colors: {
      dominant: "#0F4C5C",
      dominantDark: "#082E38",
      dominantLight: "#1F7A8C",
      accent: "#FF7F50",
      accentDark: "#C9552F",
      cream: "#FFF7EE",
      ink: "#0B2229",
    },
  },
  {
    id: "royalBlue",
    label: "Royal Blue",
    keywords: ["blue", "royal blue", "neela"],
    colors: {
      dominant: "#1F4FBF",
      dominantDark: "#112E78",
      dominantLight: "#4A7BE8",
      accent: "#FFC83D",
      accentDark: "#C99200",
      cream: "#FFF8E1",
      ink: "#0B1B45",
    },
  },
  {
    id: "navy",
    label: "Navy & Amber",
    keywords: ["navy", "dark blue", "midnight"],
    colors: {
      dominant: "#14213D",
      dominantDark: "#0A1224",
      dominantLight: "#2A3F73",
      accent: "#FCA311",
      accentDark: "#C77A00",
      cream: "#FFF6E5",
      ink: "#0E1526",
    },
  },
  {
    id: "skyBlue",
    label: "Sky Blue",
    keywords: ["sky blue", "light blue", "baby blue"],
    colors: {
      dominant: "#2F7DE1",
      dominantDark: "#1A4FA3",
      dominantLight: "#5BA0F5",
      accent: "#FFD23F",
      accentDark: "#E0A800",
      cream: "#FFFFFF",
      ink: "#12306B",
    },
  },
  {
    id: "blackGold",
    label: "Black & Gold",
    keywords: ["black", "kala"],
    colors: {
      dominant: "#121212",
      dominantDark: "#000000",
      dominantLight: "#2B2B2B",
      accent: "#D9A93A",
      accentDark: "#9A6B06",
      cream: "#FFF4DC",
      ink: "#0A0A0A",
    },
  },
  {
    id: "orange",
    label: "Sunset Orange",
    keywords: ["orange", "narangi"],
    colors: {
      dominant: "#E8590C",
      dominantDark: "#A33A00",
      dominantLight: "#FF8A3D",
      accent: "#FFE066",
      accentDark: "#D4A017",
      cream: "#FFFFFF",
      ink: "#3A1500",
    },
  },
  {
    id: "yellow",
    label: "Sunny Yellow",
    keywords: ["yellow", "peela"],
    colors: {
      dominant: "#F4B400",
      dominantDark: "#B88400",
      dominantLight: "#FFD54F",
      accent: "#7B1E1E",
      accentDark: "#4A0E0E",
      cream: "#FFFDF0",
      ink: "#3A2A00",
    },
  },
  {
    id: "pink",
    label: "Candy Pink",
    keywords: ["pink", "gulabi", "rose"],
    colors: {
      dominant: "#E83E8C",
      dominantDark: "#A81E62",
      dominantLight: "#FF6FB1",
      accent: "#FFE066",
      accentDark: "#E0B000",
      cream: "#FFFFFF",
      ink: "#4A0F2E",
    },
  },
  {
    id: "cream",
    label: "Cream & Terracotta",
    keywords: ["white", "cream", "beige", "minimal"],
    colors: {
      dominant: "#F6EFE4",
      dominantDark: "#E6D9C5",
      dominantLight: "#FFFBF3",
      accent: "#C8553D",
      accentDark: "#8E3624",
      cream: "#FFFDF8",
      ink: "#2A2A2A",
    },
  },
];

export const STYLE_DEFAULT_PALETTE = {
  Premium: "cocoa",
  Festive: "crimson",
  Modern: "teal",
  Minimal: "cream",
  Kids: "skyBlue",
};

const PALETTE_MAP = new Map(PALETTES.map((p) => [p.id, p]));

// Pre-sort keywords longest-first so "dark blue" / "sky blue" beat "blue"
const SORTED_KEYWORDS = PALETTES.flatMap((palette) =>
  palette.keywords.map((kw) => ({ kw: kw.toLowerCase(), palette }))
).sort((a, b) => b.kw.length - a.kw.length);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getPaletteById(id) {
  if (!id || typeof id !== "string") return null;
  return PALETTE_MAP.get(id.trim()) || null;
}

/**
 * Resolve packaging palette in strict priority order:
 * a. Explicit swatch colorChoice (unless "auto")
 * b. Color word in user's prompt (longer phrases first)
 * c. paletteId chosen by AI plan (validated against PALETTES)
 * d. Style default palette
 */
export function resolvePalette(colorChoice, prompt, aiPaletteId, style = "Modern") {
  // a. Explicit swatch selection
  if (colorChoice && colorChoice !== "auto") {
    const picked = getPaletteById(colorChoice);
    if (picked) {
      return {
        ...picked,
        colors: { ...picked.colors },
        source: "swatch",
        sourceLabel: "(from swatch)",
      };
    }
  }

  // b. Color keyword in user's prompt (longest keyword match first)
  const text = (prompt || "").toLowerCase();
  if (text) {
    for (const { kw, palette } of SORTED_KEYWORDS) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}([^a-z0-9]|$)`, "i");
      if (re.test(text)) {
        return {
          ...palette,
          colors: { ...palette.colors },
          source: "prompt",
          sourceLabel: "(from your prompt)",
        };
      }
    }
  }

  // c. Valid paletteId chosen by AI plan
  const aiPicked = getPaletteById(aiPaletteId);
  if (aiPicked) {
    return {
      ...aiPicked,
      colors: { ...aiPicked.colors },
      source: "ai",
      sourceLabel: "(chosen by AI)",
    };
  }

  // d. Style default
  const defaultId = STYLE_DEFAULT_PALETTE[style] || STYLE_DEFAULT_PALETTE.Modern;
  const fallback = getPaletteById(defaultId) || PALETTES[4];
  return {
    ...fallback,
    colors: { ...fallback.colors },
    source: "default",
    sourceLabel: "(style default)",
  };
}
