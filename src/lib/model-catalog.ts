import { loadImageConfig, type ImageConfigOverride } from "@/lib/config";

const MODEL_LIST_TIMEOUT_MS = 20_000;
const RECOMMENDED_IMAGE_MODEL = "gpt-image-2";

export type ModelCatalog = {
  imageModels: string[];
  textModels: string[];
  fallbackImageModel: string;
  fallbackTextModel: string;
  source: "provider" | "fallback";
  warning?: string;
};

type ProviderModel = { id?: unknown };

function uniqueModels(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter((value) => /^[A-Za-z0-9._:-]{1,100}$/.test(value)))];
}

function compareModels(left: string, right: string) {
  return left.localeCompare(right, "en", { numeric: true, sensitivity: "base" });
}

function textModelRank(model: string) {
  const id = model.toLowerCase();
  if (id === "gpt-4o-mini" || id === "gpt-4.1-mini") return 0;
  if (id.startsWith("gpt") && id.includes("mini") && !id.includes("codex")) return 1;
  if (id.startsWith("gpt") && !id.includes("codex")) return 2;
  if (/(claude|gemini|qwen|deepseek)/.test(id)) return 3;
  if (id.includes("codex")) return 8;
  return 5;
}

function orderTextModels(models: string[]) {
  return uniqueModels(models).sort((left, right) => textModelRank(left) - textModelRank(right) || compareModels(left, right));
}

function orderWithPreferred(models: string[], preferred: string) {
  return uniqueModels(models).sort((left, right) => {
    const leftPreferred = left.toLowerCase() === preferred.toLowerCase();
    const rightPreferred = right.toLowerCase() === preferred.toLowerCase();
    if (leftPreferred !== rightPreferred) return leftPreferred ? -1 : 1;
    return compareModels(left, right);
  });
}

export function isImageModel(model: string) {
  const id = model.toLowerCase();
  return /(?:^|[-_.:/])(image|imagegen|dall-e|dalle|flux|midjourney|mj|sdxl|stable-diffusion|sd3|ideogram|cogview|wan|kolors)(?:$|[-_.:/])/.test(id) || /gpt-image|image-gen|dall-e|dalle|flux|midjourney|ideogram|cogview|kolors/.test(id);
}

export function isTextModel(model: string) {
  const id = model.toLowerCase();
  if (isImageModel(id)) return false;
  return !/(?:embed|embedding|whisper|tts|audio|speech|moderation|rerank|vision-embed)/.test(id);
}

export async function getModelCatalog(override: ImageConfigOverride = {}): Promise<ModelCatalog> {
  const config = loadImageConfig(override);
  const fallbackImageModel = config.model || RECOMMENDED_IMAGE_MODEL;
  const fallbackTextModel = "gpt-4o-mini";
  const fallback: ModelCatalog = {
    imageModels: orderWithPreferred([RECOMMENDED_IMAGE_MODEL, fallbackImageModel], RECOMMENDED_IMAGE_MODEL),
    textModels: [fallbackTextModel],
    fallbackImageModel,
    fallbackTextModel,
    source: "fallback",
  };

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/models`, {
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(MODEL_LIST_TIMEOUT_MS),
    });
  } catch {
    return { ...fallback, warning: "无法读取在线模型列表，已使用本机默认候选。" };
  }

  const responseText = await response.text();
  if (!response.ok) {
    return { ...fallback, warning: `模型列表暂不可用（${response.status}），已使用本机默认候选。` };
  }

  try {
    const payload: unknown = JSON.parse(responseText);
    const data = typeof payload === "object" && payload && "data" in payload ? (payload as { data?: unknown }).data : null;
    if (!Array.isArray(data)) throw new Error("响应中未找到 data 数组。");

    const models = uniqueModels(data.map((entry) => (entry as ProviderModel)?.id).filter((id): id is string => typeof id === "string"));
    if (!models.length) throw new Error("模型列表为空。");

    const imageModels = orderWithPreferred(
      [RECOMMENDED_IMAGE_MODEL, fallbackImageModel, ...models.filter(isImageModel)],
      RECOMMENDED_IMAGE_MODEL,
    );
    const textModels = orderTextModels(models.filter(isTextModel));

    return {
      imageModels,
      textModels: textModels.length ? textModels : [fallbackTextModel],
      fallbackImageModel,
      fallbackTextModel,
      source: "provider",
      warning: textModels.length ? undefined : "未识别到文本模型，已提供兼容的手动输入兜底。",
    };
  } catch {
    return { ...fallback, warning: "模型列表格式不兼容，已使用本机默认候选。" };
  }
}

export function chooseDefaultImageModel(catalog: ModelCatalog) {
  return catalog.imageModels.find((model) => model.toLowerCase() === RECOMMENDED_IMAGE_MODEL) ?? catalog.fallbackImageModel;
}

export function chooseDefaultTextModel(catalog: ModelCatalog) {
  return catalog.textModels[0] ?? catalog.fallbackTextModel;
}
