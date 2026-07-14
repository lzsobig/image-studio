import { NextResponse } from "next/server";
import { listGeneratedImages } from "@/lib/image-store";

export const runtime = "nodejs";

export async function GET() {
  // On Vercel the image archive is ephemeral; the browser keeps a local cache instead.
  if (process.env.VERCEL) {
    return NextResponse.json({ images: [], clientOnly: true });
  }

  return NextResponse.json({ images: await listGeneratedImages() });
}
