import { NextResponse } from "next/server";
import { relightProductImage } from "../../../lib/aiService";

export async function POST(request) {
  try {
    const body = await request.json();
    const { imageDataUrl, style, lighting } = body || {};

    if (!imageDataUrl) {
      return NextResponse.json(
        { error: "Please upload a product image first." },
        { status: 400 }
      );
    }

    const result = await relightProductImage({ imageDataUrl, style, lighting });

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
