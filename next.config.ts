import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Local Docker/self-host can re-enable standalone; Vercel ignores it safely.
  // Keep turbopack root pinned so Windows Desktop path resolution stays stable in dev.
  turbopack: {
    root: path.resolve(process.cwd()),
  },
};

export default nextConfig;
