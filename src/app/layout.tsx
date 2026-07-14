import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Image Studio · 本地生图工作台",
  description: "通过本机服务安全调用 OpenAI 兼容图片生成接口。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
