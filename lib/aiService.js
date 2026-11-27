import { GoogleGenAI } from "@google/genai";

// Style words added to the user's prompt so the artwork matches their choice
const STYLE_PROMPTS = {
  Modern: "clean modern geometric packaging surface pattern, balanced colors",
  Festive: "warm festive celebration packaging pattern, joyful and bright",
  Minimal: "minimalist soft pastel packaging texture, subtle and clean",
  Kids: "playful colorful kids-friendly packaging illustration pattern, cheerful",
  Premium: "luxury artisan gold and deep green packaging pattern, elegant",
};

const STYLE_PALETTES = {
  Modern: {
    bg: "#F8F6F0",
    titleColor: "#0B4635",
    subtitleColor: "#1B1B1B",
    accentBg: "#C8941A",
    accentText: "#FFFFFF",
  },
  Festive: {
    bg: "#0B4635",
    titleColor: "#FFFFFF",
    subtitleColor: "#F2D07B",
    accentBg: "#C8941A",
    accentText: "#1B1B1B",
  },
  Minimal: {
    bg: "#FAF9F5",
    titleColor: "#1B1B1B",
    subtitleColor: "#0B4635",
    accentBg: "#0B4635",
    accentText: "#FFFFFF",
  },
  Kids: {
    bg: "#FFF8E7",
    titleColor: "#0B4635",
    subtitleColor: "#C0392B",
    accentBg: "#C8941A",
    accentText: "#FFFFFF",
  },
  Premium: {
    bg: "#0B4635",
    titleColor: "#F7E6B7",
    subtitleColor: "#FAF9F5",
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

  if (clean.length > 300) {
    return {
      ok: false,
      error: "Your description is too long. Please keep it under 300 characters.",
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

function buildFallbackPlan(prompt, style) {
  const palette = STYLE_PALETTES[style] || STYLE_PALETTES.Modern;
  const words = prompt
    .replace(/[^\w\s'-]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const titleWords = words.slice(0, 3).map((w) => w[0].toUpperCase() + w.slice(1));
  const productName = titleWords.join(" ") || "Artisan Treats";

  return {
    brandName: "Craft Bakery",
    productName,
    tagline: "Baked Fresh Daily • 250g",
    badgeText: "PREMIUM QUALITY",
    sideText: "FRESHLY MADE • NET WT 250g",
    backHeadline: "Made With Care",
    backBody: "Crafted in small batches\nwith fine ingredients.",
    flapText: "OPEN FOR GOODNESS",
    colors: palette,
    bgImagePrompt: `Flat seamless print-ready packaging background surface pattern inspired by ${prompt}, ${STYLE_PROMPTS[style] || STYLE_PROMPTS.Modern}. Subtle framing, rich texture, strictly NO text, NO words, NO box outlines.`,
    heroItemPrompt: `Appetizing isolated product illustration for ${prompt}, clean commercial packaging artwork style, crisp centered cluster, NO text, NO words, NO background.`,
    logoEmblemPrompt: `Simple circular artisan brand seal emblem icon for ${prompt}, clean flat vector packaging badge, NO text, NO letters, isolated.`,
  };
}

// Ask OpenAI text model for a structured multi-layer packaging design plan
async function createDesignPlan(openaiKey, prompt, style, attempt) {
  const fallback = buildFallbackPlan(prompt, style);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        temperature: 0.85,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a senior packaging designer. Given a user product prompt and style, return ONLY valid JSON describing all layers of a printable box design: brandName (1-3 words), productName (2-3 words), tagline (short 3-5 words), badgeText (2-3 uppercase words), sideText (short 3-5 uppercase words), backHeadline (2-4 words), backBody (2 short lines separated by \\n, max 60 chars total), flapText (2-3 uppercase words), colors {bg, titleColor, subtitleColor, accentBg, accentText} (all valid 6-char hex codes with strong readability contrast), bgImagePrompt (soft, subtle, low-contrast seamless packaging background texture/pattern so foreground text and hero art read clearly, NO text/letters/box outlines), heroItemPrompt (isolated hero product illustration matching the user prompt, e.g. golden butter biscuits or cupcakes, centered, NO text/letters, transparent background), logoEmblemPrompt (minimalist flat vector brand icon/emblem matching the product, NO text/letters, transparent background).",
          },
          {
            role: "user",
            content: `Product prompt: "${prompt}"\nStyle: ${style}\nVariation: ${Number(attempt || 0) + 1}`,
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return fallback;
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);

    return {
      brandName: String(parsed.brandName || fallback.brandName).slice(0, 28),
      productName: String(parsed.productName || fallback.productName).slice(0, 32),
      tagline: String(parsed.tagline || fallback.tagline).slice(0, 36),
      badgeText: String(parsed.badgeText || fallback.badgeText).slice(0, 24),
      sideText: String(parsed.sideText || fallback.sideText).slice(0, 34),
      backHeadline: String(parsed.backHeadline || fallback.backHeadline).slice(0, 30),
      backBody: String(parsed.backBody || fallback.backBody).slice(0, 80),
      flapText: String(parsed.flapText || fallback.flapText).slice(0, 26),
      colors: {
        bg: parsed.colors?.bg || fallback.colors.bg,
        titleColor: parsed.colors?.titleColor || fallback.colors.titleColor,
        subtitleColor: parsed.colors?.subtitleColor || fallback.colors.subtitleColor,
        accentBg: parsed.colors?.accentBg || fallback.colors.accentBg,
        accentText: parsed.colors?.accentText || fallback.colors.accentText,
      },
      bgImagePrompt: parsed.bgImagePrompt || fallback.bgImagePrompt,
      heroItemPrompt: parsed.heroItemPrompt || fallback.heroItemPrompt,
      logoEmblemPrompt: parsed.logoEmblemPrompt || fallback.logoEmblemPrompt,
    };
  } catch (err) {
    console.warn("[aiService] Plan generation fallback:", err?.message || err);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

async function generateOpenAIImage(openaiKey, { prompt, size, quality, transparent }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 50000);
  try {
    const body = {
      model: "gpt-image-1-mini",
      prompt,
      size,
      quality,
      output_format: "png",
      n: 1,
    };
    if (transparent) {
      body.background = "transparent";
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
    return b64 ? `data:image/png;base64,${b64}` : null;
  } catch (err) {
    console.warn("[aiService] OpenAI image timeout/error:", err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function generateGeminiSvgFallback(geminiKey, prompt, style, attempt) {
  if (!geminiKey) return null;
  const ai = new GoogleGenAI({ apiKey: geminiKey });
  const styleAddon = STYLE_PROMPTS[style] || STYLE_PROMPTS.Modern;
  const svgPrompt = `You are a professional packaging surface-pattern designer.
Create a clean, seamless, print-ready 800x600 SVG background pattern for a product box.
User request: "${prompt}"
Style: ${style} (${styleAddon})
Variation: ${Number(attempt || 0) + 1}
Rules:
- Output ONLY raw <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">...</svg>
- Include <defs> with gradient background + <pattern patternUnits="userSpaceOnUse"> with illustrations.
- No <text>, <script>, <image>, or 3D box outlines.`;

  for (const modelName of ["gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await ai.models.generateContent({
        model: modelName,
        contents: svgPrompt,
        config: { temperature: 0.9, abortSignal: controller.signal },
      });
      const safe = extractSafeSvg(res?.text || "");
      if (safe) {
        return `data:image/svg+xml;base64,${Buffer.from(safe, "utf8").toString("base64")}`;
      }
    } catch {
      // Try next fallback model
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function generateArtwork({ prompt, style = "Modern", attempt = 0 }) {
  const check = validatePrompt(prompt);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const useMock = process.env.USE_MOCK_AI !== "false";
  const planFallback = buildFallbackPlan(check.prompt, style);

  // MOCK MODE: return pre-made sample background + complete multi-layer text plan
  if (useMock) {
    const sampleUrl = pickSampleImage(check.prompt, style, attempt);
    return {
      ok: true,
      mode: "mock",
      imageUrl: sampleUrl,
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

  if (openaiKey) {
    // 1. Get structured multi-layer creative plan
    const plan = await createDesignPlan(openaiKey, check.prompt, style, attempt);

    // 2. Generate Background, Isolated Hero Product (transparent), and Brand Logo (transparent) in parallel
    const [bgUrl, heroUrl, logoUrl] = await Promise.all([
      generateOpenAIImage(openaiKey, {
        prompt: `${plan.bgImagePrompt}. Strictly NO text, NO words, NO letters, NO box outlines.`,
        size: "1536x1024",
        quality: "medium",
        transparent: false,
      }),
      generateOpenAIImage(openaiKey, {
        prompt: `${plan.heroItemPrompt}. Strictly NO text, NO words, NO letters.`,
        size: "1024x1024",
        quality: "medium",
        transparent: true,
      }),
      generateOpenAIImage(openaiKey, {
        prompt: `${plan.logoEmblemPrompt}. Strictly NO text, NO letters.`,
        size: "1024x1024",
        quality: "low",
        transparent: true,
      }),
    ]);

    const finalBg = bgUrl || (await generateGeminiSvgFallback(geminiKey, check.prompt, style, attempt));
    if (finalBg || heroUrl) {
      return {
        ok: true,
        mode: "real",
        provider: bgUrl ? "openai" : "gemini",
        imageUrl: finalBg || heroUrl,
        designPack: {
          backgroundUrl: finalBg,
          heroUrl,
          logoUrl,
          plan,
        },
      };
    }
  }

  // Fallback if no OpenAI key or OpenAI unavailable
  const geminiBg = await generateGeminiSvgFallback(geminiKey, check.prompt, style, attempt);
  if (geminiBg) {
    return {
      ok: true,
      mode: "real",
      provider: "gemini",
      imageUrl: geminiBg,
      designPack: {
        backgroundUrl: geminiBg,
        heroUrl: null,
        logoUrl: null,
        plan: planFallback,
      },
    };
  }

  return {
    ok: false,
    status: 502,
    error: "AI is busy. You can still design with your own images.",
  };
}
