import { NextResponse } from "next/server";
import { generatePosterImage } from "../../../lib/posterImageService";
import { rejectOversizedRequest, requireApiUser, safeText } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

// AI poster: the browser sends the layout (the user's 3D box at the chosen
// angle, size and place) and the flat front panel; the AI paints the whole
// poster as one image (lib/posterImageService.js).
// Sample mode (USE_MOCK_AI not "false", or no keys) answers { mode: "mock" }
// and the browser shows a stand-in preview instead.
export const maxDuration = 300;

const SHAPES = new Set(["tall", "wide", "square", "circle"]);
const KINDS = new Set(["box", "can", "bottle", "jar", "pouch", "pillow", "flow-wrap", "sachet"]);

export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request, 12 * 1024 * 1024);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const limitError = await checkLimits(request, auth.user, "poster", 8, true, "post");
    if (limitError) return NextResponse.json({ error: limitError.error }, { status: limitError.status });

    const body = await request.json();
    const t = body?.text || {};
    const p = body?.placement || {};
    const pr = body?.product || {};
    const result = await generatePosterImage({
      guide: typeof body?.guide === "string" ? body.guide : "",
      front: typeof body?.front === "string" ? body.front : "",
      width: Math.max(256, Math.min(8000, Number(body?.width) || 1080)),
      height: Math.max(256, Math.min(8000, Number(body?.height) || 1350)),
      style: safeText(body?.style, 20) || "Premium",
      userPrompt: safeText(body?.prompt, 400),
      shape: SHAPES.has(body?.shape) ? body.shape : "tall",
      lightWords: safeText(body?.lightWords, 80),
      angle: { words: safeText(body?.angle?.words, 80) },
      placement: {
        heightShare: Math.max(5, Math.min(100, Math.round(Number(p.heightShare) || 0))) || null,
        where: safeText(p.where, 60),
      },
      text: {
        headline: safeText(t.headline, 60),
        brand: safeText(t.brand, 40),
        kicker: safeText(t.kicker, 40),
        cta: safeText(t.cta, 50),
        offer: safeText(t.offer, 20),
      },
      product: {
        kind: KINDS.has(pr.kind) ? pr.kind : "box",
        name: safeText(pr.name, 60),
        brand: safeText(pr.brand, 40),
        tagline: safeText(pr.tagline, 80),
        theme: safeText(pr.theme, 30),
        flavors: safeText(pr.flavors, 80),
        ingredients: safeText(pr.ingredients, 160),
        about: safeText(pr.about, 300),
      },
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status || 500 });
    return NextResponse.json({ mode: result.mode, provider: result.provider || null, imageUrl: result.imageUrl });
  } catch {
    return NextResponse.json({ error: "The AI could not make the poster right now. Please try again." }, { status: 500 });
  }
}
