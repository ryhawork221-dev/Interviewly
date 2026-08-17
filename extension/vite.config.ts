import { defineConfig, build, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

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

function contentScriptPlugin(): Plugin {
  return {
    name: "content-scripts-iife",
    apply: "build",
    async closeBundle() {
      for (const script of CONTENT_SCRIPTS) {
        await build({
          configFile: false,
          root: __dirname,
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

export default defineConfig({
  root: __dirname,
  publicDir: "public",
  plugins: [tailwindcss(), react(), contentScriptPlugin()],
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
});
