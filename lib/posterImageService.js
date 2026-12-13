// AI poster image (server side).
// The browser sends a "layout guide": the user's real 3D box, already turned
// to the chosen angle and placed at the chosen size and spot, on a plain
// backdrop, plus the flat front panel so the AI can copy the print exactly.
// The AI paints the whole poster as one photo: the scene, the light, the
// words, and the box itself re-rendered into that scene so its light and
// shadows match. OpenAI first, Gemini as a fallback.

import { stripQuotes } from "./packText";
import { GoogleGenAI } from "@google/genai";
import { guessContents } from "./poster/contents";

const STYLE_DIRECTION = {
  Premium:
    "luxury advertising photograph: dark, rich backdrop with a warm golden spotlight, the product on a polished dark stone or glossy reflective surface with a soft reflection, fine floating gold dust and gentle bokeh, elegant serif headline in warm cream and gold, high-end magazine look",
  Festive:
    "festive celebration advertising poster: glowing warm party lights and colourful bokeh, confetti and sparkles drifting in the air, rich saturated warm colours, joyful and energetic, bold display headline",
  Modern:
    "bold modern advertising poster: strong colour gradient backdrop taken from the product's own colours, dynamic side light with a coloured rim light, soft geometric light rings, a huge condensed headline partly behind the product, clean contemporary look",
  Minimal:
    "minimal premium product poster: calm light neutral backdrop with lots of empty space, soft daylight from a window casting one long soft shadow, very simple clean sans-serif headline, quiet and elegant",
  Kids:
    "cheerful kids product poster: bright sunny sky, fluffy clouds and soft rolling green hills, little sparkles and stars, playful rounded colourful headline, happy and friendly, bright saturated colours",
};

const SHAPE_WORDS = {
  circle: "The poster is round: keep every word and the product well inside the central circle, nothing important near the corners.",
  wide: "The poster is wide (landscape).",
  tall: "The poster is tall (portrait).",
  square: "The poster is square.",
};

// What a real pack looks like, per kind. The layout image uses a simple 3D
// stand-in (flat lid, plain cap, solid glass), so the AI is told to keep the
// shape and print but replace those stand-in parts with the real thing.
const PRODUCT_RULES = {
  box: "It is a folded printed paperboard box: crisp straight folded edges with a tiny natural rounding, real card thickness visible at the flaps, a fine matte or satin print surface with subtle paper grain, and the light falling differently on each side.",
  can: "It is a real aluminium drinks can. Replace the simple flat top in the layout with a REAL can end: a bright rolled metal rim (the double seam) around the edge, a slightly recessed brushed-aluminium lid with concentric pressed rings, a stay-on pull tab with its finger hole lying flat, the small rivet holding it, and the curved score line of the opening; the top narrows in a short shiny neck. The body is metal: the printed label wraps all the way round, with crisp vertical specular highlights from the scene light and soft reflections of the surroundings, and a rounded bottom rim if visible. Optional tiny condensation droplets if the drink is cold.",
  bottle: "It is a real bottle. Replace the solid shape in the layout with REAL clear glass (or clear PET if it suits the product): visible glass thickness at the shoulders and base, refraction that bends the background behind it, crisp bright highlight streaks and soft reflections from the scene light, a slightly thicker glass base with caustic light on the surface beneath it. The bottle is filled with CONTENTS (see below) up to the shoulder, with a natural liquid line, the liquid glowing where the light passes through it. A real cap that suits the product (ribbed metal screw cap, crown cap or plastic sports cap) with fine detail. The printed paper label sits on the glass with a tiny edge, exactly as designed.",
  jar: "It is a real glass jar. Replace the solid shape in the layout with REAL clear thick glass: refraction, rounded shoulders, bright highlight streaks, a heavy glass base. The jar is filled with CONTENTS (see below), clearly visible through the glass above and below the label, with realistic texture. A real metal twist-off lid (lug cap) with a rolled edge and fine ridges, or a real wooden/plastic lid if the product suits it. The printed label wraps round the jar exactly as designed.",
  pouch: "It is a real stand-up pouch made of printed laminated film: soft natural creases and slight bulges where the product fills it, heat-sealed edges with a fine crimp texture, a tear notch and zip line near the top, a sheen that follows the curves (matte or glossy film or foil), and the bottom gusset spreading on the surface.",
  pillow: "It is a real filled pillow pack of printed film: puffed full with soft wrinkles, crimped heat seals with fine serrated texture at the top and bottom, and light gliding over the shiny curved film.",
  "flow-wrap": "It is a real flow-wrapped bar of printed film: a long back seal fin and crimped end seals with serrated edges, film tightly wrapped around the bar with small natural wrinkles at the ends, and a soft sheen along its length.",
  sachet: "It is a real flat sachet of printed foil laminate: crimped sealed edges on all sides with fine texture, a tear notch, a slight pillow of the contents in the middle and a soft metallic sheen.",
};

function productWords(p = {}, userPrompt = "") {
  const kind = PRODUCT_RULES[p.kind] ? p.kind : "box";
  const who = [stripQuotes(p.brand), stripQuotes(p.name)].filter(Boolean).join(" ");
  const out = [];
  if (who) out.push(`The product is "${who}"${p.tagline ? ` (${p.tagline})` : ""}.`);
  out.push(PRODUCT_RULES[kind]);
  if (kind === "bottle" || kind === "jar") {
    out.push(`CONTENTS: ${guessContents({ ...p, userPrompt }).words}. It must be obvious what is inside.`);
  }
  if (kind === "can" || kind === "bottle" || kind === "jar") {
    out.push("The label wraps the round body smoothly, with one continuous colour around the curve and no hard vertical seam, panel edge or corner line where the front meets the side: blend the side colour softly into the front. Shade it with soft round highlights so the body reads as a true cylinder.");
  }
  out.push("It must look like a real manufactured product photographed in a studio, never like a 3D mock-up, a flat paper cut-out or a plastic toy.");
  return out.join(" ");
}

function buildPrompt(input) {
  const {
    style,
    userPrompt,
    text = {},
    placement = {},
    angle = {},
    lightWords = "",
    shape = "tall",
    product = {},
  } = input;
  const direction = STYLE_DIRECTION[style] || STYLE_DIRECTION.Premium;
  const words = [
    text.headline && `Headline: "${stripQuotes(text.headline)}"`,
    text.brand && `brand name: "${stripQuotes(text.brand)}"`,
    text.kicker && `small line above the headline: "${text.kicker}"`,
    text.cta && `small line at the bottom: "${text.cta}"`,
    text.offer && `an eye-catching offer: "${text.offer}"`,
  ]
    .filter(Boolean)
    .join("; ");
  const pos = placement.heightShare
    ? `The product stands ${placement.where || "in the lower middle"} and is about ${placement.heightShare}% of the poster height. Keep exactly this position and size.`
    : "Keep the product exactly where it is in the first image and at the same size.";
  const view = angle.words ? `It is seen ${angle.words}; keep this exact camera angle.` : "Keep the exact camera angle.";

  return [
    `Create a finished, professional ${style} product advertising poster as one photorealistic image. Style: ${direction}.`,
    `The FIRST image is the layout: it shows the product as a simple 3D stand-in on a plain backdrop. ${pos} ${view}`,
    "Re-render that same product photorealistically INSIDE the new scene: same shape, same proportions, same printed artwork, colours, logo and text on every visible side (the SECOND image is the flat front panel artwork, copy it faithfully). Do not redesign, rename or add anything to the printed design.",
    "Quote marks in these instructions only mark where a text starts and ends: never print them.",
    "Keep the tiny text on the side panels sharp and unchanged, copied from the first image. If a side panel's tiny text cannot be copied exactly, show it as soft, unreadable fine print (thin even lines) and never as made-up or broken letters.",
    `Make the product itself real: ${productWords(product, userPrompt)} Simple untextured parts in the layout (plain lids, caps, flat tops, solid glass) are placeholders: replace them with the real parts described here.`,
    `Light the product with the scene's own light (${lightWords || "key light from the upper left"}): matching light direction and colour on the product, a natural contact shadow and cast shadow on the surface it stands on, soft reflected colour from the surroundings, so it truly sits in the scene and is not pasted on.`,
    "Replace the plain backdrop completely with the scene. Soft, subtle background elements only: no hard frames, borders, boxes or heavy rounded shapes, no extra products, no hands, no people.",
    words ? `Typography, spelled exactly, clean and well placed around the product and never covering its front: ${words}.` : "Add a short elegant headline with the product name.",
    SHAPE_WORDS[shape] || "",
    userPrompt ? `The client also asked for: ${userPrompt}` : "",
    "Sharp, high detail, commercial studio quality, balanced composition with clear hierarchy.",
  ]
    .filter(Boolean)
    .join("\n");
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  return { mime: m[1] === "image/jpg" ? "image/jpeg" : m[1], b64: m[2] };
}

// Size for OpenAI: same shape as the poster, both sides divisible by 16,
// about 3 megapixels at most.
function openAiSize(w, h) {
  const ratio = Math.max(1 / 3, Math.min(3, w / h));
  const longSide = 2048;
  let W = ratio >= 1 ? longSide : longSide * ratio;
  let H = ratio >= 1 ? longSide / ratio : longSide;
  const max = 2560 * 1440;
  if (W * H > max) {
    const k = Math.sqrt(max / (W * H));
    W *= k;
    H *= k;
  }
  const r16 = (v) => Math.max(256, Math.round(v / 16) * 16);
  return `${r16(W)}x${r16(H)}`;
}

const GEMINI_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"];
function geminiRatio(w, h) {
  const r = w / h;
  let best = "1:1";
  let diff = Infinity;
  for (const s of GEMINI_RATIOS) {
    const [a, b] = s.split(":").map(Number);
    const d = Math.abs(Math.log(a / b / r));
    if (d < diff) {
      diff = d;
      best = s;
    }
  }
  return best;
}

async function withOpenAI(key, prompt, images, w, h) {
  const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare";
  const form = new FormData();
  form.append("model", model);
  images.forEach((img, i) => {
    const buf = Buffer.from(img.b64, "base64");
    form.append("image[]", new Blob([buf], { type: img.mime }), `ref-${i}.${img.mime === "image/png" ? "png" : "jpg"}`);
  });
  form.append("prompt", prompt);
  form.append("size", openAiSize(w, h));
  form.append("quality", process.env.OPENAI_POSTER_QUALITY || "high");
  form.append("output_format", "png");
  if (model.startsWith("gpt-image-1.5")) form.append("input_fidelity", "high");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 240000);
  try {
    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.warn("[poster] OpenAI image error:", res.status, txt.slice(0, 300));
      return null;
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    return b64 ? `data:image/png;base64,${b64}` : null;
  } catch (err) {
    console.warn("[poster] OpenAI image failed:", err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function withGemini(key, prompt, images, w, h) {
  const model = process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image";
  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }, ...images.map((img) => ({ inlineData: { mimeType: img.mime, data: img.b64 } }))],
        },
      ],
      config: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: geminiRatio(w, h), imageSize: "2K" },
      },
    });
    const parts = res?.candidates?.[0]?.content?.parts || [];
    const img = parts.filter((p) => !p.thought).find((p) => p.inlineData?.data);
    return img ? `data:${img.inlineData.mimeType || "image/png"};base64,${img.inlineData.data}` : null;
  } catch (err) {
    console.warn("[poster] Gemini image failed:", err?.message || err);
    return null;
  }
}

// input: { guide, front, width, height, style, userPrompt, text, placement, angle, lightWords, shape }
export { buildPrompt, guessContents };

export async function generatePosterImage(input) {
  const useMock = process.env.USE_MOCK_AI !== "false";
  const openaiKey = process.env.OPENAI_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;
  if (useMock || (!openaiKey && !geminiKey)) {
    return { ok: true, mode: "mock", imageUrl: null };
  }
  const guide = parseDataUrl(input.guide);
  if (!guide) return { ok: false, status: 400, error: "The layout picture is missing." };
  const front = parseDataUrl(input.front);
  const images = front ? [guide, front] : [guide];
  const prompt = buildPrompt(input);
  const w = Number(input.width) || 1080;
  const h = Number(input.height) || 1350;

  if (openaiKey) {
    const url = await withOpenAI(openaiKey, prompt, images, w, h);
    if (url) return { ok: true, mode: "real", provider: "openai", imageUrl: url };
  }
  if (geminiKey) {
    const url = await withGemini(geminiKey, prompt, images, w, h);
    if (url) return { ok: true, mode: "real", provider: "gemini", imageUrl: url };
  }
  return { ok: false, status: 502, error: "The AI could not make the poster right now. Please try again." };
}
