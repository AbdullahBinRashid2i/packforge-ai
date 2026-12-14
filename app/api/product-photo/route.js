import { NextResponse } from "next/server";
import { productAnglesAi, relightProductAi, removeProductBackground } from "../../../lib/productPhotoService";
import { rejectOversizedRequest, requireApiUser } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

// One route for the product photo studio.
// action: "remove-bg" | "relight" | "angles"
// When AI is in mock mode (or no key), the answer is { mode: "local" } and the
// browser does the work itself, so the feature always works.
const PHOTO_URL = /^data:image\/(png|jpeg|jpg);base64,/;

export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { action, imageDataUrl, lighting } = (await request.json()) || {};
    if (typeof imageDataUrl !== "string" || imageDataUrl.length > 7 * 1024 * 1024 || !PHOTO_URL.test(imageDataUrl)) {
      return NextResponse.json({ error: "Please upload a PNG or JPEG product photo under 5 MB." }, { status: 400 });
    }
    if (!["remove-bg", "relight", "angles"].includes(action)) {
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
    // Background removal runs by itself on uploads, so it does not use up an AI design
    const limitError = await checkLimits(request, auth.user, "product-photo", 12, action !== "remove-bg", action === "remove-bg" ? null : "enhance");
    if (limitError) return NextResponse.json({ error: limitError.error }, { status: limitError.status });
    const light = {
      angle: Number(lighting?.angle) || -125,
      color: typeof lighting?.color === "string" ? lighting.color.slice(0, 9) : "#FFF4E0",
    };

    let result;
    if (action === "remove-bg") result = await removeProductBackground({ imageDataUrl });
    else if (action === "relight") result = await relightProductAi({ imageDataUrl, lighting: light });
    else result = await productAnglesAi({ imageDataUrl, lighting: light });

    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status || 500 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Could not process the product photo right now." }, { status: 500 });
  }
}
