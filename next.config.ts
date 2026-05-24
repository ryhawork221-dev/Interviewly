import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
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
