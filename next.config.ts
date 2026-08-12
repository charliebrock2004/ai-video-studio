import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Prisma ships a native query engine. Bundling it breaks the binary lookup at
  // runtime, so it must stay external and be traced into the serverless
  // function as a real file.
  serverExternalPackages: ["@prisma/client", "prisma"],

  // Videos and reference images are served from our own authorized route (which
  // redirects to a signed object-store URL in production), so no remote hosts
  // need allow-listing here.

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
