import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export type ImageConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
};

export type ImageConfigOverride = {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
};

const HEADER_BASE_URL = "x-image-base-url";
const HEADER_API_KEY = "x-image-api-key";

function parseEnv(content: string) {
  const values: Record<string, string> = {};

  for (const rawLine of content.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (key) values[key] = value;
  }

  return values;
}

function loadLocalFileValues() {
  // Only used for local development. Never committed; never required on cloud.
  if (process.env.VERCEL || process.env.IMAGE_STUDIO_DISABLE_LOCAL_CONFIG === "1") {
    return {} as Record<string, string>;
  }

  const candidates = [
    process.env.IMAGE_STUDIO_CONFIG,
    path.join(process.env.USERPROFILE ?? process.env.HOME ?? "", "Desktop", ".image2-env"),
    path.join(process.env.USERPROFILE ?? process.env.HOME ?? "", "Desktop", "tmp", ".image2-env"),
  ].filter((value): value is string => Boolean(value));

  const configPath = candidates.find((candidate) => existsSync(candidate));
  return configPath ? parseEnv(readFileSync(configPath, "utf8")) : {};
}

export function readConfigOverrideFromRequest(request: Request): ImageConfigOverride {
  const baseUrl = request.headers.get(HEADER_BASE_URL)?.trim() || undefined;
  const apiKey = request.headers.get(HEADER_API_KEY)?.trim() || undefined;
  return {
    baseUrl: baseUrl || undefined,
    apiKey: apiKey || undefined,
  };
}

export function loadImageConfig(override: ImageConfigOverride = {}): ImageConfig {
  const localValues = loadLocalFileValues();
  const baseUrl = (override.baseUrl || process.env.OPENAI_BASE_URL || localValues.OPENAI_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = override.apiKey || process.env.OPENAI_API_KEY || localValues.OPENAI_API_KEY || "";
  const model = override.model || process.env.IMAGE_MODEL || localValues.IMAGE_MODEL || "gpt-image-2";

  if (!baseUrl || !apiKey) {
    throw new Error("未配置图片接口。请在页面右上角「接口设置」填写 Base URL 与 API Key（仅保存在你的浏览器），或由部署者配置服务端环境变量。");
  }

  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("OPENAI_BASE_URL 格式无效。");
  }

  if (!/^https?:$/.test(url.protocol)) {
    throw new Error("OPENAI_BASE_URL 仅支持 http 或 https 地址。");
  }

  return { baseUrl, apiKey, model };
}

export function redactSensitiveMessage(value: string, apiKey?: string) {
  const withoutKey = apiKey ? value.replaceAll(apiKey, "[已隐藏]") : value;
  return withoutKey
    .replace(/Bearer\s+[^\s"']+/gi, "Bearer [已隐藏]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[已隐藏]");
}
