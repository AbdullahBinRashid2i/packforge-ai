import { NextResponse } from "next/server";
import { getDieCutBySize } from "../../../lib/dieCutService";
import { rejectOversizedRequest, requireApiUser } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request, 32 * 1024);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const limitError = await checkLimits(request, auth.user, "diecut", 20);
    if (limitError) return NextResponse.json({ error: limitError.error }, { status: limitError.status });
    const body = await request.json();
    const { length, width, height, boxType } = body || {};

    if (![length, width, height].every((value) => Number.isFinite(Number(value)) && Number(value) >= 20 && Number(value) <= 500)) {
      return NextResponse.json({ error: "Each dimension must be between 20 mm and 500 mm." }, { status: 400 });
    }

    const result = await getDieCutBySize({
      length,
      width,
      height,
      boxType: typeof boxType === "string" ? boxType.slice(0, 40) : undefined,
    });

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
