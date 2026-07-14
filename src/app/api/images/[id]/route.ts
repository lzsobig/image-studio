import { NextRequest, NextResponse } from "next/server";
import { deleteGeneratedImage, getGeneratedImage } from "@/lib/image-store";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { id } = await params;
  const image = await getGeneratedImage(id);
  if (!image) return NextResponse.json({ error: "图片不存在或已过期。" }, { status: 404 });

  const download = request.nextUrl.searchParams.get("download") === "1";
  return new NextResponse(image, {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(image.byteLength),
      "Cache-Control": "private, max-age=86400",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="image-studio-${id}.png"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const { id } = await params;

  try {
    const deleted = await deleteGeneratedImage(id);
    if (!deleted) return NextResponse.json({ error: "图片不存在或已删除。" }, { status: 404 });
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: "无法删除本机图片，请稍后重试。" }, { status: 500 });
  }
}
