import { GoogleGenAI } from "@google/genai";

// Style words added to the user's prompt so the artwork matches their choice
const STYLE_PROMPTS = {
  Modern: "clean modern geometric packaging surface pattern, balanced colors",
  Festive: "warm festive celebration packaging pattern, joyful and bright",
  Minimal: "minimalist soft pastel packaging texture, subtle and clean",
  Kids: "playful colorful kids-friendly packaging illustration pattern, cheerful",
  Premium: "luxury artisan gold and deep green packaging pattern, elegant",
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

  // Prefer samples matching prompt keywords, then samples matching the chosen style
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

// Extract and sanitize an <svg>...</svg> block from Gemini output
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

export async function generateArtwork({ prompt, style = "Modern", attempt = 0 }) {
  const check = validatePrompt(prompt);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const styleAddon = STYLE_PROMPTS[style] || STYLE_PROMPTS.Modern;
  const fullPrompt = `Flat printable packaging artwork background (no text, no box outline, no 3D mockup): ${check.prompt}. Style: ${styleAddon}.`;

  const useMock = process.env.USE_MOCK_AI !== "false";

  // MOCK MODE: return a matching pre-made sample image from public/samples/
  if (useMock) {
    return {
      ok: true,
      mode: "mock",
      imageUrl: pickSampleImage(check.prompt, style, attempt),
      usedPrompt: fullPrompt,
    };
  }

  // REAL MODE:
  // 1. Primary: OpenAI gpt-image-1 (high-quality raster packaging artwork) when OPENAI_API_KEY is set
  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    const oaController = new AbortController();
    const oaTimer = setTimeout(() => oaController.abort(), 45000);
    try {
      const oaPrompt = `Flat seamless print-ready packaging surface artwork, edge-to-edge pattern/illustration for a product box: ${check.prompt}. Style: ${styleAddon}. High craft, cohesive color palette, clean composition. Strictly NO text, NO letters, NO brand logos, NO box dieline outlines, NO 3D mockup.`;

      const oaRes = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-image-1-mini",
          prompt: oaPrompt,
          size: "1536x1024",
          quality: "medium",
          output_format: "png",
          n: 1,
        }),
        signal: oaController.signal,
      });

      if (oaRes.ok) {
        const oaData = await oaRes.json();
        const b64 = oaData?.data?.[0]?.b64_json;
        if (b64) {
          return {
            ok: true,
            mode: "real",
            provider: "openai",
            imageUrl: `data:image/png;base64,${b64}`,
            usedPrompt: oaPrompt,
          };
        }
      } else {
        const errBody = await oaRes.text().catch(() => "");
        console.warn("[aiService] OpenAI image generation failed:", oaRes.status, errBody.slice(0, 200));
      }
    } catch (oaErr) {
      console.warn("[aiService] OpenAI request error:", oaErr?.message || oaErr);
    } finally {
      clearTimeout(oaTimer);
    }
  }

  // 2. Fallback: free Gemini SVG pattern generator when GEMINI_API_KEY is set
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      status: 500,
      error: "AI is busy. You can still design with your own images.",
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });

    const svgPrompt = `You are a professional packaging surface-pattern designer.
Create a clean, seamless, print-ready 800x600 SVG background pattern for a product box.

User request: "${check.prompt}"
Style: ${style} (${styleAddon})
Variation seed: ${Number(attempt || 0) + 1} (if > 1, use a noticeably different layout or color harmony)

Rules:
- Output ONLY raw <svg>...</svg> code (no markdown fences, no explanation).
- Must start with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
- Include a rich <defs> with a tasteful <linearGradient> or <radialGradient> background and a crisp <pattern patternUnits="userSpaceOnUse"> filled with custom vector illustrations matching the user's request (shapes, icons, botanicals, food motifs, stars, waves, etc.).
- Add subtle layered accents so it looks designer-made, balanced, and cohesive.
- Do NOT include any <text>, <script>, <image>, or 3D box outlines.`;

    const modelsToTry = [
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
    ];

    let safeSvg = null;
    for (const modelName of modelsToTry) {
      const modelController = new AbortController();
      const modelTimer = setTimeout(() => modelController.abort(), 20000);
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: svgPrompt,
          config: {
            temperature: 0.9,
            abortSignal: modelController.signal,
          },
        });

        const rawText = response?.text || "";
        safeSvg = extractSafeSvg(rawText);
        if (safeSvg) break;
      } catch (modelErr) {
        console.warn(`[aiService] ${modelName} failed:`, modelErr?.message || modelErr);
      } finally {
        clearTimeout(modelTimer);
      }
    }

    if (!safeSvg) {
      return {
        ok: false,
        status: 502,
        error: "AI is busy. You can still design with your own images.",
      };
    }

    const base64Svg = Buffer.from(safeSvg, "utf8").toString("base64");

    return {
      ok: true,
      mode: "real",
      imageUrl: `data:image/svg+xml;base64,${base64Svg}`,
      usedPrompt: fullPrompt,
    };
  } catch (err) {
    console.error("[aiService] Gemini SVG generation failed:", err?.message || err);
    return {
      ok: false,
      status: 502,
      error: "AI is busy. You can still design with your own images.",
    };
  }
}
