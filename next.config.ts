import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Videos and reference images are streamed through our own authorized route,
  // so no remote image/video hosts need to be allow-listed here.
};

export default nextConfig;
