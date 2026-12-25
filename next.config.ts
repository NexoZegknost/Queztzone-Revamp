import type { NextConfig } from "next";
import { BACKEND_URL } from "./src/lib/backend";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Trình duyệt gọi cùng tên miền nên cookie của backend dùng được mà không cần CORS.
  rewrites: () =>
    ["/api/:path*", "/auth/:path*", "/images/:path*", "/audio/:path*"].map((source) => ({
      source,
      destination: BACKEND_URL + source,
    })),
  // Mặc định là 30 giây, còn backend chờ AI tối đa 60 giây.
  experimental: { proxyTimeout: 65_000 },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
