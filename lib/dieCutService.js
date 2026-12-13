import fs from "fs/promises";
import path from "path";
import { generateDieline, PARAMETRIC_TYPE_IDS } from "./dielines/generateDieline.js";

const CACHE_DIR = path.join(process.cwd(), ".cache", "diecuts");
const DEMO_TEMPLATE_ID = "becf-11101";

export function validateDimensions({ length, width, height }) {
  const l = Number(length);
  const w = Number(width);
  const h = Number(height);

  if (!Number.isFinite(l) || !Number.isFinite(w) || !Number.isFinite(h)) {
    return {
      ok: false,
      error: "Please enter numbers for length, width, and height.",
    };
  }

  if (l < 20 || l > 500 || w < 20 || w > 500 || h < 20 || h > 500) {
    return {
      ok: false,
      error: "Each box size must be between 20 mm and 500 mm.",
    };
  }

  return {
    ok: true,
    dimensions: {
      length: Math.round(l),
      width: Math.round(w),
      height: Math.round(h),
    },
  };
}

// Pick the closest saved SVG template when in mock mode
function pickClosestTemplate({ length, width, height }) {
  if (height <= 40 && length >= 80) {
    return "flat-pouch.svg";
  }
  if (width >= length * 1.4) {
    return "sleeve-box.svg";
  }
  return "tuck-top-box.svg";
}

async function readCache(cacheKey) {
  try {
    const filePath = path.join(CACHE_DIR, `${cacheKey}.json`);
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function writeCache(cacheKey, data) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const filePath = path.join(CACHE_DIR, `${cacheKey}.json`);
    await fs.writeFile(filePath, JSON.stringify(data), "utf8");
  } catch {
    // Ignore cache write errors so the app keeps working
  }
}

// Find the first useful error sentence in the die-cut service's error reply,
// wherever it sits (errors, details, violations ...), skipping the general message.
function findApiDetail(data) {
  if (!data || typeof data !== "object") return null;
  const found = [];
  const walk = (value, depth) => {
    if (found.length >= 2 || depth > 4 || value == null) return;
    if (typeof value === "string") {
      const text = value.trim();
      if (text && !/^validation failed/i.test(text) && text.length < 200) found.push(text);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((v) => walk(v, depth + 1));
      return;
    }
    if (typeof value === "object") {
      Object.entries(value).forEach(([key, v]) => {
        if (key === "message" && depth === 0) return;
        // Skip machine fields such as suggestion: { type: "change_value", name: "width" }
        if (["type", "code", "status", "title", "instance", "name", "names", "value", "suggestion"].includes(key)) return;
        walk(v, depth + 1);
      });
    }
  };
  walk(data, 0);
  return found.length ? found.join(" ") : null;
}

export async function getDieCutBySize({ length, width, height, boxType }) {
  const check = validateDimensions({ length, width, height });
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  // 0. Box types PackForge draws itself (lib/dielines): exact size, offline, no API credits
  if (boxType && PARAMETRIC_TYPE_IDS.includes(boxType)) {
    const drawn = generateDieline(boxType, check.dimensions);
    if (!drawn.ok) {
      return { ok: false, status: 400, error: drawn.error };
    }
    return {
      ok: true,
      mode: "built-in",
      templateName: drawn.templateName,
      svgText: drawn.svgText,
      artworkDimensions: drawn.artworkDimensions,
      fromCache: false,
    };
  }

  const { length: l, width: w, height: h } = check.dimensions;

  // Size rules of the online die-cut service (template becf-11101).
  // Checking them here gives a clear message instead of "Validation failed".
  if (l < 30) {
    return { ok: false, status: 400, error: "Length must be at least 30 mm for this box." };
  }
  if (w < 25) {
    return { ok: false, status: 400, error: "Width (depth) must be at least 25 mm for this box." };
  }
  if (w > l) {
    return {
      ok: false,
      status: 400,
      error: "Width (depth) should not be bigger than length. Swap the two numbers: it is the same box turned around.",
    };
  }
  const useMock = process.env.USE_MOCK_DIECUT !== "false";
  const modeTag = useMock ? "mock" : "real";
  const cacheKey = `${modeTag}_${l}x${w}x${h}`;

  // 1. Return cached die-cut if we already fetched this exact size
  const cached = await readCache(cacheKey);
  if (cached) {
    return {
      ok: true,
      ...cached,
      fromCache: true,
    };
  }

  // 2. MOCK MODE: return closest saved SVG from public/templates/
  if (useMock) {
    try {
      const fileName = pickClosestTemplate({ length: l, width: w, height: h });
      const svgPath = path.join(process.cwd(), "public", "templates", fileName);
      const svgText = await fs.readFile(svgPath, "utf8");

      // Approximate flat layout dimensions in mm for display
      const flatWidth = Math.round((l + w) * 2 + 20);
      const flatHeight = Math.round(h + w * 1.5 + 30);

      const result = {
        mode: "mock",
        templateName: fileName.replace(".svg", ""),
        svgText,
        artworkDimensions: {
          unit: "mm",
          width: flatWidth,
          height: flatHeight,
        },
        fromCache: false,
      };

      await writeCache(cacheKey, result);
      return { ok: true, ...result };
    } catch {
      return {
        ok: false,
        status: 500,
        error: "Could not load the sample die-cut shape.",
      };
    }
  }

  // 3. REAL MODE: call Dielines Sandbox API with demo template becf-11101
  const apiKey = process.env.DIECUT_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      status: 500,
      error:
        "Die-cut API key is missing. Add DIECUT_API_KEY in .env.local or use Mock Mode.",
    };
  }

  const baseUrl = (
    process.env.DIECUT_BASE_URL || "https://sandbox.api.diecuttemplates.com"
  ).replace(/\/$/, "");

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);

    const apiRes = await fetch(
      `${baseUrl}/dieline-templates/${DEMO_TEMPLATE_ID}/dielines`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Dielines-Api-Version": "1.0",
        },
        body: JSON.stringify({
          format: "svg",
          variables: {
            unit: "mm",
            material: 0.5,
            length: l,
            width: w,
            height: h,
            dimension_texts: false,
          },
        }),
        signal: controller.signal,
      }
    );

    clearTimeout(timer);

    const data = await apiRes.json().catch(() => null);

    if (!apiRes.ok) {
      if (apiRes.status === 429) {
        return {
          ok: false,
          status: 429,
          error: "Too many die-cut requests at once. Wait a few seconds and try again.",
        };
      }
      // The service puts the real reason (e.g. "'width' should be minimum 25.0mm")
      // in a details field, and only a general "Validation failed..." in message.
      const detail = findApiDetail(data);
      const apiMsg =
        detail ||
        data?.message ||
        "The die-cut service rejected that size. Please try different dimensions.";
      return {
        ok: false,
        status: apiRes.status === 400 ? 400 : 502,
        error: detail ? `This size does not work: ${detail}` : apiMsg,
      };
    }

    const dieline = data?.dieline;
    if (!dieline?.url) {
      return {
        ok: false,
        status: 502,
        error: "The die-cut service did not return a download link.",
      };
    }

    // Download the SVG file on the backend
    const svgRes = await fetch(dieline.url);
    if (!svgRes.ok) {
      return {
        ok: false,
        status: 502,
        error: "Could not download the generated die-cut SVG.",
      };
    }

    const svgText = await svgRes.text();
    const dims = dieline.artwork_dimensions || {
      unit: "mm",
      width: l,
      height: h,
    };

    const result = {
      mode: "real",
      dielineId: dieline.id,
      templateName: `${l}x${w}x${h} mm Box`,
      svgText,
      artworkDimensions: {
        unit: dims.unit || "mm",
        width: Math.round(Number(dims.width) || l),
        height: Math.round(Number(dims.height) || h),
      },
      fromCache: false,
    };

    await writeCache(cacheKey, result);
    return { ok: true, ...result };
  } catch {
    return {
      ok: false,
      status: 502,
      error: "Die-cut service is busy or unreachable. Please try again.",
    };
  }
}

// Create a real 3D mockup via Dielines Sandbox API: POST /dielines/{dieline_id}/3d-mockups
export async function create3DMockup({
  dielineId,
  artworkDataUrl,
  name = "PackForge 3D Mockup",
}) {
  const useMock = process.env.USE_MOCK_DIECUT !== "false";
  if (useMock || !dielineId) {
    return {
      ok: false,
      status: 400,
      fallbackToLocal: true,
      error:
        "Real 3D mockup needs a custom die-cut with Mock Mode OFF (USE_MOCK_DIECUT=false).",
    };
  }

  const apiKey = process.env.DIECUT_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      status: 500,
      error: "Die-cut API key is missing in .env.local.",
    };
  }

  // The id becomes part of a web address that is called with our secret key,
  // so only a plain id may pass (no slashes, dots or question marks).
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(dielineId)) {
    return { ok: false, status: 400, error: "That die-cut shape is not valid. Please create it again." };
  }

  const match = (artworkDataUrl || "").match(/^data:(image\/[a-zA-Z+]+);base64,(.+)$/);
  if (!match) {
    return {
      ok: false,
      status: 400,
      error: "Could not read your artwork image for 3D preview.",
    };
  }

  const mimeType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  const ext = mimeType.includes("png") ? "png" : "jpg";

  // Sandbox URL only for 3D mockups as specified
  const baseUrl = (
    process.env.DIECUT_BASE_URL || "https://sandbox.api.diecuttemplates.com"
  ).replace(/\/$/, "");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([buffer], { type: mimeType }),
      `artwork.${ext}`
    );
    formData.append("name", String(name).slice(0, 60));
    formData.append("outside_design", "true");

    const apiRes = await fetch(`${baseUrl}/dielines/${dielineId}/3d-mockups`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Dielines-Api-Version": "1.0",
      },
      body: formData,
      signal: controller.signal,
    });

    const contentType = apiRes.headers.get("content-type") || "";
    if (!apiRes.ok) {
      const errData = contentType.includes("json")
        ? await apiRes.json().catch(() => null)
        : null;
      return {
        ok: false,
        status: apiRes.status === 400 ? 400 : 502,
        error:
          errData?.message ||
          "Could not generate the 3D mockup right now. Try again in a moment.",
      };
    }

    if (contentType.includes("image/")) {
      const imgBuf = Buffer.from(await apiRes.arrayBuffer());
      return {
        ok: true,
        mockupUrl: `data:${contentType.split(";")[0]};base64,${imgBuf.toString("base64")}`,
      };
    }

    const data = await apiRes.json().catch(() => null);
    const mockupUrl =
      data?.mockup?.url ||
      data?.["3d_mockup"]?.url ||
      data?.url ||
      data?.links?.preview ||
      data?.links?.self ||
      null;

    if (!mockupUrl) {
      return {
        ok: false,
        status: 502,
        error: "The 3D mockup service did not return an image link.",
      };
    }

    return { ok: true, mockupUrl };
  } catch {
    return {
      ok: false,
      status: 502,
      error: "3D mockup service is busy or unreachable. Please try again.",
    };
  } finally {
    clearTimeout(timer);
  }
}
