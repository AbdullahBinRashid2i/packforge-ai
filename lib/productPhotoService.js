// Server side of the product photo studio (paid APIs).
// Paid calls only run when USE_MOCK_AI=false AND the key is set.
// Otherwise every function answers { ok: true, mode: "local" } and the
// browser does the work itself (lib/productPhoto.js), so mock mode always works.

function liveAi() {
  return process.env.USE_MOCK_AI === "false";
}

function parseDataUrl(dataUrl) {
  const m = (dataUrl || "").match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], buffer: Buffer.from(m[2], "base64") };
}

function lightWords(angle) {
  const a = ((Number(angle) % 360) + 360) % 360; // 0 right, 90 below, 180 left, 270 top
  if (a >= 247 && a < 292) return "from directly above";
  if (a >= 202 && a < 247) return "from the upper left";
  if (a >= 292 && a < 337) return "from the upper right";
  if (a >= 157 && a < 202) return "from the left";
  if (a >= 337 || a < 22) return "from the right";
  return "from the front, slightly above";
}

// 1) Background removal: remove.bg when REMOVE_BG_API_KEY is set
export async function removeProductBackground({ imageDataUrl }) {
  const key = process.env.REMOVE_BG_API_KEY;
  if (!liveAi() || !key) return { ok: true, mode: "local" };
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, status: 400, error: "Please use a PNG or JPEG photo." };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 40000);
  try {
    const form = new FormData();
    form.append("image_file", new Blob([parsed.buffer], { type: parsed.mimeType }), "product.png");
    form.append("size", "auto");
    form.append("type", "product");
    form.append("format", "png");
    form.append("crop", "true");
    const res = await fetch("https://api.remove.bg/v1.0/removebg", {
      method: "POST",
      headers: { "X-Api-Key": key },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn("[productPhoto] remove.bg error:", res.status);
      return { ok: true, mode: "local", note: "Background API failed, used the built-in cutter." };
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { ok: true, mode: "api", provider: "remove.bg", imageUrl: `data:image/png;base64,${buf.toString("base64")}` };
  } catch (err) {
    console.warn("[productPhoto] remove.bg failed:", err?.message || err);
    return { ok: true, mode: "local", note: "Background API failed, used the built-in cutter." };
  } finally {
    clearTimeout(timer);
  }
}

async function openAiEdit(key, parsed, prompt) {
  const form = new FormData();
  form.append("model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare");
  form.append("image", new Blob([parsed.buffer], { type: parsed.mimeType }), "product.png");
  form.append("prompt", prompt);
  form.append("background", "transparent");
  form.append("output_format", "png");
  form.append("size", "1024x1024");
  form.append("quality", process.env.OPENAI_IMAGE_QUALITY || "low");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn("[productPhoto] OpenAI edit error:", res.status);
      return null;
    }
    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    return b64 ? `data:image/png;base64,${b64}` : null;
  } catch (err) {
    console.warn("[productPhoto] OpenAI edit failed:", err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const SAME_PRODUCT =
  "This is a photo of a real product. Keep it the exact same product: same shape, proportions, colours, label, logo, brand text and every printed detail. Do not redesign, rename, add or remove anything. Transparent background, no props, no extra objects.";

// 2) AI studio relight: same product, lit to match the box
export async function relightProductAi({ imageDataUrl, lighting = {} }) {
  const key = process.env.OPENAI_API_KEY;
  if (!liveAi() || !key) return { ok: true, mode: "local" };
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, status: 400, error: "Please use a PNG or JPEG photo." };
  const tone = lighting.color && /^#?f{2}e/i.test(lighting.color) ? "warm" : "soft neutral";
  const prompt = `${SAME_PRODUCT} Re-light it as a clean professional studio packshot: ${tone} key light coming ${lightWords(lighting.angle)}, matching soft shading on the opposite side, gentle rim light on the lit edge, even exposure, true colours.`;
  const url = await openAiEdit(key, parsed, prompt);
  if (!url) return { ok: true, mode: "local", note: "AI relight failed, used the built-in light match." };
  return { ok: true, mode: "api", provider: "openai", imageUrl: url };
}

const VIEWS = [
  { id: "front", label: "Straight front", words: "seen straight from the front at eye level" },
  { id: "three-quarter-left", label: "3/4 left", words: "turned about 30 degrees so the left side is also visible (three-quarter view)" },
  { id: "three-quarter-right", label: "3/4 right", words: "turned about 30 degrees so the right side is also visible (three-quarter view)" },
  { id: "above", label: "Slightly above", words: "seen from slightly above, about 20 degrees, so the top is a little visible" },
];

// 3) Other angles of the same product
export async function productAnglesAi({ imageDataUrl, lighting = {} }) {
  const key = process.env.OPENAI_API_KEY;
  if (!liveAi() || !key) return { ok: true, mode: "local" };
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) return { ok: false, status: 400, error: "Please use a PNG or JPEG photo." };
  const results = await Promise.all(
    VIEWS.map(async (v) => {
      const prompt = `${SAME_PRODUCT} Show this same product ${v.words}. Studio light coming ${lightWords(lighting.angle)}. Only change the viewing angle.`;
      const url = await openAiEdit(key, parsed, prompt);
      return url ? { id: v.id, label: v.label, url, ai: true } : null;
    })
  );
  const views = results.filter(Boolean);
  if (!views.length) return { ok: true, mode: "local", note: "AI angles failed, made quick tilted views instead." };
  return { ok: true, mode: "api", provider: "openai", views };
}
