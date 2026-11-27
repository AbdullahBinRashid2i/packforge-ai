import { NextResponse } from "next/server";
import { generateArtwork } from "../../../lib/aiService";

export async function POST(request) {
  try {
    const body = await request.json();
    const { prompt, style, attempt } = body || {};

    // Rate limit disabled while in testing/checking mode (re-enable in Phase 7)
    const result = await generateArtwork({ prompt, style, attempt });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 400 }
      );
    }

    return NextResponse.json({
      imageUrl: result.imageUrl,
      designPack: result.designPack,
      mode: result.mode,
      provider: result.provider || result.mode,
    });
  } catch {
    return NextResponse.json(
      { error: "AI is busy. You can still design with your own images." },
      { status: 500 }
    );
  }
}
