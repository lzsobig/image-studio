# Image Studio

一个运行在本机浏览器中的 OpenAI 兼容图片生成工作台。API Key 仅由 Next.js 服务端读取和使用，**不会发送给浏览器、写入前端代码或保存进创作历史**。

## 启动

```bash
cd "C:/Users/李振/Desktop/image-studio"
npm install
npm run dev
```

浏览器打开终端显示的本地地址（通常是 `http://localhost:3000`）。

> 如果端口 3000 正被占用，Next.js 会自动使用另一个端口。

## 配置图片接口

在下列任一位置创建/维护本地配置文件（优先读取第一个存在的文件）：

1. `C:\Users\李振\Desktop\.image2-env`
2. `C:\Users\李振\Desktop\tmp\.image2-env`

格式如下：

```env
OPENAI_BASE_URL=https://your-openai-compatible-endpoint/v1
OPENAI_API_KEY=your_api_key_here
IMAGE_MODEL=gpt-image-2
```

也可通过启动环境变量 `IMAGE_STUDIO_CONFIG` 指定自定义配置文件路径。

- `OPENAI_BASE_URL`：OpenAI 兼容接口的基础地址，工作台会请求 `{BASE_URL}/images/generations`。
- `OPENAI_API_KEY`：仅在本机服务端内存中用于请求上游服务。
- `IMAGE_MODEL`：可选；不填写时使用 `gpt-image-2`。

请勿将 `.image2-env`、`.env.local` 或任何真实 API Key 提交到 Git。

## 使用

1. 打开页面后，工作台会通过本机服务请求 `{OPENAI_BASE_URL}/models`，自动读取模型名称。浏览器不会收到 API Key 或接口 URL。
2. **生图模型**默认推荐并预选 `gpt-image-2`；点击“刷新模型”可重新读取上游目录，也可以直接输入兼容模型名作为兜底。
3. 选择“无 / None”即可完全自定义并保留当前草稿；也可从五种创作方向加载一个可继续编辑的起点。然后选择方形、横版或竖版画布。
4. 选择生图模型。`gpt-image-2` 默认置顶；模型目录不可用时仍可手动输入兼容模型名称。
5. 如需润色，选择一个支持 Chat Completions 的**优化模型**，点击“生成优化建议”。建议会先单独显示，只有点击“使用建议”才会替换原提示词；保留原文、关闭建议或直接生成都不会改变你的提示词。
6. 点击 **生成图像** 或按 `Ctrl/Cmd + Enter`。工作台只将模型、提示词和尺寸提交给图片接口，不附加质量、风格或任何会干预原生模型行为的参数。
7. 生成完成后可预览、复制提示词、下载 PNG，或从本机档案中查看和复用参数。档案卡和预览区都提供删除入口；确认后会永久删除对应本机 PNG 与档案记录。最近 60 张生成历史保存在项目 `.generated` 目录，仅供本机工作台访问。

### 模型目录与兼容性

- 模型目录使用 OpenAI 风格 `GET /models`，期望返回 `{ "data": [{ "id": "model-name" }] }`。
- 目录中包含 `gpt-image-*`、`image`、`dall-e` 等名称的模型会优先作为生图候选；`gpt-image-2` 始终会被保留在候选列表顶部。
- 文本优化使用 `POST /chat/completions` 和标准 `choices[0].message.content` 响应格式。若某个模型或服务商不支持该接口，工作台会显示脱敏错误并保留原提示词。
- 部分 OpenAI 兼容服务不支持 `/models`。此时工作台保留 `gpt-image-2` 与手动输入能力，生图请求仍按服务端配置正常处理。

## 接口兼容性

本项目按已验证的最小请求体调用图片接口：

```json
{
  "model": "gpt-image-2",
  "prompt": "...",
  "size": "1024x1024"
}
```

当前可选尺寸：`1024x1024`、`1536x1024`、`1024x1536`。接口需要在成功响应中返回 `data[0].b64_json`（PNG Base64）。

## 安全设计

- API Key 不会传递给浏览器。
- 上游错误信息会做密钥与 Bearer Token 脱敏。
- 只接受最小生成参数，并校验提示词、尺寸、响应长度与 PNG 文件头。
- 生成文件名由服务端创建，图片读取路由只接受严格格式的本地标识，避免路径穿越。
- 历史目录和真实配置均已加入 `.gitignore`。
