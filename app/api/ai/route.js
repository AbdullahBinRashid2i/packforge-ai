import { NextResponse } from "next/server";
import { generateArtwork, generateVectorElement } from "../../../lib/aiService";
import { rejectOversizedRequest, requireApiUser, safeText } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await request.json();
    const {
      action = "box",
      prompt: rawPrompt,
      style: rawStyle,
      colorChoice = "auto",
      attempt,
      useMagicPrompt = true,
      customEnhancedPrompt = "",
      hasUserLogo = false,
      hasUserProduct = false,
      seed = null,
      panelAspects = null,
      previousLayoutSpec = null,
    } = body || {};

    const prompt = safeText(rawPrompt, 500);
    const style = safeText(rawStyle, 40);

    if (!prompt || (typeof customEnhancedPrompt !== "string" || customEnhancedPrompt.length > 2000)) {
      return NextResponse.json({ error: "Please provide a valid design prompt." }, { status: 400 });
    }
    const limitError = await checkLimits(request, auth.user, "ai", 12, true);
    if (limitError) return NextResponse.json({ error: limitError.error }, { status: limitError.status });
    if (action === "vector") {
      const vecResult = await generateVectorElement({ prompt, style, colorChoice });
      if (!vecResult.ok) {
        return NextResponse.json(
          { error: vecResult.error },
          { status: vecResult.status || 400 }
        );
      }
      return NextResponse.json({
        svgText: vecResult.svgText,
        imageUrl: vecResult.imageUrl,
        mode: vecResult.mode,
        provider: vecResult.provider,
      });
    }

    const result = await generateArtwork({
      prompt,
      style,
      colorChoice,
      attempt,
      useMagicPrompt,
      customEnhancedPrompt,
      hasUserLogo,
      hasUserProduct,
      seed,
      panelAspects,
      previousLayoutSpec,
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
      colorInfo: result.colorInfo || null,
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
