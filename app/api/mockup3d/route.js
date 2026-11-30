import { NextResponse } from "next/server";
import { create3DMockup } from "../../../lib/dieCutService";

export async function POST(request) {
  try {
    const body = await request.json();
    const { dielineId, artworkDataUrl, name } = body || {};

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
