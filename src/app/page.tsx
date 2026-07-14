"use client";
/* eslint-disable @next/next/no-img-element -- Generated PNGs are served by the local controlled image route. */

import { useCallback, useEffect, useMemo, useState } from "react";

type GeneratedImage = {
  id: string;
  prompt: string;
  size: string;
  model: string;
  createdAt: string;
  url: string;
};

type ModelCatalogResponse = {
  imageModels?: string[];
  textModels?: string[];
  defaultImageModel?: string;
  defaultTextModel?: string;
  source?: "provider" | "fallback";
  warning?: string;
  error?: string;
};

type AppView = "home" | "create" | "archive";

const CREDENTIALS_STORAGE_KEY = "image-studio-credentials-v1";
const HISTORY_STORAGE_KEY = "image-studio-history-v1";
const MAX_CLIENT_HISTORY = 40;

type StudioCredentials = {
  baseUrl: string;
  apiKey: string;
};

const SIZES = [
  { value: "1024x1024", label: "方形", note: "1 : 1", description: "均衡构图" },
  { value: "1536x1024", label: "横版", note: "3 : 2", description: "场景与叙事" },
  { value: "1024x1536", label: "竖版", note: "2 : 3", description: "人物与海报" },
] as const;

type SizeValue = (typeof SIZES)[number]["value"];

type CreationMode = {
  id: string;
  index: string;
  title: string;
  description: string;
  prompt: string;
  size: SizeValue;
  glyph: string;
};

const CREATION_MODES: CreationMode[] = [
  {
    id: "none",
    index: "00",
    title: "无 / None",
    description: "完全自定义，不加载内置提示词",
    prompt: "",
    size: "1024x1024",
    glyph: "∅",
  },
  {
    id: "product",
    index: "01",
    title: "产品叙事",
    description: "材质、光线与商业留白",
    prompt: "高级产品摄影，一件核心产品置于简洁而有层次的场景中央，精致材质细节，柔和定向棚拍光线，干净背景与克制留白，商业广告级构图，无水印，无多余文字。",
    size: "1024x1024",
    glyph: "◇",
  },
  {
    id: "portrait",
    index: "02",
    title: "人物肖像",
    description: "真实质感与编辑气质",
    prompt: "编辑风格人物肖像，人物自然放松，真实皮肤质感，自然窗光从侧面照亮面部，低饱和胶片色彩，浅景深，克制而有情绪的构图，无水印。",
    size: "1024x1536",
    glyph: "◐",
  },
  {
    id: "poster",
    index: "03",
    title: "品牌海报",
    description: "结构化视觉与信息留白",
    prompt: "高端品牌海报主视觉，抽象但可读的视觉主体，深蓝、银灰与柔和高光，画面上方保留干净的标题区域，下方保留信息区域，强烈设计感和高级留白；除非明确提供文字，否则画面不生成文字或 Logo。",
    size: "1024x1536",
    glyph: "▣",
  },
  {
    id: "concept",
    index: "04",
    title: "概念场景",
    description: "空间、氛围与电影叙事",
    prompt: "未来主义建筑概念场景，清晨薄雾穿过具有雕塑感的空间结构，超广角视角，精细材质与尺度感，安静的电影级光影，冷暖色彩克制平衡，无人物特写，无水印。",
    size: "1536x1024",
    glyph: "✦",
  },
  {
    id: "general",
    index: "05",
    title: "通用创作",
    description: "从任意想法开始定义画面",
    prompt: "请根据以下创作想法生成一幅构图清晰、主体明确、光线自然、细节协调的高质量图像。描述你希望出现的主体、环境、视角、氛围与颜色；除非明确要求，否则不要生成文字、Logo 或水印。",
    size: "1024x1024",
    glyph: "○",
  },
];

function formatTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function uniqueModels(models: string[]) {
  return [...new Set(models.filter(Boolean))];
}

function isSizeValue(value: string): value is SizeValue {
  return SIZES.some((item) => item.value === value);
}

function getSizeLabel(value: string) {
  return SIZES.find((item) => item.value === value)?.note ?? value;
}

function loadStoredCredentials(): StudioCredentials {
  try {
    const raw = window.localStorage.getItem(CREDENTIALS_STORAGE_KEY);
    if (!raw) return { baseUrl: "", apiKey: "" };
    const parsed = JSON.parse(raw) as Partial<StudioCredentials>;
    return {
      baseUrl: typeof parsed.baseUrl === "string" ? parsed.baseUrl : "",
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
    };
  } catch {
    return { baseUrl: "", apiKey: "" };
  }
}

function loadStoredHistory(): GeneratedImage[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is GeneratedImage =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as GeneratedImage).id === "string" &&
        typeof (item as GeneratedImage).prompt === "string" &&
        typeof (item as GeneratedImage).size === "string" &&
        typeof (item as GeneratedImage).model === "string" &&
        typeof (item as GeneratedImage).createdAt === "string" &&
        typeof (item as GeneratedImage).url === "string",
    );
  } catch {
    return [];
  }
}

function persistHistory(images: GeneratedImage[]) {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(images.slice(0, MAX_CLIENT_HISTORY)));
  } catch {
    // Quota or private mode — keep in-memory history only.
  }
}

function buildAuthHeaders(credentials: StudioCredentials, extra: HeadersInit = {}): HeadersInit {
  const headers: Record<string, string> = { ...(extra as Record<string, string>) };
  const baseUrl = credentials.baseUrl.trim().replace(/\/+$/, "");
  const apiKey = credentials.apiKey.trim();
  if (baseUrl) headers["x-image-base-url"] = baseUrl;
  if (apiKey) headers["x-image-api-key"] = apiKey;
  return headers;
}

function Icon({ name }: { name: "home" | "create" | "archive" | "arrow" | "refresh" | "spark" | "close" }) {
  if (name === "spark") return <span className="icon-spark" aria-hidden="true">✦</span>;
  if (name === "arrow") return <span className="icon-arrow" aria-hidden="true">↗</span>;
  if (name === "refresh") return <span className="icon-refresh" aria-hidden="true">↻</span>;
  if (name === "close") return <span aria-hidden="true">×</span>;

  const paths = {
    home: <><path d="M3 10.5 12 3l9 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5z" /><path d="M9 21v-7h6v7" /></>,
    create: <><path d="m14.5 3.5 6 6" /><path d="m4 20 4.2-1 12.3-12.3a2.1 2.1 0 0 0-3-3L5.2 16z" /><path d="m13 5 6 6" /></>,
    archive: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 8h10M7 12h6M7 16h4" /></>,
  };

  return (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function Home() {
  const [view, setView] = useState<AppView>("home");
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState<SizeValue>("1024x1024");
  const [imageModel, setImageModel] = useState("gpt-image-2");
  const [textModel, setTextModel] = useState("");
  const [imageModels, setImageModels] = useState<string[]>(["gpt-image-2"]);
  const [textModels, setTextModels] = useState<string[]>([]);
  const [modelStatus, setModelStatus] = useState("正在读取可用模型…");
  const [history, setHistory] = useState<GeneratedImage[]>([]);
  const [activeImage, setActiveImage] = useState<GeneratedImage | null>(null);
  const [activeMode, setActiveMode] = useState("none");
  const [optimizedPrompt, setOptimizedPrompt] = useState("");
  const [isOptimizerExpanded, setIsOptimizerExpanded] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [credentials, setCredentials] = useState<StudioCredentials>({ baseUrl: "", apiKey: "" });
  const [draftCredentials, setDraftCredentials] = useState<StudioCredentials>({ baseUrl: "", apiKey: "" });
  const [showSettings, setShowSettings] = useState(false);
  const [credentialsReady, setCredentialsReady] = useState(false);

  const activeSize = useMemo(() => SIZES.find((item) => item.value === size)!, [size]);
  const imageModelIsCustom = !imageModels.includes(imageModel);
  const textModelIsCustom = !textModel || !textModels.includes(textModel);
  const feedbackIsError = /失败|错误|请先|不可用|无效|超|配置/.test(message);
  const recentImages = history.slice(0, 4);
  const hasCredentials = Boolean(credentials.baseUrl.trim() && credentials.apiKey.trim());

  const focusCreateArea = useCallback((target: "composer" | "preview" = "composer") => {
    window.requestAnimationFrame(() => {
      document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  const showCreate = useCallback((target: "composer" | "preview" = "composer") => {
    setView("create");
    focusCreateArea(target);
  }, [focusCreateArea]);

  const loadHistory = useCallback(async () => {
    const localImages = loadStoredHistory();

    try {
      const response = await fetch("/api/history", { cache: "no-store" });
      if (!response.ok) {
        setHistory(localImages);
        setActiveImage((current) => localImages.find((image) => image.id === current?.id) ?? localImages[0] ?? null);
        return;
      }

      const payload = (await response.json()) as { images?: GeneratedImage[]; clientOnly?: boolean };
      const serverImages = payload.clientOnly ? [] : (payload.images ?? []);
      const merged = [...serverImages, ...localImages.filter((local) => !serverImages.some((server) => server.id === local.id))]
        .slice(0, MAX_CLIENT_HISTORY);
      setHistory(merged);
      persistHistory(merged);
      setActiveImage((current) => merged.find((image) => image.id === current?.id) ?? merged[0] ?? null);
    } catch {
      setHistory(localImages);
      setActiveImage((current) => localImages.find((image) => image.id === current?.id) ?? localImages[0] ?? null);
    }
  }, []);

  const loadModels = useCallback(async (showMessage = false, nextCredentials = credentials) => {
    setModelStatus("正在读取可用模型…");

    try {
      const response = await fetch("/api/models", {
        cache: "no-store",
        headers: buildAuthHeaders(nextCredentials),
      });
      const payload = (await response.json()) as ModelCatalogResponse;
      if (!response.ok) throw new Error(payload.error || "无法读取可用模型。");

      const nextImageModels = uniqueModels(["gpt-image-2", ...(payload.imageModels ?? [])]);
      const nextTextModels = uniqueModels(payload.textModels ?? []);
      setImageModels(nextImageModels);
      setTextModels(nextTextModels);
      setImageModel((current) => current || payload.defaultImageModel || "gpt-image-2");
      setTextModel((current) => current || payload.defaultTextModel || nextTextModels[0] || "");
      setModelStatus(
        payload.warning ||
          (payload.source === "provider"
            ? `已读取 ${nextImageModels.length} 个生图模型和 ${nextTextModels.length} 个优化模型。`
            : "未能列出在线模型，已保留本机默认模型与手动输入能力。"),
      );
      if (showMessage) setMessage("模型列表已刷新。 ");
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "无法读取可用模型。";
      setModelStatus(`模型列表不可用：${errorMessage}`);
      if (showMessage) setMessage(`模型刷新失败：${errorMessage}`);
    }
  }, [credentials]);

  useEffect(() => {
    const stored = loadStoredCredentials();
    setCredentials(stored);
    setDraftCredentials(stored);
    setCredentialsReady(true);
    if (!stored.baseUrl || !stored.apiKey) {
      setShowSettings(true);
      setMessage("请先填写图片接口 Base URL 与 API Key。密钥只保存在你的浏览器，不会写入仓库或部署配置。");
    }
  }, []);

  useEffect(() => {
    if (!credentialsReady) return;

    const timer = window.setTimeout(() => {
      void loadHistory();
      void loadModels(false, credentials);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [credentialsReady, credentials, loadHistory, loadModels]);

  function saveCredentials() {
    const next = {
      baseUrl: draftCredentials.baseUrl.trim().replace(/\/+$/, ""),
      apiKey: draftCredentials.apiKey.trim(),
    };
    setCredentials(next);
    setDraftCredentials(next);
    try {
      window.localStorage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures; in-memory credentials still work for this session.
    }
    setShowSettings(false);
    setMessage(next.baseUrl && next.apiKey ? "接口设置已保存在本浏览器，可开始生成。" : "已清空浏览器中的接口设置。");
    void loadModels(true, next);
  }

  function clearCredentials() {
    const empty = { baseUrl: "", apiKey: "" };
    setCredentials(empty);
    setDraftCredentials(empty);
    window.localStorage.removeItem(CREDENTIALS_STORAGE_KEY);
    setMessage("已清除浏览器中的接口密钥。");
  }

  async function generate() {
    if (!prompt.trim()) {
      setMessage("请先写下你想生成的画面描述。 ");
      return;
    }
    if (!hasCredentials) {
      setShowSettings(true);
      setMessage("请先在「接口设置」填写 Base URL 与 API Key。");
      return;
    }

    setIsGenerating(true);
    setMessage("正在提交原生图片生成请求…");

    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: buildAuthHeaders(credentials, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          model: imageModel.trim() || "gpt-image-2",
          prompt,
          size,
        }),
      });
      const payload = (await response.json()) as { image?: GeneratedImage; error?: string };
      if (!response.ok || !payload.image) throw new Error(payload.error || "生成失败，请稍后重试。");

      setActiveImage(payload.image);
      setHistory((current) => {
        const next = [payload.image!, ...current.filter((item) => item.id !== payload.image!.id)].slice(0, MAX_CLIENT_HISTORY);
        persistHistory(next);
        return next;
      });
      setMessage("图片已生成，并保存在本浏览器档案中。 ");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "生成失败，请稍后重试。");
    } finally {
      setIsGenerating(false);
    }
  }

  async function optimizePrompt() {
    if (!prompt.trim()) {
      setMessage("请先填写需要优化的提示词。 ");
      return;
    }
    if (!textModel.trim()) {
      setMessage("请先选择或输入一个支持 Chat Completions 的优化模型。 ");
      return;
    }
    if (!hasCredentials) {
      setShowSettings(true);
      setMessage("请先在「接口设置」填写 Base URL 与 API Key。");
      return;
    }

    setIsOptimizing(true);
    setOptimizedPrompt("");
    setMessage("正在生成提示词建议，不会生成图片…");

    try {
      const response = await fetch("/api/optimize-prompt", {
        method: "POST",
        headers: buildAuthHeaders(credentials, { "Content-Type": "application/json" }),
        body: JSON.stringify({ prompt, size, model: textModel.trim() }),
      });
      const payload = (await response.json()) as { optimizedPrompt?: string; error?: string };
      if (!response.ok || !payload.optimizedPrompt) {
        throw new Error(payload.error || "提示词优化失败，请稍后重试。");
      }

      setOptimizedPrompt(payload.optimizedPrompt);
      setMessage("建议已生成；只有点击“使用建议”才会替换原提示词。 ");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "提示词优化失败，请稍后重试。");
    } finally {
      setIsOptimizing(false);
    }
  }

  function applyMode(mode: CreationMode) {
    setActiveMode(mode.id);
    setOptimizedPrompt("");

    if (mode.id === "none") {
      setPrompt("");
      setMessage("已切换为「无 / None」：已清空内置提示词，可从空白画面说明开始创作。 ");
      return;
    }

    setPrompt(mode.prompt);
    setSize(mode.size);
    setMessage(`已载入「${mode.title}」方向，你可以继续修改描述。`);
  }

  function selectImage(image: GeneratedImage) {
    setActiveImage(image);
    setMessage("正在查看本机档案。 ");
    showCreate("preview");
  }

  function reuseHistory(image: GeneratedImage) {
    setPrompt(image.prompt);
    if (isSizeValue(image.size)) setSize(image.size);
    setImageModel(image.model || "gpt-image-2");
    setActiveImage(image);
    setActiveMode("none");
    setOptimizedPrompt("");
    setMessage("已复用该作品的提示词、画布比例与模型，可继续迭代。 ");
    showCreate("composer");
  }

  function resetDraft() {
    setPrompt("");
    setActiveMode("none");
    setOptimizedPrompt("");
    setMessage("已清空当前草稿；本机档案不会受影响。 ");
  }

  function applyOptimizedPrompt() {
    setPrompt(optimizedPrompt);
    setActiveMode("none");
    setOptimizedPrompt("");
    setMessage("已使用优化建议。你仍可继续修改后再生成。 ");
  }

  async function copyPrompt(value = activeImage?.prompt ?? prompt) {
    if (!value.trim()) {
      setMessage("当前没有可复制的提示词。 ");
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      setMessage("提示词已复制。 ");
    } catch {
      setMessage("复制失败，请手动选择提示词复制。 ");
    }
  }

  function openFullSize() {
    if (!activeImage) {
      setMessage("当前没有可查看的图片。 ");
      return;
    }

    window.open(activeImage.url, "_blank", "noopener,noreferrer");
  }

  async function deleteImage(image: GeneratedImage) {
    const confirmed = window.confirm("确定删除这张图片吗？会从当前浏览器档案中移除，无法恢复。");
    if (!confirmed) return;

    setDeletingId(image.id);
    setMessage("正在删除档案记录…");

    try {
      if (image.url.startsWith("/api/images/")) {
        const response = await fetch(image.url, { method: "DELETE" });
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        if (!response.ok) throw new Error(payload.error || "删除失败，请稍后重试。");
      }

      setHistory((current) => {
        const next = current.filter((item) => item.id !== image.id);
        persistHistory(next);
        setActiveImage((active) => (active?.id === image.id ? next[0] ?? null : active));
        return next;
      });
      setMessage("已从浏览器档案中删除。 ");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除失败，请稍后重试。");
    } finally {
      setDeletingId(null);
    }
  }

  function downloadImage(image: GeneratedImage) {
    const anchor = document.createElement("a");
    anchor.href = image.url;
    anchor.download = `image-studio-${image.id}.png`;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function renderModeStrip() {
    return (
      <section className="mode-strip" aria-labelledby="modes-title">
        <div className="section-label-row">
          <div>
            <p className="section-kicker">DIRECTION</p>
            <h2 id="modes-title">从一个方向开始</h2>
          </div>
          <span>可随时覆盖</span>
        </div>
        <div className="mode-grid">
          {CREATION_MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={`mode-card ${activeMode === mode.id ? "is-active" : ""}`}
              onClick={() => applyMode(mode)}
              aria-pressed={activeMode === mode.id}
            >
              <span className="mode-card__index">{mode.index}</span>
              <span className="mode-card__glyph" aria-hidden="true">{mode.glyph}</span>
              <span className="mode-card__title">{mode.title}</span>
              <span className="mode-card__description">{mode.description}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  function renderPreview() {
    return (
      <section className="preview-panel studio-preview" id="preview" aria-labelledby="preview-title" aria-live="polite">
        <div className="panel-heading preview-panel__heading">
          <div>
            <p className="section-kicker">PREVIEW</p>
            <h2 id="preview-title">{activeImage ? "当前作品" : "等待你的画面"}</h2>
          </div>
          {activeImage && <span className="timestamp">{formatTime(activeImage.createdAt)}</span>}
        </div>

        <div className={`artboard artboard--${activeImage?.size ?? size}`}>
          {isGenerating ? (
            <div className="generation-state">
              <span className="generation-state__orbit" aria-hidden="true" />
              <p>正在让画面显影</p>
              <small>请求已直接交给 {imageModel.trim() || "gpt-image-2"}</small>
            </div>
          ) : activeImage ? (
            <img src={activeImage.url} alt="当前生成图像预览" />
          ) : (
            <div className="empty-preview">
              <span aria-hidden="true">✦</span>
              <h3>画布会在这里显影</h3>
              <p>写下一个想法，选择模型与比例，然后生成第一张本机作品。</p>
            </div>
          )}
        </div>

        <div className="preview-meta">
          <div>
            <span>模型</span>
            <strong>{activeImage?.model || imageModel.trim() || "gpt-image-2"}</strong>
          </div>
          <div>
            <span>画布</span>
            <strong>{getSizeLabel(activeImage?.size ?? size)}</strong>
          </div>
          <div>
            <span>存储</span>
            <strong>浏览器档案</strong>
          </div>
        </div>

        <div className="preview-actions">
          <button type="button" className="secondary-button" onClick={() => void copyPrompt()} disabled={!activeImage && !prompt.trim()}>复制提示词</button>
          {activeImage ? (
            activeImage.url.startsWith("data:") ? (
              <button type="button" className="secondary-button" onClick={() => downloadImage(activeImage)}>下载 PNG</button>
            ) : (
              <a className="secondary-button" href={`${activeImage.url}?download=1`}>下载 PNG</a>
            )
          ) : (
            <button type="button" className="secondary-button" disabled>下载 PNG</button>
          )}
          <button type="button" className="outline-button" onClick={openFullSize} disabled={!activeImage}>查看原图</button>
          {activeImage && <button type="button" className="text-button" onClick={() => reuseHistory(activeImage)}>复用参数</button>}
          {activeImage && (
            <button
              type="button"
              className="text-button text-button--danger"
              onClick={() => void deleteImage(activeImage)}
              disabled={deletingId !== null}
            >
              {deletingId === activeImage.id ? "正在删除…" : "删除图片"}
            </button>
          )}
        </div>
      </section>
    );
  }

  function renderInspector() {
    return (
      <aside className="creation-inspector" id="composer" aria-label="创作控制器">
        <section className="inspector-card" aria-labelledby="prompt-title">
          <div className="section-label-row">
            <div>
              <p className="section-kicker">PROMPT</p>
              <label htmlFor="prompt" id="prompt-title">画面说明</label>
            </div>
            <span>{prompt.length} / 4000</span>
          </div>
          <textarea
            id="prompt"
            className="prompt-field"
            value={prompt}
            maxLength={4000}
            onChange={(event) => {
              setPrompt(event.target.value);
              setActiveMode("none");
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") void generate();
            }}
            placeholder="描述你希望出现的主体、环境、光线、构图、氛围与画面中文字…"
          />
          <div className="field-footnote">
            <span>Ctrl / ⌘ + Enter 生成</span>
            <button type="button" className="text-button" onClick={() => void copyPrompt(prompt)}>复制</button>
          </div>
        </section>

        <section className="inspector-card" aria-labelledby="canvas-title">
          <div className="section-label-row">
            <div>
              <p className="section-kicker">CANVAS</p>
              <h2 id="canvas-title">画布与模型</h2>
            </div>
            <button type="button" className="refresh-button" onClick={() => void loadModels(true)} title="刷新模型列表">
              <Icon name="refresh" /> 刷新
            </button>
          </div>

          <div className="ratio-grid" aria-label="画布比例">
            {SIZES.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`ratio-option ${size === item.value ? "is-active" : ""}`}
                onClick={() => setSize(item.value)}
                aria-pressed={size === item.value}
              >
                <span className={`ratio-shape ratio-shape--${item.value}`} aria-hidden="true" />
                <span className="ratio-option__note">{item.note}</span>
                <span className="ratio-option__label">{item.label}</span>
              </button>
            ))}
          </div>

          <label className="input-label" htmlFor="image-model">生图模型</label>
          <select
            id="image-model"
            className="select-field"
            value={imageModelIsCustom ? "__custom__" : imageModel}
            onChange={(event) => setImageModel(event.target.value === "__custom__" ? "" : event.target.value)}
          >
            {imageModels.map((item) => <option key={item} value={item}>{item}</option>)}
            <option value="__custom__">输入兼容模型名称…</option>
          </select>
          {imageModelIsCustom && (
            <input
              className="text-field"
              aria-label="自定义生图模型名称"
              placeholder="例如：gpt-image-2"
              value={imageModel}
              onChange={(event) => setImageModel(event.target.value)}
            />
          )}
          <p className="model-status" role="status">{modelStatus}</p>
        </section>

        <section className="inspector-card inspector-card--generate">
          <button className="generate-button" type="button" onClick={() => void generate()} disabled={isGenerating || isOptimizing}>
            <span>{isGenerating ? "正在生成" : "生成图像"}</span>
            <Icon name="arrow" />
          </button>
          <p>使用 <strong>{imageModel.trim() || "gpt-image-2"}</strong> · {activeSize.note} · 原生最小请求体</p>
        </section>

        <section className={`optimizer-section ${isOptimizerExpanded || optimizedPrompt ? "is-expanded" : ""}`} aria-labelledby="optimizer-title">
          <div className="optimizer-section__heading">
            <div>
              <p className="section-kicker">OPTIONAL</p>
              <h2 id="optimizer-title">提示词优化建议</h2>
            </div>
            <button
              type="button"
              className="optimizer-toggle"
              onClick={() => setIsOptimizerExpanded((current) => !current)}
              aria-expanded={isOptimizerExpanded || Boolean(optimizedPrompt)}
            >
              <span>不会自动改写</span>
              <span aria-hidden="true">{isOptimizerExpanded || optimizedPrompt ? "−" : "+"}</span>
            </button>
          </div>
          {(isOptimizerExpanded || optimizedPrompt) && (
            <div className="optimizer-section__content">
              <p className="optimizer-copy">仅在你主动请求时提供一份可审阅的建议；原始提示词始终由你掌控。</p>
              <label className="input-label" htmlFor="text-model">优化模型</label>
              <select
                id="text-model"
                className="select-field"
                value={textModelIsCustom ? "__custom__" : textModel}
                onChange={(event) => setTextModel(event.target.value === "__custom__" ? "" : event.target.value)}
              >
                {textModels.map((item) => <option key={item} value={item}>{item}</option>)}
                <option value="__custom__">输入文本模型名称…</option>
              </select>
              {textModelIsCustom && (
                <input
                  className="text-field"
                  aria-label="自定义优化模型名称"
                  placeholder="输入支持 Chat Completions 的模型名称"
                  value={textModel}
                  onChange={(event) => setTextModel(event.target.value)}
                />
              )}
              <button className="secondary-button" type="button" onClick={() => void optimizePrompt()} disabled={isOptimizing || isGenerating || !textModel.trim()}>
                {isOptimizing ? "正在生成建议…" : "生成优化建议"}
              </button>

              {optimizedPrompt && (
                <div className="suggestion-card" aria-live="polite">
                  <p className="suggestion-card__label">建议版本</p>
                  <p className="suggestion-card__content">{optimizedPrompt}</p>
                  <div className="suggestion-card__actions">
                    <button type="button" className="text-button" onClick={() => setOptimizedPrompt("")}>保留原文</button>
                    <button type="button" className="apply-button" onClick={applyOptimizedPrompt}>使用建议</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </aside>
    );
  }

  function renderHome() {
    return (
      <section className="home-view" aria-labelledby="page-title">
        <div className="home-hero">
          <div className="home-hero__copy">
            <p className="eyebrow">PRIVATE / BYOK / UNALTERED</p>
            <h1 id="page-title">让模型自由发挥，<em>让管理变得清楚。</em></h1>
            <p className="home-hero__note">生成时只提交模型、提示词与画布尺寸。接口密钥仅保存在你的浏览器，不会写入仓库或部署环境。</p>
            <div className="home-hero__actions">
              <button type="button" className="home-primary" onClick={() => showCreate()}>
                开始创作 <Icon name="arrow" />
              </button>
              <button type="button" className="home-secondary" onClick={() => setView("archive")}>查看档案 <span>{history.length}</span></button>
              <button type="button" className="home-secondary" onClick={() => setShowSettings(true)}>
                {hasCredentials ? "接口设置" : "配置接口"}
              </button>
            </div>
          </div>
          <div className="home-hero__stat" aria-label="工作台运行状态">
            <span className="home-hero__orb" aria-hidden="true">✦</span>
            <p>原生调用模式</p>
            <strong>model · prompt · size</strong>
            <small>当前默认：{imageModel.trim() || "gpt-image-2"}</small>
          </div>
        </div>

        <section className="recent-work" aria-labelledby="recent-title">
          <div className="section-label-row">
            <div>
              <p className="section-kicker">RECENT LOCAL WORK</p>
              <h2 id="recent-title">最近作品</h2>
            </div>
            {history.length > 0 && <button type="button" className="text-button" onClick={() => setView("archive")}>全部档案</button>}
          </div>
          {recentImages.length ? (
            <div className="recent-grid">
              {recentImages.map((image) => (
                <button
                  type="button"
                  className={`recent-card recent-card--${image.size}`}
                  key={image.id}
                  onClick={() => selectImage(image)}
                  aria-label={`打开 ${formatTime(image.createdAt)} 生成的作品`}
                >
                  <img src={image.url} alt="" />
                  <span className="recent-card__overlay">
                    <strong>{getSizeLabel(image.size)}</strong>
                    <small>{image.model}</small>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="home-empty">
              <Icon name="spark" />
              <p>还没有本机作品。用一个想法开始第一张图。</p>
            </div>
          )}
        </section>
      </section>
    );
  }

  function renderCreate() {
    return (
      <section className="create-view" aria-labelledby="create-title">
        <div className="view-heading">
          <div>
            <p className="section-kicker">CREATE</p>
            <h1 id="create-title">创作台</h1>
            <p>画布为主，控制器在侧。所有参数都在生成前由你确认。</p>
          </div>
          <button type="button" className="text-button" onClick={resetDraft}>清空草稿</button>
        </div>
        {renderModeStrip()}
        <div className="create-workspace">
          {renderInspector()}
          <div className="create-preview-column">{renderPreview()}</div>
        </div>
        {message && <p className={`feedback feedback--floating ${feedbackIsError ? "is-error" : ""}`} role="status">{message}</p>}
      </section>
    );
  }

  function renderArchive() {
    return (
      <section className="archive-view" id="archive" aria-labelledby="archive-title">
        <div className="view-heading archive-view__heading">
          <div>
            <p className="section-kicker">LOCAL ARCHIVE</p>
            <h1 id="archive-title">本机创作档案 <span>{history.length}</span></h1>
            <p>所有作品仅保存在这台电脑。查看、复用或清理，都在这里完成。</p>
          </div>
          {history.length > 0 && <button type="button" className="home-secondary" onClick={() => void loadHistory()}><Icon name="refresh" /> 刷新档案</button>}
        </div>

        {history.length ? (
          <div className="archive-grid archive-grid--full">
            {history.map((image) => (
              <article className={`archive-card archive-card--${image.size}`} key={image.id}>
                <button
                  type="button"
                  className="archive-card__image"
                  onClick={() => selectImage(image)}
                  aria-label={`查看 ${formatTime(image.createdAt)} 生成的图片`}
                >
                  <img src={image.url} alt="" />
                </button>
                <div className="archive-card__body">
                  <p className="archive-card__prompt">{image.prompt || "未命名作品"}</p>
                  <div className="archive-card__meta">
                    <span>{getSizeLabel(image.size)}</span>
                    <span title={image.model}>{image.model}</span>
                  </div>
                  <div className="archive-card__foot">
                    <time dateTime={image.createdAt}>{formatTime(image.createdAt)}</time>
                    <div>
                      <button type="button" className="archive-action" onClick={() => selectImage(image)}>查看</button>
                      <button type="button" className="archive-action" onClick={() => reuseHistory(image)}>复用</button>
                      <button
                        type="button"
                        className="archive-action archive-action--danger"
                        onClick={() => void deleteImage(image)}
                        disabled={deletingId !== null}
                      >
                        {deletingId === image.id ? "删除中" : "删除"}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="archive-empty archive-empty--large">
            <Icon name="spark" />
            <h2>档案还没有开始生长</h2>
            <p>完成生成后，作品会安全保存在这台电脑，并在这里持续累积。</p>
            <button type="button" className="home-primary" onClick={() => showCreate()}>开始创作 <Icon name="arrow" /></button>
          </div>
        )}
        {message && <p className={`feedback feedback--floating ${feedbackIsError ? "is-error" : ""}`} role="status">{message}</p>}
      </section>
    );
  }

  const navigation = [
    { id: "home" as const, label: "首页", icon: "home" as const },
    { id: "create" as const, label: "创作台", icon: "create" as const },
    { id: "archive" as const, label: "创作档案", icon: "archive" as const },
  ];

  return (
    <main className="app-shell">
      <aside className="app-sidebar" aria-label="Image Studio 主导航">
        <button type="button" className="sidebar-brand" onClick={() => setView("home")} aria-label="返回 Image Studio 首页">
          <Icon name="spark" />
          <span>Image Studio</span>
          <small>WEB DEMO</small>
        </button>

        <nav className="app-navigation" aria-label="工作台页面">
          {navigation.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`sidebar-nav-item ${view === item.id ? "is-active" : ""}`}
              onClick={() => setView(item.id)}
              aria-current={view === item.id ? "page" : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === "archive" && <b>{history.length}</b>}
            </button>
          ))}
        </nav>

        <button type="button" className="sidebar-settings" onClick={() => setShowSettings(true)}>
          <span className={`status-light ${hasCredentials ? "" : "is-warn"}`} aria-hidden="true" />
          <div>
            <small>{hasCredentials ? "接口已配置" : "需要配置接口"}</small>
            <strong>接口设置</strong>
          </div>
        </button>

        <div className="sidebar-status">
          <span className={`status-light ${isGenerating ? "is-working" : ""}`} aria-hidden="true" />
          <div>
            <small>{isGenerating ? "正在生成" : "工作台已就绪"}</small>
            <strong>{imageModel.trim() || "gpt-image-2"}</strong>
          </div>
        </div>
      </aside>

      <div className="app-content">
        <header className="mobile-appbar">
          <button type="button" className="mobile-brand" onClick={() => setView("home")}><Icon name="spark" /> Image Studio</button>
          <nav aria-label="移动端导航">
            {navigation.map((item) => (
              <button
                type="button"
                key={item.id}
                className={view === item.id ? "is-active" : ""}
                onClick={() => setView(item.id)}
                aria-current={view === item.id ? "page" : undefined}
              >
                {item.label}{item.id === "archive" ? ` ${history.length}` : ""}
              </button>
            ))}
            <button type="button" onClick={() => setShowSettings(true)}>设置</button>
          </nav>
        </header>

        {view === "home" && renderHome()}
        {view === "create" && renderCreate()}
        {view === "archive" && renderArchive()}
      </div>

      {showSettings && (
        <div className="settings-overlay" role="presentation" onClick={() => setShowSettings(false)}>
          <section
            className="settings-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="settings-panel__header">
              <div>
                <p className="section-kicker">API</p>
                <h2 id="settings-title">接口设置</h2>
              </div>
              <button type="button" className="text-button" onClick={() => setShowSettings(false)} aria-label="关闭设置">
                <Icon name="close" />
              </button>
            </div>
            <p className="settings-panel__note">
              Base URL 与 API Key 只保存在你自己的浏览器 localStorage，不会上传到 GitHub，也不会写入本站服务器配置。
              每次生成时临时随请求发送到本站后端，仅用于代理调用你的图片接口。
            </p>
            <label className="input-label" htmlFor="settings-base-url">OPENAI_BASE_URL</label>
            <input
              id="settings-base-url"
              className="text-field"
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://your-openai-compatible-endpoint/v1"
              value={draftCredentials.baseUrl}
              onChange={(event) => setDraftCredentials((current) => ({ ...current, baseUrl: event.target.value }))}
            />
            <label className="input-label" htmlFor="settings-api-key">OPENAI_API_KEY</label>
            <input
              id="settings-api-key"
              className="text-field"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="只保存在本浏览器"
              value={draftCredentials.apiKey}
              onChange={(event) => setDraftCredentials((current) => ({ ...current, apiKey: event.target.value }))}
            />
            <div className="settings-panel__actions">
              <button type="button" className="text-button text-button--danger" onClick={clearCredentials}>清除密钥</button>
              <button type="button" className="secondary-button" onClick={() => setShowSettings(false)}>取消</button>
              <button type="button" className="home-primary" onClick={saveCredentials}>保存并使用</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
