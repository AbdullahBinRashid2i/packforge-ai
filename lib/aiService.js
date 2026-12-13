import { netLabel, stripQuotes } from "./packText.js";
import { GoogleGenAI } from "@google/genai";
import { pickFontPairing } from "./fonts.js";
import { PALETTES, resolvePalette } from "./palettes.js";
import { makeSeed } from "./random.js";
import { chooseLayoutSpec, preferredFront } from "./layouts/chooseLayoutSpec.js";
import { THEMES, detectTheme, getTheme, STYLE_PHOTO_MOOD } from "./designThemes.js";
import { buildHeroDataUrl } from "./heroArt.js";

// Style words added to the user's prompt so the artwork matches their choice
const STYLE_PROMPTS = {
  Modern: "clean modern Swiss-grid geometric packaging surface texture, refined tonal contrast",
  Festive: "warm festive celebration packaging pattern, joyful gold accents and rich warmth",
  Minimal: "minimalist soft neutral packaging paper texture, subtle editorial elegance",
  Kids: "playful colorful kids-friendly packaging illustration pattern, cheerful and bright",
  Premium: "luxury artisan gold and rich packaging texture, tactile editorial look",
  Vintage: "retro heritage packaging, old-label typography, badges and fine lines, warm aged colours",
  Organic: "natural earthy packaging, recycled paper feel, hand-drawn leaves, soft muted colours",
  Pop: "loud pop packaging, huge type, high-contrast colour blocks, energetic",
  Fresh: "fresh juicy packaging, bright sunny colours, light airy layout, splashes and slices",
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
    .replace(/[\s/]on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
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

const FILLER_WORDS = new Set([
  "premium", "fun", "calm", "luxury", "luxurious", "new", "best", "kids", "kid", "children",
  "feel", "style", "design", "packaging", "package", "pack", "box", "gift", "a", "an", "the",
  "my", "our", "of", "and", "nice", "cool", "beautiful", "elegant", "modern", "minimal",
  "festive", "bold", "vibe", "look", "brand", "product", "some", "very", "super", "amazing",
]);

function titleCase(str) {
  return String(str || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

// "Premium dates from Madinah" -> "Madinah Dates", "Fun strawberry cereal for kids" -> "Strawberry Cereal"
export function extractProductName(prompt, theme) {
  const raw = String(prompt || "").replace(/["'“”]/g, " ").trim();
  const fromMatch = raw.match(/\bfrom\s+([A-Za-z][A-Za-z-]+)\s*$/i);
  let core = raw.split(/,|\.|;|\s+for\s+|\s+with\s+|\s+from\s+|\s+by\s+|\s+called\s+/i)[0] || raw;
  let words = core
    .replace(/[^\p{L}\p{N}\s'&-]/gu, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER_WORDS.has(w.toLowerCase()));
  if (words.length > 4) words = words.slice(-4);
  if (fromMatch && words.length <= 2) words = [fromMatch[1], ...words];
  const name = titleCase(words.join(" "));
  return name || theme?.label || "Artisan Treats";
}

// Brand name from the prompt ("called Noor", "brand: Noor") or the theme list
export function extractBrandName(prompt, theme, seed = 1) {
  const raw = String(prompt || "");
  const m = raw.match(
    /\b(?:called|named|brand(?:\s+name)?\s*(?:is|:)?)\s+["“]?([A-Z][\w&'-]*(?:\s+[A-Z][\w&'-]*){0,2})/
  );
  if (m && m[1]) return m[1].trim();
  const list = theme?.brands?.length ? theme.brands : ["Craft Kitchen"];
  return list[Math.abs(Number(seed) || 0) % list.length];
}

export function buildFallbackPlan(
  prompt,
  style,
  useMagicPrompt = true,
  attempt = 0,
  colorChoice = "auto",
  rawUserPrompt = "",
  seed = 1
) {
  const theme = detectTheme(rawUserPrompt || prompt);
  const variant = (Number(seed) || 1) + (Number(attempt) || 0);
  const resolved = resolvePalette(colorChoice, rawUserPrompt || prompt, null, style, {
    themePalettes: theme.palettes,
    seed: variant,
    ignoreKeywords: theme.keywords,
  });
  const productName = shortenWords(extractProductName(rawUserPrompt || prompt, theme), 28);
  const brandName = shortenWords(extractBrandName(rawUserPrompt || prompt, theme, variant), 26);
  const arabic = Boolean(theme.arabic);
  const fontPairing = pickFontPairing(style, variant, { arabic });
  const isNonFood = Boolean(theme.nonFood);
  const flavorWords = theme.flavorWords || ["Fresh", "Tasty", "Natural"];

  const enhancedPrompt = useMagicPrompt
    ? `${style} retail packaging for "${productName}" by ${brandName} (${theme.label} theme, ${resolved.label}): ${prompt}. ${theme.kicker.toLowerCase()} feel, ${flavorWords.join(", ").toLowerCase()} mood, hero shot of ${theme.scene}.`
    : prompt;

  const nutrition = theme.nutrition || null;
  return {
    enhancedPrompt,
    style,
    themeId: theme.id,
    themeLabel: theme.label,
    fontPairing,
    fontLock: arabic,
    paletteId: resolved.id,
    paletteLabel: resolved.label,
    paletteSource: resolved.source,
    paletteSourceLabel: resolved.sourceLabel,
    brandName,
    productName,
    arabicName: arabic ? theme.arabicName : "",
    subLine: theme.subLine,
    kicker: theme.kicker,
    flavorWords,
    claims: theme.claims,
    ingredients: theme.ingredients,
    nutrition,
    specs: theme.specs || null,
    storage: theme.storage,
    directions: theme.directions,
    story: theme.story,
    tagline: shortenWords(flavorWords.slice(0, 2).join(" · "), 22),
    netWeight: shortenWords(netLabel(theme.netWeight), 16),
    badgeText: shortenWords(theme.claims?.[0] || (isNonFood ? "PRO GRADE" : "100% NATURAL"), 14),
    sideText: shortenWords(theme.subLine.toUpperCase(), 28),
    backHeadline: shortenWords(theme.story?.[0] || "Our Recipe", 26),
    backBody: shortenWords(theme.story?.[1] || "", 80),
    flapText: shortenWords(brandName.toUpperCase(), 22),
    tableTitle: shortenWords(isNonFood || !nutrition ? "SPECIFICATIONS" : "NUTRITION FACTS", 22),
    tableRows: (nutrition || theme.specs || []).slice(0, 4),
    colors: resolved.colors,
    heroItemPrompt: `${theme.scene}${productName ? `, clearly showing ${productName.toLowerCase()}` : ""}`,
  };
}

const cleanList = (arr, max, len) =>
  Array.isArray(arr)
    ? arr.map((x) => shortenWords(x, len)).filter(Boolean).slice(0, max)
    : null;

const cleanRows = (arr, max) =>
  Array.isArray(arr)
    ? arr
        .map((r) => (Array.isArray(r) && r.length >= 2 ? [shortenWords(r[0], 20), shortenWords(r[1], 12)] : null))
        .filter((r) => r && r[0] && r[1])
        .slice(0, max)
    : null;

// Ask AI text model (OpenAI -> Gemini fallback) for structured packaging copy, paletteId & hero prompt
async function createDesignPlan(
  prompt,
  style,
  attempt,
  useMagicPrompt,
  colorChoice = "auto",
  rawUserPrompt = "",
  seed = 1
) {
  const fallback = buildFallbackPlan(
    prompt,
    style,
    useMagicPrompt,
    attempt,
    colorChoice,
    rawUserPrompt,
    seed
  );
  const fallbackTheme = getTheme(fallback.themeId);
  const paletteChoicesText = PALETTES.map((p) => `${p.id} (${p.label})`).join(", ");
  const themeChoicesText = THEMES.map((t) => t.id).join(", ");
  const STYLE_BRIEF = {
    Premium: "luxury and refined: deep rich colours, gold foil, serif or script type, framed label, calm confident copy",
    Festive: "celebration: rich jewel colours, gold, ribbons and seals, warm generous copy",
    Modern: "bold and graphic: poster-size condensed type, strong contrast, short punchy copy",
    Minimal: "calm and minimal: lots of space, soft neutral colours, clean sans type, very short copy",
    Kids: "fun but NOT childish (think big snack brands): bright confident colours, chunky rounded type, energetic copy, no baby talk",
    Vintage: "heritage and retro: classic label shapes, serif and display type, fine lines and badges, 'since' style copy",
    Organic: "natural and honest: earthy muted colours, calm serif type, leaves and raw ingredients, short sincere copy",
    Pop: "loud and confident: huge condensed type, big colour blocks, the product huge, very short punchy copy",
    Fresh: "fresh and bright: sunny clean colours, light airy layout, juicy product, upbeat short copy",
  };

  const systemPrompt = `You are a senior packaging art director creating store-ready retail packaging.
The style "${style}" means: ${STYLE_BRIEF[style] || STYLE_BRIEF.Modern}.
Given a user's short product prompt, return ONLY valid JSON (DO NOT return any hex color codes):
- themeId: ONE of [${themeChoicesText}, generic] that matches the product
- paletteId: Choose ONE id strictly from [${paletteChoicesText}] that fits BOTH the product and the "${style}" mood${Number(attempt || 0) > 0 ? " (Variation " + (Number(attempt) + 1) + ": explore a fresh fitting option from the list)" : ""}.
- enhancedPrompt: ${useMagicPrompt ? "Expand the idea into a rich 2-sentence creative brief (mood, colours, type, hero image)." : "Keep closely aligned to the user's exact words."}
- brandName: 1-3 words (use the name from the prompt if given, else invent an authentic, ownable brand name; never a real famous brand)
- productName: 1-4 words, the product itself (e.g. "Garam Masala", "Medjool Dates")
- subLine: 2-3 words shown in script under the name (e.g. "Traditional Blend", "Luxury Dates")
- kicker: 2-3 uppercase words (e.g. "PURE SPICES", "100% ARABICA")
- flavorWords: array of exactly 3 short words or pairs (e.g. ["Rich Aroma","Bold Flavour","Pure Spices"])
- claims: array of 4 short pack claims (each 22 chars or fewer, e.g. "No Preservatives")
- arabicName: if the product is Arabic/Middle-East market (dates, Arabic sweets, oud), the product name in Arabic script, else ""
- ingredients: realistic ingredients line (max 140 chars)
- nutrition: for food/drink, 6-7 rows [label, value] per 100 g (e.g. ["Energy","480 kcal"], ["of which sugars","24 g"]); for non-food, []
- specs: for non-food, 4 rows [label, value]; else []
- storage: 1 sentence (max 90 chars)
- directions: 1 sentence how to use/serve (max 90 chars)
- story: [heading of 2-4 words, 1 sentence of max 110 chars] for the side panel
- tagline: 3-4 words (28 chars or fewer)
- netWeight: "NET WT 250g" for solids sold by weight; only the volume for drinks and liquids, e.g. "500 ML" (never "NET WT" with ml or litres) (16 chars or fewer)
- badgeText: 2 words max (14 characters or fewer)
- heroItemPrompt: Describe ONE appetising hero arrangement for the pack photo: the product plus 2-4 real ingredients or props (e.g. a wooden bowl of spice powder with cinnamon sticks and dried chilies; a cup of coffee with steam and scattered beans). It is a cut-out: NEVER a box, NEVER packaging, NEVER a full scene or background, no text.`;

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

    const theme = getTheme(parsed.themeId && parsed.themeId !== "generic" ? parsed.themeId : fallback.themeId);
    const arabic = Boolean(theme.arabic);
    const resolvedThemed = resolvePalette(colorChoice, rawUserPrompt || prompt, parsed.paletteId, style, {
      themePalettes: theme.palettes,
      seed,
      ignoreKeywords: theme.keywords,
    });
    const nutrition = cleanRows(parsed.nutrition, 7);
    const specs = cleanRows(parsed.specs, 5);
    const story = Array.isArray(parsed.story) && parsed.story.length >= 2
      ? [shortenWords(parsed.story[0], 30), shortenWords(parsed.story[1], 120)]
      : theme.story;
    return {
      enhancedPrompt: String(parsed.enhancedPrompt || fallback.enhancedPrompt).slice(0, 420),
      style,
      themeId: theme.id,
      themeLabel: theme.label,
      fontPairing: pickFontPairing(style, seed, { arabic }),
      fontLock: arabic,
      paletteId: resolvedThemed.id,
      paletteLabel: resolvedThemed.label,
      paletteSource: resolvedThemed.source,
      paletteSourceLabel: resolvedThemed.sourceLabel,
      brandName: shortenWords(stripQuotes(parsed.brandName) || fallback.brandName, 26),
      productName: shortenWords(stripQuotes(parsed.productName) || fallback.productName, 28),
      arabicName: arabic ? String(parsed.arabicName || theme.arabicName || "").slice(0, 30) : "",
      subLine: shortenWords(parsed.subLine || theme.subLine, 24),
      kicker: shortenWords(parsed.kicker || theme.kicker, 22).toUpperCase(),
      flavorWords: cleanList(parsed.flavorWords, 3, 16) || theme.flavorWords,
      claims: cleanList(parsed.claims, 4, 22) || theme.claims,
      ingredients: shortenWords(parsed.ingredients || theme.ingredients, 160),
      nutrition: nutrition && nutrition.length >= 4 ? nutrition : theme.nutrition,
      specs: specs && specs.length >= 2 ? specs : theme.specs || null,
      storage: shortenWords(parsed.storage || theme.storage, 100),
      directions: shortenWords(parsed.directions || theme.directions, 100),
      story,
      tagline: shortenWords(stripQuotes(parsed.tagline) || fallback.tagline, 28),
      netWeight: shortenWords(netLabel(parsed.netWeight, fallback.netWeight), 16),
      badgeText: shortenWords(parsed.badgeText || fallback.badgeText, 14),
      sideText: shortenWords(parsed.sideText || fallback.sideText, 28),
      backHeadline: shortenWords(stripQuotes(story[0]) || fallback.backHeadline, 26),
      backBody: shortenWords(story[1] || fallback.backBody, 80),
      flapText: shortenWords(stripQuotes(parsed.flapText) || fallback.flapText, 22),
      tableTitle: shortenWords(parsed.tableTitle || fallback.tableTitle, 22),
      tableRows: safeRows.length >= 2 ? safeRows : fallback.tableRows,
      colors: resolvedThemed.colors,
      heroItemPrompt: String(parsed.heroItemPrompt || fallback.heroItemPrompt).slice(0, 300),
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
async function generateOpenAIImage(openaiKey, { heroItemPrompt, style = "Modern" }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare";
  const quality = process.env.OPENAI_IMAGE_QUALITY || "low";

  const mood = STYLE_PHOTO_MOOD[style] || STYLE_PHOTO_MOOD.Modern;
  const finalPrompt = `Packaging hero shot: ${heroItemPrompt}. ${mood}. Photorealistic and appetising, everything grouped as one tight composition with real depth: overlapping items, a soft natural contact shadow directly under the group, crisp edges, rich texture. Cut-out isolated on a 100% transparent background (no backdrop, no floor, no table surface beyond the shadow), no box, no packaging, no label, no text, no letters, no logos.`;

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
  // The product decides the composition first (dates -> swoosh, chips -> giant crop...)
  const aspects = panelAspects || { frontAspect: 0.67 };
  let themeFront = preferredFront(style, detectTheme(check.prompt)?.id, aspects.frontAspect, seed);
  if (previousLayoutSpec?.frontArchetype === themeFront) themeFront = null; // "generate again" = new look
  const layoutSpec = chooseLayoutSpec(style, aspects, seed, previousLayoutSpec, themeFront);

  const useMock = shouldUseMockAi();
  const planFallback = buildFallbackPlan(
    check.prompt,
    style,
    useMagicPrompt,
    attempt,
    colorChoice,
    check.prompt,
    seed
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
        // Vector hero picture for the product theme (no AI key needed)
        heroUrl: hasUserProduct ? null : buildHeroDataUrl(getTheme(planFallback.themeId).hero, seed),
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
    check.prompt,
    seed
  );

  // Step V2: remove generateVectorBackgroundSvg call (keep function unused); patterns + depth are code-made
  const aiHeroUrl =
    hasUserProduct || !openaiKey
      ? null
      : await generateOpenAIImage(openaiKey, {
          heroItemPrompt: plan.heroItemPrompt,
          style,
        });
  // If the photo could not be made, use the vector hero so the design is never empty
  const heroUrl =
    aiHeroUrl || (hasUserProduct ? null : buildHeroDataUrl(getTheme(plan.themeId).hero, seed));

  if (plan) {
    return {
      ok: true,
      mode: "real",
      provider: openaiKey ? "openai" : "gemini",
      imageUrl: aiHeroUrl || pickSampleImage(check.prompt, style, attempt),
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
