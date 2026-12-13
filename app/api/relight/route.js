import { NextResponse } from "next/server";
import { relightProductImage } from "../../../lib/aiService";
import { isDataUrl, rejectOversizedRequest, requireApiUser, safeText } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await request.json();
    const { imageDataUrl, style, lighting } = body || {};

    if (!isDataUrl(imageDataUrl)) {
      return NextResponse.json(
        { error: "Please upload a valid PNG or JPEG product image under 6 MB." },
        { status: 400 }
      );
    }
    const limitError = await checkLimits(request, auth.user, "relight", 10, true, "enhance");
    if (limitError) return NextResponse.json({ error: limitError.error }, { status: limitError.status });

    const result = await relightProductImage({
      imageDataUrl,
      style: safeText(style, 40) || undefined,
      lighting: safeText(lighting, 80) || undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 500 }
      );
    }

    return NextResponse.json({ imageUrl: result.imageUrl });
  } catch {
    return NextResponse.json(
      { error: "Could not adjust product lighting right now." },
      { status: 500 }
    );
  }
}
