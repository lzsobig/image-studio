import { NextRequest, NextResponse } from "next/server";
import { readConfigOverrideFromRequest } from "@/lib/config";
import { chooseDefaultImageModel, chooseDefaultTextModel, getModelCatalog } from "@/lib/model-catalog";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const catalog = await getModelCatalog(readConfigOverrideFromRequest(request));
    return NextResponse.json({
      imageModels: catalog.imageModels,
      textModels: catalog.textModels,
      defaultImageModel: chooseDefaultImageModel(catalog),
      defaultTextModel: chooseDefaultTextModel(catalog),
      source: catalog.source,
      warning: catalog.warning,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "模型配置不可用。请先在「接口设置」中填写 Base URL 与 API Key。";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
