import { NextRequest, NextResponse } from "next/server";
import { loadImageConfig, readConfigOverrideFromRequest, redactSensitiveMessage } from "@/lib/config";

export const runtime = "nodejs";

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const ALLOWED_SIZES = new Set(["1024x1024", "1536x1024", "1024x1536"]);

type OptimizeBody = {
  prompt?: unknown;
  size?: unknown;
  model?: unknown;
};

function clientError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function getProviderMessage(body: string, apiKey: string) {
  try {
    const payload: unknown = JSON.parse(body);
    const candidate = (payload as { error?: { message?: unknown } }).error?.message;
    if (typeof candidate === "string") return redactSensitiveMessage(candidate, apiKey);
  } catch {
    // Return the short, redacted text below when the provider response is not JSON.
  }

  return redactSensitiveMessage(body.slice(0, 500), apiKey) || "服务未返回可用错误信息。";
}

function getTextContent(payload: unknown) {
  const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> }).choices?.[0]?.message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "object" && part && "text" in part ? (part as { text?: unknown }).text : ""))
      .filter((part): part is string => typeof part === "string")
      .join("\n")
      .trim();
  }
  return "";
}

export async function POST(request: NextRequest) {
  let body: OptimizeBody;
  try {
    body = (await request.json()) as OptimizeBody;
  } catch {
    return clientError("请求内容无效。请刷新页面后重试。");
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const size = typeof body.size === "string" ? body.size : "1024x1024";
  const model = typeof body.model === "string" ? body.model.trim() : "";

  if (!prompt) return clientError("请先填写需要优化的提示词。");
  if (prompt.length > 4000) return clientError("提示词不能超过 4000 个字符。");
  if (!ALLOWED_SIZES.has(size)) return clientError("暂不支持这个画布尺寸。");
  if (!model || !/^[A-Za-z0-9._:-]{1,100}$/.test(model)) return clientError("请选择有效的文本优化模型。");

  let config;
  try {
    config = loadImageConfig(readConfigOverrideFromRequest(request));
  } catch (error) {
    return clientError(error instanceof Error ? error.message : "图片接口配置不可用。", 503);
  }

  const aspectHint = size === "1536x1024" ? "横版 3:2" : size === "1024x1536" ? "竖版 2:3" : "方形 1:1";
  const systemPrompt = [
    "你是可选的图像提示词编辑助手。你的输出只是供用户审阅的建议，不会自动替换用户原文。",
    "首要目标是保留用户使用的语言、主体、硬性要求、指定文字、品牌、人物、风格和否定条件。不要改变创作意图，不要凭空添加故事、品牌、人物、Logo、文字或视觉流派。",
    "只在原意不变的前提下，补足与任务直接相关的清晰度帮助：主体层级、构图关系、镜头或视角、光线、材质、留白、信息层级，以及画内文字的清晰可读性。",
    "如果用户明确要求日报、海报、介绍图、信息图或画面文字，保留其文字与版式需求，描述清楚标题区、信息区、网格、对齐、字号层级和留白；不要用无意义乱码替代用户要求的文本。",
    "当前画布比例为 " + aspectHint + "。仅在有助于完成原需求时，让构图适配这个画幅。",
    "不要加入模型名称、参数说明、解释、Markdown、引号、前缀或多个版本。只返回一段可直接复制的提示词。",
  ].join("\n");

  let upstream: Response;
  try {
    upstream = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(90_000),
    });
  } catch (error) {
    const message = error instanceof Error ? redactSensitiveMessage(error.message, config.apiKey) : "无法连接提示词优化服务。";
    return clientError(`提示词优化服务连接失败：${message}`, 502);
  }

  const declaredLength = Number(upstream.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_RESPONSE_BYTES) return clientError("提示词优化服务响应过大。", 502);

  const responseText = await upstream.text();
  if (Buffer.byteLength(responseText, "utf8") > MAX_RESPONSE_BYTES) return clientError("提示词优化服务响应过大。", 502);
  if (!upstream.ok) {
    return clientError(`提示词优化服务返回 ${upstream.status}：${getProviderMessage(responseText, config.apiKey)}`, 502);
  }

  try {
    const optimizedPrompt = getTextContent(JSON.parse(responseText));
    if (!optimizedPrompt) throw new Error("empty response");
    if (optimizedPrompt.length > 8000) return clientError("优化后的提示词过长，未应用。", 502);
    return NextResponse.json({ optimizedPrompt });
  } catch {
    return clientError("提示词优化服务返回格式不兼容：未找到 choices[0].message.content。", 502);
  }
}
