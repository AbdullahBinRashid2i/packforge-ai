import { NextResponse } from "next/server";
import { analyzeDieCutUpload } from "../../../lib/dieCutUploadService";
import { isDataUrl, rejectOversizedRequest, requireApiUser } from "../../../lib/security/request";
import { checkLimits } from "../../../lib/security/subscription";

// Upload die-cut: the AI reads a PNG/JPG die-cut and answers its style, size,
// whether it has a design, and where its panels are (lib/dieCutUploadService.js).
export async function POST(request) {
  try {
    const sizeError = rejectOversizedRequest(request);
    if (sizeError) return NextResponse.json({ error: sizeError.error }, { status: sizeError.status });
    const auth = await requireApiUser(request);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await request.json();
    const { imageDataUrl, hintHasDesign } = body || {};

    // PNG or JPEG only (no SVG: the AI reads pixels)
    if (!isDataUrl(imageDataUrl) || !/^data:image\/(png|jpeg|jpg);/.test(imageDataUrl)) {
      return NextResponse.json({ error: "Please upload a PNG or JPG die-cut under 6 MB." }, { status: 400 });
    }
    const limitError = await checkLimits(request, auth.user, "diecut-upload", 6, true);
    if (limitError) return NextResponse.json({ error: limitError.error, code: limitError.code }, { status: limitError.status });

    const result = await analyzeDieCutUpload({ imageDataUrl, hintHasDesign: hintHasDesign === true });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status || 500 });
    return NextResponse.json({ analysis: result.analysis, mode: result.mode });
  } catch {
    return NextResponse.json({ error: "Could not read that die-cut. Please try again." }, { status: 500 });
  }
}
