import { GoogleGenAI } from "@google/genai";
import { STYLE_DEFAULT_PAIRING } from "./fonts.js";
import { PALETTES, resolvePalette } from "./palettes.js";
import { makeSeed } from "./random.js";
import { chooseLayoutSpec } from "./layouts/chooseLayoutSpec.js";

// Style words added to the user's prompt so the artwork matches their choice
const STYLE_PROMPTS = {
  Modern: "clean modern Swiss-grid geometric packaging surface texture, refined tonal contrast",
  Festive: "warm festive celebration packaging pattern, joyful gold accents and rich warmth",
  Minimal: "minimalist soft neutral packaging paper texture, subtle editorial elegance",
  Kids: "playful colorful kids-friendly packaging illustration pattern, cheerful and bright",
  Premium: "luxury artisan gold and rich packaging texture, tactile editorial look",
};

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

// True when at least one AI provider key is configured on the server.
function hasAiKeys() {
  return Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY);
}

// Mock mode is on unless USE_MOCK_AI is exactly "false". If real mode is asked for but
// no key is set (for example a missing Vercel env var), fall back to the built-in
// designs so the editor keeps working instead of showing an error.
function shouldUseMockAi() {
  if (process.env.USE_MOCK_AI !== "false") return true;
  if (!hasAiKeys()) {
    console.warn("[aiService] USE_MOCK_AI=false but no OPENAI_API_KEY or GEMINI_API_KEY is set. Using built-in designs.");
    return true;
  }
  return false;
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

// Shorten copy cleanly at word boundaries without ever adding "..."
function shortenWords(str, maxLen) {
  const clean = String(str || "").replace(/\.{3}|…/g, "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const words = clean.split(" ");
  let out = "";
  for (const w of words) {
    const next = out ? `${out} ${w}` : w;
    if (next.length <= maxLen) {
      out = next;
    } else {
      break;
    }
  }
  return out || clean.slice(0, maxLen).trim();
}

export function buildFallbackPlan(
  prompt,
  style,
  useMagicPrompt = true,
  attempt = 0,
  colorChoice = "auto",
  rawUserPrompt = ""
) {
  const resolved = resolvePalette(
    colorChoice,
    rawUserPrompt || prompt,
    null,
    style
  );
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
    ? `Commercial retail packaging design for "${productName}" in ${style} style (${resolved.label}): ${prompt}. Rich dominant color with soft center glow, gold-foil display wordmark, loose appetizing hero items, and clean back-panel info card.`
    : prompt;

  return {
    enhancedPrompt,
    style,
    fontPairing: defaultPairing,
    paletteId: resolved.id,
    paletteLabel: resolved.label,
    paletteSource: resolved.source,
    paletteSourceLabel: resolved.sourceLabel,
    brandName: "Craft Studio",
    productName: shortenWords(productName, 28),
    tagline: shortenWords(isNonFood ? "Engineered Performance 1L" : "Baked Fresh Daily 250g", 28),
    netWeight: shortenWords(isNonFood ? "1000 ML" : "NET WT 250g", 16),
    badgeText: shortenWords(isNonFood ? "PRO GRADE" : "100% NATURAL", 14),
    sideText: shortenWords(isNonFood ? "HIGH PERFORMANCE" : "SMALL BATCH RECIPE", 28),
    backHeadline: shortenWords(isNonFood ? "Technical Specs" : "Our Recipe", 26),
    backBody: shortenWords(
      isNonFood
        ? "Precision-formulated for reliable protection and clean operation."
        : "Crafted in small batches with pure ingredients and zero preservatives.",
      80
    ),
    flapText: shortenWords("OPEN FOR QUALITY", 22),
    tableTitle: shortenWords(isNonFood ? "SPECIFICATIONS" : "NUTRITION FACTS", 22),
    tableRows: isNonFood
      ? [
          ["Grade", "Synthetic"],
          ["Volume", "1000 ml"],
          ["Protection", "High Temp"],
          ["Batch Code", "PF-2026-A"],
        ]
      : [
          ["Serving Size", "30g"],
          ["Energy", "145 kcal"],
          ["Total Fat", "7.2 g"],
          ["Protein", "2.4 g"],
        ],
    colors: resolved.colors,
    heroItemPrompt: isNonFood
      ? `Close-up cluster of loose ${prompt} ingredients and hero object floating cleanly`
      : `Close-up cluster of 4 to 5 loose ${prompt} pieces, crumbs and rich melted droplets floating together`,
  };
}

// Ask AI text model (OpenAI -> Gemini fallback) for structured packaging copy, paletteId & hero prompt
async function createDesignPlan(
  prompt,
  style,
  attempt,
  useMagicPrompt,
  colorChoice = "auto",
  rawUserPrompt = ""
) {
  const fallback = buildFallbackPlan(
    prompt,
    style,
    useMagicPrompt,
    attempt,
    colorChoice,
    rawUserPrompt
  );
  const fontPairing = STYLE_DEFAULT_PAIRING[style] || "condensedModern";
  const paletteChoicesText = PALETTES.map((p) => `${p.id} (${p.label})`).join(", ");

  const systemPrompt = `You are a senior packaging art director creating store-ready retail packaging.
Given a user's short product prompt and style, return ONLY valid JSON (DO NOT return any hex color codes):
- paletteId: Choose ONE id strictly from [${paletteChoicesText}] that best fits the product mood${Number(attempt || 0) > 0 ? " (Variation " + (Number(attempt) + 1) + ": explore a fresh fitting option from the list)" : ""}.
- enhancedPrompt: ${useMagicPrompt ? "Expand the user's short idea into a rich 2-sentence creative brief describing mood, gold foil wordmark, and loose hero items." : "Keep closely aligned to the user's exact words."}
- brandName: short 1-3 words (use name from prompt if provided, else invent an authentic brand name)
- productName: 2-4 words
- tagline: short 3-4 words (strictly 28 characters or fewer)
- netWeight: e.g. "NET WT 250g" or "500 ML" (16 chars or fewer)
- badgeText: 2 words max (strictly 14 characters or fewer)
- sideText: 3-4 uppercase words (28 chars or fewer)
- backHeadline: 2-4 words
- backBody: 1-2 short sentences (max 80 chars total)
- flapText: 2-3 uppercase words (22 chars or fewer)
- tableTitle: "NUTRITION FACTS" for food/drinks OR "SPECIFICATIONS" for non-food products
- tableRows: array of 4 arrays [label, value], realistic for this exact product (label strictly 16 chars or fewer; if label is "Serving Size", value strictly 12 chars or fewer; all other values strictly 10 chars or fewer)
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
    const resolved = resolvePalette(
      colorChoice,
      rawUserPrompt || prompt,
      parsed.paletteId,
      style
    );
    const safeRows = Array.isArray(parsed.tableRows)
      ? parsed.tableRows
          .slice(0, 4)
          .map((r) => {
            if (!Array.isArray(r) || r.length < 2) return null;
            const label = shortenWords(r[0], 16);
            const valLimit = /serving\s*size/i.test(label) ? 12 : 10;
            const value = shortenWords(r[1], valLimit);
            return label && value ? [label, value] : null;
          })
          .filter(Boolean)
      : fallback.tableRows;

    return {
      enhancedPrompt: String(parsed.enhancedPrompt || fallback.enhancedPrompt).slice(0, 420),
      style,
      fontPairing,
      paletteId: resolved.id,
      paletteLabel: resolved.label,
      paletteSource: resolved.source,
      paletteSourceLabel: resolved.sourceLabel,
      brandName: shortenWords(parsed.brandName || fallback.brandName, 26),
      productName: shortenWords(parsed.productName || fallback.productName, 28),
      tagline: shortenWords(parsed.tagline || fallback.tagline, 28),
      netWeight: shortenWords(parsed.netWeight || fallback.netWeight, 16),
      badgeText: shortenWords(parsed.badgeText || fallback.badgeText, 14),
      sideText: shortenWords(parsed.sideText || fallback.sideText, 28),
      backHeadline: shortenWords(parsed.backHeadline || fallback.backHeadline, 26),
      backBody: shortenWords(parsed.backBody || fallback.backBody, 80),
      flapText: shortenWords(parsed.flapText || fallback.flapText, 22),
      tableTitle: shortenWords(parsed.tableTitle || fallback.tableTitle, 22),
      tableRows: safeRows.length >= 2 ? safeRows : fallback.tableRows,
      colors: resolved.colors,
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
export async function generateVectorElement({ prompt, style = "Modern", colorChoice = "auto" }) {
  const check = validatePrompt(prompt);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const palette = resolvePalette(colorChoice, check.prompt, null, style).colors;
  const useMock = shouldUseMockAi();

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
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare";
  const quality = process.env.OPENAI_IMAGE_QUALITY || "low";

  const finalPrompt = `${heroItemPrompt}. Photorealistic, appetizing, professional studio lighting, crisp edges, isolated on a 100% pure transparent alpha background with no floor shadow, no studio backdrop gradient, no box, no packaging, no tray, no plate, no text, no letters, no logos.`;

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
    return { ok: false, status: 400, error: "AI lighting is not available right now. You can still use the Lighting sliders." };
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
    formData.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare");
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
    formData.append("quality", process.env.OPENAI_IMAGE_QUALITY || "low");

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
  colorChoice = "auto",
  attempt = 0,
  useMagicPrompt = true,
  customEnhancedPrompt = "",
  hasUserLogo = false,
  hasUserProduct = false,
  seed: customSeed = null,
  panelAspects = null,
  previousLayoutSpec = null,
}) {
  const check = validatePrompt(prompt);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const seed = Number(customSeed) || makeSeed();
  const layoutSpec = chooseLayoutSpec(
    style,
    panelAspects || { frontAspect: 0.67 },
    seed,
    previousLayoutSpec
  );

  const useMock = shouldUseMockAi();
  const planFallback = buildFallbackPlan(
    check.prompt,
    style,
    useMagicPrompt,
    attempt,
    colorChoice,
    check.prompt
  );

  if (useMock) {
    const sampleUrl = pickSampleImage(check.prompt, style, attempt);
    return {
      ok: true,
      mode: "mock",
      imageUrl: sampleUrl,
      enhancedPrompt: planFallback.enhancedPrompt,
      usedMagicPrompt: useMagicPrompt,
      colorInfo: {
        id: planFallback.paletteId,
        label: planFallback.paletteLabel,
        source: planFallback.paletteSource,
        sourceLabel: planFallback.paletteSourceLabel,
      },
      designPack: {
        seed,
        layoutSpec,
        backgroundUrl: null,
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
    useMagicPrompt && !customEnhancedPrompt?.trim(),
    colorChoice,
    check.prompt
  );

  // Step V2: remove generateVectorBackgroundSvg call (keep function unused); patterns + depth are code-made
  const heroUrl =
    hasUserProduct || !openaiKey
      ? null
      : await generateOpenAIImage(openaiKey, {
          heroItemPrompt: plan.heroItemPrompt,
        });

  if (plan) {
    return {
      ok: true,
      mode: "real",
      provider: openaiKey ? "openai" : "gemini",
      imageUrl: heroUrl || pickSampleImage(check.prompt, style, attempt),
      enhancedPrompt: plan.enhancedPrompt,
      usedMagicPrompt: useMagicPrompt,
      colorInfo: {
        id: plan.paletteId,
        label: plan.paletteLabel,
        source: plan.paletteSource,
        sourceLabel: plan.paletteSourceLabel,
      },
      designPack: {
        seed,
        layoutSpec,
        backgroundUrl: null,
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
