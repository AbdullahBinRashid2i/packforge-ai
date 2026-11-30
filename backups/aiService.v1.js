import { GoogleGenAI } from "@google/genai";

// Style words added to the user's prompt so the artwork matches their choice
const STYLE_PROMPTS = {
  Modern: "clean modern Swiss-grid geometric packaging surface texture, refined tonal contrast",
  Festive: "warm festive celebration packaging pattern, joyful gold accents and rich warmth",
  Minimal: "minimalist soft neutral packaging paper texture, subtle editorial elegance",
  Kids: "playful colorful kids-friendly packaging illustration pattern, cheerful and bright",
  Premium: "luxury artisan gold and deep emerald/obsidian packaging texture, tactile editorial look",
};

const STYLE_PALETTES = {
  Modern: {
    bg: "#F8F6F0",
    bandBg: "#0B4635",
    bandText: "#FAF9F5",
    titleColor: "#0B4635",
    subtitleColor: "#1B1B1B",
    accentBg: "#C8941A",
    accentText: "#FFFFFF",
  },
  Festive: {
    bg: "#FAF5EA",
    bandBg: "#7A1C1C",
    bandText: "#FAF9F5",
    titleColor: "#5E1212",
    subtitleColor: "#2B1B18",
    accentBg: "#C8941A",
    accentText: "#1B1B1B",
  },
  Minimal: {
    bg: "#FAF9F5",
    bandBg: "#1B1B1B",
    bandText: "#FAF9F5",
    titleColor: "#1B1B1B",
    subtitleColor: "#4A4A4A",
    accentBg: "#0B4635",
    accentText: "#FFFFFF",
  },
  Kids: {
    bg: "#FFF9EC",
    bandBg: "#0B4635",
    bandText: "#FFFFFF",
    titleColor: "#0B4635",
    subtitleColor: "#C0392B",
    accentBg: "#C8941A",
    accentText: "#FFFFFF",
  },
  Premium: {
    bg: "#F9F6EE",
    bandBg: "#0B4635",
    bandText: "#F7E6B7",
    titleColor: "#0B4635",
    subtitleColor: "#2C2C2C",
    accentBg: "#C8941A",
    accentText: "#1B1B1B",
  },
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
          break; // Quota overflow -> switch immediately to Gemini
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

  // Fallback to Gemini (valid model names)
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

function buildFallbackPlan(prompt, style, useMagicPrompt = true) {
  const palette = STYLE_PALETTES[style] || STYLE_PALETTES.Modern;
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
    ? `Commercial retail packaging design for "${productName}" in ${style} style: ${prompt}. 60-30-10 color harmony, layered vector background with soft organic curves, studio-lit hero centerpiece with soft glow, crisp typography with depth, and structured back-panel specification table.`
    : prompt;

  return {
    enhancedPrompt,
    brandName: "Craft Studio",
    productName,
    tagline: isNonFood ? "Engineered Performance • 1L" : "Baked Fresh Daily • 250g",
    netWeight: isNonFood ? "1000 ML" : "NET WT 250g",
    badgeText: isNonFood ? "PRO GRADE" : "100% NATURAL",
    sideText: isNonFood ? "HIGH PERFORMANCE FORMULA" : "SMALL BATCH • ARTISAN RECIPE",
    backHeadline: isNonFood ? "Technical Overview" : "Our Recipe",
    backBody: isNonFood
      ? "Precision-formulated for reliable\nprotection and clean operation."
      : "Crafted in small batches with pure\ningredients and zero preservatives.",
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
    heroItemPrompt: useMagicPrompt
      ? `Studio product photography style isolated centerpiece for ${prompt}, crisp soft studio rim lighting, sharp detail, centered composition, NO text, NO words, isolated on transparent background.`
      : `Isolated product for ${prompt}, NO text, transparent background.`,
  };
}

// Ask AI text model (OpenAI -> Gemini fallback) for structured packaging plan
async function createDesignPlan(prompt, style, attempt, useMagicPrompt) {
  const fallback = buildFallbackPlan(prompt, style, useMagicPrompt);

  const systemPrompt = `You are a world-class packaging creative director trained in 60-30-10 color balance and Rule of Thirds design.
Given a user's short product prompt and style, return ONLY valid JSON for a store-ready retail box:
- enhancedPrompt: ${useMagicPrompt ? "Expand the user's short idea into a rich 2-sentence creative brief describing palette, vector motifs, studio lighting, and typography tone." : "Keep closely aligned to the user's exact words."}
- brandName: short 1-3 words (use name from prompt if provided, else invent an authentic brand name)
- productName: 2-4 words
- tagline: short 3-5 words
- netWeight: e.g. "NET WT 250g" or "500 ML"
- badgeText: 2-3 uppercase words
- sideText: 3-5 uppercase words
- backHeadline: 2-4 words
- backBody: 2 short lines separated by \\n (max 75 chars total)
- flapText: 2-4 uppercase words
- tableTitle: "NUTRITION FACTS" for food/drinks OR "SPECIFICATIONS" for non-food products
- tableRows: array of 4 arrays [label, value], realistic for this exact product
- colors: { bg (60% dominant soft light hex #F5...-#FF...), bandBg (30% rich secondary hex), bandText (high-contrast light hex), titleColor (deep dark hex), subtitleColor (muted dark hex), accentBg (10% vibrant accent hex), accentText (high-contrast hex) }
- heroItemPrompt: Detailed prompt for a crisp studio-lit isolated product illustration/photo matching the user prompt, centered, NO text, NO letters, transparent background.`;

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
      colors: {
        bg: parsed.colors?.bg || fallback.colors.bg,
        bandBg: parsed.colors?.bandBg || fallback.colors.bandBg,
        bandText: parsed.colors?.bandText || fallback.colors.bandText,
        titleColor: parsed.colors?.titleColor || fallback.colors.titleColor,
        subtitleColor: parsed.colors?.subtitleColor || fallback.colors.subtitleColor,
        accentBg: parsed.colors?.accentBg || fallback.colors.accentBg,
        accentText: parsed.colors?.accentText || fallback.colors.accentText,
      },
      heroItemPrompt: parsed.heroItemPrompt || fallback.heroItemPrompt,
    };
  } catch (err) {
    console.warn("[aiService] Plan generation fallback:", err?.message || err);
    return fallback;
  }
}

// Generate rich Vector SVG Background (OpenAI -> Gemini fallback) following 60-30-10 color balance
async function generateVectorBackgroundSvg(prompt, style, colors, attempt) {
  const styleAddon = STYLE_PROMPTS[style] || STYLE_PROMPTS.Modern;
  const systemPrompt = `You are a senior vector packaging surface designer.
Output ONLY a raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">...</svg>.
Design a layered, organic, alive packaging background (NOT flat plain rectangles):
- Follow 60-30-10 color balance using base ${colors.bg}, secondary ${colors.bandBg}, accent ${colors.accentBg}.
- Include <defs> with soft <linearGradient> / <radialGradient> depth + subtle <pattern> geometric/organic motif (stars, leaves, waves, bubbles, or dots matching the product).
- Add flowing curved bezier <path> waves, soft translucent circles/glows, and delicate corner flourishes so the surface feels tactile and alive.
- Keep contrast gentle so foreground text and product stay readable.
- Strictly NO <text>, NO <script>, NO <image>, NO box outlines.`;

  const userPrompt = `Product: "${prompt}"\nStyle: ${style} (${styleAddon})\nVariation: ${Number(attempt || 0) + 1}`;
  const res = await runTextWithFallback({ systemPrompt, userPrompt, jsonMode: false, temperature: 0.9 });
  const safe = extractSafeSvg(res?.text || "");
  return safe ? { url: svgToDataUrl(safe), provider: res.provider } : null;
}

// Generate crisp Vector SVG Brand Emblem/Logo (OpenAI -> Gemini fallback)
async function generateVectorLogoSvg(prompt, colors) {
  const systemPrompt = `You are a brand identity vector icon designer.
Output ONLY a raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">...</svg>.
Create a clean, memorable, symmetrical 2-color vector brand emblem icon matching the product.
Use ${colors.bandBg} and ${colors.accentBg} with clean <path>, <circle>, <polygon> shapes and smooth curves.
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

  const palette = STYLE_PALETTES[style] || STYLE_PALETTES.Modern;
  const useMock = process.env.USE_MOCK_AI !== "false";

  if (useMock) {
    const mockSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
  <defs>
    <linearGradient id="sealGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette.accentBg}" />
      <stop offset="100%" stop-color="${palette.bandBg}" />
    </linearGradient>
  </defs>
  <circle cx="80" cy="80" r="64" fill="url(#sealGrad)" opacity="0.92" />
  <circle cx="80" cy="80" r="52" fill="none" stroke="#FAF9F5" stroke-width="3" stroke-dasharray="6,4" />
  <polygon points="80,38 91,64 119,66 97,84 104,112 80,97 56,112 63,84 41,66 69,64" fill="#FAF9F5" />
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

  const userPrompt = `Vector packaging element: "${check.prompt}". Style: ${style}. Preferred palette: ${palette.bandBg}, ${palette.accentBg}, ${palette.bg}.`;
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

// Raster image generation ONLY for the real hero product photo/illustration
async function generateOpenAIImage(openaiKey, { prompt, size, quality, transparent }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);
  try {
    const body = {
      model: "gpt-image-1-mini",
      prompt,
      size,
      quality,
      output_format: transparent ? "png" : "jpeg",
      n: 1,
    };
    if (transparent) {
      body.background = "transparent";
    } else {
      body.output_compression = 88;
    }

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
    const mime = transparent ? "image/png" : "image/jpeg";
    return b64 ? `data:${mime};base64,${b64}` : null;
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
    formData.append("model", "gpt-image-1-mini");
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
    formData.append("quality", "medium");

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
  const planFallback = buildFallbackPlan(check.prompt, style, useMagicPrompt);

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

  // Vector Background (OpenAI -> Gemini) + Vector Logo (OpenAI -> Gemini) + Raster Hero Product ONLY
  const [bgResult, logoUrl, heroUrl] = await Promise.all([
    generateVectorBackgroundSvg(activePrompt, style, plan.colors, attempt),
    hasUserLogo ? Promise.resolve(null) : generateVectorLogoSvg(activePrompt, plan.colors),
    hasUserProduct || !openaiKey
      ? Promise.resolve(null)
      : generateOpenAIImage(openaiKey, {
          prompt: `${plan.heroItemPrompt}. Strictly NO text, NO words, NO letters.`,
          size: "1024x1024",
          quality: "medium",
          transparent: true,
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
        logoUrl,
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
