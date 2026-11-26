import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const config: NextConfig = {
  transpilePackages: ["@ai/core"],
  serverExternalPackages: ["postgres"],
  turbopack: { root: fileURLToPath(new URL("../..", import.meta.url)) },
  outputFileTracingIncludes: { "/api/extract": ["./public/samples/**"] },
  experimental: { serverActions: { bodySizeLimit: "1mb" } },
};
export default config;
