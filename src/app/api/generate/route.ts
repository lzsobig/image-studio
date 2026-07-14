import { NextRequest, NextResponse } from "next/server";
import { loadImageConfig, readConfigOverrideFromRequest, redactSensitiveMessage } from "@/lib/config";
import { saveGeneratedImage } from "@/lib/image-store";

export const runtime = "nodejs";

const ALLOWED_SIZES = new Set(["1024x1024", "1536x1024", "1024x1536"]);
const MAX_RESPONSE_BYTES = 28 * 1024 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type GenerateBody = {
  prompt?: unknown;
  size?: unknown;
  model?: unknown;
};

function clientError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getSafeProviderMessage(body: string, apiKey: string) {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === "object" && parsed && "error" in parsed) {
      const error = (parsed as { error?: unknown }).error;
      if (typeof error === "object" && error && "message" in error && typeof (error as { message?: unknown }).message === "string") {
        return redactSensitiveMessage((error as { message: string }).message, apiKey);
      }
    }
  } catch {
    // Fall through to a short, redacted text response.
  }

  return redactSensitiveMessage(body.slice(0, 500), apiKey) || "图片服务未返回可用错误信息。";
}

export async function POST(request: NextRequest) {
  let body: GenerateBody;
  try {
    body = (await request.json()) as GenerateBody;
  } catch {
    return clientError("请求内容无效。请刷新页面后重试。");
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const size = typeof body.size === "string" ? body.size : "1024x1024";
  const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
  if (!prompt) return clientError("请先填写图片描述。");
  if (prompt.length > 4000) return clientError("提示词不能超过 4000 个字符。");
  if (!ALLOWED_SIZES.has(size)) return clientError("暂不支持这个画布尺寸。");
  if (requestedModel && !/^[A-Za-z0-9._:-]{1,100}$/.test(requestedModel)) {
    return clientError("模型名称格式无效。");
  }

  let config;
  try {
    config = loadImageConfig(readConfigOverrideFromRequest(request));
  } catch (error) {
    const message = error instanceof Error ? error.message : "图片接口配置不可用。";
    return clientError(message, 503);
  }

  let upstream: Response;
  try {
    // Keep this exact minimal body so the local workbench never alters native image-model behavior.
    const payload = {
      model: requestedModel || config.model,
      prompt,
      size,
    };

    upstream = await fetch(`${config.baseUrl}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(300_000),
    });
  } catch (error) {
    const message = error instanceof Error ? redactSensitiveMessage(error.message, config.apiKey) : "无法连接图片服务。";
    return clientError(`图片服务连接失败：${message}`, 502);
  }

  const declaredLength = Number(upstream.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) {
    return clientError("图片服务响应过大，已拒绝保存。", 502);
  }

  const responseText = await upstream.text();
  if (Buffer.byteLength(responseText, "utf8") > MAX_RESPONSE_BYTES) {
    return clientError("图片服务响应过大，已拒绝保存。", 502);
  }

  if (!upstream.ok) {
    return clientError(`图片服务返回 ${upstream.status}：${getSafeProviderMessage(responseText, config.apiKey)}`, 502);
  }

  let base64: string;
  try {
    const parsed: unknown = JSON.parse(responseText);
    const candidate = (parsed as { data?: Array<{ b64_json?: unknown }> }).data?.[0]?.b64_json;
    if (typeof candidate !== "string" || !candidate) throw new Error("missing b64_json");
    base64 = candidate;
  } catch {
    return clientError("图片服务返回格式不兼容：未找到 data[0].b64_json。", 502);
  }

  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
    return clientError("图片服务返回的图片数据无效。", 502);
  }

  const image = Buffer.from(base64, "base64");
  if (!image.length || image.length > 20 * 1024 * 1024 || !image.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    return clientError("图片服务返回的数据不是有效 PNG，未保存到本地。", 502);
  }

  const saved = await saveGeneratedImage({
    prompt,
    size,
    model: requestedModel || config.model,
  }, image);
  return NextResponse.json({ image: saved }, { status: 201 });
}
