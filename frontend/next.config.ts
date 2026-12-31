import type { NextConfig } from "next";

/* The desk signs in with cookies, and a cookie only travels to the origin that set
   it, so the console's calls are proxied through this origin instead of pointing
   straight at the API host. Reader traffic is public and keeps using the absolute
   NEXT_PUBLIC_API_URL. */
const API_ORIGIN =
  process.env.NEWS247_API_ORIGIN || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  devIndicators: false,
  // Next strips the trailing slash off a proxied /api path before the rewrite runs,
  // and the API puts it back with a redirect that arrives as a GET with no body.
  skipTrailingSlashRedirect: true,
  experimental: {
    turbopackPluginRuntimeStrategy:
      process.env.TURBOPACK_PLUGIN_RUNTIME === 'forceWorkerThreads'
        ? 'forceWorkerThreads'
        : undefined,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return ["/admin", "/admin/:path*", "/desk", "/desk/:path*"].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` },
      { source: "/media/:path*", destination: `${API_ORIGIN}/media/:path*` },
      { source: "/robots.txt", destination: `${API_ORIGIN}/robots.txt` },
      { source: "/sitemap.xml", destination: `${API_ORIGIN}/sitemap.xml` },
      { source: "/sitemap-news.xml", destination: `${API_ORIGIN}/sitemap-news.xml` },
    ];
  },
};

export default nextConfig;
