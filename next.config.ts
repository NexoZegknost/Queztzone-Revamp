import type { NextConfig } from "next";
import { BACKEND_URL } from "./src/lib/backend";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Trình duyệt gọi cùng tên miền nên cookie của backend dùng được mà không cần CORS.
  rewrites: () =>
    ["/api/:path*", "/auth/:path*", "/images/:path*"].map((source) => ({
      source,
      destination: BACKEND_URL + source,
    })),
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
