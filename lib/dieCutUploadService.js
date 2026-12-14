// Reads an uploaded die-cut picture with a vision AI and answers which of
// PackForge's die-cut styles it is, a size in mm, whether it has a design,
// and where each panel is in the picture. lib/uploadedDieCuts.js then redraws
// the clean die-cut and moves the design onto it.
//
// Settings (.env.local):
//   DIECUT_UPLOAD_AI     = gemini (default) | openai
//   GEMINI_VISION_MODEL  = gemini-2.5-flash (default)
//   OPENAI_VISION_MODEL  = gpt-4.1-mini (default)
// Paid calls only run when USE_MOCK_AI=false and the key is set; otherwise
// the mock answer below is used (no cost).
import { GoogleGenAI } from "@google/genai";
import { generateDieline } from "./dielines/generateDieline.js";
import { BOX_TYPES } from "./dielines/boxTypes.js";
import { normalizeAnalysis } from "./uploadedDieCuts.js";

const PROMPT = `You are a packaging engineer. The image is a flat packaging die-cut (dieline), maybe a photo or scan, maybe with printed artwork on it.
Answer ONLY JSON:
{
 "isDieCut": true|false,            // false if this is not a flat die-cut at all
 "hasDesign": true|false,           // true if panels carry printed artwork (colours, text, pictures), false if only cut/fold lines
 "boxType": one of ${JSON.stringify(BOX_TYPES.map((t) => t.id))} (closest style),
 "name": short product or box name, max 4 words,
 "size": {"length": mm, "width": mm, "height": mm},   // inside size of the folded pack; estimate from proportions and any printed sizes
 "panels": {                         // boxes [ymin, xmin, ymax, xmax] on a 0-1000 grid of the image, omit any you cannot see
   "sheet": [...], "front": [...], "back": [...], "left": [...], "right": [...], "top": [...], "bottom": [...]
 }
}
Styles: ${BOX_TYPES.map((t) => `${t.id} = ${t.name} (${t.howItCloses})`).join("; ")}.
"front" is the main display panel (biggest logo / product name). "top" and "bottom" are the closing lid panels.`;

function splitDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(dataUrl);
  return m ? { mimeType: m[1], data: m[2] } : null;
}

function parseJson(text) {
  try {
    return JSON.parse(String(text).replace(/^```(?:json)?|```$/gim, "").trim());
  } catch {
    return null;
  }
}

async function askGemini(dataUrl) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const img = splitDataUrl(dataUrl);
  const ai = new GoogleGenAI({ apiKey: key });
  const res = await ai.models.generateContent({
    model: process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash",
    contents: [{ role: "user", parts: [{ inlineData: img }, { text: PROMPT }] }],
    config: { temperature: 0, responseMimeType: "application/json", abortSignal: AbortSignal.timeout(45000) },
  });
  return parseJson(res?.text);
}

async function askOpenAi(dataUrl) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OPENAI_VISION_MODEL || "gpt-4.1-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: dataUrl, detail: "high" } },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  return parseJson(data?.choices?.[0]?.message?.content);
}

// No AI: pretend the upload is laid out like PackForge's own Reverse Tuck
// die-cut, filling the picture. Right for uploads of our own exported die-cuts.
function mockAnswer(hintHasDesign) {
  const boxType = "reverse-tuck";
  const { model } = generateDieline(boxType, BOX_TYPES[0].defaultSize);
  const box = (id) => {
    const f = model.faces.find((x) => x.id === id);
    const sy = 1000 / model.flatHeight;
    const sx = 1000 / model.flatWidth;
    return [f.y * sy, f.x * sx, (f.y + f.h) * sy, (f.x + f.w) * sx];
  };
  return {
    isDieCut: true,
    hasDesign: hintHasDesign,
    boxType,
    name: "Uploaded die-cut",
    size: BOX_TYPES[0].defaultSize,
    panels: {
      sheet: [0, 0, 1000, 1000],
      front: box("front"),
      back: box("back"),
      left: box("leftSide"),
      right: box("rightSide"),
      top: box("topLid"),
      bottom: box("bottomLid"),
    },
  };
}

export async function analyzeDieCutUpload({ imageDataUrl, hintHasDesign = false }) {
  const live = process.env.USE_MOCK_AI === "false" && (process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
  if (!live) return { ok: true, mode: "mock", analysis: normalizeAnalysis(mockAnswer(hintHasDesign), hintHasDesign) };

  // The chosen provider first, the other one if it has no key or fails
  const order = process.env.DIECUT_UPLOAD_AI === "openai" ? [askOpenAi, askGemini] : [askGemini, askOpenAi];
  for (const ask of order) {
    try {
      const raw = await ask(imageDataUrl);
      if (raw) return { ok: true, mode: "ai", analysis: normalizeAnalysis(raw, hintHasDesign) };
    } catch (err) {
      console.warn("[dieCutUpload] AI read failed:", err?.message || err);
    }
  }
  return { ok: false, status: 502, error: "The AI could not read that die-cut right now. Please try again." };
}
