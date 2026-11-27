import { NextResponse } from "next/server";
import { getDieCutBySize } from "../../../lib/dieCutService";

export async function POST(request) {
  try {
    const body = await request.json();
    const { length, width, height } = body || {};

    const result = await getDieCutBySize({ length, width, height });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status || 400 }
      );
    }

    return NextResponse.json({
      svgText: result.svgText,
      artworkDimensions: result.artworkDimensions,
      templateName: result.templateName,
      mode: result.mode,
      fromCache: result.fromCache,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not create the die-cut. Please try again." },
      { status: 500 }
    );
  }
}
