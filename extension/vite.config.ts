import { defineConfig, build, loadEnv, type Plugin, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

function appDefines(mode: string): UserConfig["define"] {
  const env = loadEnv(mode, __dirname, "");
  const baseUrl = (env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
  return { __APP_BASE_URL__: JSON.stringify(baseUrl) };
}

/**
 * Content scripts cannot use ES module imports — Chrome loads them as classic
 * scripts. Each is built as a self-contained IIFE after the main bundle so it
 * can be injected on demand (chatgpt / page / bot are independent).
 */
const CONTENT_SCRIPTS = [
  { entry: "src/content/chatgpt.ts", name: "InterviewlyChatgpt", file: "chatgpt.js" },
  { entry: "src/content/page.ts", name: "InterviewlyPage", file: "page.js" },
  { entry: "src/content/bot.ts", name: "InterviewlyBot", file: "bot.js" },
];

function contentScriptPlugin(mode: string): Plugin {
  return {
    name: "content-scripts-iife",
    apply: "build",
    async closeBundle() {
      for (const script of CONTENT_SCRIPTS) {
        await build({
          configFile: false,
          root: __dirname,
          define: appDefines(mode),
          resolve: {
            alias: { "@": resolve(__dirname, "src") },
          },
          build: {
            outDir: "dist",
            emptyOutDir: false,
            lib: {
              entry: resolve(__dirname, script.entry),
              name: script.name,
              formats: ["iife"],
              fileName: () => script.file,
            },
            rollupOptions: {
              output: {
                extend: true,
                inlineDynamicImports: true,
              },
            },
          },
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  root: __dirname,
  publicDir: "public",
  define: appDefines(mode),
  plugins: [tailwindcss(), react(), contentScriptPlugin(mode)],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sidepanel: resolve(__dirname, "sidepanel.html"),
        options: resolve(__dirname, "options.html"),
        chatgpt: resolve(__dirname, "chatgpt.html"),
        background: resolve(__dirname, "src/background.ts"),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "background" ? "[name].js" : "assets/[name].js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: "assets/[name].[ext]",
      },
    },
  },
  resolve: {
    alias: { "@": resolve(__dirname, "src") },
  },
}));
