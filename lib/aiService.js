import { GoogleGenAI } from "@google/genai";
import { STYLE_DEFAULT_PAIRING, FONT_PAIRINGS } from "./fonts.js";

// Style words added to the user's prompt so the artwork matches their choice
const STYLE_PROMPTS = {
  Modern: "clean modern Swiss-grid geometric packaging surface texture, refined tonal contrast",
  Festive: "warm festive celebration packaging pattern, joyful gold accents and rich warmth",
  Minimal: "minimalist soft neutral packaging paper texture, subtle editorial elegance",
  Kids: "playful colorful kids-friendly packaging illustration pattern, cheerful and bright",
  Premium: "luxury artisan gold and deep emerald/obsidian packaging texture, tactile editorial look",
};

// Two curated palettes (A & B) per style, picked by attempt % 2
const STYLE_PALETTES = {
  Premium: [
    {
      dominant: "#4A1942",
      dominantDark: "#2A0C26",
      dominantLight: "#7A2F6E",
      accent: "#D9A93A",
      accentDark: "#9A6B06",
      cream: "#FFF4DC",
      ink: "#1B1020",
    },
    {
      dominant: "#4B2A1A",
      dominantDark: "#26130B",
      dominantLight: "#7A4A30",
      accent: "#E0B04A",
      accentDark: "#A8741A",
      cream: "#FFF3DE",
      ink: "#1E120B",
    },
  ],
  Festive: [
    {
      dominant: "#B3122B",
      dominantDark: "#6E0A1A",
      dominantLight: "#E03550",
      accent: "#F5C542",
      accentDark: "#B8860B",
      cream: "#FFF6E0",
      ink: "#2B0A10",
    },
    {
      dominant: "#0B5D3B",
      dominantDark: "#053823",
      dominantLight: "#1E8A5C",
      accent: "#F2C14E",
      accentDark: "#B8860B",
      cream: "#FFF8E6",
      ink: "#0A2016",
    },
  ],
  Modern: [
    {
      dominant: "#0F4C5C",
      dominantDark: "#082E38",
      dominantLight: "#1F7A8C",
      accent: "#FF7F50",
      accentDark: "#C9552F",
      cream: "#FFF7EE",
      ink: "#0B2229",
    },
    {
      dominant: "#14213D",
      dominantDark: "#0A1224",
      dominantLight: "#2A3F73",
      accent: "#FCA311",
      accentDark: "#C77A00",
      cream: "#FFF6E5",
      ink: "#0E1526",
    },
  ],
  Minimal: [
    {
      dominant: "#F6EFE4",
      dominantDark: "#E6D9C5",
      dominantLight: "#FFFBF3",
      accent: "#C8553D",
      accentDark: "#8E3624",
      cream: "#FFFDF8",
      ink: "#2A2A2A",
    },
    {
      dominant: "#EEF2EC",
      dominantDark: "#D5DDD0",
      dominantLight: "#FAFCF8",
      accent: "#2F6B4F",
      accentDark: "#1E4A36",
      cream: "#FFFFFF",
      ink: "#1F2A24",
    },
  ],
  Kids: [
    {
      dominant: "#2F7DE1",
      dominantDark: "#1A4FA3",
      dominantLight: "#5BA0F5",
      accent: "#FFD23F",
      accentDark: "#E0A800",
      cream: "#FFFFFF",
      ink: "#12306B",
    },
    {
      dominant: "#E83E8C",
      dominantDark: "#A81E62",
      dominantLight: "#FF6FB1",
      accent: "#FFE066",
      accentDark: "#E0B000",
      cream: "#FFFFFF",
      ink: "#4A0F2E",
    },
  ],
};

function pickStylePalette(style = "Modern", attempt = 0) {
  const pair = STYLE_PALETTES[style] || STYLE_PALETTES.Modern;
  const idx = Math.abs(Number(attempt) || 0) % pair.length;
  return { ...pair[idx] };
}

function isValidHex(hex) {
  return typeof hex === "string" && /^#[0-9A-Fa-f]{6}$/.test(hex.trim());
}

function hexLuminance(hex) {
  const clean = hex.replace("#", "").trim();
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function resolveSafePalette(rawColors, style, attempt) {
  const fallback = pickStylePalette(style, attempt);
  if (!rawColors || typeof rawColors !== "object") return fallback;

  const keys = [
    "dominant",
    "dominantDark",
    "dominantLight",
    "accent",
    "accentDark",
    "cream",
    "ink",
  ];
  for (const k of keys) {
    if (!isValidHex(rawColors[k])) return fallback;
  }

  // Non-Minimal styles must use a rich saturated dominant color (not cream/pastel)
  if (style !== "Minimal" && hexLuminance(rawColors.dominant) > 0.45) {
    return fallback;
  }

  return {
    dominant: rawColors.dominant.trim(),
    dominantDark: rawColors.dominantDark.trim(),
    dominantLight: rawColors.dominantLight.trim(),
    accent: rawColors.accent.trim(),
    accentDark: rawColors.accentDark.trim(),
    cream: rawColors.cream.trim(),
    ink: rawColors.ink.trim(),
  };
}

// Short list of blocked bad words and famous brand names
const BLOCKED_WORDS = [
  "nike",
  "adidas",
  "coca-cola",
  "cocacola",
  "pepsi",
  "starbucks",
  "mcdonalds",
  "apple",
  "disney",
  "gucci",
  "louis vuitton",
  "oreo",
  "nestle",
  "hate",
  "violence",
  "nsfw",
  "nude",
];

const SAMPLE_CATALOG = [
  { url: "/samples/pattern-1.svg", styles: ["Premium", "Modern"], keywords: ["green", "gold", "geometric"] },
  { url: "/samples/pattern-2.svg", styles: ["Festive", "Kids"], keywords: ["bright", "celebration", "party"] },
  { url: "/samples/pattern-3.svg", styles: ["Minimal"], keywords: ["soft", "clean", "simple"] },
  { url: "/samples/pattern-4.svg", styles: ["Modern", "Festive"], keywords: ["chocolate", "cookie", "cookies", "biscuit", "bakery", "brown"] },
  { url: "/samples/pattern-5.svg", styles: ["Festive", "Premium"], keywords: ["star", "stars", "gold", "eid", "christmas", "night"] },
  { url: "/samples/pattern-6.svg", styles: ["Minimal", "Modern"], keywords: ["leaf", "leaves", "mint", "organic", "tea", "floral", "nature"] },
  { url: "/samples/pattern-7.svg", styles: ["Minimal", "Kids"], keywords: ["pink", "blush", "pastel", "dot", "dots", "sweet", "candy"] },
  { url: "/samples/pattern-8.svg", styles: ["Kids", "Festive"], keywords: ["sprinkle", "sprinkles", "rainbow", "cupcake", "cake", "fun"] },
  { url: "/samples/pattern-9.svg", styles: ["Kids"], keywords: ["cloud", "clouds", "sky", "blue", "baby", "toy"] },
  { url: "/samples/pattern-10.svg", styles: ["Modern", "Minimal"], keywords: ["coffee", "kraft", "wave", "waves", "caramel", "bread"] },
  { url: "/samples/pattern-11.svg", styles: ["Premium"], keywords: ["luxury", "cream", "art", "deco", "wedding", "gift"] },
  { url: "/samples/pattern-12.svg", styles: ["Modern"], keywords: ["terrazzo", "terracotta", "sage", "artisan", "craft"] },
];

function pickSampleImage(prompt, style, attempt = 0) {
  const lower = (prompt || "").toLowerCase();
  const keywordMatches = SAMPLE_CATALOG.filter((item) =>
    item.keywords.some((kw) => lower.includes(kw))
  );
  const styleMatches = SAMPLE_CATALOG.filter((item) =>
    item.styles.includes(style)
  );

  const pool =
    keywordMatches.length > 0
      ? [...keywordMatches, ...styleMatches.filter((m) => !keywordMatches.includes(m))]
      : styleMatches.length > 0
      ? [...styleMatches, ...SAMPLE_CATALOG.filter((m) => !styleMatches.includes(m))]
      : SAMPLE_CATALOG;

  const index = Math.abs(Number(attempt) || 0) % pool.length;
  return pool[index].url;
}

export function validatePrompt(prompt) {
  const clean = (prompt || "").trim();

  if (!clean) {
    return {
      ok: false,
      error: "Please describe your design first.",
    };
  }

  if (clean.length > 500) {
    return {
      ok: false,
      error: "Your description is too long. Please keep it under 500 characters.",
    };
  }

  const lower = clean.toLowerCase();
  const hit = BLOCKED_WORDS.find((word) => lower.includes(word));
  if (hit) {
    return {
      ok: false,
      error:
        "Please avoid famous brand names or inappropriate words in your description.",
    };
  }

  return { ok: true, prompt: clean };
}

function extractSafeSvg(rawText) {
  if (!rawText) return null;
  const match = rawText.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/javascript:/gi, "");

  if (!svg.includes("xmlns=")) {
    svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function svgToDataUrl(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

// Call OpenAI text model first (free daily quota), auto-fallback to Gemini if quota overflows or fails
async function runTextWithFallback({ systemPrompt, userPrompt, jsonMode = false, temperature = 0.85 }) {
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (openaiKey) {
    for (const model of ["gpt-4.1-mini", "gpt-4o-mini"]) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      try {
        const body = {
          model,
          temperature,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        };
        if (jsonMode) {
          body.response_format = { type: "json_object" };
        }

        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openaiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (res.status === 429) {
          console.warn(`[aiService] OpenAI ${model} quota/rate limit hit, switching to fallback...`);
          break;
        }

        if (res.ok) {
          const data = await res.json();
          const text = data?.choices?.[0]?.message?.content;
          if (text) return { text, provider: "openai" };
        }
      } catch (err) {
        console.warn(`[aiService] OpenAI ${model} failed:`, err?.message || err);
      } finally {
        clearTimeout(timer);
      }
    }
  }

  if (geminiKey) {
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    for (const modelName of ["gemini-2.5-flash", "gemini-2.5-flash-lite"]) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      try {
        const res = await ai.models.generateContent({
          model: modelName,
          contents: `${systemPrompt}\n\n${userPrompt}`,
          config: {
            temperature,
            ...(jsonMode ? { responseMimeType: "application/json" } : {}),
            abortSignal: controller.signal,
          },
        });
        if (res?.text) {
          return { text: res.text, provider: "gemini" };
        }
      } catch (err) {
        console.warn(`[aiService] Gemini ${modelName} failed:`, err?.message || err);
      } finally {
        clearTimeout(timer);
      }
    }
  }

  return null;
}

function buildFallbackPlan(prompt, style, useMagicPrompt = true, attempt = 0) {
  const palette = pickStylePalette(style, attempt);
  const defaultPairing = STYLE_DEFAULT_PAIRING[style] || "condensedModern";
  const words = prompt
    .replace(/[^\w\s'-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const titleWords = words.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1));
  const productName = titleWords.join(" ") || "Artisan Treats";

  const isNonFood = /(oil|lube|machine|motor|tool|soap|serum|cream|bottle|tech|cable|watch|candle)/i.test(
    prompt
  );

  const enhancedPrompt = useMagicPrompt
    ? `Commercial retail packaging design for "${productName}" in ${style} style: ${prompt}. Rich dominant color with soft center glow, gold-foil display wordmark, loose appetizing hero items, and clean back-panel info card.`
    : prompt;

  return {
    enhancedPrompt,
    style,
    fontPairing: defaultPairing,
    brandName: "Craft Studio",
    productName,
    tagline: isNonFood ? "Engineered Performance • 1L" : "Baked Fresh Daily • 250g",
    netWeight: isNonFood ? "1000 ML" : "NET WT 250g",
    badgeText: isNonFood ? "PRO GRADE" : "100% NATURAL",
    sideText: isNonFood ? "HIGH PERFORMANCE FORMULA" : "SMALL BATCH • ARTISAN RECIPE",
    backHeadline: isNonFood ? "Technical Overview" : "Our Recipe",
    backBody: isNonFood
      ? "Precision-formulated for reliable protection and clean operation."
      : "Crafted in small batches with pure ingredients and zero preservatives.",
    flapText: "OPEN FOR QUALITY",
    tableTitle: isNonFood ? "SPECIFICATIONS" : "NUTRITION FACTS",
    tableRows: isNonFood
      ? [
          ["Grade", "Premium Synthetic"],
          ["Volume", "1000 ml (33.8 oz)"],
          ["Protection", "High Temp Shield"],
          ["Batch Code", "PF-2026-A"],
        ]
      : [
          ["Serving Size", "30g (3 pieces)"],
          ["Energy", "145 kcal"],
          ["Total Fat", "7.2 g"],
          ["Protein", "2.4 g"],
        ],
    colors: palette,
    heroItemPrompt: isNonFood
      ? `Close-up cluster of loose ${prompt} ingredients and hero object floating cleanly`
      : `Close-up cluster of 4 to 5 loose ${prompt} pieces, crumbs and rich melted droplets floating together`,
  };
}

// Ask AI text model (OpenAI -> Gemini fallback) for structured packaging copy & hero prompt
async function createDesignPlan(prompt, style, attempt, useMagicPrompt) {
  const fallback = buildFallbackPlan(prompt, style, useMagicPrompt, attempt);
  const palette = pickStylePalette(style, attempt);
  const fontPairing = STYLE_DEFAULT_PAIRING[style] || "condensedModern";

  const systemPrompt = `You are a senior packaging art director creating store-ready retail packaging.
Given a user's short product prompt and style, return ONLY valid JSON:
- enhancedPrompt: ${useMagicPrompt ? "Expand the user's short idea into a rich 2-sentence creative brief describing mood, gold foil wordmark, and loose hero items." : "Keep closely aligned to the user's exact words."}
- brandName: short 1-3 words (use name from prompt if provided, else invent an authentic brand name)
- productName: 2-4 words
- tagline: short 3-5 words
- netWeight: e.g. "NET WT 250g" or "500 ML"
- badgeText: 2-3 uppercase words
- sideText: 3-5 uppercase words
- backHeadline: 2-4 words
- backBody: 1-2 short sentences (max 80 chars total)
- flapText: 2-4 uppercase words
- tableTitle: "NUTRITION FACTS" for food/drinks OR "SPECIFICATIONS" for non-food products
- tableRows: array of 4 arrays [label, value], realistic for this exact product
- heroItemPrompt: Describe ONLY loose individual product items (for example golden biscuits, chocolate pieces, a splash, ingredients) — NEVER a box, NEVER packaging, NEVER a tray, NEVER a plate, NEVER a scene. Appetizing, crisp edges, no text.`;

  const userPrompt = `User prompt: "${prompt}"\nStyle: ${style}\nVariation: ${Number(attempt || 0) + 1}`;

  try {
    const result = await runTextWithFallback({
      systemPrompt,
      userPrompt,
      jsonMode: true,
      temperature: 0.8,
    });
    if (!result?.text) return fallback;

    const parsed = JSON.parse(result.text);
    const safeRows = Array.isArray(parsed.tableRows)
      ? parsed.tableRows
          .slice(0, 4)
          .map((r) =>
            Array.isArray(r) && r.length >= 2
              ? [String(r[0]).slice(0, 22), String(r[1]).slice(0, 22)]
              : null
          )
          .filter(Boolean)
      : fallback.tableRows;

    return {
      enhancedPrompt: String(parsed.enhancedPrompt || fallback.enhancedPrompt).slice(0, 420),
      style,
      fontPairing,
      brandName: String(parsed.brandName || fallback.brandName).slice(0, 28),
      productName: String(parsed.productName || fallback.productName).slice(0, 32),
      tagline: String(parsed.tagline || fallback.tagline).slice(0, 38),
      netWeight: String(parsed.netWeight || fallback.netWeight).slice(0, 18),
      badgeText: String(parsed.badgeText || fallback.badgeText).slice(0, 24),
      sideText: String(parsed.sideText || fallback.sideText).slice(0, 34),
      backHeadline: String(parsed.backHeadline || fallback.backHeadline).slice(0, 30),
      backBody: String(parsed.backBody || fallback.backBody).slice(0, 85),
      flapText: String(parsed.flapText || fallback.flapText).slice(0, 26),
      tableTitle: String(parsed.tableTitle || fallback.tableTitle).slice(0, 24),
      tableRows: safeRows.length >= 2 ? safeRows : fallback.tableRows,
      colors: palette,
      heroItemPrompt: String(parsed.heroItemPrompt || fallback.heroItemPrompt).slice(0, 260),
    };
  } catch (err) {
    console.warn("[aiService] Plan generation fallback:", err?.message || err);
    return fallback;
  }
}

// Tone-on-tone Vector SVG Background using the dominant/accent palette (shown at opacity 0.5)
async function generateVectorBackgroundSvg(prompt, style, colors, attempt) {
  const styleAddon = STYLE_PROMPTS[style] || STYLE_PROMPTS.Modern;
  const systemPrompt = `You are a senior vector packaging surface designer.
Output ONLY a raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">...</svg>.
Design a tone-on-tone layered packaging texture over ${colors.dominant}:
- Use ${colors.dominantDark}, ${colors.dominantLight}, and subtle ${colors.accent} highlights.
- Create tone-on-tone motifs (slightly lighter or darker than ${colors.dominant}) such as flowing curved waves, subtle botanical/geometric patterns, and soft depth curves.
- Include <defs> with <pattern> motifs and translucent <path> flourishes so the surface feels rich and tactile.
- Strictly NO <text>, NO <script>, NO <image>, NO box outlines.`;

  const userPrompt = `Product: "${prompt}"\nStyle: ${style} (${styleAddon})\nVariation: ${Number(attempt || 0) + 1}`;
  const res = await runTextWithFallback({ systemPrompt, userPrompt, jsonMode: false, temperature: 0.9 });
  const safe = extractSafeSvg(res?.text || "");
  return safe ? { url: svgToDataUrl(safe), provider: res.provider } : null;
}

// Kept unused during "Generate full box" (wordmark IS the logo in Stage 1)
async function generateVectorLogoSvg(prompt, colors) {
  const systemPrompt = `You are a brand identity vector icon designer.
Output ONLY a raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">...</svg>.
Create a clean, memorable, symmetrical 2-color vector brand emblem icon matching the product.
Use ${colors.dominantDark} and ${colors.accent} with clean <path>, <circle>, <polygon> shapes and smooth curves.
Strictly NO <text>, NO letters, NO <script>, NO background rectangle.`;

  const userPrompt = `Product brand icon for: "${prompt}"`;
  const res = await runTextWithFallback({ systemPrompt, userPrompt, jsonMode: false, temperature: 0.7 });
  const safe = extractSafeSvg(res?.text || "");
  return safe ? svgToDataUrl(safe) : null;
}

// Generate a standalone movable Vector SVG Element (sticker/icon/badge/ornament) for the canvas
export async function generateVectorElement({ prompt, style = "Modern" }) {
  const check = validatePrompt(prompt);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const palette = pickStylePalette(style, 0);
  const useMock = process.env.USE_MOCK_AI !== "false";

  if (useMock) {
    const mockSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
  <defs>
    <linearGradient id="sealGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette.accent}" />
      <stop offset="100%" stop-color="${palette.dominantDark}" />
    </linearGradient>
  </defs>
  <circle cx="80" cy="80" r="64" fill="url(#sealGrad)" opacity="0.92" />
  <circle cx="80" cy="80" r="52" fill="none" stroke="${palette.cream}" stroke-width="3" stroke-dasharray="6,4" />
  <polygon points="80,38 91,64 119,66 97,84 104,112 80,97 56,112 63,84 41,66 69,64" fill="${palette.cream}" />
</svg>`;
    return {
      ok: true,
      mode: "mock",
      provider: "mock",
      svgText: mockSvg,
      imageUrl: svgToDataUrl(mockSvg),
    };
  }

  const systemPrompt = `You are a professional packaging vector illustrator.
Output ONLY a raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">...</svg>.
Create a crisp, expressive, multi-layered vector graphic element (icon, ribbon, badge, splash, botanical leaf, or illustration) matching the user's request.
- Use rich gradients (<defs><linearGradient>...</defs>), smooth bezier curves, and depth highlights.
- Transparent background (NO full-canvas background rect).
- Strictly NO <script>, NO <image>, NO <foreignObject>.`;

  const userPrompt = `Vector packaging element: "${check.prompt}". Style: ${style}. Preferred palette: ${palette.dominant}, ${palette.accent}, ${palette.cream}.`;
  const res = await runTextWithFallback({ systemPrompt, userPrompt, jsonMode: false, temperature: 0.85 });
  const safe = extractSafeSvg(res?.text || "");

  if (!safe) {
    return {
      ok: false,
      status: 502,
      error: "Could not create that vector element right now. Please try again.",
    };
  }

  return {
    ok: true,
    mode: "real",
    provider: res.provider,
    svgText: safe,
    imageUrl: svgToDataUrl(safe),
  };
}

// Raster image generation ONLY for loose hero product items
async function generateOpenAIImage(openaiKey, { heroItemPrompt }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-1-mini";
  const quality = process.env.OPENAI_IMAGE_QUALITY || "medium";

  const finalPrompt = `${heroItemPrompt}. Photorealistic, appetizing, professional studio lighting, crisp edges, isolated on a transparent background. No box, no packaging, no tray, no plate, no text, no letters, no logos.`;

  try {
    const body = {
      model,
      prompt: finalPrompt,
      size: "1024x1024",
      quality,
      output_format: "png",
      background: "transparent",
      n: 1,
    };

    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.warn("[aiService] OpenAI image error:", res.status, txt.slice(0, 200));
      return null;
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    return b64 ? `data:image/png;base64,${b64}` : null;
  } catch (err) {
    console.warn("[aiService] OpenAI image timeout/error:", err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Relight / match lighting of a user's uploaded product image WITHOUT changing the product itself
export async function relightProductImage({ imageDataUrl, style = "Modern", lighting = "Studio Bright" }) {
  const openaiKey = process.env.OPENAI_API_KEY;
  if (!openaiKey) {
    return { ok: false, status: 400, error: "AI lighting match needs OPENAI_API_KEY." };
  }

  const match = (imageDataUrl || "").match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
  if (!match) {
    return { ok: false, status: 400, error: "Invalid product image format." };
  }

  const mimeType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  const ext = mimeType.includes("png") ? "png" : "jpg";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);

  try {
    const formData = new FormData();
    formData.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-1-mini");
    formData.append(
      "image",
      new Blob([buffer], { type: mimeType }),
      `product.${ext}`
    );
    formData.append(
      "prompt",
      `Keep the exact product, shape, label, brand text, and packaging details 100% identical without altering or redesigning the object. Only remove the surrounding background cleanly to transparent and harmonize the lighting to "${lighting}" studio lighting suited for a ${style} commercial product box.`
    );
    formData.append("background", "transparent");
    formData.append("output_format", "png");
    formData.append("size", "1024x1024");
    formData.append("quality", process.env.OPENAI_IMAGE_QUALITY || "medium");

    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}` },
      body: formData,
      signal: controller.signal,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.warn("[aiService] Relight error:", res.status, txt.slice(0, 200));
      return { ok: false, status: 502, error: "Could not adjust product lighting right now." };
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) {
      return { ok: false, status: 502, error: "Could not adjust product lighting right now." };
    }

    return {
      ok: true,
      imageUrl: `data:image/png;base64,${b64}`,
    };
  } catch (err) {
    console.warn("[aiService] Relight timeout/error:", err?.message || err);
    return { ok: false, status: 502, error: "Could not adjust product lighting right now." };
  } finally {
    clearTimeout(timer);
  }
}

export async function generateArtwork({
  prompt,
  style = "Modern",
  attempt = 0,
  useMagicPrompt = true,
  customEnhancedPrompt = "",
  hasUserLogo = false,
  hasUserProduct = false,
}) {
  const check = validatePrompt(prompt);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const useMock = process.env.USE_MOCK_AI !== "false";
  const planFallback = buildFallbackPlan(check.prompt, style, useMagicPrompt, attempt);

  if (useMock) {
    const sampleUrl = pickSampleImage(check.prompt, style, attempt);
    return {
      ok: true,
      mode: "mock",
      imageUrl: sampleUrl,
      enhancedPrompt: planFallback.enhancedPrompt,
      usedMagicPrompt: useMagicPrompt,
      designPack: {
        backgroundUrl: sampleUrl,
        heroUrl: null,
        logoUrl: null,
        plan: planFallback,
      },
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!openaiKey && !geminiKey) {
    return {
      ok: false,
      status: 500,
      error: "AI keys are missing in .env.local.",
    };
  }

  const activePrompt = customEnhancedPrompt?.trim() || check.prompt;
  const plan = await createDesignPlan(
    activePrompt,
    style,
    attempt,
    useMagicPrompt && !customEnhancedPrompt?.trim()
  );

  // Stage 1: Vector Background + Raster Hero Product ONLY (no logo SVG call -> 1 fewer AI call)
  const [bgResult, heroUrl] = await Promise.all([
    generateVectorBackgroundSvg(activePrompt, style, plan.colors, attempt),
    hasUserProduct || !openaiKey
      ? Promise.resolve(null)
      : generateOpenAIImage(openaiKey, {
          heroItemPrompt: plan.heroItemPrompt,
        }),
  ]);

  const finalBg = bgResult?.url || pickSampleImage(check.prompt, style, attempt);

  if (finalBg || heroUrl) {
    return {
      ok: true,
      mode: "real",
      provider: bgResult?.provider || (openaiKey ? "openai" : "gemini"),
      imageUrl: finalBg || heroUrl,
      enhancedPrompt: plan.enhancedPrompt,
      usedMagicPrompt: useMagicPrompt,
      designPack: {
        backgroundUrl: finalBg,
        heroUrl,
        logoUrl: null,
        plan,
      },
    };
  }

  return {
    ok: false,
    status: 502,
    error: "AI is busy. You can still design with your own images.",
  };
}
