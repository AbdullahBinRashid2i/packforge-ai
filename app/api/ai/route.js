import { NextResponse } from "next/server";
import { generateArtwork } from "../../../lib/aiService";

export async function POST(request) {
  try {
    const body = await request.json();
    const {
      prompt,
      style,
      attempt,
      useMagicPrompt = true,
      customEnhancedPrompt = "",
      hasUserLogo = false,
      hasUserProduct = false,
    } = body || {};

    const result = await generateArtwork({
      prompt,
      style,
      attempt,
      useMagicPrompt,
      customEnhancedPrompt,
      hasUserLogo,
      hasUserProduct,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 400 }
      );
    }

    return NextResponse.json({
      imageUrl: result.imageUrl,
      designPack: result.designPack,
      enhancedPrompt: result.enhancedPrompt,
      usedMagicPrompt: result.usedMagicPrompt,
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
