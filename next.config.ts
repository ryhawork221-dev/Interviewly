import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Interview recordings are uploaded through a route handler and can be large.
  experimental: {
    proxyClientMaxBodySize: "5gb",
  },
  // Puppeteer must run from node_modules; bundling breaks Chrome cache path resolution on Windows.
  serverExternalPackages: ["puppeteer", "puppeteer-core", "@puppeteer/browsers"],
  webpack: (config) => {
    // lib/index.js registers require.extensions (Node-only); use the browser bundle instead
    config.resolve.alias = {
      ...config.resolve.alias,
      handlebars: path.resolve(
        process.cwd(),
        "node_modules/handlebars/dist/cjs/handlebars.js"
      ),
    };
    return config;
  },
};

export default nextConfig;
