import { NextResponse } from "next/server";
import { create3DMockup } from "../../../lib/dieCutService";
import { isDataUrl, rejectOversizedRequest, requireApiUser, safeText } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const limitError = await checkLimits(request, auth.user, "mockup", 10);
    if (limitError) return NextResponse.json({ error: limitError.error }, { status: limitError.status });
    const body = await request.json();
    const { dielineId, artworkDataUrl, name } = body || {};

    if (!safeText(dielineId, 160) || !isDataUrl(artworkDataUrl) || !safeText(name, 120)) {
      return NextResponse.json({ error: "A valid dieline, artwork image and project name are required." }, { status: 400 });
    }

    const result = await create3DMockup({ dielineId, artworkDataUrl, name });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.error,
          fallbackToLocal: Boolean(result.fallbackToLocal),
        },
        { status: result.status || 400 }
      );
    }

    return NextResponse.json({ mockupUrl: result.mockupUrl });
  } catch {
    return NextResponse.json(
      { error: "Could not create the 3D mockup right now." },
      { status: 500 }
    );
  }
}
