import type { NextConfig } from "next";

process.env.BUILD_STAMP ??= String(Date.now()); // the build's helper processes inherit it, so all parts agree

const config: NextConfig = {
  serverExternalPackages: ["pdf-parse", "pdfjs-dist", "@napi-rs/canvas", "mammoth"],
  poweredByHeader: false,
  env: { BUILD_STAMP: process.env.BUILD_STAMP },
};
export default config;
